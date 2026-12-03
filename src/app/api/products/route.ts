import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/db'
import { auth } from '@/auth'
import { checkSuperadminStepUp } from '@/lib/superadmin-stepup'

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const page = parseInt(searchParams.get('page') || '1')
    const limit = parseInt(searchParams.get('limit') || '12')
    const search = searchParams.get('search') || ''
    const category = searchParams.get('category') || ''
    const brand = searchParams.get('brand') || ''
    const minPrice = searchParams.get('minPrice')
      ? parseFloat(searchParams.get('minPrice')!)
      : undefined
    const maxPrice = searchParams.get('maxPrice')
      ? parseFloat(searchParams.get('maxPrice')!)
      : undefined
    const sortBy = searchParams.get('sortBy') || 'createdAt'
    const sortOrder = searchParams.get('sortOrder') || 'desc'

    // Build where clause - only show items with stock > 0
    const where: Record<string, unknown> = {
      isActive: true,
      stock: { gt: 0 },
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { brand: { contains: search, mode: 'insensitive' } },
      ]
    }

    if (category) {
      where.category = { contains: category, mode: 'insensitive' }
    }

    if (brand) {
      where.brand = { contains: brand, mode: 'insensitive' }
    }

    if (minPrice !== undefined || maxPrice !== undefined) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      where.price = {} as any
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (minPrice !== undefined) (where.price as any).gte = minPrice
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (maxPrice !== undefined) (where.price as any).lte = maxPrice
    }

    const total = await prisma.product.count({ where })

    // Fetch ALL products with their order items
    const allProducts = await prisma.product.findMany({
      where,
      include: {
        orderItems: {
          select: {
            quantity: true,
            orderId: true,
          },
        },
      },
    })

    // Get product IDs
    const productIds = allProducts.map((p) => p.id)

    // Fetch all reviews for these products
    const allReviews = await prisma.review.findMany({
      where: {
        type: 'PRODUCT',
        order: {
          items: {
            some: {
              productId: { in: productIds },
            },
          },
        },
      },
      select: {
        rating: true,
        order: {
          select: {
            items: {
              select: {
                productId: true,
              },
            },
          },
        },
      },
    })

    // Group reviews by product ID
    const reviewsByProduct = new Map<
      string,
      { totalRating: number; count: number }
    >()
    allReviews.forEach((review) => {
      review.order?.items.forEach((item) => {
        if (item.productId) {
          const existing = reviewsByProduct.get(item.productId) || {
            totalRating: 0,
            count: 0,
          }
          reviewsByProduct.set(item.productId, {
            totalRating: existing.totalRating + review.rating,
            count: existing.count + 1,
          })
        }
      })
    })

    // Calculate sales and ratings for each product
    const productsWithStats = allProducts.map((product) => {
      const totalSold = product.orderItems.reduce(
        (sum, item) => sum + item.quantity,
        0
      )
      const reviewData = reviewsByProduct.get(product.id) || {
        totalRating: 0,
        count: 0,
      }
      const rating =
        reviewData.count > 0 ? reviewData.totalRating / reviewData.count : 0

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { orderItems, ...productWithoutItems } = product
      return {
        ...productWithoutItems,
        totalSold,
        rating: Math.round(rating * 10) / 10, // Round to 1 decimal
        reviewCount: reviewData.count,
      }
    })

    // Sort based on sortBy parameter
    let sortedProducts = productsWithStats
    if (sortBy === 'popular' || sortBy === 'sold') {
      // Sort by sales count descending (most sold first)
      sortedProducts = [...productsWithStats].sort(
        (a, b) => b.totalSold - a.totalSold
      )
    } else if (sortBy === 'rating') {
      // Sort by rating value descending (highest rating first)
      sortedProducts = [...productsWithStats].sort(
        (a, b) => b.rating - a.rating
      )
    } else if (sortBy === 'price') {
      sortedProducts = [...productsWithStats].sort((a, b) =>
        sortOrder === 'asc' ? a.price - b.price : b.price - a.price
      )
    } else {
      // Default: createdAt desc
      sortedProducts = [...productsWithStats].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
    }

    // Apply pagination
    const paginatedProducts = sortedProducts.slice(
      (page - 1) * limit,
      page * limit
    )

    // Get categories and brands for filter
    const [categories, brands] = await Promise.all([
      prisma.product.groupBy({
        by: ['category'],
        where: { isActive: true },
        _count: true,
      }),
      prisma.product.groupBy({
        by: ['brand'],
        where: { isActive: true, brand: { not: null } },
        _count: true,
      }),
    ])

    const headers = {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    }

    return NextResponse.json(
      {
        products: paginatedProducts,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
        filters: {
          categories: categories.map((c) => ({
            value: c.category,
            label: c.category,
            count: c._count,
          })),
          brands: brands.map((b) => ({
            value: b.brand,
            label: b.brand,
            count: b._count,
          })),
        },
      },
      { headers }
    )
  } catch (error) {
    console.error('Error fetching products:', error)
    return NextResponse.json(
      { error: 'Failed to fetch products' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    if (
      !session?.user ||
      (session.user.role !== 'STORE_ADMIN' &&
        session.user.role !== 'ADMIN' &&
        session.user.role !== 'SUPER_ADMIN')
    ) {
      return NextResponse.json(
        {
          error:
            'Akses ditolak. Silakan login sebagai pengelola toko atau admin.',
        },
        { status: 401 }
      )
    }

    const stepUp = await checkSuperadminStepUp(
      request,
      session.user.role,
      session.user.id
    )
    if (!stepUp.allowed) {
      return NextResponse.json(
        {
          error: stepUp.message,
          code: stepUp.code,
          maskedPhone: stepUp.maskedPhone,
        },
        { status: stepUp.status }
      )
    }

    const body = await request.json()
    const {
      name,
      description,
      category,
      brand,
      model,
      condition = 'BARU',
      price,
      costPrice,
      originalPrice,
      stock = 1,
      weightGram = 500,
      pricePerKg = 20000,
      images = [],
      specs = {},
      storeId,
      warrantyDays = 30,
      includesCharger = true,
      includesScreenProtector = true,
      includesCase = true,
      isTaxable = true,
      variants = [],
    } = body

    if (!name || !price) {
      return NextResponse.json(
        { error: 'Nama produk dan harga wajib diisi' },
        { status: 400 }
      )
    }

    // Role-based store resolution:
    // STORE_ADMIN is strictly locked to their own storeId.
    // SUPER_ADMIN / ADMIN can assign to any store.
    let finalStoreId = storeId
    if (session.user.role === 'STORE_ADMIN') {
      let storeAdminStoreId = session.user.storeId
      if (!storeAdminStoreId && session.user.id) {
        const u = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { storeId: true, email: true },
        })
        storeAdminStoreId = u?.storeId || null

        // Cek apakah ada toko fisik berdasarkan email toko
        if (!storeAdminStoreId && u?.email) {
          const storeByEmail = await prisma.store.findFirst({
            where: { email: u.email },
            select: { id: true },
          })
          if (storeByEmail) {
            storeAdminStoreId = storeByEmail.id
            await prisma.user
              .update({
                where: { id: session.user.id },
                data: { storeId: storeByEmail.id },
              })
              .catch(() => {})
          }
        }

        // Cek apakah ada storeApplication yang terdaftar untuk akun ini
        if (!storeAdminStoreId && session.user.id) {
          const app = await (prisma as any).storeApplication.findFirst({
            where: { userId: session.user.id },
          })
          if (app) {
            let baseSlug = (app.storeName || 'toko-cabang')
              .toLowerCase()
              .trim()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-+|-+$/g, '')
            if (!baseSlug) baseSlug = `toko-${Date.now()}`
            const existingSlug = await prisma.store.findUnique({
              where: { slug: baseSlug },
              select: { id: true },
            })
            const finalSlug = existingSlug
              ? `${baseSlug}-${Math.floor(1000 + Math.random() * 9000)}`
              : baseSlug

            const newStore = await prisma.store.create({
              data: {
                name: app.storeName || 'Cabang Toko Fisik',
                slug: finalSlug,
                companyName: app.companyName || 'PT Cabang Toko',
                address: app.address || 'Alamat Toko',
                city: app.city || 'Tangerang',
                province: app.province || 'Banten',
                postalCode: app.postalCode || null,
                phone: app.phone || session.user.email || '081200000000',
                email: session.user.email,
                isActive: true,
                rating: 5.0,
                commissionRate: 2.0,
                bankAccounts:
                  app.bankName && app.accountNumber
                    ? {
                        create: {
                          bankName: app.bankName,
                          accountNumber: app.accountNumber,
                          accountName: app.accountName || app.companyName,
                          isPrimary: true,
                        },
                      }
                    : undefined,
              },
            })
            storeAdminStoreId = newStore.id
            await prisma.user
              .update({
                where: { id: session.user.id },
                data: { storeId: newStore.id },
              })
              .catch(() => {})
          }
        }
      }
      if (!storeAdminStoreId) {
        return NextResponse.json(
          {
            error:
              'Akun toko Anda belum terhubung dengan data cabang toko fisik.',
          },
          { status: 403 }
        )
      }
      finalStoreId = storeAdminStoreId
    } else {
      if (!finalStoreId || finalStoreId === 'ALL') {
        return NextResponse.json(
          {
            error:
              'Pilih toko tujuan terlebih dahulu. Superadmin/Admin tidak dapat menambah produk tanpa toko.',
          },
          { status: 400 }
        )
      }
      const targetStore = await prisma.store.findUnique({
        where: { id: finalStoreId },
        select: { id: true },
      })
      if (!targetStore) {
        return NextResponse.json(
          { error: 'Toko tujuan tidak ditemukan' },
          { status: 404 }
        )
      }
    }

    const newProduct = await prisma.product.create({
      data: {
        name,
        description,
        category: category || 'Smartphone',
        brand,
        model,
        condition,
        price: parseFloat(String(price).replace(/\./g, '')),
        costPrice:
          costPrice !== undefined && costPrice !== null
            ? parseFloat(String(costPrice).replace(/\./g, '')) || 0
            : 0,
        originalPrice: originalPrice
          ? parseFloat(String(originalPrice).replace(/\./g, ''))
          : null,
        stock: parseInt(String(stock)) || 0,
        weightGram:
          !isNaN(parseInt(String(weightGram), 10)) &&
          parseInt(String(weightGram), 10) >= 0
            ? parseInt(String(weightGram), 10)
            : 500,
        pricePerKg: parseFloat(String(pricePerKg).replace(/\./g, '')) || 20000,
        images:
          images.length > 0
            ? images
            : [
                'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=800&q=80',
              ],
        specs: specs || {},
        storeId: finalStoreId,
        warrantyDays: parseInt(String(warrantyDays)) || 30,
        includesCharger: Boolean(includesCharger),
        includesScreenProtector: Boolean(includesScreenProtector),
        includesCase: Boolean(includesCase),
        isTaxable: isTaxable !== undefined ? Boolean(isTaxable) : true,
        variants: {
          create: (variants || []).map((v: any) => ({
            name: v.name,
            ram: v.ram,
            storage: v.storage,
            color: v.color,
            image: v.image || null,
            price: parseFloat(String(v.price || price).replace(/\./g, '')),
            costPrice:
              v.costPrice !== undefined && v.costPrice !== null
                ? parseFloat(String(v.costPrice).replace(/\./g, '')) || 0
                : costPrice !== undefined && costPrice !== null
                  ? parseFloat(String(costPrice).replace(/\./g, '')) || 0
                  : 0,
            originalPrice:
              v.originalPrice !== undefined &&
              v.originalPrice !== null &&
              String(v.originalPrice).trim() !== ''
                ? parseFloat(String(v.originalPrice).replace(/\./g, '')) || null
                : null,
            stock: parseInt(String(v.stock || stock)) || 0,
            sku: v.sku
              ? String(v.sku).trim()
              : body.sku
                ? String(body.sku).trim()
                : null,
          })),
        },
      } as any,
      include: {
        variants: true,
        store: true,
      },
    })

    return NextResponse.json({
      success: true,
      data: newProduct,
      message: 'Produk berhasil ditambahkan',
    })
  } catch (error) {
    console.error('Error creating product:', error)
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'Gagal menambahkan produk',
      },
      { status: 500 }
    )
  }
}
