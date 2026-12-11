import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import { getUserLikedReviewsMap } from '@/lib/review-likes-store'
import {
  getEtalaseSlugIndex,
  getEtalaseNamesByProductIds,
} from '@/lib/etalase-db'

export const dynamic = 'force-dynamic'
export const revalidate = 0

const ELIGIBLE_CHECKOUT_STATUSES = [
  'PENDING_PAYMENT',
  'PAID',
  'IN_PROGRESS',
  'SHIPPED',
  'COMPLETED',
]

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await params
    const { searchParams } = new URL(req.url)
    const scope = searchParams.get('scope') || 'ETALASE' // "ETALASE" | "PRODUCT" | "STORE"
    const etalaseIdParam = searchParams.get('etalaseId') || ''
    const storeIdParam = searchParams.get('storeId') || ''
    const ratingFilter = searchParams.get('rating')
      ? parseInt(searchParams.get('rating')!)
      : null
    const hasMediaFilter = searchParams.get('hasMedia') === 'true'
    const sort = searchParams.get('sort') || 'newest'
    const page = Math.max(1, parseInt(searchParams.get('page') || '1'))
    const limit = Math.min(
      50,
      Math.max(1, parseInt(searchParams.get('limit') || '20'))
    )

    // Deteksi apakah rawId atau etalaseIdParam adalah Etalase (mendukung ID maupun SEO slug)
    const slugIndex = await getEtalaseSlugIndex()
    const normalizedRaw = decodeURIComponent(String(rawId || '')).trim()
    const resolvedFromSlug =
      slugIndex.slugToId.get(normalizedRaw) ||
      slugIndex.slugToId.get(normalizedRaw.toLowerCase()) ||
      null
    const targetEtalaseId = etalaseIdParam || resolvedFromSlug || rawId
    let etalaseProducts: string[] = []
    let resolvedStoreId = storeIdParam

    if (
      targetEtalaseId &&
      typeof (prisma as any).$queryRawUnsafe === 'function'
    ) {
      try {
        const etaRows: any[] = await prisma.$queryRawUnsafe(
          `SELECT "id", "storeId" FROM "etalases" WHERE "id" = $1 LIMIT 1`,
          targetEtalaseId
        )
        if (etaRows && etaRows.length > 0) {
          if (!resolvedStoreId) resolvedStoreId = etaRows[0].storeId
          const itemRows: any[] = await prisma.$queryRawUnsafe(
            `SELECT "productId" FROM "etalase_products" WHERE "etalaseId" = $1`,
            targetEtalaseId
          )
          etalaseProducts = itemRows.map((r) => r.productId).filter(Boolean)
        }
      } catch (err) {
        console.warn('Etalase review query warning:', err)
      }
    }

    // Lookup single product as fallback/default
    let product = await prisma.product.findUnique({
      where: { id: rawId },
      select: { id: true, name: true, storeId: true },
    })

    if (!product && etalaseProducts.length > 0) {
      product = await prisma.product.findUnique({
        where: { id: etalaseProducts[0] },
        select: { id: true, name: true, storeId: true },
      })
    }

    if (!resolvedStoreId && product?.storeId) {
      resolvedStoreId = product.storeId
    }

    const productId = product?.id || rawId

    // Tentukan Base Where berdasarkan Scope Ulasan yang dipilih pengguna
    let baseWhere: any = {}
    if (scope === 'STORE' && resolvedStoreId) {
      baseWhere = {
        OR: [
          { storeId: resolvedStoreId },
          { product: { storeId: resolvedStoreId } },
          { order: { storeId: resolvedStoreId } },
        ],
      }
    } else if (scope === 'ETALASE' && etalaseProducts.length > 0) {
      // Default: Seluruh ulasan produk di dalam Etalase tersebut!
      baseWhere = {
        productId: { in: etalaseProducts },
      }
    } else {
      // Scope: PRODUCT satuan
      baseWhere = {
        productId: productId,
      }
    }

    // Star filter
    const filterWhere: any = { ...baseWhere }
    if (ratingFilter && ratingFilter >= 1 && ratingFilter <= 5) {
      filterWhere.rating = ratingFilter
    }

    // Has media filter
    if (hasMediaFilter) {
      filterWhere.OR = [
        { images: { isEmpty: false } },
        { videos: { isEmpty: false } },
      ]
    }

    // Order By
    let orderBy: any = { createdAt: 'desc' }
    if (sort === 'highest') {
      orderBy = [{ rating: 'desc' }, { createdAt: 'desc' }]
    } else if (sort === 'lowest') {
      orderBy = [{ rating: 'asc' }, { createdAt: 'desc' }]
    } else if (sort === 'helpful') {
      orderBy = [{ helpfulCount: 'desc' }, { createdAt: 'desc' }]
    }

    const skip = (page - 1) * limit

    // Fetch filtered reviews and all base reviews for aggregate statistics
    const [reviews, totalFiltered, allProductReviews] = await Promise.all([
      prisma.review.findMany({
        where: filterWhere,
        include: {
          user: {
            select: {
              id: true,
              name: true,
              image: true,
            },
          },
          order: {
            select: {
              courierCode: true,
              courierService: true,
              status: true,
              completedAt: true,
            },
          },
          store: {
            select: {
              id: true,
              name: true,
              companyName: true,
            },
          },
          product: {
            select: {
              id: true,
              name: true,
              brand: true,
            },
          },
        },
        orderBy,
        skip,
        take: limit,
      }),
      prisma.review.count({
        where: filterWhere,
      }),
      prisma.review.findMany({
        where: baseWhere,
        select: {
          id: true,
          rating: true,
          images: true,
          videos: true,
          createdAt: true,
          user: {
            select: {
              name: true,
            },
          },
        },
      }),
    ])

    // Calculate detailed rating statistics
    const totalReviews = allProductReviews.length
    const starCounts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }
    let sumRating = 0
    let mediaCount = 0

    // Extract all media items for the media gallery strip preview
    const mediaGallery: Array<{
      url: string
      type: 'image' | 'video'
      reviewId: string
      authorName: string
      rating: number
      date: string
    }> = []

    allProductReviews.forEach((r) => {
      sumRating += r.rating
      if (r.rating >= 1 && r.rating <= 5) {
        starCounts[r.rating as keyof typeof starCounts]++
      }

      const hasImages = Array.isArray(r.images) && r.images.length > 0
      const hasVideos = Array.isArray(r.videos) && r.videos.length > 0

      if (hasImages || hasVideos) {
        mediaCount++
      }

      if (hasImages) {
        r.images.forEach((imgUrl) => {
          if (imgUrl) {
            mediaGallery.push({
              url: imgUrl,
              type: 'image',
              reviewId: r.id,
              authorName: r.user?.name || 'Pembeli',
              rating: r.rating,
              date: r.createdAt.toISOString(),
            })
          }
        })
      }

      if (hasVideos) {
        r.videos.forEach((vidUrl) => {
          if (vidUrl) {
            mediaGallery.push({
              url: vidUrl,
              type: 'video',
              reviewId: r.id,
              authorName: r.user?.name || 'Pembeli',
              rating: r.rating,
              date: r.createdAt.toISOString(),
            })
          }
        })
      }
    })

    const averageRating =
      totalReviews > 0 ? Number((sumRating / totalReviews).toFixed(1)) : 0
    const satisfiedReviews = starCounts[5] + starCounts[4]
    const satisfactionRate =
      totalReviews > 0 ? Math.round((satisfiedReviews / totalReviews) * 100) : 0

    // Check customer eligibility (Delivered order verification)
    const userEligibility = {
      isLoggedIn: false,
      canReview: false,
      isDelivered: false,
      eligibleOrderId: null as string | null,
      eligibleVariantName: null as string | null,
      existingReview: null as any,
    }

    const session = await auth()
    if (session?.user?.id) {
      userEligibility.isLoggedIn = true

      // Check existing review by current user for this product
      const existingUserReview = await prisma.review.findFirst({
        where: {
          userId: session.user.id,
          productId: productId,
          type: 'PRODUCT',
        },
        include: {
          user: { select: { id: true, name: true, image: true } },
        },
      })

      // Check for completed checkout order by this user containing this product
      const checkedOutOrder = await prisma.order.findFirst({
        where: {
          userId: session.user.id,
          status: { in: ELIGIBLE_CHECKOUT_STATUSES as any },
          items: {
            some: {
              productId: productId,
            },
          },
        },
        include: {
          items: {
            where: { productId: productId },
            take: 1,
          },
        },
        orderBy: { createdAt: 'desc' },
      })

      // Customer can ONLY review if they have completed checkout for this product
      if (checkedOutOrder) {
        userEligibility.canReview = true
        userEligibility.isDelivered = checkedOutOrder.status === 'COMPLETED'
        userEligibility.eligibleOrderId = checkedOutOrder.id
        userEligibility.eligibleVariantName =
          existingUserReview?.variantName ||
          checkedOutOrder.items[0]?.variantName ||
          null
        userEligibility.existingReview = existingUserReview
      } else {
        userEligibility.canReview = false
        userEligibility.isDelivered = false
        userEligibility.eligibleOrderId = null
        userEligibility.eligibleVariantName = null
        userEligibility.existingReview = null
      }
    }

    const userLikesMap = session?.user?.id
      ? getUserLikedReviewsMap(
          session.user.id,
          reviews.map((r) => r.id)
        )
      : {}

    const reviewProductIds = reviews
      .map((r) => r.productId || r.product?.id)
      .filter((id): id is string => Boolean(id))
    const etalaseMap = await getEtalaseNamesByProductIds(
      reviewProductIds,
      resolvedStoreId || null
    )

    const reviewsWithLike = reviews.map((r) => {
      const pid = r.productId || r.product?.id || ''
      return {
        ...r,
        etalaseName: pid ? etalaseMap.get(pid) || null : null,
        isLiked: Boolean(userLikesMap[r.id]),
      }
    })

    return NextResponse.json({
      success: true,
      data: {
        reviews: reviewsWithLike,
        pagination: {
          page,
          limit,
          total: totalFiltered,
          totalPages: Math.ceil(totalFiltered / limit),
        },
        scope,
        statistics: {
          averageRating,
          totalReviews,
          satisfactionRate,
          starCounts,
          mediaCount,
          mediaGallery: mediaGallery.slice(0, 16), // Top 16 media previews
        },
        userEligibility,
      },
    })
  } catch (error) {
    console.error('Error fetching product reviews:', error)
    return NextResponse.json(
      { success: false, error: 'Gagal memuat ulasan produk' },
      { status: 500 }
    )
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: 'Silakan masuk untuk memberikan ulasan' },
        { status: 401 }
      )
    }

    const { id: productId } = await params
    const body = await req.json()
    const {
      rating,
      comment,
      images = [],
      videos = [],
      variantName,
      orderId,
    } = body

    // Validation
    if (!rating || rating < 1 || rating > 5) {
      return NextResponse.json(
        {
          success: false,
          error: 'Rating harus bernilai antara 1 sampai 5 bintang',
        },
        { status: 400 }
      )
    }

    // Verify product exists
    const product = await prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, storeId: true },
    })

    if (!product) {
      return NextResponse.json(
        { success: false, error: 'Produk gadget tidak ditemukan' },
        { status: 404 }
      )
    }

    // Strictly check if user has checked out the product
    let checkedOutOrder = null
    if (orderId) {
      checkedOutOrder = await prisma.order.findFirst({
        where: {
          id: orderId,
          userId: session.user.id,
          status: { in: ELIGIBLE_CHECKOUT_STATUSES as any },
          items: {
            some: { productId: productId },
          },
        },
        include: {
          items: {
            where: { productId: productId },
            take: 1,
          },
        },
      })
    }

    if (!checkedOutOrder) {
      checkedOutOrder = await prisma.order.findFirst({
        where: {
          userId: session.user.id,
          status: { in: ELIGIBLE_CHECKOUT_STATUSES as any },
          items: {
            some: { productId: productId },
          },
        },
        include: {
          items: {
            where: { productId: productId },
            take: 1,
          },
        },
        orderBy: { createdAt: 'desc' },
      })
    }

    // Check existing review
    const existingReview = await prisma.review.findFirst({
      where: {
        userId: session.user.id,
        productId: productId,
        type: 'PRODUCT',
      },
    })

    // If user has not completed checkout for this product, forbid review creation immediately
    if (!checkedOutOrder) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Ulasan hanya dapat diberikan oleh customer yang telah selesai checkout produk ini.',
        },
        { status: 403 }
      )
    }

    const resolvedOrderId = checkedOutOrder.id
    const resolvedVariant =
      variantName ||
      checkedOutOrder.items[0]?.variantName ||
      existingReview?.variantName ||
      null

    // Clean image and video arrays (Security: allow only /uploads/ or https://, capped)
    const isSafeMediaUrl = (u: unknown): u is string =>
      typeof u === 'string' &&
      (u.trim().startsWith('/uploads/') || u.trim().startsWith('https://'))
    const sanitizedImages = Array.isArray(images)
      ? images
          .filter(isSafeMediaUrl)
          .map((u) => u.trim())
          .slice(0, 10)
      : []
    const sanitizedVideos = Array.isArray(videos)
      ? videos
          .filter(isSafeMediaUrl)
          .map((u) => u.trim())
          .slice(0, 3)
      : []

    let review
    if (existingReview) {
      // Update existing review
      review = await prisma.review.update({
        where: { id: existingReview.id },
        data: {
          rating: Number(rating),
          comment: comment?.trim() || null,
          images: sanitizedImages,
          videos: sanitizedVideos,
          variantName: resolvedVariant || existingReview.variantName,
          orderId: resolvedOrderId || existingReview.orderId,
          storeId:
            checkedOutOrder?.storeId ||
            product.storeId ||
            existingReview.storeId,
        },
        include: {
          user: { select: { id: true, name: true, image: true } },
          store: { select: { id: true, name: true } },
        },
      })
    } else {
      // Create new product review tied to completed checkout order
      review = await prisma.review.create({
        data: {
          userId: session.user.id,
          productId: productId,
          storeId: checkedOutOrder?.storeId || product.storeId,
          orderId: resolvedOrderId,
          variantName: resolvedVariant,
          type: 'PRODUCT',
          rating: Number(rating),
          comment: comment?.trim() || null,
          images: sanitizedImages,
          videos: sanitizedVideos,
        },
        include: {
          user: { select: { id: true, name: true, image: true } },
          store: { select: { id: true, name: true } },
        },
      })
    }

    // Recalculate product rating & totalReview
    const allReviews = await prisma.review.findMany({
      where: { productId, type: 'PRODUCT' },
      select: { rating: true },
    })

    const totalReview = allReviews.length
    const averageRating =
      totalReview > 0
        ? allReviews.reduce((sum, r) => sum + r.rating, 0) / totalReview
        : 5.0

    await prisma.product.update({
      where: { id: productId },
      data: {
        rating: Number(averageRating.toFixed(1)),
        totalReview,
      },
    })

    // Recalculate store rating & totalReview if storeId exists
    const targetStoreId =
      checkedOutOrder?.storeId || product.storeId || review.storeId
    if (targetStoreId) {
      const allStoreReviews = await prisma.review.findMany({
        where: { storeId: targetStoreId, type: 'PRODUCT' },
        select: { rating: true },
      })
      const storeTotalReview = allStoreReviews.length
      const storeAverageRating =
        storeTotalReview > 0
          ? allStoreReviews.reduce((sum, r) => sum + r.rating, 0) /
            storeTotalReview
          : 5.0
      await prisma.store.update({
        where: { id: targetStoreId },
        data: {
          rating: Number(storeAverageRating.toFixed(1)),
          totalReview: storeTotalReview,
        },
      })
    }

    return NextResponse.json({
      success: true,
      message: existingReview
        ? 'Ulasan produk berhasil diperbarui!'
        : 'Ulasan dan lampiran media berhasil dikirim!',
      data: review,
    })
  } catch (error) {
    console.error('Error submitting product review:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Terjadi kesalahan sistem saat menyimpan ulasan',
      },
      { status: 500 }
    )
  }
}
