import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import { checkMidtransTransactionStatus } from '@/lib/midtrans'
import {
  cancelExpiredOrderIfDue,
  getOrderPaymentRemainingSeconds,
} from '@/lib/order-expiration'

export async function GET(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const searchParams = request.nextUrl.searchParams
    const orderNumber = searchParams.get('orderNumber')
    const orderId = searchParams.get('orderId')
    const midtransOrderId = searchParams.get('midtransOrderId')

    if (!orderNumber && !orderId && !midtransOrderId) {
      return NextResponse.json(
        { error: 'orderNumber atau midtransOrderId wajib diisi' },
        { status: 400 }
      )
    }

    const isSyntheticOrderNumber =
      !orderNumber ||
      orderNumber.includes('Pesanan Gabungan') ||
      orderNumber.includes('Pesanan')

    const order = await prisma.order.findFirst({
      where: {
        OR: [
          ...(orderId ? [{ id: orderId }] : []),
          ...(!isSyntheticOrderNumber
            ? [{ orderNumber: orderNumber! }, { id: orderNumber! }]
            : []),
          ...(midtransOrderId
            ? [
                { payment: { notes: { contains: midtransOrderId } } },
                { notes: { contains: midtransOrderId } },
              ]
            : []),
        ],
      },
      include: { payment: true },
    })

    if (!order) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan' },
        { status: 404 }
      )
    }

    // Security: Ownership / RBAC check (prevent cross-user IDOR)
    const isAdminViewer =
      session.user.role === 'SUPER_ADMIN' || session.user.role === 'ADMIN'
    const isStoreOwner =
      (session.user.role === 'STORE_ADMIN' ||
        session.user.role === 'STORE_SALES') &&
      Boolean(session.user.storeId) &&
      order.storeId === session.user.storeId

    if (order.userId !== session.user.id && !isAdminViewer && !isStoreOwner) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan' },
        { status: 404 }
      )
    }

    // Jika pesanan sudah kedaluwarsa (> 24 jam) atau dibatalkan, eksekusi pembatalan otomatis
    if (order.status === 'CANCELLED' || order.payment?.status === 'REJECTED') {
      return NextResponse.json({
        isPaid: false,
        isFailed: true,
        isExpired: true,
        orderStatus: 'CANCELLED',
        paymentStatus: 'EXPIRED',
        message:
          'Batas waktu pembayaran 24 jam telah berakhir. Pesanan otomatis dibatalkan.',
      })
    }

    const cancelCheck = await cancelExpiredOrderIfDue(order.id)
    if (cancelCheck.wasCancelled) {
      return NextResponse.json({
        isPaid: false,
        isFailed: true,
        isExpired: true,
        orderStatus: 'CANCELLED',
        paymentStatus: 'EXPIRED',
        message:
          'Batas waktu pembayaran 24 jam telah berakhir. Pesanan otomatis dibatalkan.',
      })
    }

    // If order is already paid in DB, return success immediately
    if (
      order.status === 'PAID' ||
      order.status === 'IN_PROGRESS' ||
      order.status === 'SHIPPED' ||
      order.status === 'COMPLETED' ||
      order.payment?.status === 'VERIFIED'
    ) {
      return NextResponse.json({
        isPaid: true,
        orderStatus: order.status,
        paymentStatus: 'VERIFIED',
        transactionStatus: 'settlement',
      })
    }

    // Query live transaction status from Midtrans Core API
    // Security: NEVER trust arbitrary client-supplied midtransOrderId to settle a different order.
    // Only use the Midtrans attempt ID recorded on this order's own payment.notes or its own orderNumber.
    let midtransStatus: any = null
    const parsedJsonMidtransId = order.payment?.notes?.match(
      /"midtransOrderId"\s*:\s*"([^"]+)"/
    )?.[1]
    const parsedMidtransId =
      parsedJsonMidtransId ||
      order.payment?.notes?.match(/Midtrans Transaction ID:\s*([^\s]+)/)?.[1]

    const allowedMidtransIds = new Set(
      [parsedMidtransId, order.orderNumber].filter(Boolean) as string[]
    )
    const idToCheck =
      midtransOrderId && allowedMidtransIds.has(midtransOrderId)
        ? midtransOrderId
        : parsedMidtransId || order.orderNumber

    try {
      midtransStatus = await checkMidtransTransactionStatus(idToCheck)
    } catch (err: any) {
      // If attempt ID wasn't found, try checking base orderNumber as fallback
      if (idToCheck !== order.orderNumber) {
        try {
          midtransStatus = await checkMidtransTransactionStatus(
            order.orderNumber
          )
        } catch {}
      }

      if (!midtransStatus) {
        return NextResponse.json({
          isPaid: false,
          orderStatus: order.status,
          paymentStatus: order.payment?.status || 'PENDING',
          transactionStatus: 'not_found',
        })
      }
    }

    const txStatus = midtransStatus?.transaction_status
    const fraudStatus = midtransStatus?.fraud_status

    const isSuccess =
      txStatus === 'settlement' ||
      (txStatus === 'capture' && fraudStatus === 'accept')

    // Security: Verify Midtrans response order_id belongs to this order (or its recorded attempt)
    const returnedOrderId = String(midtransStatus?.order_id || '')
    const matchesOrder =
      returnedOrderId !== '' &&
      (returnedOrderId === order.orderNumber ||
        returnedOrderId === parsedMidtransId ||
        returnedOrderId.startsWith(`${order.orderNumber}-`))

    if (isSuccess && matchesOrder) {
      // Cari seluruh pesanan milik USER YANG SAMA yang terhubung dengan transaksi ini
      const relatedOrders = await prisma.order.findMany({
        where: {
          userId: order.userId,
          status: 'PENDING_PAYMENT',
          OR: [
            { id: order.id },
            { orderNumber: order.orderNumber },
            ...(parsedMidtransId
              ? [{ payment: { notes: { contains: parsedMidtransId } } }]
              : []),
          ],
        },
        include: { payment: true },
      })

      const targetOrdersToUpdate =
        relatedOrders.length > 0 ? relatedOrders : [order]

      // Security: Verify gross_amount paid at Midtrans covers expected total of target orders
      const expectedTotal = Math.round(
        targetOrdersToUpdate.reduce((sum, o) => sum + (Number(o.total) || 0), 0)
      )
      const paidGrossAmount = Math.round(
        Number(midtransStatus?.gross_amount || 0)
      )

      if (paidGrossAmount <= 0 || paidGrossAmount < expectedTotal) {
        console.warn('[Payment Status] Gross amount mismatch:', {
          orderId: order.id,
          returnedOrderId,
          paidGrossAmount,
          expectedTotal,
        })
        return NextResponse.json(
          {
            isPaid: false,
            error: 'Nominal pembayaran tidak sesuai dengan total pesanan',
          },
          { status: 400 }
        )
      }

      // Atomically update DB orders and payments (only PENDING_PAYMENT orders)
      await prisma.$transaction(async (tx: any) => {
        for (const ord of targetOrdersToUpdate) {
          const updated = await tx.order.updateMany({
            where: { id: ord.id, status: 'PENDING_PAYMENT' },
            data: {
              status: 'PAID',
              updatedAt: new Date(),
            },
          })

          if (updated.count > 0 && ord.payment) {
            await tx.payment.update({
              where: { id: ord.payment.id },
              data: {
                status: 'VERIFIED',
                updatedAt: new Date(),
                notes: `Midtrans Core API Settlement - TxID: ${midtransStatus.transaction_id}`,
              },
            })
          }
        }
      })

      return NextResponse.json({
        isPaid: true,
        orderStatus: 'PAID',
        paymentStatus: 'VERIFIED',
        transactionStatus: txStatus,
        updatedOrderCount: targetOrdersToUpdate.length,
      })
    }

    const isFailed =
      txStatus === 'cancel' || txStatus === 'expire' || txStatus === 'deny'

    if (isFailed) {
      await cancelExpiredOrderIfDue(order.id, true)
      return NextResponse.json({
        isPaid: false,
        isFailed: true,
        isExpired: txStatus === 'expire',
        orderStatus: 'CANCELLED',
        paymentStatus: txStatus === 'expire' ? 'EXPIRED' : 'FAILED',
        transactionStatus: txStatus,
        message:
          txStatus === 'expire'
            ? 'Batas waktu pembayaran 24 jam telah berakhir. Pesanan otomatis dibatalkan.'
            : 'Pembayaran ditolak atau dibatalkan.',
      })
    }

    return NextResponse.json({
      isPaid: false,
      orderStatus: order.status,
      paymentStatus: 'PENDING',
      transactionStatus: txStatus || 'pending',
      remainingSeconds: getOrderPaymentRemainingSeconds(order),
    })
  } catch (error: any) {
    console.error('[Payment Status API] Error:', error)
    return NextResponse.json(
      { error: error.message || 'Gagal memeriksa status pembayaran' },
      { status: 500 }
    )
  }
}
