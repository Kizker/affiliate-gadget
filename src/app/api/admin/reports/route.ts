import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import {
  calculatePaymentGatewayFee,
  calculateMaintenanceFee,
} from '@/lib/tax/tax-engine'
import {
  resolveOrderItemCostPrice,
  getRemainingReturnableQuantityForItem,
} from '@/lib/order-return-utils'

// Canonical revenue statuses — excludes CANCELLED, RETURNED, PENDING_PAYMENT
const REVENUE_STATUSES = [
  'PAID',
  'IN_PROGRESS',
  'SHIPPED',
  'COMPLETED',
  'COMPLAINED',
] as const

/** Parse and validate a date string. Returns null if invalid. */
function parseDate(value: string | null): Date | null {
  if (!value) return null
  const d = new Date(value)
  return isNaN(d.getTime()) ? null : d
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth()

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Strict RBAC: Only finance-authorized roles (exclude platform ADMIN per ROUTE_ACCESS_MATRIX)
    if (
      !['SUPER_ADMIN', 'STORE_ADMIN', 'FINANCE_ADMIN'].includes(
        session.user.role
      )
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const searchParams = request.nextUrl.searchParams
    const startRaw = searchParams.get('startDate')
    const endRaw = searchParams.get('endDate')

    // Validate date inputs — 400 on bad format
    const startDate = parseDate(startRaw)
    const endDate = parseDate(endRaw)
    if ((startRaw && !startDate) || (endRaw && !endDate)) {
      return NextResponse.json(
        { error: 'Invalid date format for startDate or endDate' },
        { status: 400 }
      )
    }

    // Build date filter
    const dateFilter: { createdAt?: { gte: Date; lte: Date } } = {}
    if (startDate && endDate) {
      dateFilter.createdAt = { gte: startDate, lte: endDate }
    }

    const orderDateWhereClause =
      startDate && endDate
        ? {
            OR: [
              { createdAt: { gte: startDate, lte: endDate } },
              { completedAt: { gte: startDate, lte: endDate } },
              {
                status: {
                  in: [
                    'PAID' as const,
                    'IN_PROGRESS' as const,
                    'SHIPPED' as const,
                    'COMPLETED' as const,
                    'RETURNED' as const,
                    'COMPLAINED' as const,
                  ],
                },
                updatedAt: { gte: startDate, lte: endDate },
              },
              {
                returnRequests: {
                  some: {
                    OR: [
                      { createdAt: { gte: startDate, lte: endDate } },
                      { resolvedAt: { gte: startDate, lte: endDate } },
                      { updatedAt: { gte: startDate, lte: endDate } },
                    ],
                  },
                },
              },
            ],
          }
        : {}

    // STORE_ADMIN scope isolation — restrict all queries to their own store
    const isStoreAdmin =
      session.user.role === 'STORE_ADMIN' || session.user.role === 'STORE_SALES'
    const queryStoreId = searchParams.get('storeId')
    let storeId: string | undefined = undefined

    if (isStoreAdmin) {
      let userStoreId = (session.user as { storeId?: string }).storeId
      if (!userStoreId && session.user.id) {
        const u = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { storeId: true },
        })
        userStoreId = u?.storeId || undefined
      }
      storeId = userStoreId || 'none'
    } else if (session.user.role === 'SUPER_ADMIN') {
      storeId =
        queryStoreId &&
        queryStoreId !== 'ALL' &&
        queryStoreId !== 'PLATFORM_COMMISSION'
          ? queryStoreId
          : undefined
    }

    // Shared store scope filter for order-level queries
    const storeScope = storeId ? { storeId } : {}

    // PARALLEL BATCH 1: Revenue orders + Order stats
    const [orders, orderStats] = await Promise.all([
      prisma.order.findMany({
        where: {
          status: { in: [...REVENUE_STATUSES] },
          ...orderDateWhereClause,
          ...storeScope,
        },
        include: {
          store: {
            select: {
              defaultPackingFee: true,
            },
          },
          voucher: {
            select: {
              id: true,
              storeId: true,
            },
          },
          payment: {
            select: {
              method: true,
              notes: true,
            },
          },
          items: {
            include: {
              service: true,
              product: {
                include: {
                  variants: {
                    select: {
                      id: true,
                      name: true,
                      costPrice: true,
                    },
                  },
                },
              },
              rentalItem: true,
            },
          },
          returnRequests: {
            select: {
              status: true,
              type: true,
              description: true,
            },
          },
        },
      }),
      prisma.order.groupBy({
        by: ['status'],
        where: { ...orderDateWhereClause, ...storeScope },
        _count: true,
      }),
    ])

    let totalRevenue = 0
    let totalGrossRevenue = 0
    let totalCOGS = 0
    let totalPlatformCommission = 0
    let totalPackingCost = 0
    let totalVoucherDiscount = 0
    let totalShippingCost = 0
    let totalInsuranceFee = 0
    let totalPph23Withheld = 0
    let totalVatOutput = 0
    let totalGatewayFee = 0
    let totalCompletedUnits = 0
    const totalMaintenanceFee = 0

    const revenueByCategory = {
      JASA: 0,
      SPAREPART: 0,
      SEWA: 0,
    }

    const trendMap = new Map<
      string,
      {
        label: string
        grossRevenue: number
        netProfit: number
        ordersCount: number
      }
    >()

    orders.forEach((order) => {
      totalRevenue += order.total
      const orderCommission = order.commissionAmount ?? 0
      // Voucher diskon hanya memotong laba toko jika diterbitkan mandiri oleh toko cabang bersangkutan.
      // Jika voucher platform / marketplace (storeId null / berbeda), potongan harga disubsidi platform sehingga bukan beban toko.
      const isStoreVoucher = Boolean(
        (order as any).voucher?.storeId &&
        (order as any).voucher?.storeId === order.storeId
      )
      const orderDiscount = isStoreVoucher ? (order.discountAmount ?? 0) : 0
      totalPlatformCommission += orderCommission
      totalVoucherDiscount += orderDiscount
      totalShippingCost += order.shippingCost ?? 0
      totalInsuranceFee += order.insuranceFee ?? 0
      totalPph23Withheld += (order as { pph23Amount?: number }).pph23Amount ?? 0
      totalVatOutput += order.tax ?? 0

      // Biaya packing default toko (konfirmasi parameter: Rp 5.000 flat)
      const packingFee = order.store?.defaultPackingFee ?? 5000
      totalPackingCost += packingFee

      // Kalkulasi Biaya Gateway Dinamis
      const gatewayFeeRes = calculatePaymentGatewayFee(
        order.payment?.method || 'MIDTRANS',
        order.total,
        order.payment?.notes
      )
      totalGatewayFee += gatewayFeeRes.feeAmount

      let orderItemGross = 0
      let orderItemCost = 0

      const orderReturns = Array.isArray((order as any).returnRequests)
        ? (order as any).returnRequests
        : []
      const hasActiveOrderReturn = orderReturns.some((r: any) =>
        ['PENDING', 'IN_REVIEW', 'APPROVED'].includes(r.status)
      )
      const hasRejectedOrderReturn = orderReturns.some(
        (r: any) => r.status === 'REJECTED'
      )
      const hasAnyReturnableLeft =
        order.items.length > 0 &&
        order.items.some(
          (it: any) =>
            getRemainingReturnableQuantityForItem(
              it,
              orderReturns,
              order as any
            ) > 0
        )
      const isOrderSettledByReject = Boolean(
        hasRejectedOrderReturn && !hasActiveOrderReturn && !hasAnyReturnableLeft
      )

      const isOrderFullySettled = Boolean(
        (order.status === 'COMPLETED' && !hasActiveOrderReturn) ||
        isOrderSettledByReject
      )

      order.items.forEach((item) => {
        const itemQuantity = item.quantity || 1
        const itemGross = item.price * itemQuantity
        const itemCost = resolveOrderItemCostPrice(item as any) * itemQuantity

        orderItemGross += itemGross
        orderItemCost += itemCost
        totalGrossRevenue += itemGross
        totalCOGS += itemCost

        if (isOrderFullySettled) {
          totalCompletedUnits += itemQuantity
        }

        if (item.service) {
          revenueByCategory.JASA += itemGross
        } else if (item.product) {
          revenueByCategory.SPAREPART += itemGross
        } else if (item.rentalItem) {
          const rentalDays = item.rentalDays || 1
          const rentalGross = item.price * rentalDays
          revenueByCategory.SEWA += rentalGross
        }
      })

      // Hitung Laba Bersih Order ini untuk Tren
      const orderGrossProfit = orderItemGross - orderItemCost
      const orderNetProfit =
        orderGrossProfit - (orderCommission + packingFee + orderDiscount)

      // Kumpulkan ke Sales Trend Map (Timeline Analysis)
      const orderDate = new Date(order.completedAt || order.createdAt)
      const dateKey = orderDate.toISOString().slice(0, 10)
      const dateLabel = new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'short',
      }).format(orderDate)

      const existingTrend = trendMap.get(dateKey) || {
        label: dateLabel,
        grossRevenue: 0,
        netProfit: 0,
        ordersCount: 0,
      }
      existingTrend.grossRevenue += orderItemGross
      existingTrend.netProfit += orderNetProfit
      existingTrend.ordersCount += 1
      trendMap.set(dateKey, existingTrend)
    })

    const salesTrend = Array.from(trendMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, val]) => ({
        date,
        label: val.label,
        grossRevenue: val.grossRevenue,
        netProfit: val.netProfit,
        ordersCount: val.ordersCount,
      }))

    const totalGrossProfit = totalGrossRevenue - totalCOGS
    const grossMarginPct =
      totalGrossRevenue > 0
        ? Number(((totalGrossProfit / totalGrossRevenue) * 100).toFixed(2))
        : 0

    // Beban e-commerce: Komisi Platform + Packing + Diskon Voucher + Gateway + Maintenance
    const totalEcommerceExpenses =
      totalPlatformCommission + totalPackingCost + totalVoucherDiscount
    const totalNetProfit = Math.max(
      0,
      totalGrossProfit - totalEcommerceExpenses
    )
    const netMarginPct =
      totalGrossRevenue > 0
        ? Number(((totalNetProfit / totalGrossRevenue) * 100).toFixed(2))
        : 0

    const ordersByStatus = {
      PENDING_PAYMENT: 0,
      PAID: 0,
      IN_PROGRESS: 0,
      SHIPPED: 0,
      COMPLETED: 0,
      CANCELLED: 0,
      RETURNED: 0,
      COMPLAINED: 0,
    }
    orderStats.forEach((stat) => {
      if (stat.status in ordersByStatus) {
        ordersByStatus[stat.status as keyof typeof ordersByStatus] = stat._count
      }
    })
    const totalOrders = Object.values(ordersByStatus).reduce(
      (sum, count) => sum + count,
      0
    )

    // PARALLEL BATCH 2: All independent queries
    const [
      totalCustomers,
      newCustomers,
      customersWithOrders,
      productStats,
      lowStockProducts,
      totalProducts,
      lowStockCount,
      outOfStockCount,
      totalStores,
      activeStores,
      topStores,
      activeWarranties,
      expiredWarranties,
      totalWarranties,
      returnClaims,
      returnStats,
      complaintStats,
      resolvedComplaints,
      recentComplaints,
      recentOrders,
    ] = await Promise.all([
      prisma.user.count({ where: { role: 'CUSTOMER' } }),
      prisma.user.count({ where: { role: 'CUSTOMER', ...dateFilter } }),
      prisma.user.count({
        where: { role: 'CUSTOMER', orders: { some: storeScope } },
      }),
      prisma.orderItem.groupBy({
        by: ['productId'],
        where: {
          productId: { not: null },
          order: {
            status: 'COMPLETED',
            returnRequests: {
              none: {
                status: { in: ['PENDING', 'IN_REVIEW', 'APPROVED'] },
              },
            },
            ...orderDateWhereClause,
            ...storeScope,
          },
        },
        _sum: { quantity: true, subtotal: true },
        _count: true,
      }),
      prisma.product.findMany({
        where: {
          stock: { lt: 10 },
          isActive: true,
          ...(storeId ? { storeId } : {}),
        },
        select: { id: true, name: true, stock: true, images: true },
        orderBy: { stock: 'asc' },
        take: 10,
      }),
      prisma.product.count({ where: storeId ? { storeId } : {} }),
      prisma.product.count({
        where: {
          stock: { lt: 10 },
          isActive: true,
          ...(storeId ? { storeId } : {}),
        },
      }),
      prisma.product.count({
        where: { stock: 0, isActive: true, ...(storeId ? { storeId } : {}) },
      }),
      prisma.store.count({ where: storeId ? { id: storeId } : {} }),
      prisma.store.count({
        where: { isActive: true, ...(storeId ? { id: storeId } : {}) },
      }),
      prisma.store.findMany({
        where: { isActive: true, ...(storeId ? { id: storeId } : {}) },
        select: {
          id: true,
          name: true,
          companyName: true,
          city: true,
          rating: true,
          totalReview: true,
          totalSales: true,
          commissionRate: true,
          isOwnerStore: true,
        },
        orderBy: [
          { totalReview: 'desc' },
          { rating: 'desc' },
          { totalSales: 'desc' },
        ],
        take: 20,
      }),
      prisma.warranty.count({
        where: { isActive: true, endDate: { gte: new Date() } },
      }),
      prisma.warranty.count({ where: { endDate: { lt: new Date() } } }),
      prisma.warranty.count(),
      prisma.returnRequest.count({
        where: { ...dateFilter, ...(storeId ? { order: { storeId } } : {}) },
      }),
      prisma.returnRequest.groupBy({
        by: ['status'],
        where: { ...dateFilter, ...(storeId ? { order: { storeId } } : {}) },
        _count: true,
      }),
      prisma.complaint.groupBy({
        by: ['status'],
        where: { ...dateFilter, ...(storeId ? { order: { storeId } } : {}) },
        _count: true,
      }),
      prisma.complaint.findMany({
        where: {
          status: 'RESOLVED',
          resolvedAt: { not: null },
          ...dateFilter,
          ...(storeId ? { order: { storeId } } : {}),
        },
        select: { createdAt: true, resolvedAt: true },
      }),
      prisma.complaint.findMany({
        where: { ...dateFilter, ...(storeId ? { order: { storeId } } : {}) },
        include: {
          user: { select: { name: true, email: true } },
          order: { select: { orderNumber: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      prisma.order.findMany({
        where: { ...orderDateWhereClause, ...storeScope },
        include: {
          store: { select: { defaultPackingFee: true } },
          user: { select: { name: true, email: true } },
          items: {
            include: {
              product: {
                select: {
                  name: true,
                  costPrice: true,
                  variants: {
                    select: {
                      id: true,
                      name: true,
                      costPrice: true,
                    },
                  },
                },
              },
              service: { select: { name: true } },
              rentalItem: { select: { name: true } },
            },
          },
        },
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        take: 100,
      }),
    ])

    // N+1 eliminated: resolve top products via single findMany
    const topProductsSorted = productStats
      .sort((a, b) => (b._sum.subtotal || 0) - (a._sum.subtotal || 0))
      .slice(0, 5)
    const topProductIds = topProductsSorted
      .map((s) => s.productId)
      .filter(Boolean) as string[]
    const productDetails = await prisma.product.findMany({
      where: { id: { in: topProductIds } },
      select: { id: true, name: true, stock: true, images: true },
    })
    const productMap = new Map(productDetails.map((p) => [p.id, p]))
    const topProductsData = topProductsSorted.map((stat) => {
      const product = productMap.get(stat.productId!)
      return {
        id: stat.productId,
        name: product?.name || 'Unknown',
        totalSold: stat._sum.quantity || 0,
        revenue: stat._sum.subtotal || 0,
        stock: product?.stock || 0,
        image: product?.images?.[0] || null,
      }
    })

    // Aggregate return stats
    const returnsByStatus = {
      PENDING: 0,
      IN_REVIEW: 0,
      APPROVED: 0,
      REJECTED: 0,
      COMPLETED: 0,
    }
    returnStats.forEach((stat) => {
      if (stat.status in returnsByStatus) {
        returnsByStatus[stat.status as keyof typeof returnsByStatus] =
          stat._count
      }
    })

    // Aggregate complaint stats
    const complaintsByStatus = {
      OPEN: 0,
      IN_PROGRESS: 0,
      RESOLVED: 0,
      REJECTED: 0,
    }
    complaintStats.forEach((stat) => {
      if (stat.status in complaintsByStatus) {
        complaintsByStatus[stat.status as keyof typeof complaintsByStatus] =
          stat._count
      }
    })
    const totalComplaints = Object.values(complaintsByStatus).reduce(
      (sum, c) => sum + c,
      0
    )

    // Avg resolution time (hours)
    let avgResolutionTime = 0
    if (resolvedComplaints.length > 0) {
      const totalMs = resolvedComplaints.reduce(
        (sum, item) =>
          sum + (item.resolvedAt!.getTime() - item.createdAt.getTime()),
        0
      )
      avgResolutionTime = totalMs / resolvedComplaints.length / (1000 * 60 * 60)
    }

    const warrantyClaimRate =
      totalWarranties > 0
        ? ((returnClaims / totalWarranties) * 100).toFixed(1)
        : '0.0'

    const recentActivityFormatted = recentOrders.map((order) => {
      const isCancelled =
        order.status === 'CANCELLED' ||
        order.status === 'RETURNED' ||
        order.status === 'PENDING_PAYMENT'

      const orderGrossRevenue = isCancelled
        ? 0
        : order.items.reduce(
            (sum, item) => sum + item.price * (item.quantity || 1),
            0
          )
      const orderCOGS = isCancelled
        ? 0
        : order.items.reduce(
            (sum, item) =>
              sum +
              resolveOrderItemCostPrice(item as any) * (item.quantity || 1),
            0
          )
      const orderGrossProfit = isCancelled ? 0 : orderGrossRevenue - orderCOGS
      const orderGrossMarginPct =
        !isCancelled && orderGrossRevenue > 0
          ? Number(((orderGrossProfit / orderGrossRevenue) * 100).toFixed(2))
          : 0
      const orderCommission = isCancelled ? 0 : (order.commissionAmount ?? 0)
      const orderPacking = isCancelled
        ? 0
        : (order.store?.defaultPackingFee ?? 5000)
      const isStoreOrderVoucher = Boolean(
        (order as any).voucher?.storeId &&
        (order as any).voucher?.storeId === order.storeId
      )
      const orderDiscount = isCancelled
        ? 0
        : isStoreOrderVoucher
          ? (order.discountAmount ?? 0)
          : 0
      const orderNetProfit = isCancelled
        ? 0
        : Math.max(
            0,
            orderGrossProfit - (orderCommission + orderPacking + orderDiscount)
          )
      const orderNetMarginPct =
        !isCancelled && orderGrossRevenue > 0
          ? Number(((orderNetProfit / orderGrossRevenue) * 100).toFixed(2))
          : 0

      return {
        ...order,
        financials: {
          grossRevenue: orderGrossRevenue,
          cogs: orderCOGS,
          grossProfit: orderGrossProfit,
          grossMarginPct: orderGrossMarginPct,
          platformCommission: orderCommission,
          packingCost: orderPacking,
          voucherDiscount: orderDiscount,
          shippingCost: isCancelled ? 0 : (order.shippingCost ?? 0),
          insuranceFee: isCancelled ? 0 : (order.insuranceFee ?? 0),
          netProfit: orderNetProfit,
          netMarginPct: orderNetMarginPct,
        },
      }
    })

    // Hitung jumlah penjualan selesai riil per toko & normalisasi rating 0.0 jika belum ada ulasan
    const completedStoreSalesMap = new Map<string, number>()
    if (topStores.length > 0) {
      const storeSalesGroup = await prisma.order.groupBy({
        by: ['storeId'],
        where: {
          storeId: { in: topStores.map((s) => s.id) },
          status: 'COMPLETED',
          returnRequests: {
            none: {
              status: { in: ['PENDING', 'IN_REVIEW', 'APPROVED'] },
            },
          },
          ...orderDateWhereClause,
        },
        _count: true,
      })
      storeSalesGroup.forEach((g) => {
        if (g.storeId) completedStoreSalesMap.set(g.storeId, g._count || 0)
      })
    }

    const normalizedTopStores = topStores
      .map((s) => {
        const hasReviews = (s.totalReview || 0) > 0
        const realSalesCount = completedStoreSalesMap.get(s.id) ?? 0
        return {
          ...s,
          rating: hasReviews ? Number(s.rating || 0) : 0,
          totalSales: realSalesCount > 0 ? realSalesCount : s.totalSales || 0,
        }
      })
      .sort((a, b) => {
        if (b.rating !== a.rating) return b.rating - a.rating
        if ((b.totalReview || 0) !== (a.totalReview || 0))
          return (b.totalReview || 0) - (a.totalReview || 0)
        return (b.totalSales || 0) - (a.totalSales || 0)
      })
      .slice(0, 5)

    // Return comprehensive report data with cache-prevention headers
    const isSuperAdmin = session.user.role === 'SUPER_ADMIN'
    const allStores = ['SUPER_ADMIN', 'ADMIN', 'FINANCE_ADMIN'].includes(
      session.user.role
    )
      ? await prisma.store.findMany({
          where: { isActive: true },
          select: {
            id: true,
            name: true,
            companyName: true,
            city: true,
          },
          orderBy: { name: 'asc' },
        })
      : []

    return NextResponse.json(
      {
        success: true,
        data: {
          userRole: session.user.role,
          isSuperAdmin,
          selectedStoreId: storeId || 'ALL',
          allStores,
          financials: {
            grossRevenue: totalGrossRevenue,
            cogs: totalCOGS,
            grossProfit: totalGrossProfit,
            grossMarginPct,
            totalCompletedUnits,
            storeNetProfit: totalNetProfit,
            platformCommission: totalPlatformCommission,
            netProfit: isSuperAdmin ? totalPlatformCommission : totalNetProfit,
            netMarginPct: isSuperAdmin
              ? totalGrossRevenue > 0
                ? Number(
                    (
                      (totalPlatformCommission / totalGrossRevenue) *
                      100
                    ).toFixed(2)
                  )
                : 0
              : netMarginPct,
            operationalExpenses: {
              platformCommission: totalPlatformCommission,
              gatewayFee: totalGatewayFee,
              packingCost: totalPackingCost,
              voucherDiscount: totalVoucherDiscount,
              shipping: totalShippingCost,
              insurance: totalInsuranceFee,
              total: totalEcommerceExpenses,
            },
            totalPph23Withheld,
            totalVatOutput,
          },
          salesTrend,
          revenue: {
            total: totalRevenue,
            grossRevenue: totalGrossRevenue,
            cogs: totalCOGS,
            grossProfit: totalGrossProfit,
            grossMarginPct,
            netProfit: totalNetProfit,
            netMarginPct,
            byCategory: revenueByCategory,
            storeCount: activeStores,
          },
          orders: {
            total: totalOrders,
            byStatus: ordersByStatus,
          },
          technicians: {
            performance: [],
          },
          customers: {
            total: totalCustomers,
            new: newCustomers,
            withOrders: customersWithOrders,
            activeRate:
              totalCustomers > 0
                ? ((customersWithOrders / totalCustomers) * 100).toFixed(1)
                : '0.0',
          },
          products: {
            topSelling: topProductsData,
            lowStock: lowStockProducts,
            total: totalProducts,
            lowStockCount,
            outOfStockCount,
          },
          stores: {
            total: totalStores,
            active: activeStores,
            topRated: normalizedTopStores,
          },
          mitras: {
            total: totalStores,
            approved: activeStores,
            pending: Math.max(0, totalStores - activeStores),
            topRated: normalizedTopStores.map((s) => ({
              id: s.id,
              businessName: s.name,
              city: s.city,
              rating: s.rating,
              totalReview: s.totalReview,
              totalViews: s.totalSales,
            })),
          },
          warranties: {
            active: activeWarranties,
            expired: expiredWarranties,
            total: totalWarranties,
            claims: returnClaims,
            claimRate: warrantyClaimRate,
          },
          tickets: {
            total: totalComplaints + returnClaims,
            byStatus: {
              OPEN: complaintsByStatus.OPEN,
              PENDING_APPROVAL: returnsByStatus.PENDING,
              APPROVED: returnsByStatus.APPROVED,
              REJECTED: complaintsByStatus.REJECTED + returnsByStatus.REJECTED,
              RESOLVED: complaintsByStatus.RESOLVED + returnsByStatus.COMPLETED,
              CLOSED: complaintsByStatus.RESOLVED,
            },
            avgResolutionTime: avgResolutionTime.toFixed(1),
            recent: recentComplaints.map((c) => ({
              id: c.id,
              subject: c.subject,
              status: c.status,
              createdAt: c.createdAt.toISOString(),
              user: c.user,
              order: c.order,
            })),
          },
          complaints: {
            total: totalComplaints,
            byStatus: complaintsByStatus,
            avgResolutionTime: avgResolutionTime.toFixed(1),
            recent: recentComplaints,
          },
          returns: {
            total: returnClaims,
            byStatus: returnsByStatus,
          },
          recentActivity: recentActivityFormatted,
        },
      },
      {
        headers: {
          'Cache-Control':
            'no-store, no-cache, must-revalidate, proxy-revalidate',
          Pragma: 'no-cache',
          Expires: '0',
        },
      }
    )
  } catch (error) {
    console.error('Error fetching report data:', error)
    return NextResponse.json(
      { error: 'Failed to fetch report data' },
      { status: 500 }
    )
  }
}
