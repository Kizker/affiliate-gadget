import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import { chargeMidtransTransaction, CustomPaymentMethod } from '@/lib/midtrans'
import { cancelExpiredOrderIfDue } from '@/lib/order-expiration'

export async function GET(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const orderId =
      searchParams.get('orderId') || searchParams.get('orderNumber')

    if (!orderId) {
      return NextResponse.json(
        { error: 'orderId wajib diisi' },
        { status: 400 }
      )
    }

    const order = await prisma.order.findFirst({
      where: {
        OR: [{ id: orderId }, { orderNumber: orderId }],
      },
      include: {
        payment: true,
      },
    })

    if (!order) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan' },
        { status: 404 }
      )
    }

    if (
      order.userId !== session.user.id &&
      session.user.role !== 'SUPER_ADMIN' &&
      session.user.role !== 'ADMIN'
    ) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan' },
        { status: 404 }
      )
    }
    const cancelCheck = await cancelExpiredOrderIfDue(order.id)
    if (cancelCheck.wasCancelled || order.status === 'CANCELLED') {
      return NextResponse.json({
        success: false,
        isExpired: true,
        orderStatus: 'CANCELLED',
        data: null,
      })
    }

    // Parse active charge from payment.notes if present
    if (order.payment?.notes && order.payment.notes.startsWith('{')) {
      try {
        const parsed = JSON.parse(order.payment.notes)
        if (parsed.expiryTime) {
          const expMs = new Date(parsed.expiryTime).getTime()
          const remainingSeconds = Math.max(
            0,
            Math.floor((expMs - Date.now()) / 1000)
          )
          if (remainingSeconds > 0) {
            return NextResponse.json({
              success: true,
              data: parsed,
              remainingSeconds,
            })
          }
        }
      } catch (_) {}
    }

    return NextResponse.json({
      success: true,
      data: null,
    })
  } catch (err: any) {
    console.error('[Payment Charge GET] Error:', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { orderId, orderIds, paymentType } = body as {
      orderId?: string
      orderIds?: string[]
      paymentType: CustomPaymentMethod
    }

    const effectiveOrderId = orderId || (orderIds && orderIds[0])

    if (!effectiveOrderId || !paymentType) {
      return NextResponse.json(
        { error: 'orderId dan paymentType wajib diisi' },
        { status: 400 }
      )
    }

    // Ambil order utama
    const order = await prisma.order.findFirst({
      where: {
        OR: [{ id: effectiveOrderId }, { orderNumber: effectiveOrderId }],
      },
      include: {
        user: true,
        payment: true,
      },
    })

    if (!order) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan' },
        { status: 404 }
      )
    }

    // Periksa apakah batas waktu pembayaran telah habis
    const cancelCheck = await cancelExpiredOrderIfDue(order.id)
    if (cancelCheck.wasCancelled || order.status === 'CANCELLED') {
      return NextResponse.json(
        {
          error:
            'Batas waktu pembayaran telah berakhir. Pesanan ini telah otomatis dibatalkan.',
        },
        { status: 400 }
      )
    }

    // Security: Only PENDING_PAYMENT orders may initiate a new payment charge
    if (order.status !== 'PENDING_PAYMENT') {
      return NextResponse.json(
        {
          error:
            'Pesanan ini sudah dibayar atau tidak dalam status menunggu pembayaran.',
        },
        { status: 400 }
      )
    }

    if (
      order.userId !== session.user.id &&
      session.user.role !== 'SUPER_ADMIN' &&
      session.user.role !== 'ADMIN'
    ) {
      return NextResponse.json(
        { error: 'Akses ditolak ke pesanan ini' },
        { status: 403 }
      )
    }

    // Deteksi apakah ini pembayaran multi-order (gabungan pesanan dari beberapa toko)
    const allOrderIdsToCharge: string[] =
      Array.isArray(orderIds) && orderIds.length > 0
        ? Array.from(new Set([order.id, ...orderIds]))
        : [order.id]

    let allOrders = [order]
    if (allOrderIdsToCharge.length > 1) {
      const additionalOrders = await prisma.order.findMany({
        where: {
          id: { in: allOrderIdsToCharge },
          userId: order.userId,
          status: 'PENDING_PAYMENT',
        },
        include: {
          user: true,
          payment: true,
        },
      })
      if (additionalOrders.length > 0) {
        allOrders = additionalOrders
      }
    }

    const totalGrossAmount = allOrders.reduce((sum, o) => sum + o.total, 0)
    const isMultiOrder = allOrders.length > 1

    // Jika sudah ada tagihan aktif untuk metode yang sama dan belum kedaluwarsa, kembalikan data yang sama agar timer & VA tidak tereset!
    if (order.payment?.notes && order.payment.notes.startsWith('{')) {
      try {
        const existing = JSON.parse(order.payment.notes)
        if (
          existing.type === paymentType &&
          existing.expiryTime &&
          Number(existing.grossAmount) === Number(totalGrossAmount)
        ) {
          const expMs = new Date(existing.expiryTime).getTime()
          const remainingSeconds = Math.max(
            0,
            Math.floor((expMs - Date.now()) / 1000)
          )
          if (remainingSeconds > 0) {
            return NextResponse.json({
              success: true,
              data: existing,
              remainingSeconds,
              resumed: true,
            })
          }
        }
      } catch (_) {}
    }

    // Generate high-entropy Midtrans transaction attempt ID per channel/attempt (prevents cross-user 4-digit collision & 406 Conflict)
    const cryptoMod = await import('crypto')
    const methodTag = paymentType.replace('_va', '').slice(0, 4).toUpperCase()
    const randomTag = cryptoMod.randomBytes(5).toString('hex').toUpperCase()
    const prefix = isMultiOrder ? 'GRP' : order.orderNumber
    const midtransOrderId = `${prefix}-${methodTag}-${randomTag}`

    // Call Midtrans Core API Charge
    const chargeRes = await chargeMidtransTransaction({
      orderId: midtransOrderId,
      grossAmount: totalGrossAmount,
      paymentType,
      customerDetails: {
        firstName: session.user.name || 'Pelanggan',
        email: session.user.email || 'customer@affiliategadget.com',
        phone: order.user?.phone || (session.user as any).phone || '',
      },
    })

    // Calculate standardized expiryTime
    const isShort =
      paymentType === 'qris' ||
      paymentType === 'gopay' ||
      paymentType === 'shopeepay'
    let calculatedExpiry: string
    if (chargeRes.expiry_time) {
      const formatted = chargeRes.expiry_time.includes('T')
        ? chargeRes.expiry_time
        : chargeRes.expiry_time.replace(' ', 'T') + '+07:00'
      calculatedExpiry = new Date(formatted).toISOString()
    } else {
      calculatedExpiry = new Date(
        Date.now() + (isShort ? 15 * 60 * 1000 : 24 * 60 * 60 * 1000)
      ).toISOString()
    }

    // Extract standardized response based on payment type
    const result: {
      type: CustomPaymentMethod
      orderNumber: string
      midtransOrderId: string
      grossAmount: number
      expiryTime: string
      qrCodeUrl?: string
      qrString?: string
      vaNumber?: string
      bank?: string
      billKey?: string
      billerCode?: string
      deepLinkUrl?: string
      isMultiOrder?: boolean
      relatedOrderNumbers?: string[]
      relatedOrderIds?: string[]
    } = {
      type: paymentType,
      orderNumber: isMultiOrder
        ? `${allOrders.length} Pesanan Gabungan`
        : order.orderNumber,
      midtransOrderId,
      grossAmount: totalGrossAmount,
      expiryTime: calculatedExpiry,
      isMultiOrder,
      relatedOrderNumbers: allOrders.map((o) => o.orderNumber),
      relatedOrderIds: allOrders.map((o) => o.id),
    }

    if (paymentType === 'qris') {
      const qrAction = chargeRes.actions?.find(
        (a: any) => a.name === 'generate-qr-code'
      )
      result.qrCodeUrl = qrAction?.url || chargeRes.actions?.[0]?.url
      result.qrString = chargeRes.qr_string
    } else if (
      paymentType === 'bca_va' ||
      paymentType === 'bni_va' ||
      paymentType === 'bri_va'
    ) {
      const va = chargeRes.va_numbers?.[0]
      result.vaNumber = va?.va_number
      result.bank = va?.bank?.toUpperCase()
    } else if (paymentType === 'mandiri_va') {
      result.billKey = chargeRes.bill_key
      result.billerCode = chargeRes.biller_code || '70012'
      result.bank = 'MANDIRI'
    } else if (paymentType === 'gopay' || paymentType === 'shopeepay') {
      const deepLink = chargeRes.actions?.find(
        (a: any) => a.name === 'deeplink-redirect'
      )
      const qrAction = chargeRes.actions?.find(
        (a: any) => a.name === 'generate-qr-code'
      )
      result.deepLinkUrl = deepLink?.url
      result.qrCodeUrl = qrAction?.url
      result.qrString = chargeRes.qr_string
    }

    // Record the full active charge details in ALL related order payment records
    try {
      for (const ord of allOrders) {
        const orderChargeData = {
          ...result,
          thisOrderId: ord.id,
          thisOrderNumber: ord.orderNumber,
          thisOrderTotal: ord.total,
        }
        if (ord.payment) {
          await prisma.payment.update({
            where: { id: ord.payment.id },
            data: {
              notes: JSON.stringify(orderChargeData),
              updatedAt: new Date(),
            },
          })
        } else {
          await prisma.payment.create({
            data: {
              orderId: ord.id,
              method: 'MIDTRANS',
              amount: ord.total,
              status: 'PENDING',
              notes: JSON.stringify(orderChargeData),
            },
          })
        }
      }
    } catch (dbErr) {
      console.warn(
        '[Payment Charge API] Failed to update payment notes:',
        dbErr
      )
    }

    return NextResponse.json({
      success: true,
      data: result,
    })
  } catch (error: any) {
    console.error('[Payment Charge API] Error:', error)
    return NextResponse.json(
      { error: 'Gagal memproses pembayaran via Core API' },
      { status: 500 }
    )
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const orderId =
      searchParams.get('orderId') || searchParams.get('orderNumber')

    if (!orderId) {
      return NextResponse.json(
        { error: 'orderId wajib diisi' },
        { status: 400 }
      )
    }

    const order = await prisma.order.findFirst({
      where: {
        OR: [{ id: orderId }, { orderNumber: orderId }],
      },
      include: {
        payment: true,
      },
    })

    if (!order) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan' },
        { status: 404 }
      )
    }

    if (
      order.userId !== session.user.id &&
      session.user.role !== 'SUPER_ADMIN' &&
      session.user.role !== 'ADMIN'
    ) {
      return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 })
    }

    // Security: NEVER allow clearing payment notes/proof on PAID/COMPLETED/VERIFIED orders!
    if (
      order.status !== 'PENDING_PAYMENT' ||
      (order.payment && order.payment.status === 'VERIFIED')
    ) {
      return NextResponse.json(
        { error: 'Tagihan yang sudah lunas tidak dapat direset' },
        { status: 400 }
      )
    }

    // Reset notes di payment record
    if (order.payment) {
      await prisma.payment.update({
        where: { id: order.payment.id },
        data: {
          notes: null,
          updatedAt: new Date(),
        },
      })
    }

    return NextResponse.json({
      success: true,
      message: 'Tagihan pembayaran aktif berhasil direset',
    })
  } catch (err: any) {
    console.error('[Payment Charge DELETE] Error:', err)
    return NextResponse.json(
      { error: 'Gagal mereset tagihan pembayaran' },
      { status: 500 }
    )
  }
}
