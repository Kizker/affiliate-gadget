import prisma from '@/lib/db'
import { DEFAULT_MITRAS } from '@/lib/mitra-seed-data'
import { buildMitraSlugIndex, slugifySeo, type SlugIndex } from '@/lib/seo-slug'

export interface MitraService {
  id: string
  name: string
  icon?: string | null
  price?: string | null
}

export interface MitraData {
  id: string
  slug: string
  businessName: string
  tagline: string | null
  description: string | null
  banner: string | null
  city: string
  province: string
  address: string
  phone: string
  whatsapp: string | null
  rating: number
  totalReview: number
  reviewCount: number
  features: string[]
  services: MitraService[]
  weekdayHours: string | null
  weekendHours: string | null
  latitude: number | null
  longitude: number | null
  googleMapsUrl: string
}

let cachedMitras: { data: MitraData[]; timestamp: number } | null = null
let cachedMitraSlugIndex: { index: SlugIndex; timestamp: number } | null = null
const CACHE_TTL_MS = 60 * 1000 // 60 seconds cache

export function invalidateMitraServiceDataCache() {
  cachedMitras = null
  cachedMitraSlugIndex = null
}

/**
 * Membangun peta slug SEO deterministik dan bebas bentrok untuk seluruh mitra servis.
 */
export async function getMitraSlugIndex(): Promise<SlugIndex> {
  const now = Date.now()
  if (
    cachedMitraSlugIndex &&
    now - cachedMitraSlugIndex.timestamp < CACHE_TTL_MS
  ) {
    return cachedMitraSlugIndex.index
  }

  try {
    const rows = await prisma.mitra.findMany({
      select: {
        id: true,
        businessName: true,
        city: true,
        createdAt: true,
      },
    })
    const index = buildMitraSlugIndex(rows)
    cachedMitraSlugIndex = { index, timestamp: now }
    return index
  } catch (error) {
    console.warn('[getMitraSlugIndex Warning]:', error)
    return { idToSlug: new Map(), slugToId: new Map() }
  }
}

/**
 * Resolusi parameter URL /rekomendasi/[id] baik berupa SEO slug maupun legacy ID.
 */
export async function resolveMitraIdAndSlug(
  idOrSlug: string
): Promise<{ id: string; slug: string } | null> {
  const normalized = decodeURIComponent(String(idOrSlug || '')).trim()
  if (!normalized) return null

  const slugIndex = await getMitraSlugIndex()
  const matchedId =
    slugIndex.slugToId.get(normalized) ||
    slugIndex.slugToId.get(normalized.toLowerCase())

  if (matchedId) {
    return {
      id: matchedId,
      slug: slugIndex.idToSlug.get(matchedId) || normalized,
    }
  }

  const matchedSlug = slugIndex.idToSlug.get(normalized)
  if (matchedSlug) {
    return { id: normalized, slug: matchedSlug }
  }

  return null
}

/**
 * Fetch approved mitras directly on the server for instant SSR hydration (/servis-lcd).
 * Eliminates client-side network waterfall delay and guarantees frame-1 markup discoverability.
 */
export async function getMitraServiceListData(): Promise<MitraData[]> {
  const now = Date.now()
  if (cachedMitras && now - cachedMitras.timestamp < CACHE_TTL_MS) {
    return cachedMitras.data
  }

  try {
    const mitras = await prisma.mitra.findMany({
      where: {
        isApproved: true,
        isActive: true,
      },
      include: {
        services: {
          select: {
            id: true,
            name: true,
            icon: true,
            price: true,
          },
          take: 5,
        },
        images: {
          where: { isBanner: true },
          take: 1,
        },
        _count: {
          select: {
            reviews: true,
          },
        },
      },
      orderBy: [{ rating: 'desc' }, { totalReview: 'desc' }],
    })

    if (mitras && mitras.length > 0) {
      const slugIndex = await getMitraSlugIndex()
      const result = mitras.map((mitra) => ({
        id: mitra.id,
        slug:
          slugIndex.idToSlug.get(mitra.id) ||
          slugifySeo(`${mitra.businessName} ${mitra.city}`) ||
          mitra.id,
        businessName: mitra.businessName,
        tagline: mitra.tagline,
        description: mitra.description,
        banner: mitra.banner || mitra.images[0]?.url || null,
        city: mitra.city,
        province: mitra.province,
        address: mitra.address,
        phone: mitra.phone,
        whatsapp: mitra.whatsapp,
        rating:
          (mitra._count?.reviews ?? mitra.totalReview ?? 0) > 0
            ? Number(mitra.rating || 0)
            : 0,
        totalReview: mitra.totalReview,
        reviewCount: mitra._count.reviews,
        features: mitra.features || [],
        services: mitra.services || [],
        weekdayHours: mitra.weekdayHours,
        weekendHours: mitra.weekendHours,
        latitude: mitra.latitude,
        longitude: mitra.longitude,
        googleMapsUrl:
          typeof (mitra as any).mapsUrl === 'string' &&
          ((mitra as any).mapsUrl.startsWith('https://') ||
            (mitra as any).mapsUrl.startsWith('http://'))
            ? (mitra as any).mapsUrl
            : mitra.latitude && mitra.longitude
              ? `https://maps.google.com/?q=${mitra.latitude},${mitra.longitude}`
              : `https://maps.google.com/?q=${encodeURIComponent(mitra.address + ', ' + mitra.city)}`,
      }))
      cachedMitras = { data: result, timestamp: now }
      return result
    }
  } catch (error) {
    console.error('Error fetching mitras in getMitraServiceListData:', error)
  }

  // Jika belum ada mitra yang terdaftar di database, kembalikan array kosong agar tidak menampilkan data palsu
  cachedMitras = { data: [], timestamp: now }
  return []
}
