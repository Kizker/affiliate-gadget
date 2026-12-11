import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
export const revalidate = 0
import { auth } from '@/auth'
import prisma from '@/lib/db'
import { isAdminStaffRole } from '@/lib/dashboard-utils'
import {
  getStoreWithdrawals,
  getTotalWithdrawn,
} from '@/lib/store-withdrawal-store'
import { checkBankAccountCooldown } from '@/lib/withdrawal-security'
import {
  calculatePaymentGatewayFee,
  calculateMaintenanceFee,
} from '@/lib/tax/tax-engine'

import {
  PLATFORM_COMMISSION_RATE,
  GATEWAY_FEE_PER_TRANSACTION,
  ACTIVE_ORDER_STATUSES,
  ESCROW_STATUSES,
  SUPERADMIN_HOLDING_STORE_IDS,
  SUPERADMIN_HOLDING_BANK_ACCOUNT,
} from '@/lib/finance-constants'
import {
  resolveOrderItemCostPrice,
  calculateRejectedReturnShareRatio,
  getRemainingReturnableQuantityForItem,
  doesReturnMatchOrderItem,
  extractReturnedQuantityFromDescription,
} from '@/lib/order-return-utils'
import { resolveReturnShippingCosts } from '@/lib/shipping/return-shipping'
import {
  getTaxConfigData,
  calculateActiveTaxesForOrder,
  OrderTaxLineItem,
} from '@/lib/tax/tax-config-store'

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount)
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth()

    if (!session?.user || !isAdminStaffRole(session.user.role)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    // Strict RBAC: Only STORE_ADMIN (own store), SUPER_ADMIN, and FINANCE_ADMIN may access finance books (not STORE_SALES)
    const isStoreStaff = session.user.role === 'STORE_ADMIN'

    // Strict multi-tenant isolation: Store Admin can ONLY view their own store finances
    let targetStoreId: string | undefined = undefined

    if (isStoreStaff) {
      let userStoreId = (session.user as { storeId?: string }).storeId
      if (!userStoreId && session.user.id) {
        const u = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { storeId: true },
        })
        userStoreId = u?.storeId || undefined
      }

      if (!userStoreId && session.user.email) {
        const s = await prisma.store.findFirst({
          where: {
            OR: [
              { email: session.user.email },
              { users: { some: { id: session.user.id } } },
            ],
          },
          select: { id: true },
        })
        userStoreId = s?.id || undefined
      }

      if (!userStoreId) {
        return NextResponse.json(
          { error: 'Toko cabang belum terhubung' },
          { status: 403 }
        )
      }

      // Strictly lock to user's store - NEVER allow overriding via searchParams query!
      targetStoreId = userStoreId
    } else if (
      session.user.role === 'SUPER_ADMIN' ||
      session.user.role === 'FINANCE_ADMIN'
    ) {
      const qStoreId = searchParams.get('storeId')
      if (
        qStoreId === 'PLATFORM_COMMISSION' ||
        qStoreId === 'ALL' ||
        !qStoreId
      ) {
        targetStoreId = undefined
      } else {
        targetStoreId = qStoreId
      }
    } else {
      // Other roles cannot access finance
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const rawStoreParam = searchParams.get('storeId')
    const isPlatformCommissionOnly =
      session.user.role === 'SUPER_ADMIN' &&
      (!rawStoreParam || rawStoreParam === 'PLATFORM_COMMISSION')
    const isConsolidated =
      !targetStoreId &&
      session.user.role === 'SUPER_ADMIN' &&
      rawStoreParam === 'ALL'

    let targetStore: any = null

    if (isPlatformCommissionOnly) {
      targetStore = {
        id: 'PLATFORM_COMMISSION',
        name: 'Pendapatan Platform Saja (Kas Komisi)',
        companyName: `${SUPERADMIN_HOLDING_BANK_ACCOUNT.companyName} (Kas Komisi Platform)`,
        taxId: '01.000.890.1-011.000',
        city: 'Holding Platform',
        bankAccounts: [
          {
            ...SUPERADMIN_HOLDING_BANK_ACCOUNT,
            storeId: 'PLATFORM_COMMISSION',
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ],
      }
    } else if (targetStoreId) {
      targetStore = await prisma.store.findUnique({
        where: { id: targetStoreId },
        include: {
          bankAccounts: {
            orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
          },
        },
      })
    } else if (isConsolidated) {
      targetStore = {
        id: 'ALL',
        name: 'Konsolidasi Seluruh Toko',
        companyName: `${SUPERADMIN_HOLDING_BANK_ACCOUNT.companyName} (Holding Multi-PT)`,
        taxId: '01.000.890.1-011.000',
        city: 'Nasional (Seluruh Cabang)',
        bankAccounts: [
          {
            ...SUPERADMIN_HOLDING_BANK_ACCOUNT,
            storeId: 'ALL',
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ],
      }
    }

    // Filter order berdasarkan storeId (isolasi ketat per PT Toko Cabang)
    const storeWhereClause = targetStoreId
      ? {
          OR: [
            { storeId: targetStoreId },
            { items: { some: { product: { storeId: targetStoreId } } } },
          ],
        }
      : {}

    // Filter tanggal (Periode: hari ini, minggu ini, bulan ini, tahun ini, per bulan)
    const startDateParam = searchParams.get('startDate')
    const endDateParam = searchParams.get('endDate')

    let s: Date | undefined
    let e: Date | undefined

    if (startDateParam && endDateParam) {
      const parsedS = new Date(startDateParam)
      const parsedE = new Date(endDateParam)
      if (!isNaN(parsedS.getTime()) && !isNaN(parsedE.getTime())) {
        s = parsedS
        e = parsedE
      }
    }

    const dateWhereClause =
      s && e
        ? {
            OR: [
              // Pesanan yang dibuat pada rentang tanggal
              { createdAt: { gte: s, lte: e } },
              // Pesanan yang diselesaikan pada rentang tanggal
              { completedAt: { gte: s, lte: e } },
              // Pesanan aktif / selesai / retur / dikirim yang diupdate pada rentang tanggal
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
                updatedAt: { gte: s, lte: e },
              },
              // Pesanan dengan aktivitas pengajuan/QC/penyelesaian retur atau refund pada rentang tanggal
              {
                returnRequests: {
                  some: {
                    OR: [
                      { createdAt: { gte: s, lte: e } },
                      { resolvedAt: { gte: s, lte: e } },
                      { updatedAt: { gte: s, lte: e } },
                    ],
                  },
                },
              },
            ],
          }
        : {}

    const orderAndConditions: any[] = []
    if (Object.keys(storeWhereClause).length > 0) {
      orderAndConditions.push(storeWhereClause)
    }
    if (Object.keys(dateWhereClause).length > 0) {
      orderAndConditions.push(dateWhereClause)
    }

    // Ambil semua order terkait yang relevan secara paralel
    const [
      orders,
      allStores,
      allTimeCompletedAggResult,
      allTimeCompletedRefundsAggResult,
      allTimeRejectedEscrowOrders,
    ] = await Promise.all([
      prisma.order.findMany({
        where: {
          status: { in: [...ACTIVE_ORDER_STATUSES, 'RETURNED'] },
          ...(orderAndConditions.length > 0 ? { AND: orderAndConditions } : {}),
        },
        include: {
          user: {
            select: {
              name: true,
              email: true,
              phone: true,
            },
          },
          store: {
            select: {
              id: true,
              name: true,
              companyName: true,
            },
          },
          payment: {
            select: {
              method: true,
              status: true,
              notes: true,
            },
          },
          items: {
            select: {
              id: true,
              productId: true,
              quantity: true,
              price: true,
              costPrice: true,
              subtotal: true,
              variantId: true,
              variantName: true,
              product: {
                select: {
                  id: true,
                  name: true,
                  costPrice: true,
                  images: true,
                  brand: true,
                  variants: {
                    select: {
                      id: true,
                      name: true,
                      costPrice: true,
                    },
                  },
                },
              },
            },
          },
          returnRequests: {
            where: {
              status: {
                in: [
                  'PENDING',
                  'IN_REVIEW',
                  'APPROVED',
                  'COMPLETED',
                  'REJECTED',
                ],
              },
            },
            select: {
              id: true,
              status: true,
              type: true,
              description: true,
              refundAmount: true,
              reason: true,
              bankName: true,
              bankAccountNumber: true,
              bankAccountName: true,
              returnCourier: true,
              returnTrackingNumber: true,
              returnShippingCost: true,
              replacementShippingCost: true,
              createdAt: true,
              updatedAt: true,
              resolvedAt: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      session.user.role === 'SUPER_ADMIN'
        ? prisma.store.findMany({
            select: {
              id: true,
              name: true,
              companyName: true,
              city: true,
            },
            where: { isActive: true },
          })
        : Promise.resolve([]),
      // All-time completed orders for calculating true live withdrawable balance
      // Pesanan berstatus COMPLETED dan tidak ada klaim retur aktif dananya langsung cair ke saldo toko!
      prisma.order.aggregate({
        where: {
          status: 'COMPLETED',
          returnRequests: {
            none: {
              status: { in: ['PENDING', 'IN_REVIEW', 'APPROVED'] },
            },
          },
          ...storeWhereClause,
        },
        _sum: {
          subtotal: true,
          discountAmount: true,
          commissionAmount: true,
        },
        _count: {
          _all: true,
        },
      }),
      // All-time completed refunds (hanya dari order berstatus COMPLETED agar tidak memotong saldo dari order RETURNED/ESCROW)
      prisma.returnRequest.aggregate({
        where: {
          status: 'COMPLETED',
          type: 'REFUND',
          order: {
            status: 'COMPLETED',
            returnRequests: {
              none: {
                status: { in: ['PENDING', 'IN_REVIEW', 'APPROVED'] },
              },
            },
            ...storeWhereClause,
          },
        },
        _sum: {
          refundAmount: true,
        },
      }),
      // All-time escrow orders (e.g. SHIPPED / multi-item cart) yang memiliki tiket retur REJECTED:
      // Porsi barang yang ditolak langsung dilepas dari Escrow ke Saldo Siap Cair!
      prisma.order.findMany({
        where: {
          AND: [
            {
              OR: [
                { status: { in: ESCROW_STATUSES as any } },
                {
                  status: 'COMPLETED',
                  returnRequests: {
                    some: {
                      status: { in: ['PENDING', 'IN_REVIEW', 'APPROVED'] },
                    },
                  },
                },
              ],
            },
            {
              returnRequests: {
                some: { status: 'REJECTED' },
              },
            },
            ...(Object.keys(storeWhereClause).length > 0
              ? [storeWhereClause]
              : []),
          ],
        },
        select: {
          total: true,
          subtotal: true,
          discountAmount: true,
          commissionAmount: true,
          taxDetails: true,
          payment: { select: { method: true } },
          items: {
            select: {
              id: true,
              productId: true,
              quantity: true,
              price: true,
              variantName: true,
              product: { select: { id: true, name: true } },
            },
          },
          returnRequests: {
            select: {
              status: true,
              type: true,
              description: true,
              refundAmount: true,
              returnCourier: true,
              returnTrackingNumber: true,
              returnShippingCost: true,
              replacementShippingCost: true,
            },
          },
        },
      }),
    ])

    const allTimeCompletedAgg = allTimeCompletedAggResult as any
    const allTimeCompletedRefundsAgg =
      (allTimeCompletedRefundsAggResult as any) || {
        _sum: { refundAmount: 0 },
      }

    // Hitung Metrik Finansial
    let grossRevenue = 0
    let platformCommission = 0
    let completedNetRevenue = 0
    let escrowBalance = 0
    let totalUnitsSold = 0
    let totalVatOutput = 0
    const totalPph23Withheld = 0
    let totalVatOnCommission = 0
    let totalGatewayFees = 0
    const totalMaintenanceFees = 0

    // Rincian status kurir & pengiriman untuk Escrow
    const courierBreakdown = {
      paidCount: 0,
      inProgressCount: 0, // Toko packing / Menunggu kurir pickup
      shippedCount: 0, // Kurir sedang dalam perjalanan
      complainedCount: 0, // Ditahan karena komplain
      totalEscrowOrders: 0,
    }

    // List Mutasi Buku Kas
    interface MutationItem {
      id: string
      refNumber: string
      title: string
      subtitle: string
      type: 'INCOME' | 'EXPENSE' | 'ESCROW' | 'PAYOUT'
      category:
        | 'SALE'
        | 'COMMISSION'
        | 'WITHDRAWAL'
        | 'ESCROW'
        | 'PPH23'
        | 'GATEWAY'
        | 'MAINTENANCE'
      categoryLabel: string
      amount: number
      date: string
      rawDate: Date
      status: 'SETTLED' | 'PENDING' | 'SUCCESS'
      statusLabel: string
      orderStatus?: string
      courierInfo?: string
      trackingNumber?: string | null
      items?: any[]
      breakdown?: any
    }

    const taxConfig = getTaxConfigData()
    const mutations: MutationItem[] = []

    orders.forEach((order) => {
      const orderTotal = order.total || 0
      const orderSubtotal = order.subtotal || 0
      const commission = order.commissionAmount || 0
      const discount = order.discountAmount || 0
      const subtotalAfterDiscount = Math.max(0, orderSubtotal - discount)

      // Ambil snapshot rincian pajak saat transaksi dibuat (immutable: tidak berubah retroaktif jika status pajak diubah)
      const orderTaxItems = (
        Array.isArray((order as any).taxDetails)
          ? (order as any).taxDetails
          : []
      ) as OrderTaxLineItem[]
      const orderTaxAmount = orderTaxItems.reduce(
        (acc, t) => acc + (t.amount || 0),
        0
      )

      const gatewayFee =
        (order.payment?.method as any) === 'QRIS'
          ? Math.round((order.total || orderSubtotal) * 0.007)
          : GATEWAY_FEE_PER_TRANSACTION

      // Hak bersih toko = subtotal - diskon voucher - komisi platform - biaya gateway - pajak riil transaksi
      const netStoreAmount = Math.max(
        0,
        orderSubtotal - discount - commission - gatewayFee - orderTaxAmount
      )

      // Total unit
      const unitsCount = order.items.reduce(
        (sum, item) => sum + (item.quantity || 1),
        0
      )

      const customerName = order.user?.name || 'Customer'
      const firstProductName =
        order.items[0]?.product?.name || 'Gadget Smartphone'
      const additionalItems =
        order.items.length > 1 ? ` (+${order.items.length - 1} item)` : ''
      const productTitle = `Penjualan ${firstProductName}${additionalItems}`

      const orderSubtotalCalc =
        order.subtotal ||
        order.items.reduce(
          (acc, i) => acc + Number(i.price || 0) * (i.quantity || 1),
          0
        )
      const totalCostPrice = order.items.reduce(
        (acc, i) =>
          acc + resolveOrderItemCostPrice(i as any) * (i.quantity || 1),
        0
      )
      const grossProfit = Math.max(0, orderSubtotalCalc - totalCostPrice)

      const itemsDetail = order.items.map((i) => {
        const resolvedCost = resolveOrderItemCostPrice(i as any)
        return {
          productName: i.product?.name || 'Produk Gadget',
          variantName: (i as any).variantName || null,
          quantity: i.quantity || 1,
          price: i.price,
          costPrice: resolvedCost,
          subtotal: (i as any).subtotal || i.price * (i.quantity || 1),
          image:
            (Array.isArray(i.product?.images) && i.product.images[0]) || null,
        }
      })

      const financialBreakdown = {
        subtotal: orderSubtotalCalc,
        costPrice: totalCostPrice,
        grossProfit,
        discountAmount: discount,
        voucherCode: (order as any).voucherCode || null,
        commissionAmount: commission,
        commissionRate: order.commissionRate || 1.5,
        gatewayFee,
        taxAmount: orderTaxAmount,
        taxItems: orderTaxItems,
        shippingCost: order.shippingCost || 0,
        insuranceFee: order.insuranceFee || 0,
        totalCustomerPaid: orderTotal,
        netStoreAmount,
        paymentMethod: order.payment?.method || 'Transfer Bank / Midtrans',
        paymentNotes: order.payment?.notes || null,
        customerName,
        customerPhone: order.user?.phone || null,
        courierCode: order.courierCode || null,
        courierService: order.courierService || null,
        trackingNumber: order.trackingNumber || null,
        notes: order.notes || null,
      }

      const courierDesc = [
        order.courierCode || 'Kurir',
        order.courierService || '',
        order.trackingNumber ? `(${order.trackingNumber})` : '',
      ]
        .filter(Boolean)
        .join(' ')

      const isInPeriod = (d?: Date | string | null): boolean => {
        if (!d) return false
        const dt = d instanceof Date ? d : new Date(d)
        if (isNaN(dt.getTime())) return false
        if (!s || !e) return true
        return dt >= s && dt <= e
      }

      const allReturns = (order as any).returnRequests || []
      const activeReturn =
        allReturns.find((r: any) =>
          ['PENDING', 'IN_REVIEW', 'APPROVED'].includes(r.status)
        ) || allReturns[0]

      const isUnderReturnDispute = Boolean(
        activeReturn &&
        ['PENDING', 'IN_REVIEW', 'APPROVED'].includes(activeReturn.status) &&
        order.status !== 'RETURNED'
      )

      const orderCompletionDate =
        order.completedAt ||
        (order.status === 'COMPLETED' ? order.updatedAt : null)

      const latestRejectedReturnDate = allReturns
        .filter(
          (r: any) => r.status === 'REJECTED' && (r.resolvedAt || r.updatedAt)
        )
        .map((r: any) => new Date(r.resolvedAt || r.updatedAt))
        .sort((a: Date, b: Date) => b.getTime() - a.getTime())[0]

      const hasRejectedReturn = allReturns.some(
        (r: any) => r.status === 'REJECTED'
      )
      const hasAnyReturnableLeft =
        order.items.length > 0 &&
        order.items.some(
          (it: any) =>
            getRemainingReturnableQuantityForItem(
              it,
              allReturns,
              order as any
            ) > 0
        )
      const isAllRejectedFinal = Boolean(
        hasRejectedReturn &&
        !isUnderReturnDispute &&
        !hasAnyReturnableLeft &&
        order.status !== 'CANCELLED' &&
        order.status !== 'RETURNED'
      )

      const effectiveCompletionDate =
        latestRejectedReturnDate &&
        (!orderCompletionDate ||
          latestRejectedReturnDate > new Date(orderCompletionDate))
          ? latestRejectedReturnDate
          : orderCompletionDate

      const isCompletedInPeriod =
        (order.status === 'COMPLETED' || isAllRejectedFinal) &&
        (!s || !e || isInPeriod(effectiveCompletionDate))

      const isCreatedInPeriod = !s || !e || isInPeriod(order.createdAt)

      // Identifikasi seluruh tiket refund yang telah disetujui / dicairkan (selesai)
      const completedRefundRequests = allReturns.filter(
        (r: any) => r.status === 'COMPLETED' && r.type === 'REFUND'
      )
      const totalRefundedAmount = completedRefundRequests.reduce(
        (sum: number, r: any) => sum + (r.refundAmount || 0),
        0
      )

      // Hitung seluruh ongkos kirim retur & unit pengganti (Biteship) yang ditanggung Escrow/Toko (bukan Customer)
      let totalReturnShippingFee = 0
      let totalReplacementShippingFee = 0
      allReturns.forEach((retItem: any) => {
        const sc = resolveReturnShippingCosts(retItem, order.shippingCost)
        totalReturnShippingFee += sc.returnShippingCost
        totalReplacementShippingFee += sc.replacementShippingCost
      })
      const totalReturnShippingCost =
        totalReturnShippingFee + totalReplacementShippingFee

      const resolveItemsForReturn = (retReq: any) => {
        const matchedRaw = order.items.filter((it: any) =>
          doesReturnMatchOrderItem(retReq, it, order.items.length)
        )
        const targetRaw =
          matchedRaw.length > 0
            ? matchedRaw
            : order.items[0]
              ? [order.items[0]]
              : []
        return targetRaw.map((it: any) => {
          const retQty = Math.min(
            it.quantity || 1,
            Math.max(
              1,
              extractReturnedQuantityFromDescription(
                retReq.description,
                it.quantity || 1
              )
            )
          )
          const unitPrice = Number(it.price) || 0
          const itemSub =
            targetRaw.length === 1 && Number(retReq.refundAmount) > 0
              ? Number(retReq.refundAmount)
              : unitPrice * retQty
          return {
            productName: it.product?.name || 'Produk Gadget',
            variantName: it.variantName || null,
            quantity: retQty,
            price: unitPrice,
            costPrice: resolveOrderItemCostPrice(it as any),
            subtotal: itemSub,
            image:
              (Array.isArray(it.product?.images) && it.product.images[0]) ||
              null,
          }
        })
      }

      const refundBreakdownItems = completedRefundRequests.map((r: any) => {
        const matchedItems = resolveItemsForReturn(r)
        const sc = resolveReturnShippingCosts(r, order.shippingCost)
        return {
          returnId: r.id,
          refundAmount: r.refundAmount || orderTotal,
          returnShippingCost: sc.returnShippingCost,
          replacementShippingCost: sc.replacementShippingCost,
          totalShippingCost: sc.totalShippingCost,
          courierCode: r.returnCourier || order.courierCode || 'JNE',
          trackingNumber: r.returnTrackingNumber || null,
          items: matchedItems,
        }
      })

      const enrichedBreakdown = {
        ...financialBreakdown,
        refundedAmount: totalRefundedAmount,
        refundItems: refundBreakdownItems,
        returnShippingCost: totalReturnShippingFee,
        replacementShippingCost: totalReplacementShippingFee,
        totalReturnShippingCost,
        returnCourierCode:
          allReturns.find((r: any) => r.returnCourier)?.returnCourier ||
          order.courierCode ||
          'JNE',
      }

      // Pancarkan mutasi pengembalian dana (Refund Payout) jika ada refund yang selesai pada rentang tanggal periode
      // PENTING: Pengembalian dana refund barang diambil dari dana escrow toko,
      // BUKAN dari kas pendapatan komisi platform!
      // Oleh karena itu, mutasi refund payout barang toko HANYA muncul pada buku kas Toko Cabang atau Konsolidasi Toko,
      // dan TIDAK PERNAH masuk ke buku kas Pendapatan Platform Saja (Kas Komisi).
      if (!isPlatformCommissionOnly && completedRefundRequests.length > 0) {
        completedRefundRequests.forEach((refundReq: any) => {
          const refundAmount = refundReq.refundAmount || orderTotal
          if (refundAmount <= 0) return

          const refundDate =
            refundReq.resolvedAt ||
            refundReq.updatedAt ||
            order.updatedAt ||
            refundReq.createdAt ||
            order.createdAt
          const isRefundInPeriod = isInPeriod(refundDate) || isCreatedInPeriod
          if (!isRefundInPeriod) return

          const formattedRefundDate = new Intl.DateTimeFormat('id-ID', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }).format(new Date(refundDate))

          const matchedRefundItems = resolveItemsForReturn(refundReq)
          const reqShipping = resolveReturnShippingCosts(
            refundReq,
            order.shippingCost
          )
          const refundFirstProd =
            matchedRefundItems[0]?.productName || firstProductName

          mutations.push({
            id: `refund-${refundReq.id || order.id}`,
            refNumber: `REFUND-${order.orderNumber.replace(/^(ORD|SPR)-/, '')}`,
            title: `Pengembalian Dana Refund (${refundFirstProd})`,
            subtitle: `Dana escrow dikembalikan ke rekening ${refundReq.bankName || 'bank'} ${refundReq.bankAccountNumber ? `${refundReq.bankAccountNumber} ` : ''}a.n. ${refundReq.bankAccountName || customerName} (#${order.orderNumber})`,
            type: 'PAYOUT',
            category: 'ESCROW',
            categoryLabel: 'Pencairan Refund',
            amount: refundAmount,
            date: formattedRefundDate,
            rawDate: refundDate,
            status: 'SUCCESS',
            statusLabel: 'Dana Dikembalikan ke Pembeli',
            orderStatus: order.status,
            courierInfo: courierDesc,
            trackingNumber:
              refundReq.returnTrackingNumber || order.trackingNumber,
            items: matchedRefundItems,
            breakdown: {
              ...enrichedBreakdown,
              isRefundPayout: true,
              refundAmount,
              returnShippingCost: reqShipping.returnShippingCost,
              replacementShippingCost: reqShipping.replacementShippingCost,
              totalReturnShippingCost: reqShipping.totalShippingCost,
              totalEscrowDeducted: refundAmount + reqShipping.totalShippingCost,
              returnCourierCode:
                refundReq.returnCourier || order.courierCode || 'JNE',
              returnTrackingNumber: refundReq.returnTrackingNumber || null,
              refundBankName: refundReq.bankName || null,
              refundBankAccountNumber: refundReq.bankAccountNumber || null,
              refundBankAccountName: refundReq.bankAccountName || null,
            },
          })
        })
      }

      // Pesanan yang benar-benar selesai (dananya cair ke Saldo Siap Cair):
      // Pesanan berstatus COMPLETED (atau seluruh item retur sudah ditolak final) dan TIDAK sedang dalam sengketa retur aktif!
      const isOrderFullySettled = Boolean(
        (order.status === 'COMPLETED' && !isUnderReturnDispute) ||
        (isAllRejectedFinal && !isUnderReturnDispute)
      )

      if (order.status === 'RETURNED') {
        // Transaksi Retur Selesai jika belum ada mutasi refund dari completedRefundRequests
        // PENTING: Mutasi refund payout barang toko tidak masuk ke buku kas Pendapatan Platform Saja
        const latestReturnDate =
          allReturns[0]?.resolvedAt ||
          allReturns[0]?.updatedAt ||
          order.updatedAt ||
          order.createdAt
        const isReturnActivityInPeriod =
          isCreatedInPeriod ||
          isInPeriod(latestReturnDate) ||
          isInPeriod(order.updatedAt)
        if (!isReturnActivityInPeriod || isPlatformCommissionOnly) return

        if (completedRefundRequests.length === 0) {
          const effectiveDate = latestReturnDate
          const formattedDate = new Intl.DateTimeFormat('id-ID', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }).format(new Date(effectiveDate))

          const refundRequest = allReturns[0]
          const refundAmount = refundRequest?.refundAmount || order.total || 0
          const matchedRetItems = refundRequest
            ? resolveItemsForReturn(refundRequest)
            : itemsDetail
          const retShipping = refundRequest
            ? resolveReturnShippingCosts(refundRequest, order.shippingCost)
            : {
                returnShippingCost: 0,
                replacementShippingCost: 0,
                totalShippingCost: 0,
              }

          mutations.push({
            id: `refund-${order.id}`,
            refNumber: `REFUND-${order.orderNumber.replace(/^(ORD|SPR)-/, '')}`,
            title: `Pengembalian Dana Refund (${matchedRetItems[0]?.productName || firstProductName})`,
            subtitle: `Dana escrow dikembalikan ke rekening ${refundRequest?.bankName || 'bank'} ${refundRequest?.bankAccountNumber ? `${refundRequest.bankAccountNumber} ` : ''}a.n. ${refundRequest?.bankAccountName || customerName} (#${order.orderNumber})`,
            type: 'PAYOUT',
            category: 'ESCROW',
            categoryLabel: 'Pencairan Refund',
            amount: refundAmount,
            date: formattedDate,
            rawDate: effectiveDate,
            status: 'SUCCESS',
            statusLabel: 'Dana Dikembalikan ke Pembeli',
            orderStatus: order.status,
            courierInfo: courierDesc,
            trackingNumber:
              refundRequest?.returnTrackingNumber || order.trackingNumber,
            items: matchedRetItems,
            breakdown: {
              ...enrichedBreakdown,
              isRefundPayout: true,
              refundAmount,
              returnShippingCost: retShipping.returnShippingCost,
              replacementShippingCost: retShipping.replacementShippingCost,
              totalReturnShippingCost: retShipping.totalShippingCost,
              totalEscrowDeducted: refundAmount + retShipping.totalShippingCost,
              returnCourierCode:
                refundRequest?.returnCourier || order.courierCode || 'JNE',
              returnTrackingNumber: refundRequest?.returnTrackingNumber || null,
              refundBankName: refundRequest?.bankName || null,
              refundBankAccountNumber: refundRequest?.bankAccountNumber || null,
              refundBankAccountName: refundRequest?.bankAccountName || null,
            },
          })
        }
      } else if (isOrderFullySettled) {
        if (!isCompletedInPeriod) return

        const settledNetRevenue = Math.max(
          0,
          netStoreAmount - totalRefundedAmount - totalReturnShippingCost
        )
        const settledOrderTotal = Math.max(0, orderTotal - totalRefundedAmount)
        const settledCommission = Math.max(
          0,
          commission -
            Math.round(
              (totalRefundedAmount * (order.commissionRate || 1.5)) / 100
            )
        )

        grossRevenue += settledOrderTotal
        platformCommission += settledCommission
        totalVatOutput += order.tax || 0
        totalVatOnCommission += Math.round(settledCommission * 0.11)
        totalUnitsSold += unitsCount
        completedNetRevenue += settledNetRevenue

        const settledBreakdown = {
          ...enrichedBreakdown,
          netStoreAmount: settledNetRevenue,
        }

        const effectiveDate = effectiveCompletionDate || order.createdAt
        const formattedDate = new Intl.DateTimeFormat('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date(effectiveDate))

        if (isPlatformCommissionOnly) {
          // Bagi Superadmin opsi "Pendapatan Platform Saja (Kas Komisi)":
          // HANYA menampilkan komisi platform
          if (commission > 0) {
            mutations.push({
              id: `fee-${order.id}`,
              refNumber: `FEE-${order.orderNumber.replace(/^(ORD|SPR)-/, '')}`,
              title: `Bagi Hasil Platform (${order.commissionRate || 1.5}% Komisi)`,
              subtitle: `Diterima dari ${order.store?.companyName || order.store?.name || 'Toko Cabang'} (#${order.orderNumber})`,
              type: 'INCOME',
              category: 'COMMISSION',
              categoryLabel: 'Komisi Platform',
              amount: commission,
              date: formattedDate,
              rawDate: effectiveDate,
              status: 'SETTLED',
              statusLabel: 'Masuk Kas Platform',
              orderStatus: order.status,
              items: itemsDetail,
              breakdown: settledBreakdown,
            })
          }
        } else if (isConsolidated) {
          // Bagi Superadmin (Holding Platform Konsolidasi GMV):
          // 1. Komisi Platform adalah PEMASUKAN kas holding (INCOME)
          if (commission > 0) {
            mutations.push({
              id: `fee-${order.id}`,
              refNumber: `FEE-${order.orderNumber.replace(/^(ORD|SPR)-/, '')}`,
              title: `Bagi Hasil Platform (${order.commissionRate || 1.5}% Komisi)`,
              subtitle: `Diterima dari ${order.store?.companyName || order.store?.name || 'Toko Cabang'} (#${order.orderNumber})`,
              type: 'INCOME',
              category: 'COMMISSION',
              categoryLabel: 'Komisi Platform',
              amount: commission,
              date: formattedDate,
              rawDate: effectiveDate,
              status: 'SETTLED',
              statusLabel: 'Masuk Kas Platform',
              orderStatus: order.status,
              items: itemsDetail,
              breakdown: settledBreakdown,
            })
          }

          // 2. Penjualan Gadget adalah transaksi milik mitra toko cabang (sudah dipotong refund & ongkir retur)
          mutations.push({
            id: `sale-${order.id}`,
            refNumber: order.orderNumber,
            title: productTitle,
            subtitle: `Toko: ${order.store?.companyName || order.store?.name || 'Cabang'} · Customer: ${customerName} · Selesai`,
            type: 'ESCROW',
            category: 'SALE',
            categoryLabel: 'Penjualan Cabang',
            amount: settledNetRevenue,
            date: formattedDate,
            rawDate: effectiveDate,
            status: 'SETTLED',
            statusLabel: 'Hak Toko Cabang',
            orderStatus: order.status,
            courierInfo: courierDesc,
            trackingNumber: order.trackingNumber,
            items: itemsDetail,
            breakdown: settledBreakdown,
          })

          // Biaya Payment Gateway tetap dihitung ke statistik tanpa memisahkan baris mutasi beban toko
          totalGatewayFees += gatewayFee
        } else {
          // Bagi Toko Cabang (Store Admin):
          // Semua potongan (komisi platform, biaya gateway Midtrans, pajak, refund & ongkir retur) digabung langsung di dalam mutasi penjualan
          // sehingga nilai mutasi adalah saldo akhir hak bersih toko (settledNetRevenue) dan detail potongan tampil di dropdown.
          totalGatewayFees += gatewayFee
          const hasDeductionNote =
            totalRefundedAmount > 0 || totalReturnShippingCost > 0
          mutations.push({
            id: `sale-${order.id}`,
            refNumber: order.orderNumber,
            title: productTitle,
            subtitle: `Customer: ${customerName} · ${courierDesc}${hasDeductionNote ? ' · Pasca Refund & Ongkir Retur' : ' · Selesai'}`,
            type: 'INCOME',
            category: 'SALE',
            categoryLabel: 'Penjualan Gadget',
            amount: settledNetRevenue,
            date: formattedDate,
            rawDate: effectiveDate,
            status: 'SETTLED',
            statusLabel: 'Masuk Saldo',
            orderStatus: order.status,
            courierInfo: courierDesc,
            trackingNumber: order.trackingNumber,
            items: itemsDetail,
            breakdown: settledBreakdown,
          })
        }
      } else if (
        ESCROW_STATUSES.includes(order.status as any) ||
        isUnderReturnDispute
      ) {
        const latestEscrowActivityDate =
          activeReturn?.updatedAt ||
          activeReturn?.createdAt ||
          order.updatedAt ||
          order.createdAt
        const isEscrowActivityInPeriod =
          isCreatedInPeriod ||
          isInPeriod(order.updatedAt) ||
          isInPeriod(activeReturn?.updatedAt) ||
          isInPeriod(activeReturn?.createdAt)
        if (!isEscrowActivityInPeriod) return

        const refundedCommission = Math.round(
          (totalRefundedAmount * (order.commissionRate || 1.5)) / 100
        )
        const rejectedShare = calculateRejectedReturnShareRatio({
          subtotal: orderSubtotal,
          items: order.items as any,
          returnRequests: allReturns,
        })
        const rejectedCommission = Math.round(commission * rejectedShare.ratio)
        const rejectedNetStore = Math.round(
          netStoreAmount * rejectedShare.ratio
        )

        const baseEscrowAmount = isPlatformCommissionOnly
          ? commission
          : netStoreAmount
        const escrowDeduction = isPlatformCommissionOnly
          ? refundedCommission + rejectedCommission
          : totalRefundedAmount + totalReturnShippingCost + rejectedNetStore
        const escrowAmount = Math.max(0, baseEscrowAmount - escrowDeduction)

        if (rejectedShare.ratio > 0) {
          const releasedGross = Math.round(orderTotal * rejectedShare.ratio)
          grossRevenue += releasedGross
          platformCommission += rejectedCommission
          completedNetRevenue += rejectedNetStore
          if (rejectedShare.ratio >= 0.9999) {
            totalUnitsSold += unitsCount
          }

          const rejectedRefDate =
            latestRejectedReturnDate || order.updatedAt || order.createdAt
          const formattedRejDate = new Intl.DateTimeFormat('id-ID', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }).format(new Date(rejectedRefDate))

          if (isPlatformCommissionOnly) {
            if (rejectedCommission > 0) {
              mutations.push({
                id: `fee-rej-${order.id}`,
                refNumber: `FEE-${order.orderNumber.replace(/^(ORD|SPR)-/, '')}`,
                title: `Bagi Hasil Platform (${order.commissionRate || 1.5}% Komisi)`,
                subtitle: `Diterima dari ${order.store?.companyName || order.store?.name || 'Toko Cabang'} · Retur Ditolak (#${order.orderNumber})`,
                type: 'INCOME',
                category: 'COMMISSION',
                categoryLabel: 'Komisi Platform',
                amount: rejectedCommission,
                date: formattedRejDate,
                rawDate: rejectedRefDate,
                status: 'SETTLED',
                statusLabel: 'Masuk Kas Platform',
                orderStatus: order.status,
                items: itemsDetail,
                breakdown: financialBreakdown,
              })
            }
          } else if (isConsolidated) {
            if (rejectedCommission > 0) {
              mutations.push({
                id: `fee-rej-${order.id}`,
                refNumber: `FEE-${order.orderNumber.replace(/^(ORD|SPR)-/, '')}`,
                title: `Bagi Hasil Platform (${order.commissionRate || 1.5}% Komisi)`,
                subtitle: `Diterima dari ${order.store?.companyName || order.store?.name || 'Toko Cabang'} · Retur Ditolak (#${order.orderNumber})`,
                type: 'INCOME',
                category: 'COMMISSION',
                categoryLabel: 'Komisi Platform',
                amount: rejectedCommission,
                date: formattedRejDate,
                rawDate: rejectedRefDate,
                status: 'SETTLED',
                statusLabel: 'Masuk Kas Platform',
                orderStatus: order.status,
                items: itemsDetail,
                breakdown: financialBreakdown,
              })
            }
            if (rejectedNetStore > 0) {
              mutations.push({
                id: `sale-rej-${order.id}`,
                refNumber: order.orderNumber,
                title: productTitle,
                subtitle: `Toko: ${order.store?.companyName || order.store?.name || 'Cabang'} · Customer: ${customerName} · Retur Ditolak`,
                type: 'ESCROW',
                category: 'SALE',
                categoryLabel: 'Penjualan Cabang',
                amount: rejectedNetStore,
                date: formattedRejDate,
                rawDate: rejectedRefDate,
                status: 'SETTLED',
                statusLabel: 'Hak Toko Cabang',
                orderStatus: order.status,
                courierInfo: courierDesc,
                trackingNumber: order.trackingNumber,
                items: itemsDetail,
                breakdown: financialBreakdown,
              })
            }
          } else if (rejectedNetStore > 0) {
            mutations.push({
              id: `sale-rej-${order.id}`,
              refNumber: order.orderNumber,
              title: productTitle,
              subtitle: `Customer: ${customerName} · Retur Ditolak (Dana Dilepas dari Escrow)`,
              type: 'INCOME',
              category: 'SALE',
              categoryLabel: 'Penjualan Gadget',
              amount: rejectedNetStore,
              date: formattedRejDate,
              rawDate: rejectedRefDate,
              status: 'SETTLED',
              statusLabel: 'Masuk Saldo',
              orderStatus: order.status,
              courierInfo: courierDesc,
              trackingNumber: order.trackingNumber,
              items: itemsDetail,
              breakdown: financialBreakdown,
            })
          }
        }

        escrowBalance += escrowAmount
        if (escrowAmount > 0) {
          courierBreakdown.totalEscrowOrders += 1
        }

        let statusLabel = 'Dana Tertahan'
        let subtitleStatus = 'Menunggu Proses'

        if (isUnderReturnDispute || order.status === 'COMPLAINED') {
          courierBreakdown.complainedCount += 1
          statusLabel = 'Ditahan Retur'
          subtitleStatus =
            activeReturn?.type === 'REFUND'
              ? 'Klaim Retur & Refund'
              : 'Klaim Tukar Unit Baru'
        } else if (order.status === 'SHIPPED') {
          courierBreakdown.shippedCount += 1
          statusLabel = 'Kurir Perjalanan'
          subtitleStatus = 'Sedang Dikirim Kurir'
        } else if (order.status === 'IN_PROGRESS') {
          courierBreakdown.inProgressCount += 1
          statusLabel = 'Proses Packing / Kurir'
          subtitleStatus = 'Sedang Dipersiapkan / Tunggu Pickup'
        } else if (order.status === 'PAID') {
          courierBreakdown.paidCount += 1
          statusLabel = 'Perlu Diproses'
          subtitleStatus = 'Pembayaran Terverifikasi'
        }

        const effectiveEscrowDate =
          (s && e && isInPeriod(order.updatedAt)
            ? order.updatedAt
            : s && e && isInPeriod(latestEscrowActivityDate)
              ? latestEscrowActivityDate
              : order.createdAt) ||
          order.updatedAt ||
          new Date()

        const formattedDate = new Intl.DateTimeFormat('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date(effectiveEscrowDate))

        // Mutasi Escrow Tertahan (hanya dipush jika masih ada sisa dana yang tertahan)
        if (escrowAmount > 0) {
          mutations.push({
            id: `escrow-${order.id}`,
            refNumber: isPlatformCommissionOnly
              ? `FEE-${order.orderNumber.replace(/^(ORD|SPR)-/, '')}`
              : order.orderNumber,
            title: isPlatformCommissionOnly
              ? `Bagi Hasil Platform (${order.commissionRate || 1.5}% Komisi Tertahan)`
              : productTitle,
            subtitle: isPlatformCommissionOnly
              ? `Toko: ${order.store?.companyName || order.store?.name || 'Cabang'} · Customer: ${customerName} · ${subtitleStatus}`
              : totalRefundedAmount > 0
                ? `Customer: ${customerName} · Sisa Escrow setelah Refund: Rp ${formatRupiah(totalRefundedAmount)} (#${order.orderNumber})`
                : `Customer: ${customerName} · ${courierDesc} · ${subtitleStatus}`,
            type: 'ESCROW',
            category: isPlatformCommissionOnly ? 'COMMISSION' : 'ESCROW',
            categoryLabel: isPlatformCommissionOnly
              ? 'Komisi Tertahan (Escrow)'
              : 'Dana Tertahan (Escrow)',
            amount: escrowAmount,
            date: formattedDate,
            rawDate: effectiveEscrowDate,
            status: 'PENDING',
            statusLabel: isPlatformCommissionOnly
              ? 'Menunggu Pesanan Selesai'
              : statusLabel,
            orderStatus: order.status,
            courierInfo: courierDesc,
            trackingNumber: order.trackingNumber,
            items: itemsDetail,
            breakdown: {
              ...enrichedBreakdown,
              refundedAmount: totalRefundedAmount,
            },
          })
        }
      }
    })

    // Hitung riwayat penarikan saldo (Withdrawals)
    // Guard: hanya izinkan withdrawal dari storeId yang benar-benar ada di DB
    const allRealStoreIds = new Set(
      (
        await prisma.store.findMany({
          select: { id: true },
        })
      ).map((s) => s.id)
    )

    const allTimeCompletedOrdersCount = allTimeCompletedAgg._count?._all || 0
    let allTimeWithdrawn = 0
    let availableBalance = 0

    // Hitung porsi dana yang otomatis lepas dari Escrow karena pengajuan retur ditolak (REJECTED)
    let allTimeRejectedReleasedCommission = 0
    let allTimeRejectedReleasedNetStore = 0
    for (const rOrd of allTimeRejectedEscrowOrders || []) {
      const rejShare = calculateRejectedReturnShareRatio({
        subtotal: rOrd.subtotal,
        items: rOrd.items as any,
        returnRequests: rOrd.returnRequests as any,
      })
      if (rejShare.ratio <= 0) continue

      const ordSubAfterDisc = Math.max(
        0,
        (rOrd.subtotal || 0) - (rOrd.discountAmount || 0)
      )
      const ordComm = rOrd.commissionAmount || 0
      const ordTaxItems = (
        Array.isArray((rOrd as any).taxDetails) ? (rOrd as any).taxDetails : []
      ) as OrderTaxLineItem[]
      const ordTax = ordTaxItems.reduce((acc, t) => acc + (t.amount || 0), 0)
      const ordGatewayFee =
        (rOrd.payment?.method as any) === 'QRIS'
          ? Math.round((rOrd.total || rOrd.subtotal || 0) * 0.007)
          : GATEWAY_FEE_PER_TRANSACTION
      const ordNetStore = Math.max(
        0,
        ordSubAfterDisc - ordComm - ordTax - ordGatewayFee
      )

      allTimeRejectedReleasedCommission += Math.round(ordComm * rejShare.ratio)
      allTimeRejectedReleasedNetStore += Math.round(
        ordNetStore * rejShare.ratio
      )
    }

    if (isConsolidated || isPlatformCommissionOnly) {
      // Untuk Superadmin (Holding Platform):
      // Saldo siap cair adalah seluruh komisi platform dari pesanan selesai + porsi retur ditolak dikurangi pencairan holding
      const holdingWithdrawals = (await getStoreWithdrawals()).filter(
        (w) =>
          SUPERADMIN_HOLDING_STORE_IDS.includes(w.storeId as any) &&
          w.status === 'SUCCESS'
      )
      allTimeWithdrawn = holdingWithdrawals.reduce(
        (sum, w) => sum + w.amount,
        0
      )
      const allTimeCommission =
        (allTimeCompletedAgg._sum.commissionAmount || 0) +
        allTimeRejectedReleasedCommission
      availableBalance = Math.max(0, allTimeCommission - allTimeWithdrawn)
    } else {
      // Untuk Toko Cabang:
      // Saldo siap cair adalah hak bersih toko dikurangi penarikan, gateway fee flat Rp 4.000 per transaksi, dan pajak aktif
      const storeWithdrawals = (
        await getStoreWithdrawals(targetStoreId)
      ).filter(
        (w) =>
          w.storeId === targetStoreId &&
          allRealStoreIds.has(w.storeId) &&
          w.status === 'SUCCESS'
      )
      allTimeWithdrawn = storeWithdrawals.reduce((sum, w) => sum + w.amount, 0)
      const allTimeSubAfterDisc = Math.max(
        0,
        (allTimeCompletedAgg._sum.subtotal || 0) -
          (allTimeCompletedAgg._sum.discountAmount || 0)
      )
      const allTimeComm = allTimeCompletedAgg._sum.commissionAmount || 0

      // Hitung pajak riil pesanan selesai & ongkos kirim retur yang dibebankan ke toko
      const allTimeCompletedOrdersForTax = await prisma.order.findMany({
        where: {
          status: 'COMPLETED',
          returnRequests: {
            none: {
              status: { in: ['PENDING', 'IN_REVIEW', 'APPROVED'] },
            },
          },
          ...storeWhereClause,
        },
        select: {
          taxDetails: true,
          shippingCost: true,
          returnRequests: {
            select: {
              status: true,
              type: true,
              returnTrackingNumber: true,
              returnShippingCost: true,
              replacementShippingCost: true,
            },
          },
        },
      })

      let allTimeActualTaxDeducted = 0
      let allTimeCompletedReturnShippingCost = 0
      for (const ord of allTimeCompletedOrdersForTax) {
        const items = (
          Array.isArray((ord as any).taxDetails) ? (ord as any).taxDetails : []
        ) as OrderTaxLineItem[]
        allTimeActualTaxDeducted += items.reduce(
          (acc, t) => acc + (t.amount || 0),
          0
        )

        const ordRets = Array.isArray((ord as any).returnRequests)
          ? (ord as any).returnRequests
          : []
        for (const r of ordRets) {
          allTimeCompletedReturnShippingCost += resolveReturnShippingCosts(
            r,
            (ord as any).shippingCost
          ).totalShippingCost
        }
      }

      const allTimeRefundedAmount =
        allTimeCompletedRefundsAgg._sum?.refundAmount || 0
      const allTimeNetRevenue = Math.max(
        0,
        allTimeSubAfterDisc -
          allTimeComm -
          allTimeActualTaxDeducted -
          allTimeRefundedAmount -
          allTimeCompletedReturnShippingCost +
          allTimeRejectedReleasedNetStore
      )
      const allTimeGatewayFees =
        allTimeCompletedOrdersCount * GATEWAY_FEE_PER_TRANSACTION
      availableBalance = Math.max(
        0,
        allTimeNetRevenue - allTimeWithdrawn - allTimeGatewayFees
      )
    }

    let withdrawals = (await getStoreWithdrawals(targetStoreId)).filter((w) =>
      isConsolidated || isPlatformCommissionOnly
        ? SUPERADMIN_HOLDING_STORE_IDS.includes(w.storeId as any)
        : w.storeId === targetStoreId && allRealStoreIds.has(w.storeId)
    )
    if (s && e) {
      const sTime = s.getTime()
      const eTime = e.getTime()
      withdrawals = withdrawals.filter((w) => {
        const t = new Date(w.createdAt).getTime()
        return t >= sTime && t <= eTime
      })
    }
    const totalWithdrawn = withdrawals
      .filter((w) => w.status === 'SUCCESS')
      .reduce((sum, w) => sum + w.amount, 0)

    withdrawals.forEach((wd) => {
      const formattedWdDate = new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(wd.createdAt))

      mutations.push({
        id: wd.id,
        refNumber: wd.refNumber,
        title: 'Pencairan Dana ke Rekening Mandiri PT',
        subtitle: `Transfer ke ${wd.bankName} ${wd.accountNumber} a.n. ${wd.accountName}`,
        type: 'PAYOUT',
        category: 'WITHDRAWAL',
        categoryLabel: 'Pencairan Saldo',
        amount: wd.amount,
        date: formattedWdDate,
        rawDate: new Date(wd.createdAt),
        status: wd.status === 'SUCCESS' ? 'SUCCESS' : 'PENDING',
        statusLabel:
          wd.status === 'SUCCESS' ? 'Berhasil Ditransfer' : 'Sedang Diproses',
        breakdown: {
          subtotal: wd.amount,
          costPrice: 0,
          grossProfit: 0,
          discountAmount: 0,
          commissionAmount: 0,
          commissionRate: 0,
          gatewayFee: 0,
          shippingCost: 0,
          insuranceFee: 0,
          totalCustomerPaid: wd.amount,
          netStoreAmount: wd.amount,
          paymentMethod: 'Transfer Antar Bank (BI-Fast / Real-time)',
          bankDetails: {
            bankName: wd.bankName || 'Bank Mandiri',
            accountNumber: wd.accountNumber || '',
            accountName: wd.accountName || '',
          },
        },
      })
    })

    // Urutkan mutasi dari yang paling baru
    mutations.sort(
      (a, b) => new Date(b.rawDate).getTime() - new Date(a.rawDate).getTime()
    )

    // Data Rekening Bank & Toko Resmi
    const primaryBankAccount = targetStore?.bankAccounts?.find(
      (b: { isPrimary: boolean }) => b.isPrimary
    ) ||
      targetStore?.bankAccounts?.[0] || {
        bankName: SUPERADMIN_HOLDING_BANK_ACCOUNT.bankName,
        accountNumber: SUPERADMIN_HOLDING_BANK_ACCOUNT.accountNumber,
        accountName:
          targetStore?.companyName ||
          SUPERADMIN_HOLDING_BANK_ACCOUNT.accountName,
      }

    const bankAccountCooldownStatus = checkBankAccountCooldown(
      targetStore?.bankAccountUpdatedAt
    )

    return NextResponse.json({
      success: true,
      store: targetStore
        ? {
            id: targetStore.id,
            name: targetStore.name,
            companyName: targetStore.companyName,
            taxId: targetStore.taxId || '01.428.910.4-015.000',
            city: targetStore.city,
            phone: targetStore.whatsapp || targetStore.phone || '081289001122',
            whatsapp:
              targetStore.whatsapp || targetStore.phone || '6281289001122',
            bankAccount: primaryBankAccount,
            bankAccountUpdatedAt: targetStore.bankAccountUpdatedAt || null,
            cooldownStatus: bankAccountCooldownStatus,
          }
        : null,
      bankAccountCooldownStatus,
      stats: {
        availableBalance,
        grossRevenue: isConsolidated ? platformCommission : grossRevenue,
        storeGMV: grossRevenue,
        platformCommission,
        platformCommissionRate: PLATFORM_COMMISSION_RATE,
        escrowBalance,
        totalUnitsSold,
        totalWithdrawn,
        completedNetRevenue,
        totalVatOutput,
        totalPph23Withheld,
        totalVatOnCommission,
        totalGatewayFees: isConsolidated
          ? totalGatewayFees
          : allTimeCompletedOrdersCount * GATEWAY_FEE_PER_TRANSACTION,
        gatewayFeePerTransaction: GATEWAY_FEE_PER_TRANSACTION,
        totalCompletedOrders: allTimeCompletedOrdersCount,
        totalMaintenanceFees,
        courierBreakdown,
      },
      transactions: mutations,
      allStores: allStores.length > 0 ? allStores : undefined,
    })
  } catch (error) {
    console.error('Error fetching admin finance data:', error)
    return NextResponse.json(
      { error: 'Internal server error while fetching finance data' },
      { status: 500 }
    )
  }
}
