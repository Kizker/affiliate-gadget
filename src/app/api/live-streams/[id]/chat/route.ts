import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/db'
import { auth } from '@/auth'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'

// GET /api/live-streams/[id]/chat — Fetch recent chat history (initial 50 comments)
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: streamId } = await params
  try {
    const { searchParams } = new URL(req.url)
    const limit = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get('limit') || '50', 10) || 50)
    )

    const comments = await prisma.liveStreamComment.findMany({
      where: { streamId },
      orderBy: { createdAt: 'asc' },
      take: limit,
      select: {
        id: true,
        streamId: true,
        userId: true,
        userName: true,
        userAvatar: true,
        message: true,
        type: true,
        metadata: true,
        isPinned: true,
        createdAt: true,
      },
    })

    return NextResponse.json({ success: true, data: comments })
  } catch (error) {
    console.error('Error fetching stream chat history:', error)
    return NextResponse.json(
      { success: false, error: 'Gagal memuat riwayat pesan' },
      { status: 500 }
    )
  }
}

// POST /api/live-streams/[id]/chat — HTTP fallback for posting chat message
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: streamId } = await params
  try {
    const ip = getClientIp(req.headers)
    const limit = await checkRateLimit(`livechat:${ip}`, 20, 60)
    if (!limit.success) {
      return NextResponse.json(
        { success: false, error: 'Terlalu banyak pesan. Coba lagi sebentar.' },
        { status: 429 }
      )
    }
    const session = await auth()
    const stream = await prisma.liveStream.findUnique({
      where: { id: streamId },
      select: { id: true, status: true },
    })
    if (!stream || stream.status === 'ENDED') {
      return NextResponse.json(
        { success: false, error: 'Sesi live tidak aktif' },
        { status: 404 }
      )
    }
    const body = await req.json()
    const { userName, message } = body
    // Security: Always derive identity & avatar from authenticated session when logged in; guests cannot impersonate Admin/CS/Host or inject arbitrary avatar URLs
    const userId = session?.user?.id || null
    const isPinned = false
    const type = 'CHAT'
    const metadata = undefined

    const rawGuestName =
      typeof userName === 'string'
        ? userName
            .trim()
            .replace(/<[^>]*>?/gm, '')
            .replace(
              /\b(admin|superadmin|host|official|cs\b|customer\s*service)/gi,
              'Pengunjung'
            )
            .slice(0, 40)
        : ''
    const effectiveUserName = session?.user?.name
      ? session.user.name.trim().slice(0, 50)
      : rawGuestName || 'Tamu'
    const effectiveAvatar =
      session?.user?.image &&
      (session.user.image.startsWith('/') ||
        session.user.image.startsWith('https://'))
        ? session.user.image
        : null

    if (!message?.trim()) {
      return NextResponse.json(
        { success: false, error: 'Pesan wajib diisi' },
        { status: 400 }
      )
    }

    const cleanMessage = message
      .trim()
      .replace(/<[^>]*>?/gm, '')
      .slice(0, 300)

    // Persist to DB
    const comment = await prisma.liveStreamComment.create({
      data: {
        streamId,
        userId: userId || null,
        userName: effectiveUserName,
        userAvatar: effectiveAvatar,
        message: cleanMessage,
        isPinned: isPinned || false,
        type: type || 'CHAT',
        metadata,
      },
    })

    return NextResponse.json({ success: true, data: comment }, { status: 201 })
  } catch (error) {
    console.error('Error posting chat:', error)
    return NextResponse.json(
      { success: false, error: 'Gagal menyimpan pesan' },
      { status: 500 }
    )
  }
}
