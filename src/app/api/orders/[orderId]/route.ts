import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import { cancelExpiredOrderIfDue } from '@/lib/order-expiration'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ orderId: string }> }
) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { orderId } = await params
    const { role, id: userId, storeId } = session.user

    // Scoped query filter by role to prevent IDOR & ID enumeration at database level
    let whereClause: any = { id: orderId }

    if (role === 'ADMIN' || role === 'SUPER_ADMIN') {
      whereClause = { id: orderId }
    } else if (role === 'STORE_ADMIN' || role === 'STORE_SALES') {
      let userStoreId = storeId
      if (!userStoreId) {
        const u = await prisma.user.findUnique({
          where: { id: userId },
          select: { storeId: true },
        })
        userStoreId = u?.storeId || null
      }
      whereClause = {
        id: orderId,
        storeId: userStoreId || 'none',
      }
    } else if (role === 'AFTER_SALES') {
      const groups = await prisma.storeGroup.findMany({
        where: { afterSalesUserId: userId },
        include: { stores: { select: { id: true } } },
      })
      const storeIds = Array.from(
        new Set(groups.flatMap((g) => g.stores.map((s) => s.id)))
      )
      // Security: Never pass storeId: undefined (which ignores filter in Prisma!)
      if (storeIds.length === 0) {
        return NextResponse.json({ error: 'Order not found' }, { status: 404 })
      }
      whereClause = {
        id: orderId,
        storeId: { in: storeIds },
      }
    } else {
      whereClause = {
        id: orderId,
        OR: [{ userId }, { technician: { userId } }],
      }
    }

    const order = await prisma.order.findFirst({
      where: whereClause,
      include: {
        user: {
          select: {
            name: true,
            email: true,
            phone: true,
          },
        },
        items: {
          select: {
            id: true,
            type: true,
            quantity: true,
            price: true,
            subtotal: true,
            finalPrice: true,
            rentalDays: true,
            service: {
              select: {
                name: true,
                category: true,
                minPrice: true,
                maxPrice: true,
              },
            },
            product: {
              select: {
                id: true,
                name: true,
                images: true,
                price: true,
              },
            },
            rentalItem: {
              select: {
                id: true,
                name: true,
                images: true,
                pricePerDay: true,
                depositAmount: true,
              },
            },
          },
        },
        technician: {
          include: {
            user: {
              select: {
                name: true,
                phone: true,
              },
            },
          },
        },
        payment: true,
        voucherUsages: {
          orderBy: { usedAt: 'asc' },
          select: {
            discountApplied: true,
            voucher: {
              select: {
                code: true,
              },
            },
          },
        },
        store: {
          select: {
            id: true,
            name: true,
            city: true,
            bankAccounts: {
              select: {
                bankName: true,
                accountNumber: true,
                accountName: true,
                isPrimary: true,
              },
            },
          },
        },
      },
    })

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    }

    // Auto-cancel jika pesanan PENDING_PAYMENT sudah melebihi batas 24 jam
    if (order.status === 'PENDING_PAYMENT') {
      const cancelCheck = await cancelExpiredOrderIfDue(order.id)
      if (cancelCheck.wasCancelled && cancelCheck.order) {
        return NextResponse.json(
          {
            order: {
              ...order,
              status: 'CANCELLED',
              notes: cancelCheck.order.notes,
              payment: order.payment
                ? { ...order.payment, status: 'EXPIRED' }
                : null,
            },
          },
          {
            headers: {
              'Cache-Control': 'no-store, must-revalidate',
            },
          }
        )
      }

      // Live reconciliation: Jika sudah ada tagihan Midtrans, cek apakah sudah dibayar di Midtrans
      const parsedMidtransId = order.payment?.notes?.match(
        /"midtransOrderId"\s*:\s*"([^"]+)"/
      )?.[1]
      if (parsedMidtransId) {
        try {
          const { checkMidtransTransactionStatus } =
            await import('@/lib/midtrans')
          const midtransStatus =
            await checkMidtransTransactionStatus(parsedMidtransId)
          const isSettled =
            midtransStatus?.transaction_status === 'settlement' ||
            (midtransStatus?.transaction_status === 'capture' &&
              midtransStatus?.fraud_status === 'accept')

          if (isSettled) {
            const related = await prisma.order.findMany({
              where: {
                userId: order.userId,
                payment: { notes: { contains: parsedMidtransId } },
                status: 'PENDING_PAYMENT',
              },
              include: { payment: true },
            })
            const toUpdate = related.length > 0 ? related : [order]
            const expectedTotal = toUpdate.reduce(
              (sum, o) => sum + Math.round(Number(o.total) || 0),
              0
            )
            const paidGrossAmount = Math.round(
              Number(midtransStatus?.gross_amount) || 0
            )
            if (paidGrossAmount >= expectedTotal && expectedTotal > 0) {
              await prisma.$transaction(async (tx) => {
                for (const ord of toUpdate) {
                  const upd = await tx.order.updateMany({
                    where: { id: ord.id, status: 'PENDING_PAYMENT' },
                    data: { status: 'PAID', updatedAt: new Date() },
                  })
                  if (upd.count > 0 && ord.payment) {
                    await tx.payment.update({
                      where: { id: ord.payment.id },
                      data: {
                        status: 'VERIFIED',
                        notes: `Midtrans Core API Settlement - TxID: ${midtransStatus.transaction_id}`,
                        updatedAt: new Date(),
                      },
                    })
                  }
                }
              })
              order.status = 'PAID'
              if (order.payment) {
                order.payment.status = 'VERIFIED'
              }
            }
          }
        } catch (_) {}
      }
    }

    // No cache for order data to ensure price updates are reflected immediately
    return NextResponse.json(
      { order },
      {
        headers: {
          'Cache-Control': 'no-store, must-revalidate',
        },
      }
    )
  } catch (error) {
    console.error('Error fetching order:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
