import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ orderId: string }> }
) {
  try {
    const session = await auth()
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { orderId } = await params
    const body = await request.json()
    const { status, finalPrice, trackingNumber } = body

    // Get user with role
    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
    })

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    // Get order with items and user
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true, user: true, store: true },
    })

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    }

    // Check authorization
    const isSuperOrAdmin = user.role === 'SUPER_ADMIN' || user.role === 'ADMIN'
    let userStoreId = user.storeId
    if (
      !userStoreId &&
      (user.role === 'STORE_ADMIN' || user.role === 'STORE_SALES')
    ) {
      const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        select: { storeId: true },
      })
      userStoreId = dbUser?.storeId || null
    }

    const isStoreStaff =
      user.role === 'STORE_ADMIN' || user.role === 'STORE_SALES'
    const isStoreAdminOfOrder =
      isStoreStaff && userStoreId && order.storeId === userStoreId

    if (isStoreStaff && !isStoreAdminOfOrder) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    }

    if (!isSuperOrAdmin && !isStoreAdminOfOrder) {
      const technician = await prisma.technician.findUnique({
        where: { userId: user.id },
      })

      if (!technician || order.technicianId !== technician.id) {
        return NextResponse.json({ error: 'Order not found' }, { status: 404 })
      }
    }

    // Handle setting final price on service items (Security: ONLY allowed while PENDING_PAYMENT!)
    if (finalPrice !== undefined && typeof finalPrice === 'number') {
      if (order.status !== 'PENDING_PAYMENT') {
        return NextResponse.json(
          { error: 'Harga final hanya dapat diubah sebelum pesanan dibayar' },
          { status: 400 }
        )
      }
      if (
        !Number.isFinite(finalPrice) ||
        finalPrice < 0 ||
        finalPrice > 1_000_000_000
      ) {
        return NextResponse.json(
          { error: 'Harga final harus berupa angka positif yang valid' },
          { status: 400 }
        )
      }
      // Find the service item
      const serviceItem = order.items.find((item) => item.serviceId !== null)

      if (serviceItem) {
        // Update the order item with final price
        await prisma.orderItem.update({
          where: { id: serviceItem.id },
          data: {
            finalPrice: finalPrice,
            subtotal: finalPrice,
          },
        })

        // Recalculate order total
        const newTotal = order.items.reduce((sum, item) => {
          if (item.id === serviceItem.id) {
            return sum + finalPrice
          }
          return sum + item.subtotal
        }, 0)

        await prisma.order.update({
          where: { id: orderId },
          data: {
            total: newTotal,
            subtotal: newTotal,
          },
        })
      }

      // Fetch updated order
      const updatedOrder = await prisma.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      })

      return NextResponse.json({
        order: updatedOrder,
        message: 'Harga final berhasil disimpan',
      })
    }

    // Handle status update
    if (status) {
      const validStatuses = [
        'PENDING_PAYMENT',
        'PAID',
        'IN_PROGRESS',
        'SHIPPED',
        'COMPLETED',
        'CANCELLED',
        'COMPLAINED',
        'RETURNED',
      ]
      if (!validStatuses.includes(status)) {
        return NextResponse.json(
          { error: 'Status pesanan tidak valid' },
          { status: 400 }
        )
      }

      // Security: Prevent unpaid orders from jumping straight to IN_PROGRESS/SHIPPED/COMPLETED by non-Superadmin
      if (
        order.status === 'PENDING_PAYMENT' &&
        ['PAID', 'IN_PROGRESS', 'SHIPPED', 'COMPLETED'].includes(status) &&
        user.role !== 'SUPER_ADMIN'
      ) {
        return NextResponse.json(
          {
            error:
              'Pesanan yang belum dibayar hanya dapat dikonfirmasi oleh Superadmin',
          },
          { status: 403 }
        )
      }

      // Security: Prevent non-Superadmin from resurrecting CANCELLED/RETURNED orders or downgrading COMPLETED orders
      if (
        (order.status === 'CANCELLED' || order.status === 'RETURNED') &&
        status !== order.status &&
        user.role !== 'SUPER_ADMIN'
      ) {
        return NextResponse.json(
          {
            error:
              'Pesanan yang sudah dibatalkan atau diretur tidak dapat diubah statusnya lagi',
          },
          { status: 400 }
        )
      }

      if (
        order.status === 'COMPLETED' &&
        status === 'PENDING_PAYMENT' &&
        user.role !== 'SUPER_ADMIN'
      ) {
        return NextResponse.json(
          { error: 'Pesanan selesai tidak dapat dikembalikan ke belum bayar' },
          { status: 400 }
        )
      }

      // Security: Prevent STORE_ADMIN / STORE_SALES / TECHNICIAN from self-completing orders to prematurely release escrow balance
      if (
        status === 'COMPLETED' &&
        (user.role === 'STORE_ADMIN' ||
          user.role === 'STORE_SALES' ||
          user.role === 'TECHNICIAN')
      ) {
        return NextResponse.json(
          {
            error:
              'Penyelesaian pesanan & pencairan dana escrow hanya dapat dikonfirmasi oleh pembeli atau Superadmin',
          },
          { status: 403 }
        )
      }

      // ONLY SUPER_ADMIN can confirm payment (PENDING_PAYMENT -> PAID)
      if (status === 'PAID' && order.status === 'PENDING_PAYMENT') {
        if (user.role !== 'SUPER_ADMIN') {
          return NextResponse.json(
            { error: 'Only Super Admin can confirm payments' },
            { status: 403 }
          )
        }
        // Clear the payment request flag when confirming
        const updatedOrder = await prisma.order.update({
          where: { id: orderId },
          data: {
            status,
            technicianPaymentRequestedById: null,
            technicianPaymentRequestedAt: null,
          },
        })
        return NextResponse.json({ order: updatedOrder })
      }

      // When technician sends order to PENDING_PAYMENT, set the payment request flag
      if (status === 'PENDING_PAYMENT' && order.status === 'IN_PROGRESS') {
        const technician = await prisma.technician.findUnique({
          where: { userId: user.id },
        })

        if (technician) {
          const updatedOrder = await prisma.order.update({
            where: { id: orderId },
            data: {
              status,
              technicianPaymentRequestedById: user.id,
              technicianPaymentRequestedAt: new Date(),
            },
          })
          return NextResponse.json({ order: updatedOrder })
        }
      }

      const now = new Date()
      const warrantyExpiry = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
      const isNewlyCompleted =
        status === 'COMPLETED' && order.status !== 'COMPLETED'

      const updatedOrder = await prisma.order.update({
        where: { id: orderId },
        data: {
          status,
          ...(status === 'COMPLETED'
            ? {
                completedAt: isNewlyCompleted ? now : order.completedAt || now,
                customerConfirmedAt: isNewlyCompleted
                  ? now
                  : order.customerConfirmedAt || now,
                warrantyExpiryDate: order.warrantyExpiryDate || warrantyExpiry,
              }
            : {}),
          ...(trackingNumber ? { trackingNumber } : {}),
        },
      })

      // Kirim email & notifikasi multi-channel sesuai perubahan status
      try {
        const {
          sendOrderCompletedEmail,
          sendOrderCancelledEmail,
          sendOrderRefundedEmail,
          sendOrderComplainedEmail,
        } = await import('@/lib/email')
        const { dispatchTransactional } = await import('@/lib/notifications')

        if (status === 'COMPLETED') {
          await sendOrderCompletedEmail({ orderId: order.id })
          if (order.user?.phone) {
            await dispatchTransactional({
              event: 'ORDER_COMPLETED',
              orderId: order.id,
              orderNumber: order.orderNumber,
              userId: order.userId,
              customerName: order.user?.name || 'Pelanggan',
              customerPhone: order.user?.phone,
              storeName: order.store?.name,
            })
          }
        } else if (status === 'SHIPPED') {
          await dispatchTransactional({
            event: 'ORDER_SHIPPED',
            orderId: order.id,
            orderNumber: order.orderNumber,
            userId: order.userId,
            customerName: order.user?.name || 'Pelanggan',
            customerPhone: order.user?.phone || undefined,
            customerEmail: order.user?.email || undefined,
            courierName: order.courierCode || 'Kurir Logistik',
            awbNumber: trackingNumber || order.trackingNumber || '-',
          })
        } else if (status === 'CANCELLED') {
          await sendOrderCancelledEmail({
            orderId,
            reason: 'Pesanan dibatalkan oleh pihak toko / administrator',
          })
        } else if (status === 'RETURNED') {
          await sendOrderRefundedEmail({
            orderId,
            reason: 'Pengembalian dana diproses oleh toko',
          })
        } else if (status === 'COMPLAINED') {
          await sendOrderComplainedEmail({
            orderId,
            subject: 'Pesanan Ditandai Komplain',
            description:
              'Status pesanan diubah ke tahap komplain untuk penanganan garansi/unit.',
          })
        }
      } catch (notifErr) {
        console.error('Failed to trigger order status notification:', notifErr)
      }

      return NextResponse.json({ order: updatedOrder })
    }

    // Handle trackingNumber update only
    if (trackingNumber !== undefined) {
      const updatedOrder = await prisma.order.update({
        where: { id: orderId },
        data: {
          trackingNumber: trackingNumber || null,
        },
      })
      return NextResponse.json({
        order: updatedOrder,
        message: 'Nomor resi berhasil diperbarui',
      })
    }

    return NextResponse.json({ error: 'No update provided' }, { status: 400 })
  } catch (error) {
    console.error('Error updating order:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
