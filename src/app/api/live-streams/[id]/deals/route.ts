import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import {
  createLiveDeal,
  deactivateStreamDeals,
  verifyDealToken,
  getActiveDealForStream,
  getActiveDealsForStream,
} from '@/lib/live-deals'

/**
 * GET /api/live-streams/[id]/deals?token=deal_xxx
 * Memverifikasi validitas token diskon live atau mendapatkan deal aktif saat ini
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: streamId } = await params
  const { searchParams } = new URL(req.url)
  const token = searchParams.get('token')

  const sanitizePublicDeal = (d: any) =>
    d
      ? {
          dealToken: d.dealToken,
          streamId: d.streamId,
          productId: d.productId,
          variantId: d.variantId,
          variantName: d.variantName,
          originalPrice: d.originalPrice,
          discountPrice: d.discountPrice,
          dealType: d.dealType,
          isActive: d.isActive,
          isUsed: d.isUsed,
        }
      : null

  if (token) {
    const result = verifyDealToken(token)
    return NextResponse.json({
      success: true,
      valid: result.valid,
      reason: result.reason,
      deal: sanitizePublicDeal(result.deal),
    })
  }

  // Jika tanpa token, ambil deal yang sedang aktif di stream ini
  const activeDeal = sanitizePublicDeal(getActiveDealForStream(streamId))
  const activeDeals = getActiveDealsForStream(streamId).map(sanitizePublicDeal)
  return NextResponse.json({
    success: true,
    activeDeal,
    activeDeals,
  })
}

/**
 * POST /api/live-streams/[id]/deals
 * Host studio membuat diskon spesial live untuk produk yang disematkan
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: streamId } = await params

  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const userRole = (session.user as any)?.role
    const isSuperAdmin = userRole === 'SUPER_ADMIN' || userRole === 'ADMIN'
    const isStoreAdmin = userRole === 'STORE_ADMIN'

    if (!isSuperAdmin && !isStoreAdmin) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Forbidden: Hanya Admin Toko atau Superadmin yang dapat membuat diskon live',
        },
        { status: 403 }
      )
    }

    const body = await req.json()
    const {
      productId,
      variantId,
      variantName,
      productTitle,
      productImage,
      productSlug,
      originalPrice,
      discountPrice,
      dealType,
      badgeLabel,
    } = body

    if (
      !productId ||
      typeof discountPrice !== 'number' ||
      !Number.isFinite(discountPrice)
    ) {
      return NextResponse.json(
        { success: false, error: 'Data diskon produk live tidak lengkap' },
        { status: 400 }
      )
    }

    // Verifikasi bahwa produk live benar-benar milik toko cabang sesi siaran ini
    const stream = await prisma.liveStream.findUnique({
      where: { id: streamId },
      select: { id: true, storeId: true },
    })

    if (!stream) {
      return NextResponse.json(
        { success: false, error: 'Sesi siaran live tidak ditemukan' },
        { status: 404 }
      )
    }

    // STORE_ADMIN hanya boleh membuat deal pada siaran milik tokonya sendiri
    if (isStoreAdmin) {
      let actorStoreId = (session.user as any)?.storeId || null
      if (!actorStoreId) {
        const dbUser = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { storeId: true },
        })
        actorStoreId = dbUser?.storeId || null
      }
      if (!actorStoreId || !stream.storeId || stream.storeId !== actorStoreId) {
        return NextResponse.json(
          {
            success: false,
            error:
              'Forbidden: Anda tidak berwenang mengelola siaran toko lain.',
          },
          { status: 403 }
        )
      }
    }

    const product = await prisma.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        storeId: true,
        price: true,
        variants: { select: { id: true, price: true, name: true } },
      },
    })

    if (!product) {
      return NextResponse.json(
        { success: false, error: 'Produk tidak ditemukan' },
        { status: 404 }
      )
    }

    if (
      !isSuperAdmin &&
      stream.storeId &&
      product.storeId &&
      product.storeId !== stream.storeId
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Produk ini bukan milik toko Anda. Anda hanya dapat memberikan diskon live untuk produk toko Anda sendiri.',
        },
        { status: 403 }
      )
    }

    // Gunakan harga resmi dari database sebagai originalPrice (cegah manipulasi client)
    const matchedVariant = variantId
      ? product.variants?.find((v) => v.id === variantId)
      : null
    const authoritativeOriginalPrice =
      matchedVariant?.price ?? product.price ?? originalPrice

    if (
      typeof authoritativeOriginalPrice !== 'number' ||
      discountPrice <= 0 ||
      discountPrice >= authoritativeOriginalPrice
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Harga diskon live harus lebih kecil dari harga normal dan lebih besar dari 0',
        },
        { status: 400 }
      )
    }

    const newDeal = createLiveDeal({
      streamId,
      productId,
      variantId: variantId || null,
      variantName: matchedVariant?.name || variantName || null,
      productTitle,
      productImage,
      productSlug,
      originalPrice: authoritativeOriginalPrice,
      discountPrice: Math.round(discountPrice),
      dealType: dealType || 'PINNED_DEAL',
      badgeLabel,
    })

    return NextResponse.json({
      success: true,
      data: newDeal,
    })
  } catch (error) {
    console.error('[LiveDeal API] Error creating live deal:', error)
    return NextResponse.json(
      { success: false, error: 'Gagal membuat diskon khusus live' },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/live-streams/[id]/deals
 * Host melepas sematan barang (unpin) sehingga diskon sematan dinonaktifkan
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized' },
      { status: 401 }
    )
  }

  const userRole = (session.user as any)?.role
  const isSuperAdmin = userRole === 'SUPER_ADMIN' || userRole === 'ADMIN'
  const isStoreAdmin = userRole === 'STORE_ADMIN'
  if (!isSuperAdmin && !isStoreAdmin) {
    return NextResponse.json(
      { success: false, error: 'Forbidden' },
      { status: 403 }
    )
  }

  const { id: streamId } = await params

  if (isStoreAdmin) {
    const stream = await prisma.liveStream.findUnique({
      where: { id: streamId },
      select: { storeId: true },
    })
    let actorStoreId = (session.user as any)?.storeId || null
    if (!actorStoreId) {
      const dbUser = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { storeId: true },
      })
      actorStoreId = dbUser?.storeId || null
    }
    if (!stream || !actorStoreId || stream.storeId !== actorStoreId) {
      return NextResponse.json(
        { success: false, error: 'Forbidden' },
        { status: 403 }
      )
    }
  }

  const { searchParams } = new URL(req.url)
  const productId = searchParams.get('productId') || undefined
  const dealType = (searchParams.get('dealType') as any) || 'PINNED_DEAL'

  deactivateStreamDeals(streamId, productId, dealType)

  return NextResponse.json({
    success: true,
    message: 'Diskon sematan live telah dinonaktifkan.',
  })
}
