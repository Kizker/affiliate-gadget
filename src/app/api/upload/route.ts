import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { writeFile, mkdir } from 'fs/promises'
import path from 'path'
import { existsSync } from 'fs'
import crypto from 'crypto'
import sharp from 'sharp'
import {
  compressVideoToUnderLimit,
  probeVideoBufferMetadata,
  CHAT_VIDEO_HARD_MAX_BYTES,
} from '@/lib/video-compress-server'
import { checkRateLimit } from '@/lib/rate-limit'

export const runtime = 'nodejs'
export const maxDuration = 300

// Batas ukuran dan spesifikasi media
const IMAGE_MAX_SIZE = 2 * 1024 * 1024 // 2 MB
const IMAGE_HARD_LIMIT = 50 * 1024 * 1024 // 50 MB
const VIDEO_MAX_SIZE = 10 * 1024 * 1024 // 10 MB
const VIDEO_MAX_RESOLUTION = 1280 // 720p HD (maks 1280 px)
const VIDEO_MAX_DURATION_SECONDS = 60 // Maksimal 60 detik (tanpa minimal durasi)

const ALLOWED_IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png']
const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png']
const ALLOWED_CHAT_VIDEO_EXTENSIONS = ['mp4', 'mov', 'm4v']

const CUSTOMER_ALLOWED_FOLDERS = new Set([
  'reviews',
  'chat',
  'complaints',
  'returns',
  'avatars',
])
const ADMIN_ALLOWED_FOLDERS = new Set([
  'reviews',
  'chat',
  'complaints',
  'returns',
  'avatars',
  'ads',
  'products',
  'stores',
  'banners',
  'etalase',
  'blog',
  'mitra',
  'mitras',
  'live-snapshots',
])
const ADMIN_UPLOAD_ROLES = new Set([
  'SUPER_ADMIN',
  'ADMIN',
  'STORE_ADMIN',
  'STORE_SALES',
  'CONTENT_EDITOR',
  'AFTER_SALES',
  'MITRA',
])

// POST - Upload file
export async function POST(req: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id && !session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const actorId = session.user.id || session.user.email || 'anon'
    const uploadRl = await checkRateLimit(`upload:user:${actorId}`, 20, 60)
    if (!uploadRl.success) {
      return NextResponse.json(
        {
          error: 'Terlalu banyak permintaan unggah. Silakan tunggu sebentar.',
        },
        { status: 429 }
      )
    }

    const formData = await req.formData()
    const file = formData.get('file') as File | null

    if (!file || file.size === 0) {
      return NextResponse.json(
        { error: 'Berkas tidak boleh kosong' },
        { status: 400 }
      )
    }

    const folderParam = formData.get('folder') as string | null
    const folderSegment = folderParam
      ? folderParam.split('/').filter(Boolean).pop()
      : null
    const sanitizedFolder = folderSegment
      ? folderSegment.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase()
      : ''
    const requestedFolder = sanitizedFolder || 'reviews'
    const userRole = String((session.user as any)?.role || 'CUSTOMER')
    const allowedFolders = ADMIN_UPLOAD_ROLES.has(userRole)
      ? ADMIN_ALLOWED_FOLDERS
      : CUSTOMER_ALLOWED_FOLDERS

    if (!allowedFolders.has(requestedFolder)) {
      return NextResponse.json(
        { error: 'Folder tujuan unggahan tidak diizinkan.' },
        { status: 403 }
      )
    }
    const folder = requestedFolder
    const isChatUpload = folder === 'chat'

    const rawExtension = file.name.split('.').pop()?.toLowerCase() || ''
    const isImage =
      file.type.startsWith('image/') ||
      ALLOWED_IMAGE_EXTENSIONS.includes(rawExtension)
    const isVideo =
      file.type.startsWith('video/') ||
      rawExtension === 'mp4' ||
      (isChatUpload && ALLOWED_CHAT_VIDEO_EXTENSIONS.includes(rawExtension))

    if (!isImage && !isVideo) {
      return NextResponse.json(
        {
          error:
            'Format file tidak didukung. Foto harus JPG, JPEG, atau PNG, dan video harus MP4.',
        },
        { status: 400 }
      )
    }

    let buffer: Buffer
    let finalExtension = rawExtension
    let wasCompressed = false
    let originalSize = file.size

    if (isImage) {
      // 1. Validasi Ketat Format Foto: WAJIB ekstensi DAN MIME valid (mencegah upload .html/.svg dengan MIME image/jpeg)
      const isExtValid = ALLOWED_IMAGE_EXTENSIONS.includes(rawExtension)
      const isMimeValid =
        ALLOWED_IMAGE_MIMES.includes(file.type) || file.type === 'image/*'

      if (!isExtValid || !isMimeValid) {
        return NextResponse.json(
          {
            error:
              'Format file tidak didukung. Format foto harus JPG, JPEG, atau PNG.',
          },
          { status: 400 }
        )
      }

      // 2. Batas keras ukuran foto sebelum kompresi
      if (file.size > IMAGE_HARD_LIMIT) {
        return NextResponse.json(
          { error: 'Ukuran file terlalu besar. Maksimal 2 MB per foto.' },
          { status: 400 }
        )
      }

      const bytes = await file.arrayBuffer()
      buffer = Buffer.from(bytes)

      // Validasi Magic Bytes gambar asli
      const isJpegMagic =
        buffer.length > 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff
      const isPngMagic =
        buffer.length > 4 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47

      if (!isJpegMagic && !isPngMagic) {
        return NextResponse.json(
          { error: 'File bukan format gambar JPEG atau PNG yang valid' },
          { status: 400 }
        )
      }

      // Security: Tentukan ekstensi akhir murni dari magic bytes asli (bukan nama file klien)
      finalExtension = isPngMagic ? 'png' : 'jpg'

      // 3. Selalu re-encode gambar melalui Sharp untuk mensterilkan polyglot payload & metadata EXIF/GPS
      if (file.size > IMAGE_MAX_SIZE) {
        try {
          // Tahap 1: Resize dan kompresi JPEG quality 80 (flatten transparansi ke putih)
          const comp1 = await sharp(buffer)
            .rotate()
            .flatten({ background: '#ffffff' })
            .resize({
              width: 2048,
              height: 2048,
              fit: 'inside',
              withoutEnlargement: true,
            })
            .jpeg({ quality: 80, progressive: true })
            .toBuffer()
          buffer = Buffer.from(comp1)

          // Tahap 2: Jika masih > 2MB, kompresi lebih intensif
          if (buffer.length > IMAGE_MAX_SIZE) {
            const comp2 = await sharp(buffer)
              .flatten({ background: '#ffffff' })
              .resize({
                width: 1600,
                height: 1600,
                fit: 'inside',
                withoutEnlargement: true,
              })
              .jpeg({ quality: 65, progressive: true })
              .toBuffer()
            buffer = Buffer.from(comp2)
          }

          // Tahap 3: Jika masih > 2MB, downscale ke 1200px dengan kualitas 50
          if (buffer.length > IMAGE_MAX_SIZE) {
            const comp3 = await sharp(buffer)
              .flatten({ background: '#ffffff' })
              .resize({
                width: 1200,
                height: 1200,
                fit: 'inside',
                withoutEnlargement: true,
              })
              .jpeg({ quality: 50, progressive: true })
              .toBuffer()
            buffer = Buffer.from(comp3)
          }

          finalExtension = 'jpg'
          wasCompressed = true

          // Jika masih melebihi 2MB setelah kompresi
          if (buffer.length > IMAGE_MAX_SIZE) {
            return NextResponse.json(
              { error: 'Ukuran file terlalu besar. Maksimal 2 MB per foto.' },
              { status: 400 }
            )
          }
        } catch (compressErr) {
          console.error('Sharp auto-compression error:', compressErr)
          return NextResponse.json(
            { error: 'Ukuran file terlalu besar. Maksimal 2 MB per foto.' },
            { status: 400 }
          )
        }
      } else {
        try {
          const sanitized = isPngMagic
            ? await sharp(buffer)
                .rotate()
                .png({ compressionLevel: 6 })
                .toBuffer()
            : await sharp(buffer)
                .rotate()
                .jpeg({ quality: 88, progressive: true })
                .toBuffer()
          buffer = Buffer.from(sanitized)
        } catch {
          return NextResponse.json(
            { error: 'File gambar rusak atau tidak valid.' },
            { status: 400 }
          )
        }
      }
    } else {
      const isVp9OrWebm =
        file.type.toLowerCase().includes('vp9') ||
        file.type.toLowerCase().includes('webm') ||
        rawExtension === 'webm'

      if (isChatUpload) {
        // Video khusus Chat: tanpa batas durasi/resolusi;
        // > 150 MB ditolak; > 10 MB (atau format MOV/M4V) otomatis dikompres hingga < 10 MB.
        const isAllowedChatExt =
          ALLOWED_CHAT_VIDEO_EXTENSIONS.includes(rawExtension)
        if (!isAllowedChatExt || isVp9OrWebm) {
          return NextResponse.json(
            {
              error:
                'Format video harus MP4 atau MOV (tidak mendukung format VP9/WebM).',
            },
            { status: 400 }
          )
        }

        if (file.size > CHAT_VIDEO_HARD_MAX_BYTES) {
          const sizeMb = (file.size / (1024 * 1024)).toFixed(1)
          return NextResponse.json(
            {
              error: `Ukuran video terlalu besar (${sizeMb} MB). Maksimal 150 MB sebelum kompresi.`,
            },
            { status: 400 }
          )
        }

        const bytes = await file.arrayBuffer()
        buffer = Buffer.from(bytes)

        // Validasi Magic Bytes container ISO BMFF / QuickTime (MP4/MOV/M4V)
        const boxType = buffer.length > 8 ? buffer.toString('ascii', 4, 8) : ''
        const isValidVideoContainer = [
          'ftyp',
          'moov',
          'mdat',
          'wide',
          'free',
        ].includes(boxType)
        if (!isValidVideoContainer) {
          return NextResponse.json(
            { error: 'File bukan format video MP4/MOV yang valid' },
            { status: 400 }
          )
        }

        if (buffer.length > VIDEO_MAX_SIZE || rawExtension !== 'mp4') {
          const videoRl = await checkRateLimit(
            `upload:ffmpeg:${actorId}`,
            5,
            300
          )
          if (!videoRl.success) {
            return NextResponse.json(
              {
                error:
                  'Terlalu banyak kompresi video dalam waktu singkat. Silakan tunggu beberapa menit.',
              },
              { status: 429 }
            )
          }
          try {
            const compressedResult = await compressVideoToUnderLimit(
              buffer,
              rawExtension,
              VIDEO_MAX_SIZE
            )
            buffer = compressedResult.buffer
            wasCompressed = compressedResult.compressed
            originalSize = compressedResult.originalSize
          } catch (compressErr: any) {
            console.error('Chat video auto-compression error:', compressErr)
            return NextResponse.json(
              {
                error:
                  compressErr?.message ||
                  'Gagal mengompres video hingga di bawah 10 MB.',
              },
              { status: 400 }
            )
          }
        }
        finalExtension = 'mp4'
      } else {
        // Validasi Video non-chat (ulasan/iklan/produk/komplain):
        // Format MP4 (non-VP9), tanpa minimal durasi, maks 60 dtk, maks hasil akhir 10 MB & 1280px (auto-compress jika lebih besar)
        if (rawExtension !== 'mp4' || isVp9OrWebm) {
          return NextResponse.json(
            {
              error: 'Format file harus MP4 (tidak mendukung format VP9).',
            },
            { status: 400 }
          )
        }

        if (file.size > CHAT_VIDEO_HARD_MAX_BYTES) {
          const sizeMb = (file.size / (1024 * 1024)).toFixed(1)
          return NextResponse.json(
            {
              error: `Ukuran video terlalu besar (${sizeMb} MB). Maksimal 150 MB sebelum kompresi.`,
            },
            { status: 400 }
          )
        }

        const bytes = await file.arrayBuffer()
        buffer = Buffer.from(bytes)

        // Validasi Magic Bytes MP4: bytes 4..7 adalah 'ftyp'
        const isMp4Magic =
          buffer.length > 8 && buffer.toString('ascii', 4, 8) === 'ftyp'
        if (!isMp4Magic) {
          return NextResponse.json(
            { error: 'File bukan format video MP4 yang valid' },
            { status: 400 }
          )
        }

        const meta = await probeVideoBufferMetadata(buffer, 'mp4')
        if (meta && meta.duration > VIDEO_MAX_DURATION_SECONDS + 0.5) {
          return NextResponse.json(
            {
              error: `Durasi video terlalu panjang. Maksimal 60 detik (saat ini ${Math.round(meta.duration)} detik).`,
            },
            { status: 400 }
          )
        }

        const needsCompression =
          buffer.length > VIDEO_MAX_SIZE ||
          (meta !== null &&
            (meta.width > VIDEO_MAX_RESOLUTION ||
              meta.height > VIDEO_MAX_RESOLUTION))

        if (needsCompression) {
          const videoRl = await checkRateLimit(
            `upload:ffmpeg:${actorId}`,
            5,
            300
          )
          if (!videoRl.success) {
            return NextResponse.json(
              {
                error:
                  'Terlalu banyak kompresi video dalam waktu singkat. Silakan tunggu beberapa menit.',
              },
              { status: 429 }
            )
          }
          try {
            const compressedResult = await compressVideoToUnderLimit(
              buffer,
              'mp4',
              VIDEO_MAX_SIZE
            )
            buffer = compressedResult.buffer
            wasCompressed = compressedResult.compressed
            originalSize = compressedResult.originalSize
          } catch (compressErr: any) {
            console.error('Video auto-compression error:', compressErr)
            return NextResponse.json(
              {
                error:
                  compressErr?.message ||
                  'Gagal mengompres video hingga di bawah 10 MB.',
              },
              { status: 400 }
            )
          }
        }
        finalExtension = 'mp4'
      }
    }

    // Create uploads directory if it doesn't exist
    const uploadsDir = path.join(process.cwd(), 'public', 'uploads', folder)
    if (!existsSync(uploadsDir)) {
      await mkdir(uploadsDir, { recursive: true })
    }

    // Generate unique cryptographically secure filename
    const timestamp = Date.now()
    const randomHex = crypto.randomBytes(6).toString('hex')
    const filename = `${timestamp}-${randomHex}.${finalExtension}`
    const filepath = path.join(uploadsDir, filename)

    // Write file
    await writeFile(filepath, buffer)

    // Return public URL
    const url = `/uploads/${folder}/${filename}`

    return NextResponse.json({
      success: true,
      url,
      filename,
      mediaType: isVideo ? 'video' : 'image',
      compressed: wasCompressed,
      originalSize,
      finalSize: buffer.length,
    })
  } catch (error) {
    console.error('Error uploading file:', error)
    return NextResponse.json(
      { error: 'Failed to upload file' },
      { status: 500 }
    )
  }
}
