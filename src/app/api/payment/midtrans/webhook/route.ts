import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/db'
import { verifyMidtransSignature } from '@/lib/midtrans'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const {
      order_id,
      status_code,
      gross_amount,
      signature_key,
      transaction_status,
      fraud_status,
      payment_type,
    } = body

    if (!order_id || !status_code || !gross_amount || !signature_key) {
      return NextResponse.json(
        { error: 'Missing required webhook parameters' },
        { status: 400 }
      )
    }

    // 1. Verify Midtrans cryptographic SHA512 signature
    const isValid = verifyMidtransSignature({
      orderId: order_id,
      statusCode: status_code,
      grossAmount: gross_amount,
      signatureKey: signature_key,
    })

    if (!isValid) {
      console.warn(
        '[Midtrans Webhook] Invalid signature received for order:',
        order_id
      )
      return NextResponse.json(
        { error: 'Invalid signature key' },
        { status: 403 }
      )
    }

    // 2. Locate order in database (support direct match, base order number, or payment notes)
    let order = await prisma.order.findUnique({
      where: { orderNumber: order_id },
      include: {
        items: true,
        payment: true,
        user: true,
        store: true,
      },
    })

    // If order_id contains attempt/channel suffix (e.g. SPR-20260917-ECB20C80-BCA-5185)
    if (!order) {
      const parts = String(order_id).split('-')
      if (parts.length > 3) {
        const baseOrderNumber = `${parts[0]}-${parts[1]}-${parts[2]}`
        order = await prisma.order.findUnique({
          where: { orderNumber: baseOrderNumber },
          include: {
            items: true,
            payment: true,
            user: true,
            store: true,
          },
        })
      }
    }

    // Fallback: match via payment notes
    if (!order) {
      order = await prisma.order.findFirst({
        where: {
          payment: {
            notes: { contains: order_id },
          },
        },
        include: {
          items: true,
          payment: true,
          user: true,
          store: true,
        },
      })
    }

    if (!order) {
      console.warn(
        '[Midtrans Webhook] Order not found for orderNumber:',
        order_id
      )
      return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    }

    // 3. Determine payment & order status
    let paymentStatus: 'PENDING' | 'VERIFIED' | 'REJECTED' = 'PENDING'
    let orderStatus: 'PENDING_PAYMENT' | 'PAID' | 'CANCELLED' =
      'PENDING_PAYMENT'

    if (transaction_status === 'capture') {
      if (fraud_status === 'challenge') {
        paymentStatus = 'PENDING'
        orderStatus = 'PENDING_PAYMENT'
      } else if (fraud_status === 'accept') {
        paymentStatus = 'VERIFIED'
        orderStatus = 'PAID'
      }
    } else if (transaction_status === 'settlement') {
      paymentStatus = 'VERIFIED'
      orderStatus = 'PAID'
    } else if (transaction_status === 'pending') {
      paymentStatus = 'PENDING'
      orderStatus = 'PENDING_PAYMENT'
    } else if (
      transaction_status === 'deny' ||
      transaction_status === 'cancel' ||
      transaction_status === 'expire'
    ) {
      paymentStatus = 'REJECTED'
      orderStatus = 'CANCELLED'
    }

    // 4. Update database in atomic transaction
    // Cari semua pesanan milik USER YANG SAMA yang terhubung dalam transaksi ini
    const relatedOrders = await prisma.order.findMany({
      where: {
        userId: order.userId,
        OR: [
          { id: order.id },
          { orderNumber: order.orderNumber },
          { payment: { notes: { contains: order_id } } },
        ],
      },
      include: {
        payment: true,
        items: true,
        user: true,
        store: true,
      },
    })

    const ordersToUpdate = relatedOrders.length > 0 ? relatedOrders : [order]

    // Security: Verify gross_amount matches expected total before marking PAID
    if (orderStatus === 'PAID') {
      const pendingOrders = ordersToUpdate.filter(
        (o) => o.status === 'PENDING_PAYMENT'
      )
      const expectedTotal = Math.round(
        (pendingOrders.length > 0 ? pendingOrders : ordersToUpdate).reduce(
          (sum, o) => sum + (Number(o.total) || 0),
          0
        )
      )
      const webhookGrossAmount = Math.round(Number(gross_amount))
      if (
        !Number.isFinite(webhookGrossAmount) ||
        webhookGrossAmount < expectedTotal
      ) {
        console.warn('[Midtrans Webhook] Gross amount mismatch:', {
          order_id,
          webhookGrossAmount,
          expectedTotal,
        })
        return NextResponse.json(
          { error: 'Gross amount mismatch' },
          { status: 400 }
        )
      }
    }

    await prisma.$transaction(async (tx: any) => {
      for (const ord of ordersToUpdate) {
        // Security: Prevent state regression (e.g. an older expired attempt must NEVER revert a PAID/SHIPPED/COMPLETED order)
        if (ord.status !== 'PENDING_PAYMENT') {
          continue
        }

        // Ignore 'pending' notifications that do not change status
        if (orderStatus === 'PENDING_PAYMENT') {
          continue
        }

        // Atomic conditional status transition so concurrent webhooks cannot double-restock
        const transition = await tx.order.updateMany({
          where: { id: ord.id, status: 'PENDING_PAYMENT' },
          data: {
            status: orderStatus,
          },
        })

        if (transition.count === 0) {
          continue
        }

        // Update or create payment record
        const paymentNotes = body.transaction_id
          ? `Midtrans TX: ${body.transaction_id}`
          : ord.payment?.notes || undefined

        if (ord.payment) {
          await tx.payment.update({
            where: { id: ord.payment.id },
            data: {
              status: paymentStatus,
              notes: paymentNotes,
            },
          })
        } else {
          await tx.payment.create({
            data: {
              orderId: ord.id,
              method: 'MIDTRANS',
              amount: ord.total,
              status: paymentStatus,
              notes: paymentNotes,
            },
          })
        }

        // If payment failed or expired, restore stock back to inventory (guaranteed once via transition.count === 1)
        if (orderStatus === 'CANCELLED') {
          for (const item of ord.items || []) {
            if (item.variantId) {
              await tx.productVariant
                .update({
                  where: { id: item.variantId },
                  data: { stock: { increment: item.quantity } },
                })
                .catch(() => {})
            }
            if (item.productId) {
              await tx.product
                .update({
                  where: { id: item.productId },
                  data: { stock: { increment: item.quantity } },
                })
                .catch(() => {})
            }
          }
        }
      }
    })

    // 5. Fire non-blocking PAYMENT_VERIFIED notification if paid
    if (paymentStatus === 'VERIFIED') {
      import('@/lib/notifications').then(({ dispatchTransactional }) => {
        dispatchTransactional({
          event: 'PAYMENT_VERIFIED',
          orderId: order.id,
          orderNumber: order.orderNumber,
          userId: order.userId,
          customerName: order.user?.name || 'Pelanggan',
          customerPhone: order.user?.phone || undefined,
          customerEmail: order.user?.email || undefined,
          totalAmount: order.total,
          storeName: order.store?.name || 'Cabang Toko Resmi',
        }).catch((err) =>
          console.error('[PAYMENT_VERIFIED NOTIFICATION ERROR]:', err)
        )
      })
    }

    console.log(
      `[Midtrans Webhook] Successfully processed ${order_id}: ${transaction_status} -> Payment: ${paymentStatus}, Order: ${orderStatus}`
    )

    return NextResponse.json({
      status: 'OK',
      message: 'Notification processed successfully',
      orderNumber: order_id,
      paymentStatus,
    })
  } catch (error: any) {
    console.error('[Midtrans Webhook] Error processing notification:', error)
    return NextResponse.json(
      {
        error: 'Internal server error processing webhook',
        details: error.message,
      },
      { status: 500 }
    )
  }
}
