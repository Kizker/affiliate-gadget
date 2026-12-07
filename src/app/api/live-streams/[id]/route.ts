import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import {
  getActiveDealForStream,
  getActiveDealsForStream,
} from '@/lib/live-deals'
import { checkAndAutoEndSingleStream } from '@/lib/live-stream-auto-end'

// GET /api/live-streams/[id] — Get single live stream detail with featured products
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    const stream = await prisma.liveStream.findUnique({
      where: { id },
      include: {
        store: {
          select: {
            id: true,
            name: true,
            companyName: true,
            slug: true,
            logo: true,
            city: true,
            whatsapp: true,
          },
        },
        host: {
          select: { id: true, name: true, image: true },
        },
        comments: {
          orderBy: { createdAt: 'asc' },
          take: 100,
        },
      },
    })

    if (!stream) {
      return NextResponse.json(
        { success: false, error: 'Live stream tidak ditemukan' },
        { status: 404 }
      )
    }

    // Error handle case: jika stream terputus >= 10 menit, otomatis ubah status ke ENDED
    let currentStream = stream
    if (stream.status === 'LIVE') {
      const autoEndCheck = await checkAndAutoEndSingleStream(stream)
      if (autoEndCheck.ended) {
        currentStream = {
          ...stream,
          status: 'ENDED',
          endedAt: autoEndCheck.stream.endedAt,
        }
      }
    }

    // Resolve featured products
    let featuredProducts: any[] = []
    if (stream.featuredProductIds && stream.featuredProductIds.length > 0) {
      featuredProducts = await prisma.product.findMany({
        where: { id: { in: stream.featuredProductIds }, isActive: true },
        select: {
          id: true,
          name: true,
          price: true,
          originalPrice: true,
          images: true,
          brand: true,
          stock: true,
          rating: true,
          warrantyDays: true,
        },
      })
    }

    const activeDeals = getActiveDealsForStream(id)
    const activeDeal = getActiveDealForStream(id)

    const enrichedFeaturedProducts = featuredProducts.map((p) => {
      const dealForProd =
        activeDeals.find(
          (d) => d.productId === p.id && d.dealType === 'PINNED_DEAL'
        ) || activeDeals.find((d) => d.productId === p.id)
      if (dealForProd) {
        return {
          ...p,
          liveDeal: {
            dealToken: dealForProd.dealToken,
            discountPrice: dealForProd.discountPrice,
            originalPrice: dealForProd.originalPrice,
            dealType: dealForProd.dealType,
            badgeLabel: dealForProd.badgeLabel,
          },
        }
      }
      return p
    })

    return NextResponse.json({
      success: true,
      data: {
        ...currentStream,
        featuredProducts: enrichedFeaturedProducts,
        activeDeal,
        activeDeals,
      },
    })
  } catch (error) {
    console.error('Error fetching live stream:', error)
    return NextResponse.json(
      { success: false, error: 'Gagal memuat live stream' },
      { status: 500 }
    )
  }
}

// PATCH /api/live-streams/[id] — Update stream (status, featured products, etc.)
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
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
    const {
      status,
      featuredProductIds,
      title,
      description,
      coverImage,
      streamUrl,
    } = body

    const stream = await prisma.liveStream.findUnique({ where: { id } })
    if (!stream) {
      return NextResponse.json(
        { success: false, error: 'Stream tidak ditemukan' },
        { status: 404 }
      )
    }

    // STORE_ADMIN can only edit their own store's stream (strict non-null storeId check!)
    if (role === 'STORE_ADMIN') {
      const user = await prisma.user.findUnique({
        where: { id: (session.user as any).id },
        select: { storeId: true },
      })
      if (
        !user?.storeId ||
        !stream.storeId ||
        stream.storeId !== user.storeId
      ) {
        return NextResponse.json(
          { success: false, error: 'Forbidden' },
          { status: 403 }
        )
      }
    }

    const isSafeUrl = (val: unknown) =>
      typeof val === 'string' &&
      (val.trim() === '' ||
        val.trim().startsWith('/') ||
        val.trim().startsWith('https://'))

    if (
      coverImage !== undefined &&
      coverImage !== null &&
      !isSafeUrl(coverImage)
    ) {
      return NextResponse.json(
        { success: false, error: 'URL coverImage tidak valid' },
        { status: 400 }
      )
    }
    if (
      streamUrl !== undefined &&
      streamUrl !== null &&
      !isSafeUrl(streamUrl)
    ) {
      return NextResponse.json(
        { success: false, error: 'URL streamUrl tidak valid' },
        { status: 400 }
      )
    }

    const updateData: any = {}
    if (title !== undefined) updateData.title = title
    if (description !== undefined) updateData.description = description
    if (coverImage !== undefined) updateData.coverImage = coverImage
    if (streamUrl !== undefined) updateData.streamUrl = streamUrl
    if (featuredProductIds !== undefined) {
      const isSuperAdmin = role === 'SUPER_ADMIN' || role === 'ADMIN'
      if (
        Array.isArray(featuredProductIds) &&
        featuredProductIds.length > 0 &&
        stream.storeId &&
        !isSuperAdmin
      ) {
        const validProducts = await prisma.product.findMany({
          where: {
            id: { in: featuredProductIds },
            storeId: stream.storeId,
          },
          select: { id: true },
        })
        updateData.featuredProductIds = validProducts.map((p) => p.id)
      } else {
        updateData.featuredProductIds = featuredProductIds
      }
    }

    if (status === 'LIVE') {
      updateData.status = 'LIVE'
      if (!stream.startedAt) updateData.startedAt = new Date()
      updateData.lastPingAt = new Date()
    } else if (status === 'ENDED') {
      updateData.status = 'ENDED'
      updateData.endedAt = new Date()

      // Gracefully clean up LiveKit cloud room
      const roomName = stream.livekitRoomName || `ag-live-${stream.id}`
      try {
        const { getLiveKitRoomService } = await import('@/lib/livekit')
        const roomService = getLiveKitRoomService()
        await roomService.deleteRoom(roomName)
      } catch {
        // Room might have already ended or closed
      }
    } else if (status === 'SCHEDULED') {
      updateData.status = 'SCHEDULED'
    } else if (status !== undefined) {
      return NextResponse.json(
        { success: false, error: 'Status live stream tidak valid' },
        { status: 400 }
      )
    }

    const updated = await prisma.liveStream.update({
      where: { id },
      data: updateData,
    })

    return NextResponse.json({ success: true, data: updated })
  } catch (error) {
    console.error('Error updating live stream:', error)
    return NextResponse.json(
      { success: false, error: 'Gagal update stream' },
      { status: 500 }
    )
  }
}

// DELETE /api/live-streams/[id] — Delete a stream
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const session = await auth()
  if (!session?.user?.id) {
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
    const stream = await prisma.liveStream.findUnique({
      where: { id },
      select: { id: true, storeId: true },
    })
    if (!stream) {
      return NextResponse.json(
        { success: false, error: 'Stream tidak ditemukan' },
        { status: 404 }
      )
    }

    if (role === 'STORE_ADMIN') {
      const user = await prisma.user.findUnique({
        where: { id: (session.user as any).id },
        select: { storeId: true },
      })
      if (!user?.storeId || stream.storeId !== user.storeId) {
        return NextResponse.json(
          { success: false, error: 'Forbidden' },
          { status: 403 }
        )
      }
    }

    await prisma.liveStream.delete({ where: { id } })
    return NextResponse.json({ success: true })
  } catch (error) {
    return NextResponse.json(
      { success: false, error: 'Gagal hapus stream' },
      { status: 500 }
    )
  }
}
