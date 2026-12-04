import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  MEDIA_LIMITS,
  validateChatVideo,
  processMediaUploadFile,
} from '@/lib/media-upload-client'
import {
  CHAT_VIDEO_TARGET_MAX_BYTES,
  CHAT_VIDEO_HARD_MAX_BYTES,
  calculateTargetVideoBitrates,
} from '@/lib/video-compress-server'

function createMockFile(name: string, type: string, sizeBytes: number): File {
  const file = new File(['x'], name, { type })
  Object.defineProperty(file, 'size', { value: sizeBytes })
  return file
}

describe('Chat Video Upload: No Duration/Resolution Limit, Auto-Compress > 30MB, Hard Reject > 150MB', () => {
  const rootDir = process.cwd()

  it('defines 30 MB target limit and 150 MB hard reject limit for chat videos', () => {
    expect(MEDIA_LIMITS.CHAT_VIDEO.MAX_SIZE_BYTES).toBe(30 * 1024 * 1024)
    expect(MEDIA_LIMITS.CHAT_VIDEO.HARD_MAX_BYTES).toBe(150 * 1024 * 1024)
    expect(CHAT_VIDEO_TARGET_MAX_BYTES).toBe(30 * 1024 * 1024)
    expect(CHAT_VIDEO_HARD_MAX_BYTES).toBe(150 * 1024 * 1024)
  })

  it('allows short or high-res MP4/MOV video under 30MB without duration or resolution error', async () => {
    const smallMp4 = createMockFile(
      'short-4s.mp4',
      'video/mp4',
      5 * 1024 * 1024
    )
    const res1 = await validateChatVideo(smallMp4)
    expect(res1.needsCompression).toBe(false)

    const processed = await processMediaUploadFile(smallMp4, {
      context: 'chat',
    })
    expect(processed).toBe(smallMp4)
  })

  it('accepts chat videos between 30 MB and 150 MB and flags them for server compression', async () => {
    const largeMp4 = createMockFile(
      'unboxing-4k-85mb.mp4',
      'video/mp4',
      85 * 1024 * 1024
    )
    const res = await validateChatVideo(largeMp4)
    expect(res.needsCompression).toBe(true)

    const iphoneMov = createMockFile(
      'iphone-clip.mov',
      'video/quicktime',
      20 * 1024 * 1024
    )
    const resMov = await validateChatVideo(iphoneMov)
    expect(resMov.needsCompression).toBe(true)
  })

  it('rejects chat videos exceeding 150 MB hard limit', async () => {
    const hugeMp4 = createMockFile(
      'too-huge-180mb.mp4',
      'video/mp4',
      180 * 1024 * 1024
    )
    await expect(validateChatVideo(hugeMp4)).rejects.toThrow(
      /Maksimal 150 MB sebelum kompresi/i
    )
  })

  it('rejects unsupported VP9/WebM format in chat video upload', async () => {
    const webm = createMockFile('clip.webm', 'video/webm', 4 * 1024 * 1024)
    await expect(validateChatVideo(webm)).rejects.toThrow(/VP9\/WebM/i)
  })

  it('calculates safe target bitrates that keep output size under 30 MB for short and long durations', () => {
    // 2 detik (durasi sangat singkat)
    const shortClip = calculateTargetVideoBitrates(
      2,
      CHAT_VIDEO_TARGET_MAX_BYTES
    )
    expect(shortClip.videoKbps).toBeGreaterThanOrEqual(150)
    expect(shortClip.videoKbps).toBeLessThanOrEqual(3500)

    // 180 detik (3 menit, durasi panjang) -> total bitrate * 180s / 8 harus < 30 MB
    const longClip = calculateTargetVideoBitrates(
      180,
      CHAT_VIDEO_TARGET_MAX_BYTES
    )
    const estimatedBytes =
      ((longClip.videoKbps + longClip.audioKbps) * 1000 * 180) / 8
    expect(estimatedBytes).toBeLessThan(CHAT_VIDEO_TARGET_MAX_BYTES)
  })

  it('verifies /api/upload, Dockerfile, and nginx.conf support chat video auto-compression', () => {
    const uploadRoute = fs.readFileSync(
      path.join(rootDir, 'src/app/api/upload/route.ts'),
      'utf-8'
    )
    expect(uploadRoute).toContain('compressVideoToUnderLimit')
    expect(uploadRoute).toContain('CHAT_VIDEO_HARD_MAX_BYTES')
    expect(uploadRoute).toContain("const isChatUpload = folder === 'chat'")
    expect(uploadRoute).toContain('export const maxDuration = 300')

    const dockerfile = fs.readFileSync(
      path.join(rootDir, 'Dockerfile'),
      'utf-8'
    )
    expect(dockerfile).toContain('ffmpeg')

    const nginxConf = fs.readFileSync(
      path.join(rootDir, 'nginx/nginx.conf'),
      'utf-8'
    )
    expect(nginxConf).toContain('client_max_body_size 160M;')
    expect(nginxConf).toContain('location /api/upload')
    expect(nginxConf).toContain('proxy_read_timeout 300s;')
  })
})
