import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ orderId: string }> }
) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { orderId } = await params
    const body = await request.json()
    const { rating, comment, images = [], videos = [] } = body
    const requestedProductId: string | null =
      typeof body.productId === 'string' && body.productId.trim()
        ? body.productId.trim()
        : null
    const requestedVariantName: string | null =
      typeof body.variantName === 'string' && body.variantName.trim()
        ? body.variantName.trim()
        : null

    // Validate rating
    if (!rating || rating < 1 || rating > 5) {
      return NextResponse.json(
        { error: 'Rating must be between 1 and 5' },
        { status: 400 }
      )
    }

    // Get order and verify
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        technician: true,
        items: {
          include: {
            product: true,
          },
        },
      },
    })

    if (!order || order.userId !== session.user.id) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    }

    // Verify order is completed
    if (order.status !== 'COMPLETED') {
      return NextResponse.json(
        { error: 'Can only review completed orders' },
        { status: 400 }
      )
    }

    const matchedProductItem =
      (requestedProductId
        ? order.items.find(
            (i) => i.type === 'PRODUCT' && i.productId === requestedProductId
          )
        : null) || order.items.find((i) => i.type === 'PRODUCT' && i.productId)
    const reviewType = matchedProductItem ? 'PRODUCT' : 'TECHNICIAN'
    const productId = matchedProductItem?.productId || null
    const variantName =
      requestedVariantName || matchedProductItem?.variantName || null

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

    // Check if review already exists (per product when productId is known)
    const existingReview = await prisma.review.findFirst({
      where: {
        userId: session.user.id,
        orderId: orderId,
        ...(productId ? { productId } : {}),
      },
    })

    let review
    if (existingReview) {
      // Update existing review
      review = await prisma.review.update({
        where: { id: existingReview.id },
        data: {
          rating: Number(rating),
          comment: comment?.trim() || null,
          images: Array.isArray(images)
            ? sanitizedImages
            : existingReview.images,
          videos: Array.isArray(videos)
            ? sanitizedVideos
            : existingReview.videos,
          productId: productId || existingReview.productId,
          storeId: order.storeId || existingReview.storeId,
          variantName: variantName || existingReview.variantName,
        },
      })
    } else {
      // Create new review
      review = await prisma.review.create({
        data: {
          userId: session.user.id,
          orderId: orderId,
          storeId: order.storeId,
          productId: productId,
          variantName: variantName,
          type: reviewType,
          rating: Number(rating),
          comment: comment?.trim() || null,
          images: sanitizedImages,
          videos: sanitizedVideos,
        },
      })
    }

    // If product review, recalculate rating & totalReview
    const targetProductId = productId || existingReview?.productId
    if (targetProductId) {
      const allProductReviews = await prisma.review.findMany({
        where: { productId: targetProductId, type: 'PRODUCT' },
        select: { rating: true },
      })
      const total = allProductReviews.length
      const avg =
        total > 0
          ? allProductReviews.reduce((acc, r) => acc + r.rating, 0) / total
          : 5.0

      await prisma.product.update({
        where: { id: targetProductId },
        data: {
          rating: Number(avg.toFixed(1)),
          totalReview: total,
        },
      })
    }

    // Recalculate store rating & totalReview if storeId exists
    const targetStoreId = order.storeId || existingReview?.storeId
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

    return NextResponse.json({ review, success: true })
  } catch (error) {
    console.error('Error creating review:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ orderId: string }> }
) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { orderId } = await params

    // Get review for this order by current user
    const review = await prisma.review.findFirst({
      where: {
        userId: session.user.id,
        orderId: orderId,
      },
    })

    return NextResponse.json({ review })
  } catch (error) {
    console.error('Error fetching review:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
