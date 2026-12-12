import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import { getRedis } from '@/lib/redis'
import { calculateNetRefundAmount } from '@/lib/returns/refund-calculator'
import {
  doesReturnMatchOrderItem,
  extractReturnedQuantityFromDescription,
  getRemainingReturnableQuantityForItem,
} from '@/lib/order-return-utils'

// In-process per-order mutex complementing Redis NX lock to prevent TOCTOU duplicate return/refund requests
const activeReturnLocks = new Set<string>()

// GET - List return requests
export async function GET(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status')
    const orderId = searchParams.get('orderId')

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const where: any = {}
    let storeAfterSalesInfo: {
      hasAssignedAfterSales: boolean
      assignedAfterSalesName: string | null
      assignedGroupName: string | null
    } | null = null

    // Role-based access control
    if (session.user.role === 'CUSTOMER') {
      where.userId = session.user.id
    } else if (session.user.role === 'AFTER_SALES') {
      const groups = await prisma.storeGroup.findMany({
        where: { afterSalesUserId: session.user.id },
        include: { stores: { select: { id: true } } },
      })
      const storeIds = Array.from(
        new Set(groups.flatMap((g) => g.stores.map((s) => s.id)))
      )
      if (storeIds.length === 0) {
        where.id = '__NO_STORES_ASSIGNED__'
      } else {
        where.OR = [
          { storeId: { in: storeIds } },
          { order: { storeId: { in: storeIds } } },
          {
            order: {
              items: { some: { product: { storeId: { in: storeIds } } } },
            },
          },
        ]
      }
    } else if (
      session.user.role === 'STORE_ADMIN' ||
      session.user.role === 'STORE_SALES'
    ) {
      let userStoreId = (session.user as any).storeId
      if (!userStoreId && session.user.id) {
        const u = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { storeId: true },
        })
        userStoreId = u?.storeId || null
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
        userStoreId = s?.id || null
      }

      if (userStoreId) {
        const storeGroupRecord = await prisma.store
          .findUnique({
            where: { id: userStoreId },
            select: {
              groupId: true,
              group: {
                select: {
                  name: true,
                  afterSalesUserId: true,
                  afterSalesUser: { select: { name: true } },
                },
              },
            },
          })
          .catch(() => null)
        const hasAssignedAfterSales = Boolean(
          storeGroupRecord?.groupId && storeGroupRecord?.group?.afterSalesUserId
        )
        storeAfterSalesInfo = {
          hasAssignedAfterSales,
          assignedAfterSalesName:
            storeGroupRecord?.group?.afterSalesUser?.name || null,
          assignedGroupName: storeGroupRecord?.group?.name || null,
        }

        where.OR = [
          { storeId: userStoreId },
          { order: { storeId: userStoreId } },
          { order: { items: { some: { product: { storeId: userStoreId } } } } },
        ]
      } else {
        return NextResponse.json({
          success: true,
          data: [],
          storeAfterSalesInfo: {
            hasAssignedAfterSales: false,
            assignedAfterSalesName: null,
            assignedGroupName: null,
          },
        })
      }
    } else if (
      session.user.role === 'ADMIN' ||
      session.user.role === 'SUPER_ADMIN'
    ) {
      // Platform Admin and Superadmin see all requests
    } else {
      // Deny by default for MITRA, TECHNICIAN, FINANCE_ADMIN, CONTENT_EDITOR, etc.
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    if (status) {
      where.status = status
    }

    if (orderId) {
      where.orderId = orderId
    }

    const returns = await prisma.returnRequest.findMany({
      where,
      include: {
        order: {
          select: {
            orderNumber: true,
            status: true,
            total: true,
            courierCode: true,
            courierService: true,
            trackingNumber: true,
            items: {
              include: {
                product: {
                  select: {
                    id: true,
                    name: true,
                    brand: true,
                    images: true,
                    stock: true,
                    variants: {
                      select: {
                        id: true,
                        name: true,
                        stock: true,
                      },
                    },
                  },
                },
                rentalItem: {
                  select: {
                    id: true,
                    name: true,
                    images: true,
                  },
                },
                service: { select: { id: true, name: true } },
              },
            },
            store: {
              select: {
                id: true,
                name: true,
                companyName: true,
                city: true,
                province: true,
                address: true,
                phone: true,
                groupId: true,
                group: {
                  select: {
                    id: true,
                    name: true,
                    afterSalesUserId: true,
                    afterSalesUser: {
                      select: {
                        id: true,
                        name: true,
                        email: true,
                        phone: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            address: true,
            city: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    })

    // Query data QC & kedatangan fisik langsung dari PostgreSQL table return_requests untuk memastikan data selalu ada
    let rawQcData: any[] = []
    try {
      rawQcData = await prisma.$queryRawUnsafe(
        `SELECT id, "packageReceivedAt", "qcStatus", "qcNotes" FROM "return_requests"`
      )
    } catch {
      rawQcData = []
    }

    const qcMap = new Map(rawQcData.map((q: any) => [q.id, q]))

    const enrichedReturns = returns.map((r: any) => {
      const qc = qcMap.get(r.id)
      const hasArrivalMarker = r.storeResponse?.includes(
        '[Paket Fisik Tiba di Cabang]'
      )

      const effectivePackageReceivedAt = r.packageReceivedAt
        ? new Date(r.packageReceivedAt).toISOString()
        : qc?.packageReceivedAt
          ? new Date(qc.packageReceivedAt).toISOString()
          : hasArrivalMarker
            ? r.updatedAt.toISOString()
            : null

      const effectiveQcStatus =
        r.qcStatus || qc?.qcStatus || (hasArrivalMarker ? 'IN_QC' : null)

      const effectiveQcNotes =
        r.qcNotes ||
        qc?.qcNotes ||
        (hasArrivalMarker
          ? r.storeResponse?.match(/Catatan QC:\s*([^\n]+)/)?.[1]?.trim() ||
            null
          : null)

      const assignedGroup = r.order?.store?.group
      const hasAssignedAfterSales = Boolean(assignedGroup?.afterSalesUserId)
      const assignedAfterSalesName = assignedGroup?.afterSalesUser?.name || null
      const assignedGroupName = assignedGroup?.name || null
      const isSelfManaged = !hasAssignedAfterSales

      // Filter order.items agar kartu retur di After Sales & Superadmin HANYA menampilkan barang yang diajukan retur
      const allOrderItems = Array.isArray(r.order?.items) ? r.order.items : []
      let filteredOrderItems = allOrderItems
      let effectiveReturnedTotal = r.order?.total || 0

      if (allOrderItems.length > 0) {
        const matchedItems = allOrderItems.filter((item: any) =>
          doesReturnMatchOrderItem(r, item, allOrderItems.length)
        )
        const targetItems =
          matchedItems.length > 0 ? matchedItems : [allOrderItems[0]]

        filteredOrderItems = targetItems.map((item: any) => {
          const retQty = extractReturnedQuantityFromDescription(
            r.description,
            item.quantity || 1
          )
          const safeQty = Math.min(Math.max(1, retQty), item.quantity || 1)
          return {
            ...item,
            quantity: safeQty,
          }
        })

        // Jika dalam pesanan terdapat beberapa item atau kuantitas berbeda, sesuaikan nominal transaksi ke barang yang diretur
        if (
          allOrderItems.length > 1 ||
          filteredOrderItems[0]?.quantity !== allOrderItems[0]?.quantity
        ) {
          const calcUnitSum = filteredOrderItems.reduce(
            (sum: number, it: any) =>
              sum + (Number(it.price) || 0) * (Number(it.quantity) || 1),
            0
          )
          if (calcUnitSum > 0) {
            effectiveReturnedTotal = calcUnitSum
          }
        }
      }

      const isReturnedToAfterSales = Boolean(
        r.storeResponse?.includes('[Dikembalikan Superadmin ke After Sales]')
      )
      const effectiveStatus = isReturnedToAfterSales ? 'IN_REVIEW' : r.status

      return {
        ...r,
        status: effectiveStatus,
        order: r.order
          ? {
              ...r.order,
              items: filteredOrderItems,
              total: effectiveReturnedTotal,
              originalOrderTotal: r.order.total,
            }
          : r.order,
        hasAssignedAfterSales,
        assignedAfterSalesName,
        assignedGroupName,
        isSelfManaged,
        packageReceivedAt: effectivePackageReceivedAt,
        qcStatus: effectiveQcStatus,
        qcNotes: effectiveQcNotes,
      }
    })

    return NextResponse.json({
      success: true,
      data: enrichedReturns,
      ...(storeAfterSalesInfo ? { storeAfterSalesInfo } : {}),
    })
  } catch (error) {
    console.error('Error fetching return requests:', error)
    return NextResponse.json(
      { error: 'Failed to fetch return requests' },
      { status: 500 }
    )
  }
}

// POST - Create new return/refund request
export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const {
      orderId,
      orderItemId,
      returnQuantity,
      itemTotalAmount,
      type = 'REFUND', // 'REFUND' | 'REPLACEMENT'
      reason,
      reasonLabel,
      description,
      images = [],
      videoUrl,
      bankName,
      bankAccountNumber,
      bankAccountName,
    } = body

    if (!orderId || !reason || !description) {
      return NextResponse.json(
        { error: 'Order ID, alasan, dan rincian kendala wajib diisi' },
        { status: 400 }
      )
    }

    if (
      type === 'REFUND' &&
      (!bankName || !bankAccountNumber || !bankAccountName)
    ) {
      return NextResponse.json(
        {
          error:
            'Informasi rekening bank (Nama Bank, Nomor Rekening, Atas Nama) wajib diisi untuk pengembalian dana.',
        },
        { status: 400 }
      )
    }

    // Verify order exists and belongs to user
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            product: { select: { id: true, name: true } },
            rentalItem: { select: { id: true, name: true } },
            service: { select: { id: true, name: true } },
          },
        },
        store: true,
      },
    })

    if (!order) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan' },
        { status: 404 }
      )
    }

    if (order.userId !== session.user.id) {
      return NextResponse.json(
        {
          error:
            'Anda hanya dapat mengajukan pengembalian untuk pesanan Anda sendiri',
        },
        { status: 403 }
      )
    }

    // Check if order has been received / confirmed by customer
    const isOrderReceived =
      order.status === 'COMPLETED' ||
      order.status === 'COMPLAINED' ||
      Boolean(order.customerConfirmedAt) ||
      Boolean(order.completedAt)

    if (!isOrderReceived) {
      return NextResponse.json(
        {
          error:
            'Pengajuan pengembalian hanya dapat dilakukan untuk pesanan yang telah selesai diterima',
        },
        { status: 400 }
      )
    }

    // Check if order was manually completed (which relinquishes warranty and releases escrow)
    if (order.status === 'COMPLETED' && order.completedAt) {
      return NextResponse.json(
        {
          error:
            'Pesanan telah diselesaikan dan garansi toko 30 hari telah berakhir.',
        },
        { status: 400 }
      )
    }

    // Check 30-day warranty window
    let isWarrantyOver = false
    if (order.warrantyExpiryDate) {
      isWarrantyOver = new Date(order.warrantyExpiryDate).getTime() < Date.now()
    } else {
      const completedDate =
        order.completedAt ||
        order.customerConfirmedAt ||
        order.updatedAt ||
        order.createdAt
      const daysSinceCompleted = Math.floor(
        (Date.now() - new Date(completedDate).getTime()) / (1000 * 60 * 60 * 24)
      )
      isWarrantyOver = daysSinceCompleted > 30
    }

    if (isWarrantyOver) {
      return NextResponse.json(
        {
          error:
            'Batas waktu pengajuan pengembalian (30 hari garansi ganti unit) telah berakhir.',
        },
        { status: 400 }
      )
    }

    // Security: Acquire per-order distributed lock (Redis NX + in-process mutex) to prevent parallel duplicate return/refund requests
    const returnLockKey = `lock:return:${orderId}`
    if (activeReturnLocks.has(returnLockKey)) {
      return NextResponse.json(
        {
          error:
            'Pengajuan pengembalian untuk pesanan ini sedang diproses. Mohon tunggu sebentar.',
        },
        { status: 409 }
      )
    }
    activeReturnLocks.add(returnLockKey)

    let redisReturnLockAcquired = false
    let redisClient: Awaited<ReturnType<typeof getRedis>> = null
    try {
      redisClient = await getRedis()
      if (redisClient && redisClient.isOpen) {
        const setRes = await redisClient.set(returnLockKey, session.user.id, {
          NX: true,
          PX: 15000,
        })
        if (!setRes) {
          activeReturnLocks.delete(returnLockKey)
          return NextResponse.json(
            {
              error:
                'Pengajuan pengembalian untuk pesanan ini sedang diproses. Mohon tunggu sebentar.',
            },
            { status: 409 }
          )
        }
        redisReturnLockAcquired = true
      }
    } catch {
      // Fallback safely to in-process mutex if Redis unavailable
    }

    try {
      // Check existing returns for this order
      const existingReturns = await prisma.returnRequest.findMany({
        where: {
          orderId,
        },
      })

      const targetOrderItem = orderItemId
        ? order.items.find((it) => it.id === orderItemId)
        : order.items.find((it) =>
            doesReturnMatchOrderItem({ description }, it, order.items.length)
          ) || order.items[0]

      if (targetOrderItem) {
        const remainingQty = getRemainingReturnableQuantityForItem(
          targetOrderItem,
          existingReturns,
          order
        )

        if (remainingQty <= 0) {
          const isRefunded = existingReturns.some(
            (r) =>
              r.type === 'REFUND' &&
              ['COMPLETED', 'APPROVED', 'IN_REVIEW', 'PENDING'].includes(
                r.status
              ) &&
              doesReturnMatchOrderItem(r, targetOrderItem, order.items.length)
          )
          if (isRefunded) {
            return NextResponse.json(
              {
                error:
                  'Produk ini sudah diajukan/diselesaikan pengembalian dananya (Refund) dan tidak dapat diajukan pengembalian lagi.',
              },
              { status: 400 }
            )
          }

          const isRejected = existingReturns.some(
            (r) =>
              r.status === 'REJECTED' &&
              doesReturnMatchOrderItem(r, targetOrderItem, order.items.length)
          )
          if (isRejected) {
            return NextResponse.json(
              {
                error:
                  'Pengajuan retur untuk produk ini telah ditolak sebelumnya dan tidak dapat diajukan kembali.',
              },
              { status: 400 }
            )
          }

          const isActive = existingReturns.some(
            (r) =>
              ['PENDING', 'IN_REVIEW', 'APPROVED'].includes(r.status) &&
              doesReturnMatchOrderItem(r, targetOrderItem, order.items.length)
          )
          if (isActive) {
            return NextResponse.json(
              {
                error:
                  'Sudah ada pengajuan pengembalian aktif untuk produk ini. Harap tunggu verifikasi terlebih dahulu.',
              },
              { status: 400 }
            )
          }

          return NextResponse.json(
            {
              error: 'Semua unit untuk produk ini sudah diajukan pengembalian.',
            },
            { status: 400 }
          )
        }

        if (returnQuantity && Number(returnQuantity) > remainingQty) {
          return NextResponse.json(
            {
              error: `Jumlah unit yang diajukan (${returnQuantity}) melebihi sisa unit yang dapat diretur (${remainingQty} unit).`,
            },
            { status: 400 }
          )
        }
      }

      // Security: Strip any client-forged metadata markers so server-verified Unit/ItemID/Qty header is authoritative
      const sanitizedClientDesc = String(description || '')
        .replace(/\[Unit yang Diretur:[^\]]*\]/gi, '')
        .replace(/ItemID\s*:\s*[^\s\]|]+/gi, '')
        .replace(/Qty\s*:\s*\d+/gi, '')
        .trim()

      let finalDescription = sanitizedClientDesc
      const safeReturnQty = targetOrderItem
        ? Math.max(
            1,
            Math.min(
              Math.floor(Number(returnQuantity)) ||
                targetOrderItem.quantity ||
                1,
              targetOrderItem.quantity || 1
            )
          )
        : 1

      if (targetOrderItem) {
        const itemName =
          targetOrderItem.product?.name ||
          targetOrderItem.rentalItem?.name ||
          targetOrderItem.service?.name ||
          'Gadget'
        const variantPart = targetOrderItem.variantName
          ? ` - Varian: ${targetOrderItem.variantName}`
          : ''
        finalDescription = `[Unit yang Diretur: ${itemName}${variantPart} - ${safeReturnQty} unit @ Rp ${targetOrderItem.price.toLocaleString('id-ID')} | ItemID:${targetOrderItem.id} | Qty:${safeReturnQty}]\n\n${sanitizedClientDesc}`
      }

      const effectiveReturnQty = safeReturnQty

      // Security: NEVER trust client-supplied itemTotalAmount! Always compute server-side from verified OrderItem price * qty, capped by order.total
      const computedItemTotal = targetOrderItem
        ? Number(targetOrderItem.price) * Math.max(1, effectiveReturnQty)
        : order.total
      const effectiveItemTotal = Math.min(
        Math.max(0, computedItemTotal),
        Number(order.total) || 0
      )

      // Hitung nominal pengembalian dana berdasarkan unit yang diretur
      const isPartialOrder =
        order.items.length > 1 ||
        (targetOrderItem &&
          effectiveReturnQty < (targetOrderItem.quantity || 1))

      const refundCalc =
        type === 'REFUND'
          ? isPartialOrder
            ? {
                originalTotal: effectiveItemTotal,
                subtotal: effectiveItemTotal,
                shippingCost: 0,
                taxDeduction: 0,
                insuranceFee: 0,
                operationalFee: 0,
                totalDeductions: 0,
                netRefundAmount: effectiveItemTotal,
                deductionBreakdown: {
                  shippingCost: 0,
                  tax: 0,
                  insurance: 0,
                  operational: 0,
                },
              }
            : calculateNetRefundAmount({
                total: order.total,
                subtotal: order.subtotal,
                shippingCost: order.shippingCost,
                tax: order.tax,
                insuranceFee: order.insuranceFee,
              })
          : null

      const initialStoreResponse = refundCalc
        ? isPartialOrder
          ? `[ESTIMASI_REFUND_PARSIAL] Total Nilai Unit Diretur: Rp ${effectiveItemTotal.toLocaleString('id-ID')} (${effectiveReturnQty} unit @ Rp ${(targetOrderItem?.price || 0).toLocaleString('id-ID')}). Pengembalian Bersih: Rp ${effectiveItemTotal.toLocaleString('id-ID')}.`
          : `[ESTIMASI_REFUND] Total: Rp ${refundCalc.originalTotal.toLocaleString('id-ID')}. Potongan: Ongkir Rp ${refundCalc.shippingCost.toLocaleString('id-ID')} + Pajak Rp ${refundCalc.taxDeduction.toLocaleString('id-ID')} + Asuransi Rp ${refundCalc.insuranceFee.toLocaleString('id-ID')} + Operasional & QC Rp ${refundCalc.operationalFee.toLocaleString('id-ID')}. Pengembalian Bersih: Rp ${refundCalc.netRefundAmount.toLocaleString('id-ID')}.`
        : null

      // Sanitize media URLs (only local /uploads/ or https://, capped at 10 images)
      const safeImages = Array.isArray(images)
        ? images
            .filter(
              (u): u is string =>
                typeof u === 'string' &&
                (u.startsWith('/uploads/') || u.startsWith('https://'))
            )
            .slice(0, 10)
        : []
      const safeVideoUrl =
        typeof videoUrl === 'string' &&
        (videoUrl.startsWith('/uploads/') || videoUrl.startsWith('https://'))
          ? videoUrl
          : null

      // Create the ReturnRequest in a transaction
      const [returnRequest] = await prisma.$transaction([
        prisma.returnRequest.create({
          data: {
            orderId,
            userId: session.user.id,
            storeId: order.storeId,
            type: type === 'REPLACEMENT' ? 'REPLACEMENT' : 'REFUND',
            reason,
            reasonLabel: reasonLabel || reason,
            description: finalDescription,
            images: safeImages,
            videoUrl: safeVideoUrl,
            bankName: type === 'REFUND' ? bankName : null,
            bankAccountNumber: type === 'REFUND' ? bankAccountNumber : null,
            bankAccountName: type === 'REFUND' ? bankAccountName : null,
            refundAmount: refundCalc?.netRefundAmount ?? null,
            storeResponse: initialStoreResponse,
            status: 'PENDING',
          },
          include: {
            order: {
              select: {
                orderNumber: true,
                total: true,
              },
            },
          },
        }),
        // Create notification for customer
        prisma.notification.create({
          data: {
            userId: session.user.id,
            type: 'NEW_COMPLAINT',
            title: 'Pengajuan Pengembalian Berhasil Dikirim',
            message: `Pengajuan pengembalian untuk pesanan #${order.orderNumber} berhasil dikirim dan sedang menunggu verifikasi cabang toko.`,
            link: `/dashboard/customer/orders/${order.id}`,
          },
        }),
      ])

      // Notifikasi penanggung jawab purna jual: Admin After Sales grup jika ada,
      // atau Admin Toko pengelola langsung jika toko tidak masuk grup / grup belum punya After Sales.
      const storeIdForNotif = order.storeId || order.store?.id
      if (storeIdForNotif) {
        const storeWithGroup = await prisma.store
          .findUnique({
            where: { id: storeIdForNotif },
            select: {
              groupId: true,
              group: { select: { afterSalesUserId: true } },
            },
          })
          .catch(() => null)
        const groupAfterSalesId =
          storeWithGroup?.groupId && storeWithGroup?.group?.afterSalesUserId
            ? storeWithGroup.group.afterSalesUserId
            : null

        if (groupAfterSalesId) {
          await prisma.notification
            .create({
              data: {
                userId: groupAfterSalesId,
                type: 'NEW_COMPLAINT',
                title: 'Pengajuan Retur / Garansi Baru',
                message: `Pembeli mengajukan pengembalian untuk pesanan #${order.orderNumber}. Silakan tinjau bukti unboxing.`,
                link: '/dashboard/after-sales/returns',
              },
            })
            .catch(() => {})
        } else {
          const storeAdmins = await prisma.user.findMany({
            where: {
              storeId: storeIdForNotif,
              role: 'STORE_ADMIN',
              isActive: true,
            },
            select: { id: true },
          })
          for (const sa of storeAdmins) {
            await prisma.notification
              .create({
                data: {
                  userId: sa.id,
                  type: 'NEW_COMPLAINT',
                  title: 'Pengajuan Retur / Garansi Baru',
                  message: `Pembeli mengajukan pengembalian untuk pesanan #${order.orderNumber}. Silakan tinjau bukti unboxing dan proses pengembalian.`,
                  link: '/dashboard/admin/returns',
                },
              })
              .catch(() => {})
          }
        }
      }

      return NextResponse.json(
        {
          success: true,
          message: 'Pengajuan pengembalian berhasil dikirim.',
          data: returnRequest,
        },
        { status: 201 }
      )
    } finally {
      activeReturnLocks.delete(returnLockKey)
      if (redisReturnLockAcquired && redisClient && redisClient.isOpen) {
        await redisClient.del(returnLockKey).catch(() => {})
      }
    }
  } catch (error: any) {
    console.error('Error creating return request:', error)
    return NextResponse.json(
      { error: 'Gagal mengajukan pengembalian' },
      { status: 500 }
    )
  }
}
