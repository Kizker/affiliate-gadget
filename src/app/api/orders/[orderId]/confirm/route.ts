import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'

// POST - Customer confirms order completion
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ orderId: string }> }
) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { orderId } = await params

    // Check if order exists and belongs to this customer
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        orderNumber: true,
        userId: true,
        status: true,
        customerConfirmedAt: true,
        total: true,
        subtotal: true,
        shippingCost: true,
        insuranceFee: true,
        discountAmount: true,
        courierCode: true,
        courierService: true,
        trackingNumber: true,
        user: true,
        storeId: true,
        store: {
          select: {
            id: true,
            name: true,
            companyName: true,
            group: {
              select: {
                afterSalesUserId: true,
              },
            },
          },
        },
        items: {
          select: {
            id: true,
            price: true,
            quantity: true,
            variantName: true,
            product: { select: { name: true } },
            service: { select: { name: true } },
            rentalItem: { select: { name: true } },
          },
        },
      },
    })

    if (!order || order.userId !== session.user.id) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    }

    if (
      order.status === 'PENDING_PAYMENT' ||
      order.status === 'CANCELLED' ||
      order.status === 'RETURNED'
    ) {
      return NextResponse.json(
        {
          error:
            order.status === 'PENDING_PAYMENT'
              ? 'Pesanan belum dibayar dan tidak dapat dikonfirmasi diterima'
              : 'Pesanan yang telah dibatalkan atau diretur tidak dapat dikonfirmasi',
        },
        { status: 400 }
      )
    }

    if (order.customerConfirmedAt) {
      return NextResponse.json(
        { error: 'Pesanan sudah dikonfirmasi diterima sebelumnya' },
        { status: 400 }
      )
    }

    const now = new Date()
    const warrantyExpiry = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)

    // Konfirmasi pesanan diterima & aktifkan garansi 30 hari
    // Pesanan yang baru diterima BELUM berstatus COMPLETED, karena masih dalam masa garansi 30 hari dan masih bisa komplain/retur!
    // Dana masih aman di dalam Escrow. Pesanan selesai otomatis 30 hari setelah diterima, atau jika customer menyelesaikannya secara manual.
    const updatedOrder = await prisma.order.update({
      where: { id: orderId },
      data: {
        customerConfirmedAt: now,
        warrantyExpiryDate: warrantyExpiry,
      },
    })

    // Selesaikan tiket retur / penggantian unit baru yang aktif pada pesanan ini
    await prisma.returnRequest
      .updateMany({
        where: {
          orderId: order.id,
          status: { in: ['PENDING', 'IN_REVIEW', 'APPROVED'] },
        },
        data: {
          status: 'COMPLETED',
          resolvedAt: now,
        },
      })
      .catch(() => {})

    // Handover otomatis ruang chat ke Admin After Sales HANYA jika toko benar-benar
    // terdaftar di Group After Sales. Toko mandiri (tanpa Group) tetap ditangani
    // langsung oleh Admin Toko itu sendiri sebagai After Sales mandiri — JANGAN
    // pernah mengalihkan klaim percakapan ke akun After Sales acak/global.
    try {
      const targetStoreId = order.storeId || order.store?.id
      const afterSalesUserId = order.store?.group?.afterSalesUserId || null

      if (targetStoreId && afterSalesUserId) {
        await prisma.adminChatRoom.updateMany({
          where: {
            customerId: order.userId,
            OR: [{ storeId: targetStoreId }, { orderId: order.id }],
          },
          data: {
            orderId: order.id,
            claimedById: afterSalesUserId,
            claimedAt: now,
          },
        })
      }
    } catch (handoverErr) {
      console.warn('Non-fatal chat room handover error:', handoverErr)
    }

    // Kirim tanda bukti transaksi selesai via email (Resend) & notifikasi WhatsApp
    try {
      const { dispatchTransactional } = await import('@/lib/notifications')
      const itemsList = order.items.map((it) => ({
        name:
          it.product?.name ||
          it.service?.name ||
          it.rentalItem?.name ||
          'Gadget Smartphone',
        variant: it.variantName || undefined,
        quantity: it.quantity || 1,
        price: it.price,
      }))

      const formattedWarranty = new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(warrantyExpiry)

      await dispatchTransactional({
        event: 'ORDER_COMPLETED',
        orderId: order.id,
        orderNumber: order.orderNumber,
        userId: order.userId,
        customerName: order.user?.name || session.user.name || 'Pelanggan',
        customerPhone:
          order.user?.phone ||
          (session.user as { phone?: string })?.phone ||
          undefined,
        customerEmail: order.user?.email || session.user.email || undefined,
        storeName: order.store?.companyName || order.store?.name,
        courierName: order.courierCode || 'Kurir Logistik',
        courierService: order.courierService || undefined,
        awbNumber: order.trackingNumber || undefined,
        totalAmount: order.total,
        subtotal: order.subtotal,
        shippingCost: order.shippingCost,
        insuranceFee: order.insuranceFee,
        discountAmount: order.discountAmount,
        items: itemsList,
        warrantyExpiryDate: formattedWarranty,
      })
    } catch (notifErr) {
      console.error('Failed to send order completed notification:', notifErr)
    }

    return NextResponse.json({
      success: true,
      order: updatedOrder,
      message:
        'Pesanan berhasil dikonfirmasi diterima. Garansi 30 hari tukar unit kini aktif!',
    })
  } catch (error) {
    console.error('Error confirming order:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
