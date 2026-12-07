import { NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'
import prisma from '@/lib/db'
import { updateShippingStatus } from '@/lib/shipping/biteship-client'

export async function POST(request: NextRequest) {
  try {
    // 1. Signature / Token verification (fail-closed outside unit tests)
    const webhookToken = request.headers.get('x-webhook-token') || ''
    const expectedToken = process.env.BITESHIP_WEBHOOK_TOKEN || ''
    const isTestEnv =
      process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)

    if (!isTestEnv && !expectedToken) {
      console.error(
        '[Biteship Webhook] BITESHIP_WEBHOOK_TOKEN belum dikonfigurasi.'
      )
      return NextResponse.json(
        { error: 'Webhook token not configured' },
        { status: 500 }
      )
    }

    if (expectedToken) {
      const a = Buffer.from(webhookToken, 'utf-8')
      const b = Buffer.from(expectedToken, 'utf-8')
      const isMatch = a.length === b.length && crypto.timingSafeEqual(a, b)
      if (!isMatch) {
        console.warn('[Biteship Webhook] Invalid signature token received')
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }
    }

    const body = await request.json()

    const { event, order_id, courier, status } = body

    if (!order_id) {
      return NextResponse.json({ received: true })
    }

    const trackingLookup = courier?.waybill_id || courier?.tracking_id
    const orderWhereOr: any[] = [{ id: order_id }, { orderNumber: order_id }]
    if (typeof trackingLookup === 'string' && trackingLookup.trim()) {
      orderWhereOr.push({ trackingNumber: trackingLookup.trim() })
    }

    const order = await prisma.order.findFirst({
      where: {
        OR: orderWhereOr,
      },
      include: {
        user: true,
      },
    })

    if (order) {
      // Security: Never allow shipping webhook to mutate unpaid (PENDING_PAYMENT) or terminal (CANCELLED, RETURNED, COMPLETED) orders!
      const shippableStatuses = ['PAID', 'IN_PROGRESS', 'SHIPPED', 'COMPLAINED']
      if (!shippableStatuses.includes(order.status)) {
        return NextResponse.json({
          received: true,
          ignored: true,
          reason: 'Order status is not eligible for shipping webhook updates',
        })
      }

      let nextStatus = order.status
      let statusLabel = ''

      if (status === 'delivered') {
        // Security: Only transition to COMPLETED if order was already PAID/IN_PROGRESS/SHIPPED
        nextStatus = 'COMPLETED'
        statusLabel = 'Paket telah diterima oleh customer'

        // Dispatch ORDER_DELIVERED notification
        import('@/lib/notifications').then(({ dispatchTransactional }) => {
          dispatchTransactional({
            event: 'ORDER_DELIVERED',
            orderId: order.id,
            orderNumber: order.orderNumber,
            userId: order.userId,
            customerName: order.user?.name || 'Pelanggan',
            customerPhone: order.user?.phone || undefined,
            customerEmail: order.user?.email || undefined,
          }).catch((err) =>
            console.error('[ORDER_DELIVERED NOTIFICATION ERROR]:', err)
          )
        })
      } else if (status === 'returned' || status === 'return_to_sender') {
        nextStatus = 'RETURNED'
        statusLabel = 'Paket dikembalikan ke toko asal'
      } else if (status === 'cancelled') {
        nextStatus = 'CANCELLED'
        statusLabel = 'Pengiriman dibatalkan'
      } else if (
        [
          'allocated',
          'picking_up',
          'dropping_off',
          'on_transit',
          'with_courier',
        ].includes(status)
      ) {
        nextStatus = 'IN_PROGRESS'
        statusLabel = 'Paket sedang dalam perjalanan'
      } else if (
        ['exception', 'damaged', 'lost', 'address_not_found'].includes(status)
      ) {
        nextStatus = 'COMPLAINED'
        statusLabel = `Kendala pengiriman terdeteksi: ${status}`
      }

      if (nextStatus !== order.status) {
        await prisma.order.update({
          where: { id: order.id },
          data: {
            status: nextStatus,
            trackingNumber: courier?.waybill_id || order.trackingNumber,
          },
        })

        updateShippingStatus(
          order.id,
          nextStatus === 'COMPLETED'
            ? 'DELIVERED'
            : nextStatus === 'CANCELLED'
              ? 'CANCELLED'
              : 'DROPPING_OFF',
          statusLabel,
          statusLabel,
          courier?.current_location || undefined
        )

        try {
          await prisma.auditLog.create({
            data: {
              action: 'SHIPPING_STATUS_UPDATED',
              entityType: 'Order',
              entityId: order.id,
              details: JSON.stringify({
                event,
                fromStatus: order.status,
                toStatus: nextStatus,
                courierStatus: status,
                trackingNumber: courier?.waybill_id || order.trackingNumber,
              }),
            },
          })
        } catch {
          // AuditLog failure is non-critical
        }
      }
    }

    return NextResponse.json({ success: true, message: 'Webhook processed' })
  } catch (error) {
    console.error('Error handling shipping webhook:', error)
    return NextResponse.json(
      { error: 'Internal server error processing webhook' },
      { status: 500 }
    )
  }
}
