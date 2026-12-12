import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'

import { isAdminStaffRole } from '@/lib/dashboard-utils'
import {
  invalidatePublicGadgetsCache,
  syncProductTo1to1Etalase,
} from '@/lib/etalase-db'

export async function GET(request: NextRequest) {
  try {
    const session = await auth()

    // Only staff and admin roles can access
    if (!session?.user || !isAdminStaffRole(session.user.role)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const page = parseInt(searchParams.get('page') || '1')
    const limit = parseInt(searchParams.get('limit') || '20')
    const search = searchParams.get('search') || ''
    const category = searchParams.get('category') || 'ALL'
    const stockStatus = searchParams.get('stockStatus') || 'ALL'
    const isActive = searchParams.get('isActive')

    const skip = (page - 1) * limit

    // Build where clause
    const where: Record<string, unknown> = {}

    if (category !== 'ALL') {
      where.category = category
    }

    if (isActive !== null && isActive !== undefined && isActive !== '') {
      where.isActive = isActive === 'true'
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { brand: { contains: search, mode: 'insensitive' } },
        { model: { contains: search, mode: 'insensitive' } },
      ]
    }

    // Stock status filter
    if (stockStatus === 'out_of_stock') {
      where.stock = { lte: 0 }
    } else if (stockStatus === 'low_stock') {
      where.stock = { gt: 0, lte: 5 }
    } else if (stockStatus === 'in_stock') {
      where.stock = { gt: 5 }
    }

    // Store Admin & Store Sales strictly manage products for their own store
    if (
      session.user.role === 'STORE_ADMIN' ||
      session.user.role === 'STORE_SALES'
    ) {
      let userStoreId = session.user.storeId
      if (!userStoreId && session.user.id) {
        const dbUser = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { storeId: true },
        })
        userStoreId = dbUser?.storeId || null
      }
      if (!userStoreId) {
        return NextResponse.json({
          products: [],
          pagination: {
            total: 0,
            page,
            limit,
            totalPages: 0,
          },
          stats: {
            total: 0,
            active: 0,
            lowStock: 0,
            outOfStock: 0,
          },
        })
      }
      where.storeId = userStoreId
    } else {
      const storeIdParam = searchParams.get('storeId')
      if (storeIdParam && storeIdParam !== 'ALL') {
        where.storeId = storeIdParam
      }
    }

    // Get products with pagination
    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: {
          variants: true,
          store: {
            select: {
              id: true,
              name: true,
              city: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.product.count({ where }),
    ])

    const enrichedProducts = products.map((p) => ({
      ...p,
      store: p.store
        ? {
            ...p.store,
            isPkp: (p.store as any).isPkp ?? true,
            vatRate: (p.store as any).vatRate ?? 11.0,
            taxType: (p.store as any).taxType ?? 'INCLUSIVE',
          }
        : null,
    }))

    // Get stats
    const [totalProducts, lowStockCount, outOfStockCount, categoryStats] =
      await Promise.all([
        prisma.product.count(),
        prisma.product.count({ where: { stock: { gt: 0, lte: 5 } } }),
        prisma.product.count({ where: { stock: { lte: 0 } } }),
        prisma.product.groupBy({
          by: ['category'],
          _count: true,
        }),
      ])

    return NextResponse.json({
      products: enrichedProducts,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      stats: {
        total: totalProducts,
        lowStock: lowStockCount,
        outOfStock: outOfStockCount,
        byCategory: categoryStats.reduce(
          (acc: Record<string, number>, stat) => {
            acc[stat.category] = stat._count
            return acc
          },
          {}
        ),
      },
    })
  } catch (error) {
    console.error('Error fetching products:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth()

    // Only authorized catalog roles can create products
    if (
      !session?.user ||
      !['SUPER_ADMIN', 'ADMIN', 'STORE_ADMIN', 'CONTENT_EDITOR'].includes(
        session.user.role
      )
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const body = await request.json()
    const {
      name,
      description,
      category,
      brand,
      model,
      price,
      costPrice,
      stock,
      images,
      isActive,
      variants,
    } = body

    // Validation
    if (!name || !category || price === undefined || stock === undefined) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      )
    }

    if (price < 0 || stock < 0) {
      return NextResponse.json(
        { error: 'Price and stock must be positive numbers' },
        { status: 400 }
      )
    }

    const parsedCostPrice =
      costPrice !== undefined && costPrice !== null && costPrice !== ''
        ? parseFloat(costPrice)
        : 0

    if (parsedCostPrice < 0) {
      return NextResponse.json(
        { error: 'Harga modal (costPrice) tidak boleh negatif' },
        { status: 400 }
      )
    }

    // Security: STORE_ADMIN is STRICTLY bound to their own storeId — never allow body.storeId cross-tenant injection!
    let storeIdToAssign: string | undefined = body.storeId || undefined
    if (session.user.role === 'STORE_ADMIN') {
      let userStoreId = session.user.storeId
      if (!userStoreId && session.user.id) {
        const dbUser = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { storeId: true },
        })
        userStoreId = dbUser?.storeId || null
      }
      if (!userStoreId) {
        return NextResponse.json(
          { error: 'Akun Admin Toko belum terhubung dengan cabang manapun' },
          { status: 403 }
        )
      }
      storeIdToAssign = userStoreId
    }

    const product = await prisma.product.create({
      data: {
        name,
        description,
        category,
        brand,
        model,
        price: parseFloat(price),
        costPrice: parsedCostPrice,
        stock: parseInt(stock),
        images: images || [],
        isActive: isActive !== undefined ? isActive : true,
        isTaxable:
          body.isTaxable !== undefined ? Boolean(body.isTaxable) : true,
        ...(storeIdToAssign ? { storeId: storeIdToAssign } : {}),
        ...(Array.isArray(variants) && variants.length > 0
          ? {
              variants: {
                create: variants.map((v: any) => ({
                  name: v.name,
                  ram: v.ram || null,
                  storage: v.storage || null,
                  color: v.color || null,
                  price: parseFloat(v.price) || parseFloat(price),
                  costPrice:
                    v.costPrice !== undefined &&
                    v.costPrice !== null &&
                    v.costPrice !== ''
                      ? parseFloat(v.costPrice)
                      : null,
                  stock: parseInt(v.stock) || 0,
                  sku: v.sku || null,
                })),
              },
            }
          : {}),
      },
      include: {
        variants: true,
      },
    })

    await syncProductTo1to1Etalase(prisma, product.id).catch(() => {})
    invalidatePublicGadgetsCache()

    return NextResponse.json({ product }, { status: 201 })
  } catch (error) {
    console.error('Error creating product:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
