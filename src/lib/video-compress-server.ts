import { execFile } from 'child_process'
import { promisify } from 'util'
import { writeFile, readFile, unlink, stat } from 'fs/promises'
import os from 'os'
import path from 'path'
import crypto from 'crypto'

const execFileAsync = promisify(execFile)

export const VIDEO_TARGET_MAX_BYTES = 10 * 1024 * 1024 // 10 MB
export const CHAT_VIDEO_TARGET_MAX_BYTES = VIDEO_TARGET_MAX_BYTES // 10 MB
export const CHAT_VIDEO_HARD_MAX_BYTES = 150 * 1024 * 1024 // 150 MB batas keras sebelum ditolak

/**
 * Menghitung bitrate video dan audio optimal agar hasil kompresi
 * berada dengan aman di bawah target ukuran maksimal (default ~8.6 MB untuk batas 10 MB).
 */
export function calculateTargetVideoBitrates(
  durationSec: number,
  maxBytes: number = CHAT_VIDEO_TARGET_MAX_BYTES,
  safetyFactor = 0.86
): { videoKbps: number; audioKbps: number } {
  const safeDuration =
    Number.isFinite(durationSec) && durationSec > 0.5 ? durationSec : 30
  const targetBytes = Math.floor(maxBytes * safetyFactor)
  const targetTotalKbps = Math.floor((targetBytes * 8) / 1000 / safeDuration)

  const audioKbps = targetTotalKbps < 400 ? 48 : targetTotalKbps < 800 ? 64 : 96
  const rawVideoKbps = targetTotalKbps - audioKbps

  // Clamp bitrate agar video tetap jernih namun pasti di bawah batas
  const videoKbps = Math.max(150, Math.min(3500, rawVideoKbps))
  return { videoKbps, audioKbps }
}

/**
 * Membaca durasi video (dalam detik) menggunakan ffprobe.
 */
async function probeVideoDuration(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        filePath,
      ],
      { timeout: 15000 }
    )
    const parsed = parseFloat(stdout.trim())
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 30
  } catch {
    return 30
  }
}

/**
 * Jalankan FFmpeg untuk mengompres video ke format MP4 (H.264 + AAC + faststart).
 */
async function runFfmpegCompress(params: {
  inputPath: string
  outputPath: string
  videoKbps: number
  audioKbps: number
  maxDimension: number
  preset: string
}): Promise<void> {
  const { inputPath, outputPath, videoKbps, audioKbps, maxDimension, preset } =
    params
  const maxRateKbps = Math.round(videoKbps * 1.15)
  const bufSizeKbps = Math.round(videoKbps * 2)

  // Scale menjaga rasio aspek dan memastikan dimensi genap (syarat libx264 yuv420p)
  const scaleFilter = `scale='min(${maxDimension},iw)':'min(${maxDimension},ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2`

  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      '-i',
      inputPath,
      '-c:v',
      'libx264',
      '-preset',
      preset,
      '-b:v',
      `${videoKbps}k`,
      '-maxrate',
      `${maxRateKbps}k`,
      '-bufsize',
      `${bufSizeKbps}k`,
      '-vf',
      scaleFilter,
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      `${audioKbps}k`,
      '-movflags',
      '+faststart',
      outputPath,
    ],
    { timeout: 240000, maxBuffer: 10 * 1024 * 1024 }
  )
}

/**
 * Membaca durasi dan dimensi video menggunakan ffprobe.
 * Mengembalikan null apabila ffprobe belum tersedia di server.
 */
export async function probeVideoBufferMetadata(
  inputBuffer: Buffer,
  inputExt: string = 'mp4'
): Promise<{ duration: number; width: number; height: number } | null> {
  const safeExt = inputExt.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'mp4'
  const token = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`
  const inputPath = path.join(os.tmpdir(), `ag-probe-${token}.${safeExt}`)

  try {
    await writeFile(inputPath, inputBuffer)
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=width,height:format=duration',
        '-of',
        'json',
        inputPath,
      ],
      { timeout: 15000 }
    )
    const parsed = JSON.parse(stdout)
    const stream = parsed?.streams?.[0] || {}
    const durationRaw = parseFloat(parsed?.format?.duration)
    const duration =
      Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : 0
    const width = Number(stream.width) || 0
    const height = Number(stream.height) || 0
    return { duration, width, height }
  } catch {
    return null
  } finally {
    await unlink(inputPath).catch(() => undefined)
  }
}

/**
 * Mengompres buffer video hingga ukurannya <= maxBytes (default 10 MB)
 * dan resolusi maksimal 1280 px (HD 720p).
 * Menggunakan hingga 2 tahap kompresi adaptif.
 */
export async function compressVideoToUnderLimit(
  inputBuffer: Buffer,
  inputExt: string = 'mp4',
  maxBytes: number = CHAT_VIDEO_TARGET_MAX_BYTES
): Promise<{
  buffer: Buffer
  compressed: boolean
  originalSize: number
  finalSize: number
}> {
  const originalSize = inputBuffer.length
  const safeExt = inputExt.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'mp4'
  const token = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`
  const tmpDir = os.tmpdir()
  const inputPath = path.join(tmpDir, `ag-in-${token}.${safeExt}`)
  const outputPath1 = path.join(tmpDir, `ag-out1-${token}.mp4`)
  const outputPath2 = path.join(tmpDir, `ag-out2-${token}.mp4`)

  const filesToCleanup = [inputPath, outputPath1, outputPath2]

  try {
    await writeFile(inputPath, inputBuffer)
    const durationSec = await probeVideoDuration(inputPath)

    // Tahap 1: Kompresi optimal hingga maksimal 1280px (HD 720p)
    const pass1 = calculateTargetVideoBitrates(durationSec, maxBytes, 0.85)
    await runFfmpegCompress({
      inputPath,
      outputPath: outputPath1,
      videoKbps: pass1.videoKbps,
      audioKbps: pass1.audioKbps,
      maxDimension: 1280,
      preset: 'veryfast',
    })

    const stat1 = await stat(outputPath1)
    if (stat1.size > 0 && stat1.size <= maxBytes) {
      const outBuffer = await readFile(outputPath1)
      return {
        buffer: outBuffer,
        compressed: true,
        originalSize,
        finalSize: outBuffer.length,
      }
    }

    // Tahap 2: Jika masih > 10 MB, kompres lebih agresif ke 720px dan bitrate 58%
    const pass2 = calculateTargetVideoBitrates(durationSec, maxBytes, 0.58)
    await runFfmpegCompress({
      inputPath,
      outputPath: outputPath2,
      videoKbps: Math.min(pass2.videoKbps, Math.round(pass1.videoKbps * 0.65)),
      audioKbps: Math.min(pass2.audioKbps, 64),
      maxDimension: 720,
      preset: 'ultrafast',
    })

    const stat2 = await stat(outputPath2)
    if (stat2.size > 0 && stat2.size <= maxBytes) {
      const outBuffer = await readFile(outputPath2)
      return {
        buffer: outBuffer,
        compressed: true,
        originalSize,
        finalSize: outBuffer.length,
      }
    }

    throw new Error(
      'Video terlalu besar dan tidak dapat dikompres hingga di bawah 10 MB.'
    )
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      throw new Error(
        'Layanan kompresi video (FFmpeg) belum tersedia di server. Gunakan video maksimal 10 MB.'
      )
    }
    throw err
  } finally {
    await Promise.all(
      filesToCleanup.map((f) => unlink(f).catch(() => undefined))
    )
  }
}
