import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import {
  calculateCancelRefundBreakdown,
  extractMidtransOrderId,
  parseCancelRequest,
  upsertCancelRequestInNotes,
  type OrderCancelRequestMetadata,
} from '@/lib/order-cancel-request'

const formatRupiah = (amount: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(amount || 0))

// POST - Pengajuan pembatalan oleh customer (butuh persetujuan toko jika sudah dibayar/escrow)
//        atau konfirmasi/penolakan pembatalan oleh Admin Toko / Superadmin dengan auto-refund Midtrans.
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
    const body = await request.json().catch(() => ({}))
    const {
      reason = 'Dibatalkan oleh pembeli',
      action,
      rejectionReason,
    }: {
      reason?: string
      action?: 'REQUEST_CANCEL' | 'APPROVE_CANCEL' | 'REJECT_CANCEL'
      rejectionReason?: string
    } = body

    // Check authorization: customer owner, store admin of order, or superadmin
    const userRole = session.user.role || 'CUSTOMER'
    const isCustomer = userRole === 'CUSTOMER'
    const isSuperOrAdmin = userRole === 'SUPER_ADMIN' || userRole === 'ADMIN'
    const isStoreStaff =
      userRole === 'STORE_ADMIN' || userRole === 'STORE_SALES'

    let userStoreId = (session.user as any).storeId || null
    if (isStoreStaff && !userStoreId) {
      const u = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { storeId: true },
      })
      userStoreId = u?.storeId || null
    }

    // Check if order exists
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            product: { select: { id: true, storeId: true } },
          },
        },
        payment: true,
        user: true,
        store: true,
      },
    })

    if (!order) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan' },
        { status: 404 }
      )
    }

    if (isCustomer && order.userId !== session.user.id) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan' },
        { status: 404 }
      )
    }

    const isStoreOwned =
      userStoreId &&
      (order.storeId === userStoreId ||
        order.items?.some((i: any) => i.product?.storeId === userStoreId))

    if (isStoreStaff && !isStoreOwned) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan' },
        { status: 404 }
      )
    }

    if (!isCustomer && !isStoreStaff && !isSuperOrAdmin) {
      return NextResponse.json(
        { error: 'Tidak memiliki izin membatalkan pesanan ini' },
        { status: 403 }
      )
    }

    // Only allow cancellation if order is not yet shipped / completed
    const cancellableStatuses = [
      'PENDING_PAYMENT',
      'PAID',
      'PROCESSING',
      'IN_PROGRESS',
    ]
    if (!cancellableStatuses.includes(order.status)) {
      return NextResponse.json(
        {
          error:
            'Pesanan sudah dalam pengiriman kurir atau telah selesai dan tidak dapat dibatalkan.',
        },
        { status: 400 }
      )
    }

    const isPaidEscrowOrder = order.status !== 'PENDING_PAYMENT'
    const existingCancelReq = parseCancelRequest(order.notes)
    const resolverName =
      session.user.name ||
      (isStoreStaff ? order.store?.name || 'Admin Toko' : 'Superadmin')

    // =========================================================================
    // ALUR 1: CUSTOMER MENGAJUKAN PEMBATALAN PESANAN YANG SUDAH DIBAYAR (ESCROW)
    // Tidak langsung CANCELLED! Harus menunggu persetujuan Admin Toko.
    // =========================================================================
    if (isCustomer && isPaidEscrowOrder) {
      if (existingCancelReq?.status === 'PENDING') {
        return NextResponse.json(
          {
            error:
              'Pengajuan pembatalan Anda sudah tercatat dan sedang menunggu persetujuan Admin Toko.',
          },
          { status: 400 }
        )
      }

      const refundBreakdown = calculateCancelRefundBreakdown(
        order.total,
        order.payment?.method,
        order.payment?.notes
      )

      const cancelRequestMeta: OrderCancelRequestMetadata = {
        status: 'PENDING',
        reason: reason || 'Pengajuan pembatalan oleh pembeli',
        requestedBy: 'CUSTOMER',
        requestedAt: new Date().toISOString(),
        originalPaidAmount: refundBreakdown.originalPaidAmount,
        midtransTransferFee: refundBreakdown.midtransTransferFee,
        refundAmount: refundBreakdown.refundAmount,
      }

      const updatedNotes = upsertCancelRequestInNotes(
        order.notes,
        cancelRequestMeta
      )

      const updatedOrder = await prisma.order.update({
        where: { id: orderId },
        data: { notes: updatedNotes },
      })

      // Kirim notifikasi ke Admin Toko cabang & Superadmin untuk konfirmasi
      try {
        const notifyRecipients = await prisma.user.findMany({
          where: {
            OR: [
              ...(order.storeId
                ? [{ storeId: order.storeId, role: 'STORE_ADMIN' as const }]
                : []),
              { role: 'SUPER_ADMIN' as const },
            ],
            isActive: true,
          },
          select: { id: true },
        })

        if (notifyRecipients.length > 0) {
          await prisma.notification.createMany({
            data: notifyRecipients.map((recipient) => ({
              userId: recipient.id,
              type: 'ORDER_STATUS_CHANGED' as const,
              title: `Pengajuan Pembatalan #${order.orderNumber}`,
              message: `${order.user?.name || 'Pembeli'} mengajukan pembatalan pesanan. Alasan: "${cancelRequestMeta.reason}". Konfirmasi pembatalan di halaman Pesanan untuk mengembalikan dana escrow (${formatRupiah(refundBreakdown.refundAmount)}) via Midtrans.`,
              link: `/dashboard/admin/orders?search=${encodeURIComponent(order.orderNumber)}`,
            })),
          })
        }
      } catch (notifErr) {
        console.warn(
          'Failed to notify store admin for cancel request:',
          notifErr
        )
      }

      return NextResponse.json({
        success: true,
        pendingApproval: true,
        cancelRequest: cancelRequestMeta,
        order: updatedOrder,
        message:
          'Pengajuan pembatalan berhasil dikirim. Menunggu persetujuan Admin Toko untuk pengembalian dana escrow via Midtrans.',
      })
    }

    // =========================================================================
    // ALUR 2: ADMIN TOKO / SUPERADMIN MENOLAK PENGAJUAN PEMBATALAN
    // =========================================================================
    if (!isCustomer && action === 'REJECT_CANCEL') {
      if (!existingCancelReq || existingCancelReq.status !== 'PENDING') {
        return NextResponse.json(
          {
            error:
              'Tidak ada pengajuan pembatalan yang sedang menunggu persetujuan pada pesanan ini.',
          },
          { status: 400 }
        )
      }

      const rejectedMeta: OrderCancelRequestMetadata = {
        ...existingCancelReq,
        status: 'REJECTED',
        resolvedAt: new Date().toISOString(),
        resolvedByName: resolverName,
        rejectionReason:
          rejectionReason ||
          'Pesanan sudah dipersiapkan untuk pengiriman oleh toko.',
      }

      const updatedNotes = upsertCancelRequestInNotes(order.notes, rejectedMeta)
      const updatedOrder = await prisma.order.update({
        where: { id: orderId },
        data: { notes: updatedNotes },
      })

      try {
        await prisma.notification.create({
          data: {
            userId: order.userId,
            type: 'ORDER_STATUS_CHANGED',
            title: `Pengajuan Pembatalan Ditolak (#${order.orderNumber})`,
            message: `Admin Toko menolak pengajuan pembatalan pesanan Anda. ${rejectedMeta.rejectionReason}`,
            link: `/dashboard/customer/orders/${order.id}`,
          },
        })
      } catch (notifErr) {
        console.warn('Failed to notify customer on cancel rejection:', notifErr)
      }

      return NextResponse.json({
        success: true,
        rejected: true,
        cancelRequest: rejectedMeta,
        order: updatedOrder,
        message:
          'Pengajuan pembatalan ditolak. Pesanan dapat dilanjutkan ke pengiriman.',
      })
    }

    // =========================================================================
    // ALUR 3: EKSEKUSI PEMBATALAN FINAL
    // - Customer membatalkan pesanan PENDING_PAYMENT (belum bayar)
    // - Admin Toko / Superadmin mengonfirmasi pembatalan (APPROVE_CANCEL) atau membatalkan pesanan PAID
    //   -> Otomatis mengembalikan dana escrow ke pembeli via Midtrans (dipotong biaya transfer Midtrans).
    // =========================================================================
    const cancellerActor = isCustomer
      ? 'Pembeli'
      : isStoreStaff
        ? `Toko (${order.store?.name || 'Admin Toko'})`
        : 'Superadmin'

    const effectiveReason = existingCancelReq?.reason || reason
    let midtransRefundKey: string | undefined
    let midtransRefundStatus: string | undefined
    let refundBreakdown: ReturnType<
      typeof calculateCancelRefundBreakdown
    > | null = null

    if (isPaidEscrowOrder) {
      refundBreakdown = calculateCancelRefundBreakdown(
        order.total,
        order.payment?.method,
        order.payment?.notes
      )
      midtransRefundKey = `CANCEL-${order.orderNumber}-${Date.now().toString().slice(-6)}`
      midtransRefundStatus = 'INITIATED_MIDTRANS'
    }

    let updatedNotes = order.notes
      ? `${order.notes}\n[Pembatalan oleh ${cancellerActor} ${new Date().toLocaleDateString('id-ID')}]: ${effectiveReason}`
      : `[Pembatalan oleh ${cancellerActor} ${new Date().toLocaleDateString('id-ID')}]: ${effectiveReason}`

    let approvedCancelMeta: OrderCancelRequestMetadata | null = null
    if (isPaidEscrowOrder && refundBreakdown) {
      approvedCancelMeta = {
        status: 'APPROVED',
        reason: effectiveReason,
        requestedBy:
          existingCancelReq?.requestedBy ||
          (isStoreStaff ? 'STORE' : 'SUPER_ADMIN'),
        requestedAt: existingCancelReq?.requestedAt || new Date().toISOString(),
        resolvedAt: new Date().toISOString(),
        resolvedByName: resolverName,
        originalPaidAmount: refundBreakdown.originalPaidAmount,
        midtransTransferFee: refundBreakdown.midtransTransferFee,
        refundAmount: refundBreakdown.refundAmount,
        midtransRefundKey,
        midtransRefundStatus,
      }
      updatedNotes = upsertCancelRequestInNotes(
        updatedNotes,
        approvedCancelMeta
      )
    }

    // Eksekusi atomik: kunci transisi status dengan updateMany (cegah double-restock & double-refund paralel)
    const atomicCancellableStatuses = ['PENDING_PAYMENT', 'PAID', 'IN_PROGRESS']
    const txCancelResult = await prisma.$transaction(async (tx) => {
      const transition = await tx.order.updateMany({
        where: {
          id: orderId,
          status: { in: atomicCancellableStatuses as any },
        },
        data: {
          status: 'CANCELLED',
          notes: updatedNotes,
        },
      })

      if (transition.count === 0) {
        return { didCancel: false, cancelled: null }
      }

      // Kembalikan stok unit produk dan varian (dijamin tepat 1x)
      for (const item of order.items) {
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

      // Update payment note/status
      if (order.payment) {
        if (order.status === 'PENDING_PAYMENT') {
          await tx.payment.update({
            where: { id: order.payment.id },
            data: {
              status: 'REJECTED',
              notes: order.payment.notes
                ? `${order.payment.notes} - Pesanan dibatalkan`
                : 'Pesanan dibatalkan',
            },
          })
        } else if (refundBreakdown) {
          await tx.payment.update({
            where: { id: order.payment.id },
            data: {
              notes: order.payment.notes
                ? `${order.payment.notes}\n[MIDTRANS_CANCEL_REFUND:${midtransRefundKey}|AMOUNT:${refundBreakdown.refundAmount}|FEE:${refundBreakdown.midtransTransferFee}]`
                : `[MIDTRANS_CANCEL_REFUND:${midtransRefundKey}|AMOUNT:${refundBreakdown.refundAmount}|FEE:${refundBreakdown.midtransTransferFee}]`,
            },
          })
        }
      }

      if (isPaidEscrowOrder && refundBreakdown) {
        await tx.auditLog.create({
          data: {
            userId: session.user.id,
            action: 'ORDER_CANCEL_APPROVED_MIDTRANS_REFUND',
            entityType: 'Order',
            entityId: order.id,
            details: {
              orderNumber: order.orderNumber,
              approvedBy: resolverName,
              originalPaidAmount: refundBreakdown.originalPaidAmount,
              midtransTransferFee: refundBreakdown.midtransTransferFee,
              refundAmount: refundBreakdown.refundAmount,
              midtransRefundKey,
              midtransRefundStatus,
            },
          },
        })
      }

      const cancelled = await tx.order.findUnique({ where: { id: orderId } })
      return { didCancel: true, cancelled }
    })

    if (!txCancelResult.didCancel || !txCancelResult.cancelled) {
      return NextResponse.json(
        { error: 'Pesanan sudah dibatalkan atau status telah berubah' },
        { status: 409 }
      )
    }

    const updatedOrder = txCancelResult.cancelled

    // Panggil refund Midtrans HANYA setelah transisi atomik ke CANCELLED sukses
    if (isPaidEscrowOrder && refundBreakdown && midtransRefundKey) {
      const midtransOrderId = extractMidtransOrderId(
        order.orderNumber,
        order.payment?.notes
      )
      try {
        const { refundMidtransTransaction } = await import('@/lib/midtrans')
        const refundRes = await refundMidtransTransaction(
          midtransOrderId,
          midtransRefundKey,
          refundBreakdown.refundAmount,
          `Pembatalan Pesanan Disetujui ${cancellerActor}: ${effectiveReason} (Potongan Biaya Transfer Midtrans ${formatRupiah(refundBreakdown.midtransTransferFee)})`
        )
        midtransRefundStatus =
          refundRes?.status_code === '200' || refundRes?.transaction_status
            ? 'REFUNDED_MIDTRANS'
            : 'INITIATED_MIDTRANS'
      } catch (midtransErr) {
        console.warn('[MIDTRANS_CANCEL_REFUND_WARN]:', midtransErr)
        midtransRefundStatus = 'INITIATED_MIDTRANS'
      }
    }

    // Kirim notifikasi ke customer bila dana escrow dikembalikan via Midtrans
    if (isPaidEscrowOrder && refundBreakdown) {
      try {
        await prisma.notification.create({
          data: {
            userId: order.userId,
            type: 'ORDER_STATUS_CHANGED',
            title: `Pembatalan Disetujui & Dana Dikembalikan (#${order.orderNumber})`,
            message: `Pembatalan pesanan disetujui oleh ${cancellerActor}. Dana escrow sebesar ${formatRupiah(refundBreakdown.refundAmount)} (setelah potongan biaya transfer Midtrans ${formatRupiah(refundBreakdown.midtransTransferFee)}) otomatis dikirim kembali ke rekening Anda melalui Midtrans.`,
            link: `/dashboard/customer/orders/${order.id}`,
          },
        })
      } catch (notifErr) {
        console.warn(
          'Failed to send refund notification to customer:',
          notifErr
        )
      }
    }

    // Kirim bukti pembatalan transaksi ke email pengguna
    try {
      const { sendOrderCancelledEmail } = await import('@/lib/email')
      await sendOrderCancelledEmail({ orderId, reason: effectiveReason })
    } catch (emailErr) {
      console.error('Failed to send order cancelled email:', emailErr)
    }

    return NextResponse.json({
      success: true,
      refundedViaMidtrans: Boolean(isPaidEscrowOrder && refundBreakdown),
      refundAmount: refundBreakdown?.refundAmount ?? 0,
      midtransTransferFee: refundBreakdown?.midtransTransferFee ?? 0,
      midtransRefundKey,
      cancelRequest: approvedCancelMeta,
      order: updatedOrder,
      message:
        isPaidEscrowOrder && refundBreakdown
          ? `Pembatalan dikonfirmasi. Dana escrow sebesar ${formatRupiah(refundBreakdown.refundAmount)} (dipotong biaya transfer Midtrans ${formatRupiah(refundBreakdown.midtransTransferFee)}) otomatis dikirim kembali ke pembeli via Midtrans.`
          : 'Pesanan berhasil dibatalkan',
    })
  } catch (error) {
    console.error('Error cancelling order:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
