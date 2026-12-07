import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/db'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'

const adsCache = new Map<string, { data: any; timestamp: number }>()
const ADS_CACHE_TTL = 30 * 1000 // 30s
const MAX_ADS_CACHE_ENTRIES = 50
const ALLOWED_PLACEMENTS = new Set([
  'HOMEPAGE_HERO',
  'PROMOTED_LIST',
  'SIDEBAR_BANNER',
  'FOOTER_BANNER',
])

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const rawPlacement = searchParams.get('placement')
    const placement =
      rawPlacement && ALLOWED_PLACEMENTS.has(rawPlacement) ? rawPlacement : null
    const limit = Math.min(
      50,
      Math.max(1, parseInt(searchParams.get('limit') || '10', 10) || 10)
    )

    const cacheKey = `${placement || 'ALL'}_${limit}`
    if (adsCache.size > MAX_ADS_CACHE_ENTRIES) {
      adsCache.clear()
    }
    const cached = adsCache.get(cacheKey)
    if (cached && Date.now() - cached.timestamp < ADS_CACHE_TTL) {
      return NextResponse.json(
        { success: true, data: cached.data },
        {
          headers: {
            'Cache-Control':
              'public, max-age=30, s-maxage=60, stale-while-revalidate=300',
          },
        }
      )
    }

    const now = new Date()
    const whereClause: any = {
      isActive: true,
      status: 'APPROVED',
      OR: [{ endDate: null }, { endDate: { gt: now } }],
    }

    if (placement) {
      whereClause.placement = placement
    }

    // Level 1: Eksklusif, hanya 1 iklan yang boleh tayang pada satu waktu
    const effectiveLimit = placement === 'HOMEPAGE_HERO' ? 1 : limit

    let ads = await prisma.internalAd.findMany({
      where: whereClause,
      include: {
        store: {
          select: {
            id: true,
            name: true,
            slug: true,
            logo: true,
            city: true,
            companyName: true,
            banner: true,
          },
        },
      },
      orderBy: [
        { priority: 'desc' },
        { startDate: 'desc' },
        { createdAt: 'desc' },
      ],
      take: effectiveLimit,
    })

    // Fallback: Jika penempatan PROMOTED_LIST / grid belum memiliki iklan aktif karena endDate lewat,
    // ambil iklan berstatus APPROVED yang ada agar etalase grid tidak kosong.
    if (ads.length === 0 && placement === 'PROMOTED_LIST') {
      ads = await prisma.internalAd.findMany({
        where: {
          placement: 'PROMOTED_LIST',
          status: 'APPROVED',
        },
        include: {
          store: {
            select: {
              id: true,
              name: true,
              slug: true,
              logo: true,
              city: true,
              companyName: true,
              banner: true,
            },
          },
        },
        orderBy: [
          { priority: 'desc' },
          { startDate: 'desc' },
          { createdAt: 'desc' },
        ],
        take: effectiveLimit,
      })
    }

    // Pre-fetch related product details for product-targeted ads
    const productIds = Array.from(
      new Set(
        ads
          .map((a) => {
            if (a.productId) return a.productId
            if (
              a.targetUrl?.startsWith('/gadget/') &&
              a.targetUrl !== '/gadget'
            ) {
              return a.targetUrl.replace('/gadget/', '').split('?')[0]
            }
            return null
          })
          .filter((id): id is string => Boolean(id))
      )
    )

    const productsMap = new Map<string, any>()
    if (productIds.length > 0) {
      const [prods, salesGroup] = await Promise.all([
        prisma.product.findMany({
          where: { id: { in: productIds } },
          select: {
            id: true,
            name: true,
            price: true,
            originalPrice: true,
            brand: true,
            images: true,
            stock: true,
            rating: true,
            totalReview: true,
          },
        }),
        prisma.orderItem.groupBy({
          by: ['productId'],
          where: {
            productId: { in: productIds },
            order: { status: { not: 'CANCELLED' } },
          },
          _sum: { quantity: true },
        }),
      ])

      const salesMap = new Map<string, number>()
      salesGroup.forEach((s) => {
        if (s.productId) {
          salesMap.set(s.productId, s._sum.quantity || 0)
        }
      })

      prods.forEach((p) =>
        productsMap.set(p.id, {
          ...p,
          soldCount: salesMap.get(p.id) || 0,
        })
      )
    }

    const formattedAds = ads.map((a) => {
      const resolvedProductId =
        a.productId ||
        (a.targetUrl?.startsWith('/gadget/') && a.targetUrl !== '/gadget'
          ? a.targetUrl.replace('/gadget/', '').split('?')[0]
          : null)

      const relatedProduct = resolvedProductId
        ? productsMap.get(resolvedProductId) || null
        : null

      // Aturan: Jika admin store menginput custom image, pakai apa yang diinput admin store.
      // Jika tidak ada / kosong, ambil dari poster toko (store.banner), foto produk, atau platform poster.
      const fallbackPoster =
        relatedProduct?.images?.[0] ||
        (a.placement === 'HOMEPAGE_HERO'
          ? a.store?.banner || '/images/banners/samsung-campaign-banner.jpg'
          : a.store?.banner || '/images/banners/samsung-mobile-hero.jpg')

      const isVideo =
        Boolean(a.bannerUrl) &&
        (a.bannerUrl.toLowerCase().endsWith('.mp4') ||
          a.bannerUrl.toLowerCase().endsWith('.webm') ||
          a.bannerUrl.toLowerCase().endsWith('.ogg') ||
          a.bannerUrl.toLowerCase().includes('.mp4?') ||
          a.bannerUrl.toLowerCase().includes('/video/') ||
          a.bannerUrl.toLowerCase().includes('video/upload'))

      const finalImageUrl = isVideo
        ? fallbackPoster
        : a.bannerUrl && a.bannerUrl.trim() !== ''
          ? a.bannerUrl
          : fallbackPoster

      return {
        ...a,
        imageUrl: finalImageUrl,
        videoUrl: isVideo ? a.bannerUrl : null,
        product: relatedProduct,
      }
    })

    return NextResponse.json({
      success: true,
      data: formattedAds,
    })
  } catch (error: any) {
    console.error('Error fetching internal ads:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal memuat iklan', error: error.message },
      { status: 500 }
    )
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers)
    const limit = await checkRateLimit(`ads-track:${ip}`, 60, 60)
    if (!limit.success) {
      return NextResponse.json({ success: false }, { status: 429 })
    }
    const body = await req.json()
    const { adId, action } = body
    if (!adId || typeof adId !== 'string' || adId.length > 64) {
      return NextResponse.json(
        { success: false, message: 'adId diperlukan' },
        { status: 400 }
      )
    }

    if (action === 'click') {
      await prisma.internalAd.update({
        where: { id: adId },
        data: { clicks: { increment: 1 } },
      })
    } else if (action === 'impression') {
      await prisma.internalAd.update({
        where: { id: adId },
        data: { impressions: { increment: 1 } },
      })
    }

    return NextResponse.json({ success: true })
  } catch (error: any) {
    console.error('Error logging ad action:', error)
    return NextResponse.json(
      { success: false, message: 'Gagal mencatat interaksi iklan' },
      { status: 500 }
    )
  }
}
