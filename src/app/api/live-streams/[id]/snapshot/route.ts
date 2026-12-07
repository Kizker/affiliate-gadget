import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/db'
import { requireStreamHost } from '@/lib/live-stream-guard'
import { writeFile, mkdir } from 'fs/promises'
import { existsSync } from 'fs'
import path from 'path'

/**
 * POST /api/live-streams/[id]/snapshot
 * Saves real-time screenshot frame of the live stream to public uploads
 * and updates liveStream.coverImage for dynamic WhatsApp/OG previews.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  if (!/^[a-zA-Z0-9_-]{3,64}$/.test(id)) {
    return NextResponse.json(
      { success: false, error: 'ID live stream tidak valid' },
      { status: 400 }
    )
  }
  try {
    const hostCheck = await requireStreamHost(id)
    if (!hostCheck.ok) {
      return NextResponse.json(
        { success: false, error: hostCheck.error },
        { status: hostCheck.status }
      )
    }

    const stream = await prisma.liveStream.findUnique({
      where: { id },
      select: { id: true, status: true },
    })

    if (!stream) {
      return NextResponse.json(
        { success: false, error: 'Live stream tidak ditemukan' },
        { status: 404 }
      )
    }

    const body = await req.json()
    const { imageBase64 } = body

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Data gambar snapshot tidak valid' },
        { status: 400 }
      )
    }

    // Strip data URL prefix if present
    const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '')
    if (base64Data.length > 3_000_000) {
      return NextResponse.json(
        { success: false, error: 'Ukuran snapshot terlalu besar' },
        { status: 413 }
      )
    }
    const buffer = Buffer.from(base64Data, 'base64')
    const isJpeg =
      buffer.length > 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
    const isPng =
      buffer.length > 4 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    if (!isJpeg && !isPng) {
      return NextResponse.json(
        { success: false, error: 'Format snapshot harus JPEG atau PNG' },
        { status: 400 }
      )
    }

    // Prepare uploads directory
    const uploadsDir = path.join(
      process.cwd(),
      'public',
      'uploads',
      'live-snapshots'
    )
    if (!existsSync(uploadsDir)) {
      await mkdir(uploadsDir, { recursive: true, mode: 0o755 })
    }

    const filename = `${id}.jpg`
    const filePath = path.resolve(uploadsDir, filename)
    if (!filePath.startsWith(path.resolve(uploadsDir) + path.sep)) {
      return NextResponse.json(
        { success: false, error: 'Invalid file path' },
        { status: 400 }
      )
    }
    await writeFile(filePath, buffer)

    const coverUrl = `/uploads/live-snapshots/${filename}`

    // Update coverImage and lastPingAt in database
    await prisma.liveStream.update({
      where: { id },
      data: {
        coverImage: coverUrl,
        lastPingAt: new Date(),
      },
    })

    return NextResponse.json({
      success: true,
      url: `${coverUrl}?t=${Date.now()}`,
    })
  } catch (error) {
    console.error('Error saving live snapshot:', error)
    return NextResponse.json(
      { success: false, error: 'Gagal menyimpan snapshot live' },
      { status: 500 }
    )
  }
}
