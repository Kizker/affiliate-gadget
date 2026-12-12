import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import { isAdminStaffRole } from '@/lib/dashboard-utils'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const fetchCache = 'force-no-store'

const NO_CACHE_HEADERS = {
  'Cache-Control':
    'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
  Pragma: 'no-cache',
  Expires: '0',
}

// GET - Get all orders for admin with pagination, search, and claim filter
export async function GET(request: Request) {
  try {
    const session = await auth()
    if (!session?.user?.email) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401, headers: NO_CACHE_HEADERS }
      )
    }

    // Check if user is admin, staff, or technician
    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
    })

    const allowedOrderRoles = [
      'SUPER_ADMIN',
      'STORE_ADMIN',
      'STORE_SALES',
      'AFTER_SALES',
      'TECHNICIAN',
    ]
    if (!user || !allowedOrderRoles.includes(user.role)) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403, headers: NO_CACHE_HEADERS }
      )
    }

    // Auto-cancel any overdue (>24h) pending orders before querying
    const { batchCancelExpiredOrders } = await import('@/lib/order-expiration')
    await batchCancelExpiredOrders().catch((err) => {
      console.error(
        '[Admin Orders API] Error running batchCancelExpiredOrders:',
        err
      )
    })

    // Parse query parameters (clamped against DoS)
    const { searchParams } = new URL(request.url)
    const page = Math.max(1, parseInt(searchParams.get('page') || '1') || 1)
    const limit = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get('limit') || '10') || 10)
    )
    const search = searchParams.get('search') || ''
    const type = searchParams.get('type') || ''
    const status = searchParams.get('status') || ''
    const claimFilter = searchParams.get('claim') || 'all' // 'mine', 'unclaimed', 'all'

    const skip = (page - 1) * limit

    // Build where clause using structured AND array
    const andConditions: import('@prisma/client').Prisma.OrderWhereInput[] = []

    const emptyResponse = () =>
      NextResponse.json(
        {
          orders: [],
          pagination: { total: 0, page, limit, totalPages: 0 },
          stats: {
            total: 0,
            pendingPayment: 0,
            paid: 0,
            inProgress: 0,
            completed: 0,
            cancelled: 0,
          },
        },
        { headers: NO_CACHE_HEADERS }
      )

    // 1. Strict multi-tenant scoping per role
    if (user.role === 'STORE_ADMIN' || user.role === 'STORE_SALES') {
      if (!user.storeId) {
        return emptyResponse()
      }
      andConditions.push({
        OR: [
          { storeId: user.storeId },
          { items: { some: { product: { storeId: user.storeId } } } },
        ],
      })
    } else if (user.role === 'AFTER_SALES') {
      const groups = await prisma.storeGroup.findMany({
        where: { afterSalesUserId: user.id },
        include: { stores: { select: { id: true } } },
      })
      const storeIds = Array.from(
        new Set(groups.flatMap((g) => g.stores.map((s) => s.id)))
      )
      if (storeIds.length === 0) {
        return emptyResponse()
      }
      andConditions.push({
        OR: [
          { storeId: { in: storeIds } },
          { items: { some: { product: { storeId: { in: storeIds } } } } },
        ],
      })
    } else if (user.role === 'TECHNICIAN') {
      const technician = await prisma.technician.findUnique({
        where: { userId: user.id },
      })
      if (!technician) {
        return emptyResponse()
      }
      andConditions.push({ technicianId: technician.id })
      andConditions.push({ items: { some: { serviceId: { not: null } } } })
    }

    // 2. Search filter (Order number, customer name, email, phone, or product name)
    if (search) {
      andConditions.push({
        OR: [
          { orderNumber: { contains: search, mode: 'insensitive' } },
          { user: { name: { contains: search, mode: 'insensitive' } } },
          { user: { email: { contains: search, mode: 'insensitive' } } },
          { user: { phone: { contains: search, mode: 'insensitive' } } },
          {
            items: {
              some: {
                product: { name: { contains: search, mode: 'insensitive' } },
              },
            },
          },
        ],
      })
    }

    // 3. Status filter
    if (status && status !== 'all' && status !== 'ALL') {
      andConditions.push({
        status: status as any,
      })
    }

    // 4. Date Range filter (startDate & endDate)
    const startDate = searchParams.get('startDate')
    const endDate = searchParams.get('endDate')
    if (startDate && endDate) {
      const s = new Date(startDate)
      const e = new Date(endDate)
      if (!isNaN(s.getTime()) && !isNaN(e.getTime())) {
        andConditions.push({
          createdAt: {
            gte: s,
            lte: e,
          },
        })
      }
    }

    // 5. Type filter (for Superadmin)
    if (user.role === 'SUPER_ADMIN' && type && type !== 'all') {
      if (type === 'service') {
        andConditions.push({ items: { some: { serviceId: { not: null } } } })
      } else if (type === 'sparepart') {
        andConditions.push({ items: { some: { productId: { not: null } } } })
      } else if (type === 'rental') {
        andConditions.push({ items: { some: { rentalItemId: { not: null } } } })
      }
    }

    const where: import('@prisma/client').Prisma.OrderWhereInput =
      andConditions.length > 0 ? { AND: andConditions } : {}

    // Get total count for pagination
    const total = await prisma.order.count({ where })
    const totalPages = Math.ceil(total / limit)

    // Get orders with pagination
    let orders: any[]
    const orderIncludeBase = {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          address: true,
          city: true,
          province: true,
          postalCode: true,
          addresses: {
            orderBy: { isDefault: 'desc' as const },
            take: 1,
            select: {
              recipientName: true,
              phone: true,
              fullAddress: true,
              city: true,
              province: true,
              district: true,
              village: true,
              postalCode: true,
            },
          },
        },
      },
      store: {
        select: {
          id: true,
          name: true,
          companyName: true,
          taxId: true,
          address: true,
          city: true,
          province: true,
          postalCode: true,
          groupId: true,
          group: {
            select: {
              id: true,
              name: true,
              afterSalesUserId: true,
            },
          },
        },
      },
      payment: {
        select: {
          status: true,
          method: true,
          amount: true,
        },
      },
      claimedBy: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      paymentRequestedBy: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      technicianPaymentRequestedBy: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      technician: {
        include: {
          user: {
            select: {
              name: true,
            },
          },
        },
      },
      items: {
        include: {
          product: {
            select: {
              id: true,
              name: true,
              brand: true,
              images: true,
              category: true,
              price: true,
            },
          },
          service: {
            select: {
              name: true,
            },
          },
          rentalItem: {
            select: {
              name: true,
              images: true,
            },
          },
        },
      },
    }

    try {
      orders = await prisma.order.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        include: {
          ...orderIncludeBase,
          returnRequests: {
            select: {
              id: true,
              status: true,
              type: true,
              reason: true,
              reasonLabel: true,
              returnTrackingNumber: true,
              returnCourier: true,
              storeResponse: true,
              packageReceivedAt: true,
              qcStatus: true,
              qcNotes: true,
              bankName: true,
              bankAccountNumber: true,
              bankAccountName: true,
              refundAmount: true,
              resolvedAt: true,
              createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
          },
        },
      })
    } catch (findOrdersErr: any) {
      if (
        findOrdersErr?.message?.includes('packageReceivedAt') ||
        findOrdersErr?.name === 'PrismaClientValidationError'
      ) {
        orders = await prisma.order.findMany({
          where,
          skip,
          take: limit,
          orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
          include: {
            ...orderIncludeBase,
            returnRequests: {
              select: {
                id: true,
                status: true,
                type: true,
                reason: true,
                reasonLabel: true,
                returnTrackingNumber: true,
                returnCourier: true,
                storeResponse: true,
                bankName: true,
                bankAccountNumber: true,
                bankAccountName: true,
                refundAmount: true,
                resolvedAt: true,
                createdAt: true,
              },
              orderBy: { createdAt: 'desc' },
            },
          },
        })
      } else {
        throw findOrdersErr
      }
    }

    // Get stats for tabs - filtered by role
    // Build base stats filter based on role
    interface StatsWhereInput {
      claimedById?: string | null
      technicianId?: string
      items?: {
        some: {
          serviceId?: { not: null } | null
        }
      }
      paymentRequestedById?: { not: null }
      technicianPaymentRequestedById?: { not: null }
      OR?: import('@prisma/client').Prisma.OrderWhereInput[]
    }

    const baseStatsWhere: StatsWhereInput = {}

    // Apply role-based filtering to stats
    if (user.role === 'ADMIN') {
      // ADMIN only counts sparepart/rental orders
      baseStatsWhere.items = { some: { serviceId: null } }
    } else if (user.role === 'STORE_ADMIN') {
      // STORE_ADMIN only counts their store orders
      if (user.storeId) {
        baseStatsWhere.OR = [
          { storeId: user.storeId },
          { items: { some: { product: { storeId: user.storeId } } } },
        ]
      }
    } else if (user.role === 'TECHNICIAN') {
      // TECHNICIAN only counts their service orders
      const technician = await prisma.technician.findUnique({
        where: { userId: user.id },
      })
      if (technician) {
        baseStatsWhere.technicianId = technician.id
      }
      baseStatsWhere.items = { some: { serviceId: { not: null } } }
    }

    const [
      totalOrders,
      myOrders,
      unclaimedOrders,
      pendingPaymentRequests,
      pendingTechnicianPaymentRequests,
    ] = await Promise.all([
      prisma.order.count({ where: baseStatsWhere }),
      prisma.order.count({
        where: { ...baseStatsWhere, claimedById: user.id },
      }),
      prisma.order.count({ where: { ...baseStatsWhere, claimedById: null } }),
      prisma.order.count({ where: { paymentRequestedById: { not: null } } }),
      prisma.order.count({
        where: { technicianPaymentRequestedById: { not: null } },
      }),
    ])

    // Enrich returnRequests dengan data kedatangan fisik & status QC langsung dari PostgreSQL
    let rawQcData: any[] = []
    try {
      rawQcData = await prisma.$queryRawUnsafe(
        `SELECT id, "packageReceivedAt", "qcStatus", "qcNotes" FROM "return_requests"`
      )
    } catch {
      rawQcData = []
    }
    const qcMap = new Map(rawQcData.map((q: any) => [q.id, q]))

    const enrichedOrders = orders.map((o: any) => ({
      ...o,
      returnRequests: (o.returnRequests || []).map((r: any) => {
        const qc = qcMap.get(r.id)
        const hasArrivalMarker = r.storeResponse?.includes(
          '[Paket Fisik Tiba di Cabang]'
        )
        return {
          ...r,
          packageReceivedAt: r.packageReceivedAt
            ? new Date(r.packageReceivedAt).toISOString()
            : qc?.packageReceivedAt
              ? new Date(qc.packageReceivedAt).toISOString()
              : hasArrivalMarker
                ? r.createdAt
                : null,
          qcStatus:
            r.qcStatus || qc?.qcStatus || (hasArrivalMarker ? 'IN_QC' : null),
          qcNotes:
            r.qcNotes ||
            qc?.qcNotes ||
            (hasArrivalMarker
              ? r.storeResponse?.match(/Catatan QC:\s*([^\n]+)/)?.[1]?.trim() ||
                null
              : null),
        }
      }),
    }))

    return NextResponse.json(
      {
        orders: enrichedOrders,
        pagination: {
          page,
          limit,
          total,
          totalPages,
        },
        stats: {
          total: totalOrders,
          mine: myOrders,
          unclaimed: unclaimedOrders,
          pendingPaymentRequests: pendingPaymentRequests,
          pendingTechnicianPaymentRequests: pendingTechnicianPaymentRequests,
        },
        currentUserId: user.id,
        currentUserRole: user.role,
      },
      { headers: NO_CACHE_HEADERS }
    )
  } catch (error) {
    console.error('Error fetching orders:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500, headers: NO_CACHE_HEADERS }
    )
  }
}
