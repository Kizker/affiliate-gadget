import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/db'
import {
  cleanupStaleLiveStreams,
  LIVE_STREAM_DISCONNECT_TIMEOUT_MS,
} from '@/lib/live-stream-auto-end'

// GET /api/live-streams — Get all streams (for public hub and grid banner)
export async function GET(req: NextRequest) {
  try {
    // 1. Error handle case: otomatis akhiri sesi live yang tidak tersambung >= 10 menit
    await cleanupStaleLiveStreams()

    const { searchParams } = new URL(req.url)
    const status = searchParams.get('status') // 'LIVE' | 'SCHEDULED' | 'ENDED' | null (all)
    const limit = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get('limit') || '20', 10) || 20)
    )

    const cutoffTime = new Date(Date.now() - LIVE_STREAM_DISCONNECT_TIMEOUT_MS)

    const where: any = {}
    if (status) {
      where.status = status
      // Proteksi tambahan: jika filter status LIVE, wajib aktif dalam 10 menit terakhir
      if (status === 'LIVE') {
        where.OR = [
          { lastPingAt: { gte: cutoffTime } },
          {
            lastPingAt: null,
            startedAt: { gte: cutoffTime },
          },
        ]
      }
    } else {
      // Default: exclude very old ended streams, dan pastikan LIVE tidak stale
      where.OR = [
        {
          status: 'LIVE',
          OR: [
            { lastPingAt: { gte: cutoffTime } },
            {
              lastPingAt: null,
              startedAt: { gte: cutoffTime },
            },
          ],
        },
        { status: 'SCHEDULED' },
        {
          status: 'ENDED',
          endedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      ]
    }

    const streams = await prisma.liveStream.findMany({
      where,
      include: {
        store: {
          select: {
            id: true,
            name: true,
            companyName: true,
            slug: true,
            logo: true,
            city: true,
          },
        },
        host: {
          select: { id: true, name: true, image: true },
        },
        _count: { select: { comments: true } },
      },
      orderBy: [
        { status: 'asc' },
        { startedAt: 'desc' },
        { scheduledAt: 'asc' },
      ],
      take: limit,
    })

    return NextResponse.json(
      { success: true, data: streams },
      {
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
        },
      }
    )
  } catch (error) {
    console.error('Error fetching live streams:', error)
    return NextResponse.json(
      { success: false, error: 'Gagal memuat live streams' },
      { status: 500 }
    )
  }
}

// POST /api/live-streams — Create new live stream session
export async function POST(req: NextRequest) {
  // Dynamic import to avoid circular deps
  const { auth } = await import('@/auth')
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized' },
      { status: 401 }
    )
  }

  const role = (session.user as any).role
  if (!['STORE_ADMIN', 'ADMIN', 'SUPER_ADMIN'].includes(role)) {
    return NextResponse.json(
      { success: false, error: 'Forbidden' },
      { status: 403 }
    )
  }

  try {
    const body = await req.json()
    const { title, description, coverImage, scheduledAt } = body

    if (!title?.trim()) {
      return NextResponse.json(
        { success: false, error: 'Judul live wajib diisi' },
        { status: 400 }
      )
    }

    let storeId: string | null = null
    const hostId = (session.user as any).id

    if (role === 'STORE_ADMIN') {
      const user = await prisma.user.findUnique({
        where: { id: hostId },
        select: { storeId: true },
      })
      storeId = user?.storeId || null
      // Security: Never fall back to another branch's store if STORE_ADMIN has no store assigned!
      if (!storeId) {
        return NextResponse.json(
          {
            success: false,
            error: 'Akun Anda belum terhubung dengan toko cabang manapun',
          },
          { status: 403 }
        )
      }
    } else if (body.storeId) {
      storeId = body.storeId
    }

    if (!storeId) {
      const firstStore = await prisma.store.findFirst({ select: { id: true } })
      storeId = firstStore?.id || null
    }

    const safeCoverImage =
      typeof coverImage === 'string' &&
      (coverImage.trim().startsWith('/') ||
        coverImage.trim().startsWith('https://'))
        ? coverImage.trim()
        : null

    const randomSuffix = Math.random().toString(36).substring(2, 8)
    const livekitRoomName = `ag-live-${Date.now().toString(36)}-${randomSuffix}`

    const stream = await prisma.liveStream.create({
      data: {
        storeId,
        hostId,
        title: title.trim(),
        description: description?.trim() || null,
        coverImage: safeCoverImage,
        streamUrl: '',
        status: 'SCHEDULED',
        scheduledAt: scheduledAt ? new Date(scheduledAt) : null,
        featuredProductIds: [],
        livekitRoomName,
      },
      include: {
        store: {
          select: { id: true, name: true, slug: true, logo: true, city: true },
        },
      },
    })

    return NextResponse.json({ success: true, data: stream }, { status: 201 })
  } catch (error) {
    console.error('Error creating live stream:', error)
    return NextResponse.json(
      { success: false, error: 'Gagal membuat live stream' },
      { status: 500 }
    )
  }
}
