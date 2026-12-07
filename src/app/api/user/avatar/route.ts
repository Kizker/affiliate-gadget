import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import { writeFile, mkdir, unlink } from 'fs/promises'
import path from 'path'
import { existsSync } from 'fs'
import sharp from 'sharp'
import { checkRateLimit } from '@/lib/rate-limit'

const ALLOWED_AVATAR_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
])

export async function POST(request: NextRequest) {
  let session
  try {
    session = await auth()
  } catch {
    return NextResponse.json({ error: 'Sesi tidak valid' }, { status: 401 })
  }

  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Tidak terautentikasi' }, { status: 401 })
  }

  // Rate limit: max 5 avatar uploads per 5 minutes per user
  const rl = await checkRateLimit(`avatar:upload:${session.user.id}`, 5, 300)
  if (!rl.success) {
    return NextResponse.json(
      {
        error: 'Terlalu banyak percobaan unggah foto profil. Coba lagi nanti.',
      },
      { status: 429 }
    )
  }

  let formData
  try {
    formData = await request.formData()
  } catch {
    return NextResponse.json(
      { error: 'Gagal membaca data form' },
      { status: 400 }
    )
  }

  const file = formData.get('avatar') as File | null

  if (!file || typeof file === 'string') {
    return NextResponse.json(
      { error: 'Tidak ada berkas yang dipilih' },
      { status: 400 }
    )
  }

  // Validasi tipe file ketat (tolak SVG/HTML/lainnya)
  if (!ALLOWED_AVATAR_MIMES.has(file.type.toLowerCase())) {
    return NextResponse.json(
      { error: 'Berkas harus berupa gambar (JPG, PNG, atau WebP)' },
      { status: 400 }
    )
  }

  // Validasi ukuran (5MB max)
  if (file.size > 5 * 1024 * 1024) {
    return NextResponse.json(
      { error: 'Ukuran foto maksimal 5MB' },
      { status: 400 }
    )
  }

  // Baca file ke buffer dan validasi magic bytes + re-encode via Sharp (sterilisasi polyglot & EXIF)
  let buffer: Buffer
  try {
    const bytes = await file.arrayBuffer()
    const rawBuffer = Buffer.from(bytes)
    const isJpeg =
      rawBuffer.length > 3 &&
      rawBuffer[0] === 0xff &&
      rawBuffer[1] === 0xd8 &&
      rawBuffer[2] === 0xff
    const isPng =
      rawBuffer.length > 4 &&
      rawBuffer[0] === 0x89 &&
      rawBuffer[1] === 0x50 &&
      rawBuffer[2] === 0x4e &&
      rawBuffer[3] === 0x47
    const isWebp =
      rawBuffer.length > 12 &&
      rawBuffer.toString('ascii', 0, 4) === 'RIFF' &&
      rawBuffer.toString('ascii', 8, 12) === 'WEBP'

    if (!isJpeg && !isPng && !isWebp) {
      return NextResponse.json(
        { error: 'Berkas bukan gambar JPG, PNG, atau WebP yang valid' },
        { status: 400 }
      )
    }

    const sanitized = await sharp(rawBuffer)
      .rotate()
      .resize({ width: 512, height: 512, fit: 'cover' })
      .webp({ quality: 82 })
      .toBuffer()
    buffer = Buffer.from(sanitized)
  } catch {
    return NextResponse.json(
      { error: 'Gagal memproses berkas gambar' },
      { status: 400 }
    )
  }

  const safeUserId = session.user.id.replace(/[^a-zA-Z0-9_-]/g, '')
  const filename = `avatar-${safeUserId}-${Date.now()}.webp`

  const uploadsDir = path.resolve(process.cwd(), 'public', 'uploads', 'avatars')

  try {
    if (!existsSync(uploadsDir)) {
      await mkdir(uploadsDir, { recursive: true, mode: 0o755 })
    }
  } catch (mkdirErr) {
    console.error('[avatar] mkdir failed:', mkdirErr)
    return NextResponse.json(
      { error: 'Gagal membuat direktori penyimpanan. Hubungi admin.' },
      { status: 500 }
    )
  }

  // Ambil avatar lama untuk dibersihkan setelah berhasil
  const existingUser = await prisma.user
    .findUnique({
      where: { id: session.user.id },
      select: { image: true },
    })
    .catch(() => null)

  const filepath = path.join(uploadsDir, filename)

  try {
    await writeFile(filepath, buffer, { mode: 0o644 })
  } catch (writeErr) {
    console.error('[avatar] writeFile failed:', writeErr)
    return NextResponse.json(
      { error: 'Gagal menyimpan berkas ke server. Hubungi admin.' },
      { status: 500 }
    )
  }

  const avatarUrl = `/uploads/avatars/${filename}`

  // Simpan URL ke database
  try {
    await prisma.user.update({
      where: { id: session.user.id },
      data: { image: avatarUrl },
    })
  } catch (dbErr) {
    console.error('[avatar] DB update failed:', dbErr)
    await unlink(filepath).catch(() => {})
    return NextResponse.json(
      { error: 'Foto tersimpan tapi gagal memperbarui profil. Coba lagi.' },
      { status: 500 }
    )
  }

  // Hapus file avatar lama lokal untuk mencegah disk exhaustion
  if (
    existingUser?.image &&
    existingUser.image.startsWith('/uploads/avatars/')
  ) {
    const oldName = path.basename(existingUser.image)
    const oldPath = path.resolve(uploadsDir, oldName)
    if (oldPath.startsWith(uploadsDir + path.sep) && oldPath !== filepath) {
      await unlink(oldPath).catch(() => {})
    }
  }

  return NextResponse.json({ success: true, avatarUrl })
}
