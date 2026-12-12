import { NextResponse } from 'next/server'
import prisma from '@/lib/db'
import { auth } from '@/auth'
import { analyzeSmartQuery } from '@/lib/smart-search'
import { getEtalases, getPublicGadgetsCacheVersion } from '@/lib/etalase-db'
import { slimCatalogItem } from '@/lib/gadget-catalog-data'

// In-memory cache for public default gadget catalog requests (drops latency from 2s to <5ms)
let publicGadgetsCache: {
  data: any[]
  slimData: any[]
  timestamp: number
  version: number
} | null = null
let salesMapCache: { map: Map<string, number>; timestamp: number } | null = null
const CACHE_TTL_MS = 60 * 1000 // 60 seconds

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const search = searchParams.get('search') || ''
    const brand = searchParams.get('brand') || ''
    let storeId = searchParams.get('storeId') || ''
    const scoped = searchParams.get('scoped') === 'true'
    const rawProducts = searchParams.get('rawProducts') === 'true'
    const slim = searchParams.get('slim') === 'true'
    const sort = searchParams.get('sort') || ''
    const minPrice = searchParams.get('minPrice')
      ? parseFloat(searchParams.get('minPrice')!)
      : undefined
    const maxPrice = searchParams.get('maxPrice')
      ? parseFloat(searchParams.get('maxPrice')!)
      : undefined

    const isDefaultPublicRequest =
      !scoped &&
      !rawProducts &&
      !search &&
      (!brand || brand === 'ALL') &&
      !storeId &&
      minPrice === undefined &&
      maxPrice === undefined

    if (
      isDefaultPublicRequest &&
      publicGadgetsCache &&
      publicGadgetsCache.version === getPublicGadgetsCacheVersion() &&
      Date.now() - publicGadgetsCache.timestamp < CACHE_TTL_MS
    ) {
      return NextResponse.json(
        {
          success: true,
          data: slim ? publicGadgetsCache.slimData : publicGadgetsCache.data,
        },
        {
          headers: {
            'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
            'X-Cache': 'HIT',
          },
        }
      )
    }

    // Tampilan Depan Publik (!scoped & !rawProducts): HANYA menampilkan Etalase Aktif!
    if (!scoped && !rawProducts) {
      const etalases = await getEtalases({
        storeId,
        brand,
        search,
        onlyActive: true,
        minPrice,
        maxPrice,
        sort,
      })

      const slimData = etalases.map(slimCatalogItem)

      if (isDefaultPublicRequest) {
        publicGadgetsCache = {
          data: etalases,
          slimData,
          timestamp: Date.now(),
          version: getPublicGadgetsCacheVersion(),
        }
      }

      return NextResponse.json(
        {
          success: true,
          data: slim ? slimData : etalases,
        },
        {
          headers: {
            'Cache-Control':
              'public, max-age=30, s-maxage=60, stale-while-revalidate=300',
          },
        }
      )
    }

    // Security: Determine whether caller is authenticated admin/staff before exposing inactive products or costPrice (HPP)
    let isStaffCaller = false
    let callerRole: string | null = null
    if (
      scoped ||
      searchParams.get('status') === 'all' ||
      searchParams.get('status') === 'inactive' ||
      rawProducts
    ) {
      const session = await auth()
      callerRole = (session?.user as any)?.role || null
      isStaffCaller = Boolean(
        callerRole &&
        [
          'SUPER_ADMIN',
          'ADMIN',
          'STORE_ADMIN',
          'STORE_SALES',
          'AFTER_SALES',
          'FINANCE_ADMIN',
        ].includes(callerRole)
      )

      if (scoped && !isStaffCaller) {
        return NextResponse.json(
          { success: false, error: 'Unauthorized' },
          { status: 401 }
        )
      }

      if (
        isStaffCaller &&
        (callerRole === 'STORE_ADMIN' || callerRole === 'STORE_SALES')
      ) {
        let effectiveStoreId = (session?.user as any)?.storeId || null
        if (!effectiveStoreId && session?.user?.id) {
          const u = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: { storeId: true },
          })
          effectiveStoreId = u?.storeId || null
        }
        // Security (HIGH-01): ALWAYS enforce storeId scoping for STORE_ADMIN/STORE_SALES
        // whenever accessing rawProducts, status=all/inactive, or scoped=true (prevents cross-tenant HPP & draft leak)
        if (!effectiveStoreId) {
          return NextResponse.json(
            {
              success: true,
              data: [],
              gadgets: [],
              total: 0,
            },
            {
              headers: {
                'Cache-Control': 'private, no-store, no-cache, must-revalidate',
              },
            }
          )
        }
        storeId = effectiveStoreId
      }
    }

    const statusParam = searchParams.get('status') || ''

    const where: any = {}

    // Public/non-staff callers can ONLY see active products
    if (!isStaffCaller) {
      where.isActive = true
    } else if (!scoped && statusParam !== 'all') {
      where.isActive = true
    } else if (statusParam === 'active') {
      where.isActive = true
    } else if (statusParam === 'inactive') {
      where.isActive = false
    }

    if (search) {
      const smart = analyzeSmartQuery(search)
      const searchTerms = [search]
      if (smart.hasCorrection && !searchTerms.includes(smart.effectiveQuery)) {
        searchTerms.push(smart.effectiveQuery)
      }

      where.OR = searchTerms.flatMap((term) => [
        { name: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
        { brand: { contains: term, mode: 'insensitive' } },
        { model: { contains: term, mode: 'insensitive' } },
      ])
    }

    if (brand && brand !== 'ALL') {
      where.brand = { equals: brand, mode: 'insensitive' }
    }

    if (storeId) {
      where.storeId = storeId
    }

    if (minPrice !== undefined || maxPrice !== undefined) {
      where.price = {}
      if (minPrice !== undefined) where.price.gte = minPrice
      if (maxPrice !== undefined) where.price.lte = maxPrice
    }

    // Determine ordering
    let orderBy: any = [{ promotionPriority: 'desc' }, { createdAt: 'desc' }]
    if (scoped || sort === 'latest') {
      orderBy = [{ createdAt: 'desc' }]
    } else if (sort === 'oldest') {
      orderBy = [{ createdAt: 'asc' }]
    } else if (sort === 'price_desc') {
      orderBy = [{ price: 'desc' }, { createdAt: 'desc' }]
    } else if (sort === 'price_asc') {
      orderBy = [{ price: 'asc' }, { createdAt: 'desc' }]
    } else if (sort === 'stock_desc') {
      orderBy = [{ stock: 'desc' }, { createdAt: 'desc' }]
    } else if (sort === 'priority') {
      orderBy = [{ promotionPriority: 'desc' }, { createdAt: 'desc' }]
    }

    const products = await prisma.product.findMany({
      where,
      include: {
        store: {
          select: {
            id: true,
            name: true,
            slug: true,
            companyName: true,
            city: true,
            rating: true,
          },
        },
        variants: true,
      },
      orderBy,
    })

    // Agregasi jumlah penjualan riil dari OrderItem (order valid / tidak dibatalkan)
    const productIds = products.map((p) => p.id)
    let salesMap = new Map<string, number>()

    if (salesMapCache && Date.now() - salesMapCache.timestamp < CACHE_TTL_MS) {
      salesMap = salesMapCache.map
    } else if (productIds.length > 0) {
      const salesGroup = await prisma.orderItem.groupBy({
        by: ['productId'],
        where: {
          productId: { in: productIds },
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
      salesMapCache = { map: salesMap, timestamp: Date.now() }
    }

    const enrichedProducts = products.map((p) => {
      const safeProd: any = {
        ...p,
        rating: (p.totalReview || 0) > 0 ? Number(p.rating || 0) : 0,
        soldCount: salesMap.get(p.id) || 0,
        store: p.store
          ? {
              ...p.store,
              isPkp: (p.store as any).isPkp ?? true,
              vatRate: (p.store as any).vatRate ?? 11.0,
              taxType: (p.store as any).taxType ?? 'INCLUSIVE',
            }
          : null,
      }
      // Security (HIGH-01): Only expose costPrice (HPP) to SUPER_ADMIN, FINANCE_ADMIN, or owning STORE_ADMIN/STORE_SALES
      const canSeeCostPrice =
        isStaffCaller &&
        (callerRole === 'SUPER_ADMIN' ||
          callerRole === 'FINANCE_ADMIN' ||
          ((callerRole === 'STORE_ADMIN' || callerRole === 'STORE_SALES') &&
            Boolean(storeId) &&
            p.storeId === storeId))
      if (!canSeeCostPrice) {
        delete safeProd.costPrice
        if (Array.isArray(safeProd.variants)) {
          safeProd.variants = safeProd.variants.map((v: any) => {
            const safeV = { ...v }
            delete safeV.costPrice
            return safeV
          })
        }
      }
      return safeProd
    })

    if (isDefaultPublicRequest) {
      publicGadgetsCache = {
        data: enrichedProducts,
        slimData: enrichedProducts.map(slimCatalogItem),
        timestamp: Date.now(),
        version: getPublicGadgetsCacheVersion(),
      }
    }

    const cacheHeaders =
      scoped || isStaffCaller
        ? { 'Cache-Control': 'private, no-store, no-cache, must-revalidate' }
        : {
            'Cache-Control':
              'public, max-age=30, s-maxage=60, stale-while-revalidate=300',
          }

    return NextResponse.json(
      {
        success: true,
        data: enrichedProducts,
      },
      {
        headers: cacheHeaders,
      }
    )
  } catch (error) {
    console.error('Error fetching gadgets:', error)
    return NextResponse.json(
      { success: false, error: 'Gagal memuat katalog gadget' },
      { status: 500 }
    )
  }
}
