import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'

import { isAdminStaffRole } from '@/lib/dashboard-utils'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const fetchCache = 'force-no-store'

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  Pragma: 'no-cache',
  Expires: '0',
}

export async function GET() {
  try {
    const session = await auth()

    // Only authorized dashboard roles can access (exclude CONTENT_EDITOR & AFTER_SALES from platform revenue metrics)
    if (
      !session?.user ||
      ![
        'SUPER_ADMIN',
        'ADMIN',
        'STORE_ADMIN',
        'STORE_SALES',
        'FINANCE_ADMIN',
      ].includes(session.user.role)
    ) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403, headers: NO_CACHE_HEADERS }
      )
    }

    if (
      session.user.role === 'STORE_ADMIN' ||
      session.user.role === 'STORE_SALES'
    ) {
      let storeId = (session.user as any).storeId
      if (!storeId && session.user.id) {
        const dbUser = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { storeId: true },
        })
        storeId = dbUser?.storeId
      }
      if (!storeId && session.user.email) {
        const storeByEmailOrUser = await prisma.store.findFirst({
          where: {
            OR: [
              { email: session.user.email },
              { users: { some: { id: session.user.id } } },
            ],
          },
          select: { id: true },
        })
        storeId = storeByEmailOrUser?.id
      }

      if (!storeId) {
        return NextResponse.json(
          {
            stats: {
              todayRevenue: 0,
              todayOrdersCount: 0,
              totalUsers: 0,
              totalTechnicians: 0,
              totalMitras: 0,
              totalProducts: 0,
              totalStock: 0,
              lowStockCount: 0,
              outOfStockCount: 0,
              totalOrders: 0,
              pendingMitras: 0,
              byRole: {},
              orderStatusCounts: {
                pendingPayment: 0,
                paid: 0,
                inProgress: 0,
                shipped: 0,
                completed: 0,
                cancelled: 0,
                returned: 0,
              },
              returnStats: {
                pendingReturns: 0,
                totalReturns: 0,
              },
            },
            recentUsers: [],
            recentReturns: [],
            recentCancellations: [],
            charts: {
              monthlyData: {},
              topProducts: [],
              topServices: [],
              topRentals: [],
            },
          },
          { headers: NO_CACHE_HEADERS }
        )
      }

      // Hitung awal hari ini berdasarkan Waktu Indonesia Barat (WIB / Asia/Jakarta)
      const now = new Date()
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
      const jakartaDate = formatter.format(now) // Format: "YYYY-MM-DD"
      const startOfDay = new Date(`${jakartaDate}T00:00:00+07:00`)

      const whereOrder = {
        OR: [{ storeId }, { items: { some: { product: { storeId } } } }],
      }

      const [
        totalProducts,
        stockAgg,
        lowStockProducts,
        outOfStockProducts,
        todayRevenueAgg,
        todayOrdersCount,
        totalOrders,
        pendingPaymentOrders,
        paidOrders,
        inProgressOrders,
        shippedOrders,
        completedOrders,
        cancelledOrders,
        returnedOrders,
        pendingReturns,
        totalReturns,
        recentReturns,
        recentCancellations,
        criticalProductsList,
        topOrderedItems,
      ] = await Promise.all([
        prisma.product.count({ where: { storeId, isActive: true } }),
        prisma.product.aggregate({
          where: { storeId, isActive: true },
          _sum: { stock: true },
        }),
        // Alert stok: produk menipis (1 - 2 unit)
        prisma.product.count({
          where: { storeId, isActive: true, stock: { gt: 0, lte: 2 } },
        }),
        // Alert stok: produk habis (0 unit)
        prisma.product.count({
          where: { storeId, isActive: true, stock: { lte: 0 } },
        }),
        // Omset toko hari ini (Pesanan lunas/berjalan yang dibuat atau dilunasi hari ini)
        prisma.order.aggregate({
          where: {
            AND: [
              whereOrder,
              {
                status: { in: ['PAID', 'IN_PROGRESS', 'SHIPPED', 'COMPLETED'] },
              },
              {
                OR: [
                  { createdAt: { gte: startOfDay } },
                  { updatedAt: { gte: startOfDay } },
                ],
              },
            ],
          },
          _sum: { total: true },
        }),
        // Jumlah pesanan masuk hari ini
        prisma.order.count({
          where: {
            AND: [
              whereOrder,
              {
                OR: [
                  { createdAt: { gte: startOfDay } },
                  {
                    updatedAt: { gte: startOfDay },
                    status: { not: 'PENDING_PAYMENT' },
                  },
                ],
              },
            ],
          },
        }),
        prisma.order.count({ where: whereOrder }),
        prisma.order.count({
          where: { ...whereOrder, status: 'PENDING_PAYMENT' },
        }),
        prisma.order.count({ where: { ...whereOrder, status: 'PAID' } }),
        prisma.order.count({ where: { ...whereOrder, status: 'IN_PROGRESS' } }),
        prisma.order.count({ where: { ...whereOrder, status: 'SHIPPED' } }),
        prisma.order.count({ where: { ...whereOrder, status: 'COMPLETED' } }),
        prisma.order.count({ where: { ...whereOrder, status: 'CANCELLED' } }),
        prisma.order.count({
          where: {
            ...whereOrder,
            status: { in: ['RETURNED', 'COMPLAINED'] },
          },
        }),
        prisma.returnRequest.count({
          where: {
            OR: [{ storeId }, { order: { storeId } }],
            status: { in: ['PENDING', 'IN_REVIEW'] },
          },
        }),
        prisma.returnRequest.count({
          where: { OR: [{ storeId }, { order: { storeId } }] },
        }),
        prisma.returnRequest.findMany({
          where: { OR: [{ storeId }, { order: { storeId } }] },
          take: 10,
          orderBy: { createdAt: 'desc' },
          include: {
            order: {
              select: {
                id: true,
                orderNumber: true,
                total: true,
                createdAt: true,
              },
            },
            user: {
              select: { id: true, name: true, email: true, phone: true },
            },
          },
        }),
        prisma.order.findMany({
          where: { ...whereOrder, status: 'CANCELLED' },
          take: 10,
          orderBy: { updatedAt: 'desc' },
          include: {
            user: { select: { id: true, name: true, email: true } },
            items: {
              include: {
                product: { select: { id: true, name: true } },
              },
            },
          },
        }),
        prisma.product.findMany({
          where: { storeId, isActive: true, stock: { lte: 5 } },
          take: 5,
          orderBy: [{ stock: 'asc' }, { updatedAt: 'desc' }],
          select: {
            id: true,
            name: true,
            brand: true,
            price: true,
            stock: true,
            images: true,
          },
        }),
        prisma.orderItem.groupBy({
          by: ['productId'],
          where: {
            productId: { not: null },
            product: { storeId, isActive: true },
            order: {
              status: { in: ['PAID', 'IN_PROGRESS', 'SHIPPED', 'COMPLETED'] },
            },
          },
          _sum: { quantity: true, price: true },
          orderBy: { _sum: { quantity: 'desc' } },
          take: 5,
        }),
      ])

      const topProductIds = topOrderedItems
        .map((i) => i.productId)
        .filter((id): id is string => Boolean(id))

      const topProductDetails =
        topProductIds.length > 0
          ? await prisma.product.findMany({
              where: { id: { in: topProductIds } },
              select: {
                id: true,
                name: true,
                brand: true,
                price: true,
                stock: true,
                images: true,
              },
            })
          : []

      const topSellingProducts = topOrderedItems
        .map((item) => {
          const prod = topProductDetails.find((p) => p.id === item.productId)
          if (!prod) return null
          const soldQty = item._sum.quantity || 0
          return {
            id: prod.id,
            name: prod.name,
            brand: prod.brand,
            price: prod.price,
            stock: prod.stock,
            image: prod.images?.[0] || null,
            soldCount: soldQty,
            revenue: soldQty * prod.price,
          }
        })
        .filter(Boolean)

      return NextResponse.json(
        {
          stats: {
            todayRevenue: todayRevenueAgg._sum.total || 0,
            todayOrdersCount,
            totalUsers: 0,
            totalTechnicians: 0,
            totalMitras: 0,
            totalProducts,
            totalStock: stockAgg._sum.stock ?? 0,
            lowStockCount: lowStockProducts,
            outOfStockCount: outOfStockProducts,
            totalOrders,
            pendingMitras: 0,
            byRole: {},
            orderStatusCounts: {
              pendingPayment: pendingPaymentOrders,
              paid: paidOrders,
              inProgress: inProgressOrders,
              shipped: shippedOrders,
              completed: completedOrders,
              cancelled: cancelledOrders,
              returned: returnedOrders,
            },
            returnStats: {
              pendingReturns,
              totalReturns,
            },
          },
          recentUsers: [],
          recentReturns,
          recentCancellations,
          topSellingProducts,
          criticalProductsList,
          charts: {
            monthlyData: {},
            topProducts: topSellingProducts,
            topServices: [],
            topRentals: [],
          },
        },
        { headers: NO_CACHE_HEADERS }
      )
    }

    // Get all stats in parallel
    const [
      totalUsers,
      totalTechnicians,
      totalMitras,
      totalProducts,
      totalOrders,
      totalStores,
      activeComplaints,
      pendingMitras,
      recentUsers,
      revenueAgg,
      storesList,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.technician.count(),
      prisma.user.count({ where: { role: 'MITRA' } }),
      prisma.product.count({ where: { isActive: true } }),
      prisma.order.count(),
      prisma.store.count({ where: { isActive: true } }),
      prisma.complaint.count({
        where: { status: { in: ['OPEN', 'IN_PROGRESS'] } },
      }),
      prisma.user.count({ where: { role: 'MITRA', mitraStatus: 'PENDING' } }),
      prisma.user.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
          technician: {
            select: { id: true },
          },
        },
      }),
      prisma.order.aggregate({
        where: {
          status: {
            in: ['PAID', 'IN_PROGRESS', 'SHIPPED', 'COMPLETED', 'COMPLAINED'],
          },
        },
        _sum: {
          total: true,
          commissionAmount: true,
        },
      }),
      prisma.store.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          companyName: true,
          city: true,
          phone: true,
          rating: true,
          totalSales: true,
        },
        orderBy: [{ totalSales: 'desc' }, { createdAt: 'asc' }],
      }),
    ])

    const totalRevenue = revenueAgg._sum.total || 0
    const totalPlatformCommission = revenueAgg._sum.commissionAmount || 0

    // Get role distribution
    const roleStats = await prisma.user.groupBy({
      by: ['role'],
      _count: true,
    })

    // Get monthly revenue data (all historical data for now)
    const allOrders = await prisma.order.findMany({
      where: {
        status: { in: ['PAID', 'IN_PROGRESS', 'COMPLETED'] },
      },
      select: {
        createdAt: true,
        total: true,
      },
    })

    // Process monthly data - group by YYYY-MM
    const monthlyData: Record<string, { revenue: number; orders: number }> = {}
    allOrders.forEach((order) => {
      const date = new Date(order.createdAt)
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`

      if (!monthlyData[monthKey]) {
        monthlyData[monthKey] = { revenue: 0, orders: 0 }
      }
      monthlyData[monthKey].revenue += order.total
      monthlyData[monthKey].orders += 1
    })

    // Get top products (by order items)
    const topProducts = await prisma.orderItem.groupBy({
      by: ['productId'],
      where: {
        productId: { not: null },
        order: { status: { in: ['PAID', 'IN_PROGRESS', 'COMPLETED'] } },
      },
      _sum: { quantity: true, subtotal: true },
      orderBy: { _sum: { subtotal: 'desc' } },
      take: 5,
    })

    const topProductsDetails = await Promise.all(
      topProducts.map(async (item) => {
        const product = await prisma.product.findUnique({
          where: { id: item.productId! },
          select: { name: true },
        })
        return {
          name: product?.name || 'Unknown Product',
          sold: item._sum.quantity || 0,
          revenue: item._sum.subtotal || 0,
        }
      })
    )

    // Get top services (by order items)
    const topServices = await prisma.orderItem.groupBy({
      by: ['serviceId'],
      where: {
        serviceId: { not: null },
        order: { status: { in: ['PAID', 'IN_PROGRESS', 'COMPLETED'] } },
      },
      _sum: { quantity: true, subtotal: true },
      orderBy: { _sum: { subtotal: 'desc' } },
      take: 4,
    })

    const topServicesDetails = await Promise.all(
      topServices.map(async (item) => {
        const service = await prisma.service.findUnique({
          where: { id: item.serviceId! },
          select: { name: true },
        })
        return {
          name: service?.name || 'Unknown Service',
          orders: item._sum.quantity || 0,
          revenue: item._sum.subtotal || 0,
        }
      })
    )

    // Get top rental items
    const topRentals = await prisma.orderItem.groupBy({
      by: ['rentalItemId'],
      where: {
        rentalItemId: { not: null },
        order: { status: { in: ['PAID', 'IN_PROGRESS', 'COMPLETED'] } },
      },
      _sum: { quantity: true, subtotal: true },
      orderBy: { _sum: { subtotal: 'desc' } },
      take: 4,
    })

    const topRentalsDetails = await Promise.all(
      topRentals.map(async (item) => {
        const rental = await prisma.rentalItem.findUnique({
          where: { id: item.rentalItemId! },
          select: { name: true },
        })
        return {
          name: rental?.name || 'Unknown Rental',
          rentals: item._sum.quantity || 0,
          revenue: item._sum.subtotal || 0,
        }
      })
    )

    // Security (HIGH-08): Platform ADMIN does not have access to store revenue, platform commission, or user emails
    const isPlatformAdminOnly = session.user.role === 'ADMIN'

    return NextResponse.json(
      {
        stats: {
          totalUsers,
          totalTechnicians,
          totalMitras,
          totalProducts,
          totalOrders: isPlatformAdminOnly ? 0 : totalOrders,
          totalStores,
          totalRevenue: isPlatformAdminOnly ? 0 : totalRevenue,
          totalPlatformCommission: isPlatformAdminOnly
            ? 0
            : totalPlatformCommission,
          activeComplaints,
          storesList,
          pendingMitras,
          byRole: roleStats.reduce((acc: Record<string, number>, stat) => {
            acc[stat.role] = stat._count
            return acc
          }, {}),
        },
        recentUsers: isPlatformAdminOnly ? [] : recentUsers,
        charts: isPlatformAdminOnly
          ? {
              monthlyData: [],
              topProducts: [],
              topServices: [],
              topRentals: [],
            }
          : {
              monthlyData,
              topProducts: topProductsDetails,
              topServices: topServicesDetails,
              topRentals: topRentalsDetails,
            },
      },
      { headers: NO_CACHE_HEADERS }
    )
  } catch (error) {
    console.error('Error fetching dashboard stats:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
