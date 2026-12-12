import { cache } from 'react'
import prisma from '@/lib/db'
import { sortRelatedProductsByRelevance } from '@/lib/relevance-scoring'
import {
  getEtalaseByIdOrProductId,
  getEtalases,
  getPublicGadgetsCacheVersion,
} from '@/lib/etalase-db'
import { slugifySeo } from '@/lib/seo-slug'

function slimRelatedItem(item: any) {
  const firstImg =
    Array.isArray(item.images) && item.images.length > 0
      ? item.images[0]
      : item.image || ''
  return {
    id: item.id,
    slug: item.slug || undefined,
    name: item.name,
    brand: item.brand || null,
    category: item.category || 'Smartphone',
    condition: item.condition || 'LIKE_NEW',
    price: Number(item.price) || 0,
    originalPrice:
      item.originalPrice !== undefined && item.originalPrice !== null
        ? Number(item.originalPrice)
        : null,
    stock: Number(item.stock) || 0,
    soldCount: Number(item.soldCount) || 0,
    rating: Number(item.rating) || 5.0,
    totalReview: Number(item.totalReview) || 0,
    images: firstImg ? [firstImg] : [],
    store: item.store
      ? {
          id: item.store.id,
          name: item.store.name,
          slug: item.store.slug,
          city: item.store.city,
        }
      : null,
  }
}

const gadgetDetailMemoryCache = new Map<
  string,
  { data: GadgetDetailData; timestamp: number; version: number }
>()
const GADGET_DETAIL_FRESH_MS = 45 * 1000
const GADGET_DETAIL_MAX_ENTRIES = 120

export interface GadgetDetailData {
  id: string
  slug?: string
  name: string
  description: string | null
  category: string
  brand: string | null
  model: string | null
  condition: string
  price: number
  costPrice: number
  originalPrice: number | null
  stock: number
  weightGram: number
  pricePerKg: number
  images: string[]
  specs: any
  warrantyDays: number
  includesCharger: boolean
  includesScreenProtector: boolean
  includesCase: boolean
  isPromoted: boolean
  rating: number
  totalReview: number
  isActive: boolean
  store: any
  variants: any[]
  relatedProducts: any[]
  isEtalase?: boolean
  etalaseId?: string
  etalaseName?: string
  etalaseCustomTitle?: string | null
  etalaseCustomCoverImage?: string | null
  etalasePriceMode?: string
  etalaseCustomPrice?: number | null
  etalaseDisplayPrice?: number
  etalaseTotalStock?: number
  etalaseSoldCount?: number
  activeProductId?: string
  etalaseItems?: any[]
  createdAt?: string
  updatedAt?: string
}

/**
 * Fetch complete gadget/etalase detail and scored related etalases/products for instant SSR hydration.
 * Wrapped in React `cache()` (dedupes generateMetadata + Page) + 45s in-memory cache (< 2ms).
 */
export const getGadgetDetail = cache(
  async (id: string): Promise<GadgetDetailData | null> => {
    const isTestEnv = process.env.NODE_ENV === 'test'
    const cacheKey = decodeURIComponent(String(id || ''))
      .trim()
      .toLowerCase()
    const currentVersion = getPublicGadgetsCacheVersion()
    const now = Date.now()
    const cached = !isTestEnv
      ? gadgetDetailMemoryCache.get(cacheKey)
      : undefined
    if (
      cached &&
      cached.version === currentVersion &&
      now - cached.timestamp < GADGET_DETAIL_FRESH_MS
    ) {
      return cached.data
    }

    const result = await fetchGadgetDetailInternal(id)
    if (result) {
      if (gadgetDetailMemoryCache.size >= GADGET_DETAIL_MAX_ENTRIES) {
        const oldestKey = gadgetDetailMemoryCache.keys().next().value
        if (oldestKey) gadgetDetailMemoryCache.delete(oldestKey)
      }
      gadgetDetailMemoryCache.set(cacheKey, {
        data: result,
        timestamp: Date.now(),
        version: currentVersion,
      })
      if (result.slug && result.slug.toLowerCase() !== cacheKey) {
        gadgetDetailMemoryCache.set(result.slug.toLowerCase(), {
          data: result,
          timestamp: Date.now(),
          version: currentVersion,
        })
      }
    }
    return result
  }
)

async function fetchGadgetDetailInternal(
  id: string
): Promise<GadgetDetailData | null> {
  try {
    // 1. Cek apakah ID adalah Etalase ID atau Product ID yang terdaftar di Etalase (hanya yang aktif)
    const etalase = await getEtalaseByIdOrProductId(id, { onlyActive: true })
    if (etalase && etalase.defaultProduct) {
      const defProd = etalase.defaultProduct
      const allEtalases = await getEtalases({ onlyActive: true })
      const otherEtalases = allEtalases.filter((e) => e.id !== etalase.id)

      // Produk lain dari toko yang sama (Etalase lain milik toko ini — dirampingkan agar payload ringan)
      const sameStoreEtalases = otherEtalases
        .filter((e) => e.storeId === etalase.storeId)
        .slice(0, 6)
        .map(slimRelatedItem)

      const relatedEtalases = sortRelatedProductsByRelevance(
        otherEtalases.map((e) => ({
          ...e,
          has3in1Bonus: Boolean(
            e.includesCharger && e.includesScreenProtector && e.includesCase
          ),
        })),
        etalase
      )
        .slice(0, 16)
        .map(slimRelatedItem)

      const storeWithProducts = etalase.store
        ? {
            ...etalase.store,
            products:
              sameStoreEtalases.length > 0
                ? sameStoreEtalases
                : etalase.etalaseItems
                    .filter((i) => i.productId !== defProd.id)
                    .map((i) => slimRelatedItem(i.product))
                    .slice(0, 6),
          }
        : null

      return JSON.parse(
        JSON.stringify({
          ...defProd,
          id: etalase.id,
          slug: etalase.slug || slugifySeo(etalase.name) || etalase.id,
          activeProductId: defProd.id,
          name: etalase.name,
          description: etalase.description || defProd.description,
          brand: etalase.brand || defProd.brand,
          category: etalase.category || defProd.category,
          price: defProd.price,
          originalPrice: defProd.originalPrice || etalase.originalPrice,
          stock: defProd.stock,
          images: etalase.images.length > 0 ? etalase.images : defProd.images,
          rating: etalase.rating,
          totalReview: etalase.totalReview,
          store: storeWithProducts,
          variants: defProd.variants || [],
          relatedProducts: relatedEtalases,
          isEtalase: true,
          etalaseId: etalase.id,
          etalaseName: etalase.name,
          etalaseCustomTitle: etalase.customTitle,
          etalaseCustomCoverImage: etalase.customCoverImage,
          etalasePriceMode: etalase.priceMode,
          etalaseCustomPrice: etalase.customPrice,
          etalaseDisplayPrice: etalase.price,
          etalaseTotalStock: etalase.stock,
          etalaseSoldCount: etalase.soldCount,
          etalaseItems: etalase.etalaseItems,
        })
      )
    }
    const publicStoreSelect = {
      id: true,
      name: true,
      slug: true,
      companyName: true,
      tagline: true,
      description: true,
      logo: true,
      banner: true,
      address: true,
      city: true,
      province: true,
      postalCode: true,
      latitude: true,
      longitude: true,
      phone: true,
      whatsapp: true,
      rating: true,
      totalReview: true,
      totalSales: true,
      isActive: true,
      isPkp: true,
      vatRate: true,
      taxType: true,
      schedules: {
        select: {
          id: true,
          day: true,
          openTime: true,
          closeTime: true,
          isClosed: true,
        },
      },
      products: {
        where: { isActive: true, id: { not: id } },
        take: 6,
        select: {
          id: true,
          name: true,
          price: true,
          originalPrice: true,
          images: true,
          rating: true,
          totalReview: true,
          stock: true,
        },
      },
      _count: {
        select: {
          products: true,
        },
      },
    }

    let product: any = await prisma.product.findUnique({
      where: { id },
      include: {
        store: {
          select: publicStoreSelect,
        },
        variants: true,
      },
    })

    // Jika produk ditemukan namun disembunyikan (isActive === false), jangan tampilkan di publik
    if (product && product.isActive === false) {
      return null
    }

    if (!product) {
      const searchName = id.replace(/^product-/, '').replace(/-/g, ' ')
      product = await prisma.product.findFirst({
        where: {
          name: { contains: searchName, mode: 'insensitive' },
          isActive: true,
        },
        include: {
          store: {
            select: {
              ...publicStoreSelect,
              products: {
                where: { isActive: true },
                take: 6,
                select: {
                  id: true,
                  name: true,
                  price: true,
                  originalPrice: true,
                  images: true,
                  rating: true,
                  totalReview: true,
                  stock: true,
                },
              },
            },
          },
          variants: true,
        },
      })
    }

    if (product) {
      delete product.costPrice
      if (Array.isArray(product.variants)) {
        product.variants = product.variants.map((v: any) => {
          const safeV = { ...v }
          delete safeV.costPrice
          return safeV
        })
      }
    }

    if (!product || product.isActive === false) {
      return null
    }

    const actualId = product.id

    // Ambil seluruh produk aktif untuk rekomendasi bertingkat relevansi
    const allCandidates = await prisma.product.findMany({
      where: {
        isActive: true,
        id: { not: actualId },
      },
      select: {
        id: true,
        name: true,
        brand: true,
        category: true,
        condition: true,
        price: true,
        originalPrice: true,
        images: true,
        rating: true,
        totalReview: true,
        stock: true,
        warrantyDays: true,
        includesCharger: true,
        includesScreenProtector: true,
        includesCase: true,
        storeId: true,
        createdAt: true,
        store: {
          select: { id: true, name: true, city: true },
        },
      },
    })

    // Agregasi penjualan riil untuk skor relevansi
    const candidateIds = allCandidates.map((c) => c.id)
    const salesMap = new Map<string, number>()
    if (candidateIds.length > 0) {
      const salesGroup = await prisma.orderItem.groupBy({
        by: ['productId'],
        where: {
          productId: { in: candidateIds },
          order: {
            status: 'COMPLETED',
          },
        },
        _sum: {
          quantity: true,
        },
      })
      salesGroup.forEach((s) => {
        if (s.productId) {
          salesMap.set(s.productId, s._sum.quantity || 0)
        }
      })
    }

    const enrichedCandidates = allCandidates.map((c) => ({
      ...c,
      has3in1Bonus: Boolean(
        c.includesCharger && c.includesScreenProtector && c.includesCase
      ),
      soldCount: salesMap.get(c.id) || 0,
    }))

    // Urutkan berdasarkan kemiripan merek, kategori, harga, dan performa
    const relatedProducts = sortRelatedProductsByRelevance(
      enrichedCandidates,
      product
    )

    // Kembalikan objek yang ter-serialize bersih JSON
    const normalizedProduct = {
      ...product,
      rating: (product.totalReview || 0) > 0 ? Number(product.rating || 0) : 0,
      store: product.store
        ? {
            ...product.store,
            rating:
              (product.store.totalReview || 0) > 0
                ? Number(product.store.rating || 0)
                : 0,
          }
        : product.store,
    }
    const normalizedRelated = Array.isArray(relatedProducts)
      ? relatedProducts.map((rp: any) => ({
          ...rp,
          rating: (rp.totalReview || 0) > 0 ? Number(rp.rating || 0) : 0,
        }))
      : relatedProducts

    return JSON.parse(
      JSON.stringify({
        ...normalizedProduct,
        slug: slugifySeo(product.name) || product.id,
        relatedProducts: normalizedRelated,
      })
    )
  } catch (error) {
    console.error('[getGadgetDetail Error]:', error)
    return null
  }
}
