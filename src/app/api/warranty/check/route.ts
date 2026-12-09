import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/db'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'
import {
  isWarrantyExpired,
  getWarrantyRemainingDays,
} from '@/lib/order-return-utils'

function formatIndoDate(d?: Date | string | null): string {
  if (!d) return '-'
  const date = new Date(d)
  if (isNaN(date.getTime())) return '-'
  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export async function GET(request: NextRequest) {
  try {
    // Rate limit public warranty lookup (30 req / 60s / IP)
    const clientIp = getClientIp(request.headers)
    const rl = await checkRateLimit(`warranty-check:ip:${clientIp}`, 30, 60)
    if (!rl.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Terlalu banyak permintaan. Silakan coba sebentar lagi.',
        },
        { status: 429 }
      )
    }

    const { searchParams } = new URL(request.url)
    const rawQuery = (searchParams.get('q') || '').trim()

    if (!rawQuery || rawQuery.length < 3) {
      return NextResponse.json(
        {
          success: false,
          error: 'Masukkan nomor pesanan atau nomor resi yang valid.',
        },
        { status: 400 }
      )
    }

    const cleanQuery = rawQuery.replace(/^#/, '').trim()

    const order = await prisma.order.findFirst({
      where: {
        OR: [
          { orderNumber: { equals: cleanQuery, mode: 'insensitive' } },
          { trackingNumber: { equals: cleanQuery, mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        orderNumber: true,
        trackingNumber: true,
        status: true,
        total: true,
        createdAt: true,
        updatedAt: true,
        customerConfirmedAt: true,
        completedAt: true,
        warrantyExpiryDate: true,
        storeId: true,
        store: {
          select: {
            id: true,
            name: true,
            city: true,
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
        items: {
          select: {
            id: true,
            quantity: true,
            price: true,
            variantId: true,
            variantName: true,
            product: {
              select: {
                id: true,
                name: true,
                images: true,
                variants: {
                  select: {
                    id: true,
                    name: true,
                  },
                },
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    })

    if (!order) {
      return NextResponse.json(
        {
          success: false,
          found: false,
          error:
            'Nomor pesanan atau resi tidak ditemukan. Mohon periksa kembali bukti transaksi Anda.',
        },
        { status: 404 }
      )
    }

    // 1. Resolve real product + variant names (NEVER etalase name or dummy data)
    const resolvedItems = order.items.map((item) => {
      const baseProductName = item.product?.name || 'Unit Gadget'
      const matchedVariant = item.variantId
        ? item.product?.variants?.find((v) => v.id === item.variantId)
        : null
      const variantLabel = item.variantName || matchedVariant?.name || null
      const alreadyHasVariant =
        variantLabel &&
        baseProductName.toLowerCase().includes(variantLabel.toLowerCase())
      const displayName =
        variantLabel && !alreadyHasVariant
          ? `${baseProductName} (${variantLabel})`
          : baseProductName

      return {
        id: item.id,
        productId: item.product?.id || null,
        productName: baseProductName,
        variantId: item.variantId || matchedVariant?.id || null,
        variantName: variantLabel,
        displayName,
        quantity: item.quantity,
        price: item.price,
        image: item.product?.images?.[0] || null,
      }
    })

    const primaryItem = resolvedItems[0] || null
    const productDisplaySummary =
      resolvedItems.length > 0
        ? resolvedItems
            .map((i) =>
              i.quantity > 1
                ? `${i.displayName} (x${i.quantity})`
                : i.displayName
            )
            .join(', ')
        : 'Unit Gadget'

    // 2. Determine real authoritative warranty status:
    // - Completed order (manual completion / status COMPLETED) => warranty has ENDED (EXPIRED)
    // - Cancelled / Returned => VOID
    // - Not yet received => PENDING_DELIVERY
    // - Received & warrantyExpiryDate > now => ACTIVE
    let warrantyStatus: 'ACTIVE' | 'EXPIRED' | 'PENDING_DELIVERY' | 'VOID' =
      'PENDING_DELIVERY'
    let daysLeft = 0
    let expiryDateFormatted = '-'

    if (order.status === 'CANCELLED' || order.status === 'RETURNED') {
      warrantyStatus = 'VOID'
      daysLeft = 0
      expiryDateFormatted = '-'
    } else if (
      order.status === 'COMPLETED' ||
      Boolean(order.completedAt) ||
      (order.customerConfirmedAt && isWarrantyExpired(order))
    ) {
      warrantyStatus = 'EXPIRED'
      daysLeft = 0
      expiryDateFormatted = formatIndoDate(
        order.warrantyExpiryDate || order.completedAt || order.updatedAt
      )
    } else if (order.customerConfirmedAt) {
      const remaining = getWarrantyRemainingDays(order)
      if (remaining !== null && remaining > 0) {
        warrantyStatus = 'ACTIVE'
        daysLeft = remaining
        const computedExpiry =
          order.warrantyExpiryDate ||
          new Date(
            new Date(order.customerConfirmedAt).getTime() +
              30 * 24 * 60 * 60 * 1000
          )
        expiryDateFormatted = formatIndoDate(computedExpiry)
      } else {
        warrantyStatus = 'EXPIRED'
        daysLeft = 0
        expiryDateFormatted = formatIndoDate(
          order.warrantyExpiryDate || order.customerConfirmedAt
        )
      }
    } else {
      warrantyStatus = 'PENDING_DELIVERY'
      daysLeft = 30
      expiryDateFormatted = 'Aktif 30 hari setelah pesanan diterima'
    }

    return NextResponse.json(
      {
        success: true,
        found: true,
        data: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          trackingNumber: order.trackingNumber || null,
          orderStatus: order.status,
          productName: productDisplaySummary,
          items: resolvedItems,
          primaryItem,
          storeId: order.storeId || order.store?.id || null,
          storeName: order.store?.name || 'Toko Resmi Affiliate Gadget',
          hasAfterSalesGroup: Boolean(order.store?.group?.afterSalesUserId),
          afterSalesGroupName: order.store?.group?.name || null,
          purchaseDate: formatIndoDate(order.createdAt),
          expiryDate: expiryDateFormatted,
          warrantyStatus,
          daysLeft,
        },
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    )
  } catch (error) {
    console.error('[WARRANTY CHECK ERROR]:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Terjadi kesalahan saat memeriksa status garansi.',
      },
      { status: 500 }
    )
  }
}
