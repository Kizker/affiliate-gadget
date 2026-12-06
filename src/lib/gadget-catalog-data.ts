import prisma from '@/lib/db'
import { getEtalases, getPublicGadgetsCacheVersion } from '@/lib/etalase-db'
import { LIVE_STREAM_DISCONNECT_TIMEOUT_MS } from '@/lib/live-stream-auto-end'
import type { HeroSlideData } from '@/components/ads/mobile-top-hero-banner'
import type { InFeedAdData } from '@/components/ads/in-feed-store-ad-card'
import type { LiveBannerData } from '@/components/live/live-banner-card'

export interface SlimCatalogItem {
  id: string
  slug?: string
  name: string
  brand: string
  category?: string
  description?: string
  price: number
  originalPrice?: number | null
  stock: number
  rating: number
  totalReview: number
  soldCount: number
  createdAt?: string | Date
  isEtalase?: boolean
  productCount?: number
  images: string[]
  store?: {
    id: string
    name: string
    slug?: string
    city?: string
    companyName?: string
  } | null
  variants?: Array<{ stock: number }>
}

export interface GadgetCatalogInitialData {
  initialGadgets: SlimCatalogItem[]
  totalCatalogCount: number
  hasMoreFromServer: boolean
  initialHeroSlides: HeroSlideData[]
  initialPromotedAds: InFeedAdData[]
  initialLiveStreams: LiveBannerData[]
}

/**
 * Merampingkan objek etalase/produk agar payload SSR & API /api/gadgets?slim=true
 * turun >90% (~100 KB -> <10 KB) tanpa menghilangkan field penting untuk kartu,
 * pencarian, atau pengurutan.
 */
export function slimCatalogItem(item: any): SlimCatalogItem {
  const firstImage =
    Array.isArray(item.images) && item.images.length > 0
      ? item.images[0]
      : item.image || ''

  const shortDesc =
    typeof item.description === 'string' && item.description.length > 0
      ? item.description.slice(0, 140)
      : ''

  return {
    id: item.id,
    slug: item.slug || undefined,
    name: item.name,
    brand: item.brand || '',
    category: item.category || 'Smartphone',
    description: shortDesc,
    price: Number(item.price) || 0,
    originalPrice:
      item.originalPrice !== undefined && item.originalPrice !== null
        ? Number(item.originalPrice)
        : null,
    stock: Number(item.stock) || 0,
    rating: Number(item.rating) || 5.0,
    totalReview: Number(item.totalReview) || 0,
    soldCount: Number(item.soldCount) || 0,
    createdAt: item.createdAt
      ? typeof item.createdAt === 'string'
        ? item.createdAt
        : new Date(item.createdAt).toISOString()
      : undefined,
    isEtalase: Boolean(item.isEtalase),
    productCount: Number(item.productCount) || 1,
    images: firstImage ? [firstImage] : [],
    store: item.store
      ? {
          id: item.store.id,
          name: item.store.name,
          slug: item.store.slug,
          city: item.store.city,
          companyName: item.store.companyName,
        }
      : null,
    variants: Array.isArray(item.variants)
      ? item.variants.map((v: any) => ({ stock: Number(v?.stock) || 0 }))
      : undefined,
  }
}

interface CatalogCacheEntry {
  allSlimGadgets: SlimCatalogItem[]
  heroSlides: HeroSlideData[]
  promotedAds: InFeedAdData[]
  liveStreams: LiveBannerData[]
  timestamp: number
  version: number
}

let catalogCache: CatalogCacheEntry | null = null
let catalogInflight: Promise<CatalogCacheEntry> | null = null
const CATALOG_CACHE_TTL_MS = 60 * 1000 // fresh window
const CATALOG_STALE_MAX_MS = 30 * 60 * 1000 // serve stale while revalidating

function mapHeroAdToSlide(ad: any, index: number): HeroSlideData {
  const fallbackPoster =
    ad.store?.banner || '/images/banners/samsung-campaign-banner.jpg'

  const isVideo = Boolean(
    ad.videoUrl ||
    (ad.bannerUrl &&
      (ad.bannerUrl.toLowerCase().endsWith('.mp4') ||
        ad.bannerUrl.toLowerCase().endsWith('.webm') ||
        ad.bannerUrl.toLowerCase().endsWith('.ogg') ||
        ad.bannerUrl.toLowerCase().includes('.mp4?') ||
        ad.bannerUrl.toLowerCase().includes('/video/') ||
        ad.bannerUrl.toLowerCase().includes('video/upload')))
  )

  const videoUrl = isVideo ? ad.bannerUrl : null
  const companionPoster = videoUrl
    ? videoUrl.replace(/\.(mp4|webm)$/i, '-poster.webp')
    : null
  const finalImage =
    !isVideo && ad.bannerUrl && ad.bannerUrl.trim() !== ''
      ? ad.bannerUrl
      : companionPoster || fallbackPoster

  return {
    id: ad.id || `hero-ad-${index}`,
    adId: ad.id,
    image: finalImage,
    videoUrl,
    isVideo,
    badgeText: ad.store?.city ? `Cabang ${ad.store.city}` : '',
    title: ad.title || 'Promo Gadget Pilihan',
    subtitle: ad.subtitle || ad.store?.name || 'Garansi Toko 30 Hari',
    storeSlug: ad.store?.slug,
    targetUrl:
      ad.targetUrl || (ad.store?.slug ? `/toko/${ad.store.slug}` : '/gadget'),
    storeName: ad.store?.name || ad.store?.companyName || 'Affiliate Gadget',
  }
}

function refreshCatalogCache(): Promise<CatalogCacheEntry> {
  if (!catalogInflight) {
    catalogInflight = buildCatalogCache().finally(() => {
      catalogInflight = null
    })
  }
  return catalogInflight
}

async function loadCatalogCache(): Promise<CatalogCacheEntry> {
  const currentVersion = getPublicGadgetsCacheVersion()

  if (catalogCache && catalogCache.version === currentVersion) {
    const age = Date.now() - catalogCache.timestamp
    if (age < CATALOG_CACHE_TTL_MS) return catalogCache
    if (age < CATALOG_STALE_MAX_MS) {
      // Stale-while-revalidate: jawab instan dari cache, segarkan di background
      refreshCatalogCache().catch(() => {})
      return catalogCache
    }
  }

  return refreshCatalogCache()
}

async function buildCatalogCache(): Promise<CatalogCacheEntry> {
  const currentVersion = getPublicGadgetsCacheVersion()
  const now = new Date()
  const cutoffTime = new Date(Date.now() - LIVE_STREAM_DISCONNECT_TIMEOUT_MS)

  const [etalases, rawHeroAds, rawPromotedAds, rawLiveStreams] =
    await Promise.all([
      getEtalases({ onlyActive: true }).catch(() => []),
      prisma.internalAd
        .findMany({
          where: {
            placement: 'HOMEPAGE_HERO',
            isActive: true,
            status: 'APPROVED',
            OR: [{ endDate: null }, { endDate: { gt: now } }],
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
          take: 1,
        })
        .catch(() => []),
      prisma.internalAd
        .findMany({
          where: {
            placement: 'PROMOTED_LIST',
            isActive: true,
            status: 'APPROVED',
            OR: [{ endDate: null }, { endDate: { gt: now } }],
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
          take: 20,
        })
        .catch(() => []),
      prisma.liveStream
        .findMany({
          where: {
            status: 'LIVE',
            OR: [
              { lastPingAt: { gte: cutoffTime } },
              {
                lastPingAt: null,
                startedAt: { gte: cutoffTime },
              },
            ],
          },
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
          orderBy: [{ startedAt: 'desc' }],
          take: 3,
        })
        .catch(() => []),
    ])

  // Fallback for PROMOTED_LIST if no active ads match endDate
  let effectivePromoted = rawPromotedAds
  if (effectivePromoted.length === 0) {
    effectivePromoted = await prisma.internalAd
      .findMany({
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
        take: 20,
      })
      .catch(() => [])
  }

  // Resolve related products for promoted ads
  const productIds = Array.from(
    new Set(
      effectivePromoted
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
      prisma.product
        .findMany({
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
        })
        .catch(() => []),
      prisma.orderItem
        .groupBy({
          by: ['productId'],
          where: {
            productId: { in: productIds },
            order: { status: { not: 'CANCELLED' } },
          },
          _sum: { quantity: true },
        })
        .catch(() => []),
    ])

    const salesMap = new Map<string, number>()
    salesGroup.forEach((s) => {
      if (s.productId) {
        salesMap.set(s.productId, s._sum.quantity || 0)
      }
    })

    prods.forEach((p) => {
      productsMap.set(p.id, {
        ...p,
        images: Array.isArray(p.images) ? p.images.slice(0, 1) : [],
        soldCount: salesMap.get(p.id) || 0,
      })
    })
  }

  const promotedAds: InFeedAdData[] = effectivePromoted.map((a: any) => {
    const resolvedProductId =
      a.productId ||
      (a.targetUrl?.startsWith('/gadget/') && a.targetUrl !== '/gadget'
        ? a.targetUrl.replace('/gadget/', '').split('?')[0]
        : null)
    const relatedProduct = resolvedProductId
      ? productsMap.get(resolvedProductId) || null
      : null

    const fallbackPoster =
      relatedProduct?.images?.[0] ||
      a.store?.banner ||
      '/images/banners/samsung-mobile-hero.jpg'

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
      id: a.id,
      title: a.title,
      subtitle: a.subtitle,
      bannerUrl: a.bannerUrl,
      imageUrl: finalImageUrl,
      videoUrl: isVideo ? a.bannerUrl : null,
      targetUrl: a.targetUrl,
      productId: a.productId,
      store: a.store,
      product: relatedProduct,
    } as InFeedAdData
  })

  const entry: CatalogCacheEntry = {
    allSlimGadgets: etalases.map(slimCatalogItem),
    heroSlides: rawHeroAds.map(mapHeroAdToSlide),
    promotedAds: JSON.parse(JSON.stringify(promotedAds)),
    liveStreams: JSON.parse(JSON.stringify(rawLiveStreams)),
    timestamp: Date.now(),
    version: currentVersion,
  }

  catalogCache = entry
  return entry
}

export async function getGadgetCatalogInitialData(
  initialLimit = 16
): Promise<GadgetCatalogInitialData> {
  try {
    const cached = await loadCatalogCache()
    return {
      initialGadgets: cached.allSlimGadgets.slice(0, initialLimit),
      totalCatalogCount: cached.allSlimGadgets.length,
      hasMoreFromServer: cached.allSlimGadgets.length > initialLimit,
      initialHeroSlides: cached.heroSlides,
      initialPromotedAds: cached.promotedAds,
      initialLiveStreams: cached.liveStreams,
    }
  } catch (error) {
    console.error('Error loading gadget catalog SSR data:', error)
    return {
      initialGadgets: [],
      totalCatalogCount: 0,
      hasMoreFromServer: false,
      initialHeroSlides: [],
      initialPromotedAds: [],
      initialLiveStreams: [],
    }
  }
}
