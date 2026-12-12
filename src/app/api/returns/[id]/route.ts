import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import { bookShippingPickup } from '@/lib/shipping/biteship-client'
import { calculateBiteshipReturnShippingCost } from '@/lib/shipping/return-shipping'
import {
  doesReturnMatchOrderItem,
  extractReturnedQuantityFromDescription,
  getRemainingReturnableQuantityForItem,
} from '@/lib/order-return-utils'

/**
 * Ketika pengajuan retur ditolak (REJECTED), cek apakah seluruh unit dalam pesanan
 * sudah tidak memiliki sisa kuantitas yang bisa diretur lagi (misal pembelian satuan 1 unit).
 * Jika ya (dan tidak ada klaim aktif lain), otomatis selesaikan order (COMPLETED)
 * agar dana langsung dilepas dari Escrow menjadi Saldo Siap Cair toko.
 * Jika masih ada barang/varian lain di keranjang yang belum diretur, status order
 * tetap dipertahankan agar item lain tetap bisa diretur/refund, sementara porsi item yang
 * ditolak dilepas secara proporsional di kalkulasi finansial.
 */
async function releaseOrderFromEscrowIfRejectedFinal(orderId?: string | null) {
  if (!orderId) return
  try {
    const ord = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: {
          include: {
            product: { select: { id: true, name: true } },
            rentalItem: { select: { id: true, name: true } },
            service: { select: { id: true, name: true } },
          },
        },
        returnRequests: {
          select: {
            id: true,
            status: true,
            type: true,
            description: true,
          },
        },
      },
    })
    if (!ord) return
    if (ord.status === 'CANCELLED' || ord.status === 'RETURNED') return

    const hasActiveOther = ord.returnRequests.some((r) =>
      ['PENDING', 'IN_REVIEW', 'APPROVED'].includes(r.status)
    )
    if (hasActiveOther) return

    const hasAnyReturnableLeft =
      ord.items.length > 0 &&
      ord.items.some(
        (it) =>
          getRemainingReturnableQuantityForItem(
            it as any,
            ord.returnRequests,
            ord as any
          ) > 0
      )

    if (
      !hasAnyReturnableLeft &&
      (ord.status !== 'COMPLETED' || !ord.completedAt)
    ) {
      await prisma.order.update({
        where: { id: ord.id },
        data: {
          status: 'COMPLETED',
          completedAt: ord.completedAt || new Date(),
          updatedAt: new Date(),
        },
      })
    }
  } catch (err) {
    console.warn('[releaseOrderFromEscrowIfRejectedFinal Warning]:', err)
  }
}

// GET - Single return request details
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth()
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id } = await params

    const returnRequest = await prisma.returnRequest.findUnique({
      where: { id },
      include: {
        order: {
          include: {
            items: {
              include: {
                product: {
                  include: {
                    variants: true,
                  },
                },
                service: true,
              },
            },
            store: true,
          },
        },
        user: {
          select: { id: true, name: true, email: true, phone: true },
        },
      },
    })

    if (!returnRequest) {
      return NextResponse.json(
        { error: 'Pengajuan pengembalian tidak ditemukan' },
        { status: 404 }
      )
    }

    // Strict allowlist authorization & IDOR check (deny MITRA, TECHNICIAN, CONTENT_EDITOR, FINANCE_ADMIN by default!)
    const role = session.user.role
    if (role === 'SUPER_ADMIN' || role === 'ADMIN') {
      // Allowed
    } else if (role === 'CUSTOMER') {
      if (returnRequest.userId !== session.user.id) {
        return NextResponse.json(
          { error: 'Pengajuan pengembalian tidak ditemukan' },
          { status: 404 }
        )
      }
    } else if (role === 'STORE_ADMIN' || role === 'STORE_SALES') {
      let storeId = (session.user as any).storeId
      if (!storeId && session.user.id) {
        const u = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { storeId: true },
        })
        storeId = u?.storeId || null
      }
      if (!storeId && session.user.email) {
        const s = await prisma.store.findFirst({
          where: {
            OR: [
              { email: session.user.email },
              { users: { some: { id: session.user.id } } },
            ],
          },
          select: { id: true },
        })
        storeId = s?.id || null
      }
      const orderStoreId =
        returnRequest.order?.storeId ||
        returnRequest.storeId ||
        returnRequest.order?.items?.find((i: any) => i.product?.storeId)
          ?.product?.storeId
      if (!storeId || orderStoreId !== storeId) {
        return NextResponse.json(
          { error: 'Pengajuan pengembalian tidak ditemukan' },
          { status: 404 }
        )
      }
    } else if (role === 'AFTER_SALES') {
      const groups = await prisma.storeGroup.findMany({
        where: { afterSalesUserId: session.user.id },
        include: { stores: { select: { id: true } } },
      })
      const storeIds = Array.from(
        new Set(groups.flatMap((g) => g.stores.map((s) => s.id)))
      )
      const orderStoreId =
        returnRequest.order?.storeId ||
        returnRequest.storeId ||
        returnRequest.order?.items?.find((i: any) => i.product?.storeId)
          ?.product?.storeId
      if (
        storeIds.length === 0 ||
        !orderStoreId ||
        !storeIds.includes(orderStoreId)
      ) {
        return NextResponse.json(
          { error: 'Pengajuan pengembalian tidak ditemukan' },
          { status: 404 }
        )
      }
    } else {
      return NextResponse.json(
        { error: 'Pengajuan pengembalian tidak ditemukan' },
        { status: 404 }
      )
    }

    return NextResponse.json({ success: true, data: returnRequest })
  } catch (error) {
    console.error('Error fetching return request:', error)
    return NextResponse.json(
      { error: 'Failed to fetch return request' },
      { status: 500 }
    )
  }
}

// PUT - Update return request status or add tracking number
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth()
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id } = await params
    const body = await request.json()

    const existing = await prisma.returnRequest.findUnique({
      where: { id },
      include: {
        order: {
          include: {
            payment: true,
            store: true,
            user: {
              include: {
                addresses: {
                  where: { isDefault: true },
                  take: 1,
                },
              },
            },
            items: {
              include: {
                product: {
                  include: {
                    variants: true,
                  },
                },
                rentalItem: true,
                service: true,
              },
            },
          },
        },
      },
    })

    if (!existing) {
      return NextResponse.json(
        { error: 'Pengajuan pengembalian tidak ditemukan' },
        { status: 404 }
      )
    }

    // IDOR Protection: After Sales can only manage returns within their store group
    if (session.user.role === 'AFTER_SALES') {
      const groups = await prisma.storeGroup.findMany({
        where: { afterSalesUserId: session.user.id },
        include: { stores: { select: { id: true } } },
      })
      const storeIds = Array.from(
        new Set(groups.flatMap((g) => g.stores.map((s) => s.id)))
      )
      const orderStoreId =
        existing.order?.storeId ||
        existing.storeId ||
        existing.order?.items?.find((i: any) => i.product?.storeId)?.product
          ?.storeId
      if (
        storeIds.length === 0 ||
        !orderStoreId ||
        !storeIds.includes(orderStoreId)
      ) {
        return NextResponse.json(
          { error: 'Pengajuan pengembalian tidak ditemukan' },
          { status: 404 }
        )
      }
    }

    // Check if Store Admin is self-managing After Sales (when store is not assigned to a Group with After Sales)
    let isSelfManagedStoreAdmin = false
    if (session.user.role === 'STORE_ADMIN') {
      const userRecord = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { storeId: true },
      })
      let userStoreId = (session.user as any).storeId || userRecord?.storeId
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
      const orderStoreId =
        existing.order?.storeId ||
        existing.storeId ||
        existing.order?.items?.find((i: any) => i.product?.storeId)?.product
          ?.storeId
      if (!userStoreId || orderStoreId !== userStoreId) {
        return NextResponse.json(
          { error: 'Pengajuan pengembalian tidak ditemukan' },
          { status: 404 }
        )
      }
      if (existing.order?.store?.groupId) {
        const assignedGroup = await prisma.storeGroup
          .findUnique({
            where: { id: existing.order.store.groupId },
            select: { afterSalesUserId: true },
          })
          .catch(() => null)
        isSelfManagedStoreAdmin = !assignedGroup?.afterSalesUserId
      } else {
        isSelfManagedStoreAdmin = true
      }
    }

    // Security: Strict RBAC allowlist for non-CUSTOMER callers (blocks MITRA, TECHNICIAN, CONTENT_EDITOR, FINANCE_ADMIN, STORE_SALES, and non-self-managed STORE_ADMIN)
    if (
      session.user.role !== 'CUSTOMER' &&
      session.user.role !== 'SUPER_ADMIN' &&
      session.user.role !== 'ADMIN' &&
      session.user.role !== 'AFTER_SALES' &&
      !isSelfManagedStoreAdmin
    ) {
      return NextResponse.json(
        {
          error:
            'Anda tidak memiliki wewenang mengelola klaim garansi dan retur.',
        },
        { status: 403 }
      )
    }

    // Security: Terminal-state guard (prevents double-refund, double-replacement, or resurrection of COMPLETED/REJECTED returns)
    if (existing.status === 'COMPLETED' || existing.status === 'REJECTED') {
      return NextResponse.json(
        {
          error:
            'Pengajuan pengembalian sudah berstatus final (Selesai/Ditolak) dan tidak dapat diubah lagi.',
        },
        { status: 409 }
      )
    }

    // After Sales Recommendation Action: AFTER_SALES_CONFIRM or FORWARD_TO_SUPERADMIN
    if (
      body.action === 'AFTER_SALES_CONFIRM' ||
      body.action === 'FORWARD_TO_SUPERADMIN'
    ) {
      if (
        session.user.role !== 'AFTER_SALES' &&
        session.user.role !== 'SUPER_ADMIN' &&
        session.user.role !== 'ADMIN' &&
        !isSelfManagedStoreAdmin
      ) {
        return NextResponse.json(
          {
            error:
              'Konfirmasi dan penerusan rekomendasi ke Superadmin hanya dapat dilakukan oleh After Sales',
          },
          { status: 403 }
        )
      }

      const decision = String(
        body.decision ||
          (body.action === 'FORWARD_TO_SUPERADMIN' ? 'APPROVE' : '')
      ).toUpperCase()
      const rawNotes = (
        body.notes ||
        body.reason ||
        body.rejectionReason ||
        ''
      ).trim()

      const qcImages = Array.isArray(body.qcImages)
        ? body.qcImages
            .filter((img: any) => typeof img === 'string' && img.trim())
            .slice(0, 5)
        : []

      // Fleksibel: wajib menyertakan minimal salah satu dari alasan atau foto bukti QC
      if (!rawNotes && qcImages.length === 0) {
        return NextResponse.json(
          {
            error:
              'Mohon sertakan deskripsi alasan pemeriksaan atau lampirkan minimal 1 foto bukti QC.',
          },
          { status: 400 }
        )
      }

      const defaultDecisionNote =
        decision === 'APPROVE' || decision === 'ACCEPT'
          ? 'Pemeriksaan fisik (QC) selesai dan memenuhi syarat garansi.'
          : 'Pemeriksaan fisik (QC) tidak memenuhi kriteria klaim garansi.'
      const noteContent =
        rawNotes || existing.qcNotes?.trim() || defaultDecisionNote
      const imagesMarker =
        qcImages.length > 0 ? ` [Foto QC: ${qcImages.join(',')}]` : ''

      const formattedStoreResponse =
        decision === 'APPROVE' || decision === 'ACCEPT'
          ? `[Rekomendasi After Sales: DISETUJUI] ${noteContent}${imagesMarker}`
          : decision === 'REJECT'
            ? `[Rekomendasi After Sales: DITOLAK] ${noteContent}${imagesMarker}`
            : `[Divalidasi After Sales] ${noteContent}${imagesMarker}`

      const updatedReturn = await prisma.returnRequest.update({
        where: { id },
        data: {
          status: 'IN_REVIEW',
          storeResponse: formattedStoreResponse,
          qcStatus:
            decision === 'APPROVE' || decision === 'ACCEPT'
              ? 'PASSED'
              : 'FAILED',
          qcNotes: noteContent,
        },
        include: {
          order: true,
          user: { select: { id: true, name: true, email: true } },
        },
      })

      // Update aktivitas order agar naik ke urutan paling atas di tabel pesanan
      if (existing.orderId) {
        await prisma.order
          .update({
            where: { id: existing.orderId },
            data: { updatedAt: new Date() },
          })
          .catch(() => {})
      }

      // Kirim notifikasi ke semua Superadmin agar ditinjau & di-ACC final
      const superAdmins = await prisma.user.findMany({
        where: { role: 'SUPER_ADMIN', isActive: true },
        select: { id: true },
      })

      for (const sa of superAdmins) {
        await prisma.notification
          .create({
            data: {
              userId: sa.id,
              type: 'NEW_COMPLAINT',
              title: `Rekomendasi Retur Baru (${
                decision === 'REJECT' ? 'Ditolak' : 'Disetujui'
              })`,
              message: `After Sales merekomendasikan ${
                decision === 'REJECT' ? 'PENOLAKAN' : 'PERSETUJUAN'
              } untuk pesanan #${existing.order.orderNumber}. Catatan: ${noteContent}${
                qcImages.length > 0
                  ? ` (${qcImages.length} foto QC dilampirkan)`
                  : ''
              }`,
              link: '/dashboard/admin/returns',
            },
          })
          .catch(() => {})
      }

      // Notifikasi ke pembeli
      await prisma.notification
        .create({
          data: {
            userId: existing.userId,
            type: 'NEW_COMPLAINT',
            title: 'Pengajuan Telah Dikonfirmasi After Sales',
            message: `Pengajuan retur/klaim garansi pesanan #${existing.order.orderNumber} telah ditelaah oleh tim After Sales dan diteruskan ke Superadmin untuk persetujuan akhir.`,
            link: `/dashboard/customer/orders/${existing.orderId}`,
          },
        })
        .catch(() => {})

      return NextResponse.json({
        success: true,
        message:
          'Konfirmasi keputusan After Sales berhasil dikirimkan ke Superadmin untuk ACC Final',
        data: updatedReturn,
      })
    }

    // Rejection by After Sales (Direct legacy fallback)
    if (
      body.action === 'REJECT' &&
      (session.user.role === 'AFTER_SALES' || isSelfManagedStoreAdmin)
    ) {
      const note =
        body.rejectionReason ||
        'Pengajuan pengembalian ditolak oleh After Sales karena tidak memenuhi syarat garansi.'

      const updatedReturn = await prisma.returnRequest.update({
        where: { id },
        data: {
          status: 'REJECTED',
          resolvedAt: new Date(),
          storeResponse: `[Ditolak After Sales] ${note}`,
        },
        include: {
          order: true,
          user: { select: { id: true, name: true, email: true } },
        },
      })

      await releaseOrderFromEscrowIfRejectedFinal(existing.orderId)

      await prisma.notification
        .create({
          data: {
            userId: existing.userId,
            type: 'COMPLAINT_RESOLVED',
            title: 'Pengajuan Pengembalian Ditolak After Sales',
            message: `Pengajuan pengembalian untuk pesanan #${existing.order.orderNumber} ditolak oleh After Sales: ${note}`,
            link: `/dashboard/customer/orders/${existing.orderId}`,
          },
        })
        .catch(() => {})

      return NextResponse.json({
        success: true,
        message: 'Pengajuan berhasil ditolak oleh After Sales',
        data: updatedReturn,
      })
    }

    // Superadmin & After Sales Final Decision Action: APPROVE or REJECT
    if (body.action === 'APPROVE' || body.action === 'REJECT') {
      if (
        session.user.role !== 'SUPER_ADMIN' &&
        session.user.role !== 'ADMIN' &&
        session.user.role !== 'AFTER_SALES' &&
        !isSelfManagedStoreAdmin
      ) {
        return NextResponse.json(
          {
            error:
              'Persetujuan atau penolakan pengembalian hanya dapat dilakukan oleh After Sales atau Superadmin',
          },
          { status: 403 }
        )
      }

      const isApprove = body.action === 'APPROVE'
      const isSuperAdmin =
        session.user.role === 'SUPER_ADMIN' || session.user.role === 'ADMIN'

      // Periksa apakah After Sales merekomendasikan Penolakan (REJECT)
      const isAfterSalesRecommendingReject = Boolean(
        existing.storeResponse?.includes('[Rekomendasi After Sales: DITOLAK]')
      )

      // Jika After Sales merekomendasikan DITOLAK, dan Superadmin MENYETUJUI (APPROVE) rekomendasi penolakan tersebut:
      // Status pengajuan menjadi REJECTED (Ditolak Final), dan dana escrow TIDAK dicairkan.
      if (isSuperAdmin && isApprove && isAfterSalesRecommendingReject) {
        const cleanedExistingNote = (existing.storeResponse || '')
          .replace(/\[Foto QC:\s*[^\]]+\]/g, '')
          .replace(/\[Rekomendasi After Sales:\s*DITOLAK\]\s*/gi, '')
          .trim()
        const rawAdminNote =
          body.adminNotes?.trim() || body.rejectionReason?.trim() || ''
        const isGenericBoilerplate =
          !rawAdminNote ||
          rawAdminNote.includes('[ACC Superadmin: Penolakan Disetujui]') ||
          /^Superadmin mengonfirmasi rekomendasi penolakan/i.test(rawAdminNote)

        const afterSalesReason =
          existing.qcNotes?.trim() ||
          cleanedExistingNote ||
          'Pengajuan pengembalian tidak memenuhi kriteria klaim garansi.'

        const finalRejectNote = isGenericBoilerplate
          ? afterSalesReason
          : rawAdminNote

        const updatedReturn = await prisma.returnRequest.update({
          where: { id },
          data: {
            status: 'REJECTED',
            resolvedAt: new Date(),
            storeResponse: finalRejectNote,
            qcNotes: existing.qcNotes || afterSalesReason,
          },
          include: {
            order: true,
            user: { select: { id: true, name: true, email: true } },
          },
        })

        // Lepas dana dari Escrow jika seluruh unit pesanan sudah final (pembelian satuan atau semua item selesai/ditolak)
        await releaseOrderFromEscrowIfRejectedFinal(existing.orderId)

        // Notifikasi ke pembeli bahwa klaim ditolak final
        await prisma.notification
          .create({
            data: {
              userId: existing.userId,
              type: 'COMPLAINT_RESOLVED',
              title: 'Pengajuan Klaim Ditolak Final oleh Superadmin',
              message: `Pengajuan garansi/pengembalian pesanan #${existing.order.orderNumber} telah ditolak secara final oleh Superadmin: ${finalRejectNote}`,
              link: `/dashboard/customer/orders/${existing.orderId}`,
            },
          })
          .catch(() => {})

        return NextResponse.json({
          success: true,
          message:
            'Rekomendasi penolakan After Sales telah disetujui Superadmin (Klaim Ditolak Final). Dana tidak dicairkan.',
          data: updatedReturn,
        })
      }

      // Jika Superadmin menolak usulan After Sales (mengembalikan tiket ke After Sales untuk ditinjau ulang):
      // Tiket TIDAK berhenti/batal, melainkan dikembalikan ke status IN_REVIEW dan opsi awal After Sales aktif kembali!
      if (
        (isSuperAdmin && !isApprove) ||
        body.action === 'REOPEN_TO_AFTER_SALES'
      ) {
        const rejectReason = (
          body.rejectionReason ||
          body.adminNotes ||
          'Ditolak oleh Superadmin untuk ditinjau ulang oleh tim After Sales.'
        ).trim()

        const updatedReturn = await prisma.returnRequest.update({
          where: { id },
          data: {
            status: 'IN_REVIEW',
            storeResponse: `[Dikembalikan Superadmin ke After Sales] ${rejectReason}`,
            qcStatus: 'NEEDS_REVISION',
            resolvedAt: null,
          },
          include: {
            order: true,
            user: { select: { id: true, name: true, email: true } },
          },
        })

        // Kirim notifikasi ke tim After Sales bahwa tiket dikembalikan
        const afterSalesStaff = await prisma.user.findMany({
          where: { role: 'AFTER_SALES', isActive: true },
          select: { id: true },
        })

        for (const staff of afterSalesStaff) {
          await prisma.notification
            .create({
              data: {
                userId: staff.id,
                type: 'NEW_COMPLAINT',
                title: 'Tiket Retur Dikembalikan oleh Superadmin',
                message: `Pengajuan retur pesanan #${existing.order.orderNumber} telah ditolak Superadmin dan dikembalikan ke After Sales untuk ditinjau ulang: ${rejectReason}`,
                link: '/dashboard/after-sales/returns',
              },
            })
            .catch(() => {})
        }

        return NextResponse.json({
          success: true,
          message:
            'Pengajuan retur ditolak oleh Superadmin dan dikembalikan ke After Sales untuk ditinjau ulang',
          data: updatedReturn,
        })
      }

      // Jika Superadmin menyetujui (ACC Final) rekomendasi DISETUJUI dan barang fisik telah tiba / tiket dalam IN_REVIEW After Sales:
      // Lakukan eksekusi otomatis: potong stok & kirim unit baru (REPLACEMENT) atau cairkan escrow Midtrans (REFUND)
      const isPackageArrived = Boolean(
        existing.packageReceivedAt ||
        existing.storeResponse?.includes('[Paket Fisik Tiba di Cabang]')
      )
      const hasAfterSalesRecommendation = Boolean(
        existing.storeResponse?.includes('[Rekomendasi After Sales: DISETUJUI]')
      )

      if (
        isSuperAdmin &&
        isApprove &&
        (isPackageArrived || hasAfterSalesRecommendation)
      ) {
        const resolutionType = existing.type || 'REPLACEMENT'

        if (resolutionType === 'REPLACEMENT') {
          // 1. Validasi & Pengurangan Stok Unit Pengganti di Toko Cabang Pengirim (HANYA untuk barang & unit yang diajukan retur)
          const allOrderItems = existing.order?.items || []
          const matchedOrderItems = allOrderItems.filter((item: any) =>
            doesReturnMatchOrderItem(existing, item, allOrderItems.length)
          )
          const targetOrderItems =
            matchedOrderItems.length > 0 ? matchedOrderItems : allOrderItems
          const productItems = targetOrderItems.filter(
            (item: any) => item.productId && item.product
          )

          for (const item of productItems) {
            const requiredQty = Math.min(
              Math.max(
                1,
                extractReturnedQuantityFromDescription(
                  existing.description,
                  item.quantity || 1
                )
              ),
              item.quantity || 1
            )
            const prod = item.product!
            let hasStock = false
            let currentStock = 0
            let targetVariantName = item.variantName || 'Standar'

            if (
              item.variantId &&
              Array.isArray(prod.variants) &&
              prod.variants.length > 0
            ) {
              const matchedVariant = prod.variants.find(
                (v: any) => v.id === item.variantId
              )
              if (matchedVariant) {
                currentStock = matchedVariant.stock
                targetVariantName = matchedVariant.name || targetVariantName
                hasStock = matchedVariant.stock >= requiredQty
              } else {
                currentStock = prod.stock
                hasStock = prod.stock >= requiredQty
              }
            } else {
              currentStock = prod.stock
              hasStock = prod.stock >= requiredQty
            }

            if (!hasStock) {
              return NextResponse.json(
                {
                  error: `Stok unit baru "${prod.name} (${targetVariantName})" di toko ${existing.order.store?.name || 'cabang'} tidak mencukupi (Sisa stok: ${currentStock} unit, dibutuhkan: ${requiredQty} unit). Harap lakukan restock unit toko terlebih dahulu atau alihkan ke opsi Retur & Refund.`,
                },
                { status: 400 }
              )
            }

            if (item.variantId) {
              await prisma.productVariant
                .update({
                  where: { id: item.variantId },
                  data: { stock: { decrement: requiredQty } },
                })
                .catch(() => {})
            }

            await prisma.product.update({
              where: { id: prod.id },
              data: { stock: { decrement: requiredQty } },
            })

            await prisma.auditLog
              .create({
                data: {
                  userId: session.user.id,
                  action: 'INVENTORY_DEDUCT_REPLACEMENT',
                  entityType: 'ORDER',
                  entityId: existing.orderId,
                  details: {
                    orderNumber: existing.order.orderNumber,
                    returnId: existing.id,
                    storeId: existing.order.storeId,
                    storeName: existing.order.store?.name,
                    productId: prod.id,
                    productName: prod.name,
                    variantId: item.variantId,
                    variantName: targetVariantName,
                    quantityDeducted: requiredQty,
                    previousStock: currentStock,
                    remainingStock: currentStock - requiredQty,
                    reason:
                      'Pengeluaran unit baru pengganti retur garansi 30 hari (ACC Final Superadmin)',
                  },
                },
              })
              .catch(() => {})
          }

          // 2. Terbitkan nomor resi otomatis via Biteship / auto waybill
          const courierCode = 'JNE'
          const courierService = 'REG'
          let tracking = ''
          let computedRepShipCost = 0

          if (existing.order) {
            const originStore = {
              name: existing.order.store?.name || 'Toko Gadget Pusat',
              companyName:
                existing.order.store?.companyName ||
                existing.order.store?.name ||
                'PT Gadget Jaya Sentosa',
              address:
                existing.order.store?.address || 'ITC Roxy Mas Lt. 2 No. 15',
              city: existing.order.store?.city || 'Jakarta',
              phone: existing.order.store?.phone || '081234567890',
              latitude: existing.order.store?.latitude,
              longitude: existing.order.store?.longitude,
              postalCode: existing.order.store?.postalCode,
            }

            const defaultAddress = existing.order.user?.addresses?.[0]
            const destinationCustomer = {
              name: existing.order.user?.name || 'Customer',
              address:
                defaultAddress?.fullAddress ||
                existing.order.user?.address ||
                'Alamat Lengkap Customer',
              city:
                defaultAddress?.city || existing.order.user?.city || 'Jakarta',
              province:
                defaultAddress?.province ||
                existing.order.user?.province ||
                'DKI Jakarta',
              postalCode:
                defaultAddress?.postalCode || existing.order.user?.postalCode,
              phone:
                defaultAddress?.phone ||
                existing.order.user?.phone ||
                '081298765432',
              latitude: defaultAddress?.latitude,
              longitude: defaultAddress?.longitude,
            }

            const items =
              existing.order.items && existing.order.items.length > 0
                ? existing.order.items.map((item: any) => ({
                    name:
                      item.product?.name ||
                      item.rentalItem?.name ||
                      item.service?.name ||
                      'Gadget Replacement Unit',
                    quantity: item.quantity,
                    weightGram: item.product?.weightGram || 500,
                    price: item.price,
                  }))
                : [
                    {
                      name: 'Unit Baru Pengganti (Garansi 30 Hari)',
                      quantity: 1,
                      weightGram: 500,
                      price: existing.order.total,
                    },
                  ]

            let replacementShippingCost = 0
            const targetShipItems =
              productItems.length > 0
                ? productItems
                : existing.order.items || []
            const shippingItemsPayload =
              targetShipItems.length > 0
                ? targetShipItems.map((it: any) => ({
                    name:
                      it.product?.name ||
                      it.rentalItem?.name ||
                      it.service?.name ||
                      'Unit Baru Pengganti',
                    quantity: extractReturnedQuantityFromDescription(
                      existing.description,
                      it.quantity || 1
                    ),
                    weightGram: it.product?.weightGram || 500,
                    price: it.price || existing.order.total,
                  }))
                : [
                    {
                      name: 'Unit Baru Pengganti (Garansi 30 Hari)',
                      quantity: 1,
                      weightGram: 500,
                      price: existing.order.total,
                    },
                  ]

            replacementShippingCost = await calculateBiteshipReturnShippingCost(
              {
                origin: {
                  city: originStore.city,
                  province: existing.order.store?.province || originStore.city,
                  latitude: originStore.latitude,
                  longitude: originStore.longitude,
                  postalCode: originStore.postalCode,
                },
                destination: {
                  city: destinationCustomer.city,
                  province: destinationCustomer.province,
                  latitude: destinationCustomer.latitude,
                  longitude: destinationCustomer.longitude,
                  postalCode: destinationCustomer.postalCode,
                },
                items: shippingItemsPayload,
                courierCode,
                courierService,
              }
            )

            try {
              const bookedShippingRecord = await bookShippingPickup({
                orderId: existing.order.id,
                orderNumber: existing.order.orderNumber,
                courierCode,
                courierService,
                originStore,
                destinationCustomer,
                items,
              })
              tracking = bookedShippingRecord.trackingNumber
            } catch {
              const { generateWaybill } =
                await import('@/lib/shipping/biteship-client')
              tracking = generateWaybill(courierCode)
            }

            computedRepShipCost = replacementShippingCost
          }

          const adminNote =
            body.adminNotes?.trim() ||
            '[Disetujui Superadmin] ACC Final Tukar Unit Baru disetujui.'
          const updatedReturn = await prisma.returnRequest.update({
            where: { id },
            data: {
              status: 'COMPLETED',
              type: 'REPLACEMENT',
              returnCourier: courierCode,
              returnTrackingNumber: tracking,
              replacementShippingCost: computedRepShipCost,
              storeResponse: `${adminNote} Resi unit baru pengganti telah diterbitkan via Biteship (${courierCode} ${courierService}) dengan no. resi ${tracking}. Siap cetak label air waybill dan menunggu penjemputan/scan kurir.`,
              resolvedAt: new Date(),
            },
            include: {
              order: true,
              user: { select: { id: true, name: true, email: true } },
            },
          })

          if (existing.orderId) {
            await prisma.order.update({
              where: { id: existing.orderId },
              data: {
                status: 'SHIPPED',
                courierCode,
                courierService,
                trackingNumber: tracking,
                customerConfirmedAt: null,
                completedAt: null,
                updatedAt: new Date(),
              },
            })
          }

          // Notifikasi ke pembeli
          await prisma.notification
            .create({
              data: {
                userId: existing.userId,
                type: 'ORDER_SHIPPED',
                title: 'Unit Baru Pengganti Telah Dikirim (ACC Superadmin)',
                message: `Pengajuan tukar unit baru pesanan #${existing.order.orderNumber} telah disetujui Superadmin. Unit baru pengganti telah dikirim via Biteship (${courierCode} ${courierService}) dengan resi ${tracking}. Lacak pengiriman Anda sekarang.`,
                link: `/dashboard/customer/orders/${existing.orderId}`,
              },
            })
            .catch(() => {})

          // Notifikasi ke After Sales
          const afterSalesStaff = await prisma.user.findMany({
            where: { role: 'AFTER_SALES', isActive: true },
            select: { id: true },
          })
          for (const staff of afterSalesStaff) {
            await prisma.notification
              .create({
                data: {
                  userId: staff.id,
                  type: 'COMPLAINT_RESOLVED',
                  title: 'ACC Final Retur Disetujui Superadmin (Tukar Unit)',
                  message: `Superadmin telah menyetujui ACC Final tukar unit untuk pesanan #${existing.order.orderNumber}. Stok cabang telah dipotong dan resi pengganti ${tracking} telah terbit.`,
                  link: '/dashboard/after-sales/returns',
                },
              })
              .catch(() => {})
          }

          return NextResponse.json({
            success: true,
            message: `ACC Final berhasil disetujui Superadmin. Unit pengganti baru otomatis diproses kirim dengan nomor resi ${tracking}.`,
            data: updatedReturn,
          })
        } else {
          // REFUND: Otomatis transfer dana bersih balik ke customer (Escrow Midtrans)
          const { calculateNetRefundAmount } =
            await import('@/lib/returns/refund-calculator')
          const refundCalc = calculateNetRefundAmount({
            total: existing.order.total,
            subtotal: existing.order.subtotal,
            shippingCost: existing.order.shippingCost,
            tax: existing.order.tax,
            insuranceFee: existing.order.insuranceFee,
          })
          const refundAmount =
            existing.refundAmount &&
            existing.refundAmount < existing.order.total
              ? existing.refundAmount
              : refundCalc.netRefundAmount

          // Security: Atomic lock on ReturnRequest before calling Midtrans/Iris (prevents concurrent double-refund)
          const refundLock = await prisma.returnRequest.updateMany({
            where: { id, status: { notIn: ['COMPLETED', 'REJECTED'] } },
            data: { status: 'COMPLETED', resolvedAt: new Date() },
          })
          if (refundLock.count === 0) {
            return NextResponse.json(
              { error: 'Pengembalian dana sudah diproses sebelumnya.' },
              { status: 409 }
            )
          }

          try {
            const { refundMidtransTransaction } = await import('@/lib/midtrans')
            await refundMidtransTransaction(
              existing.order.orderNumber,
              existing.id,
              refundAmount,
              body.adminNotes ||
                'Garansi 30 Hari Pengembalian Dana ACC Superadmin'
            )
          } catch (midtransErr) {
            console.warn('[MIDTRANS_REFUND_FAIL]:', midtransErr)
          }

          if (existing.bankAccountNumber && existing.bankName) {
            try {
              const { createIrisPayout } = await import('@/lib/midtrans-iris')
              await createIrisPayout({
                referenceNo: `REFUND-${existing.order.orderNumber}`,
                beneficiaryName:
                  existing.bankAccountName || existing.order.orderNumber,
                beneficiaryAccount: existing.bankAccountNumber,
                beneficiaryBank: existing.bankName,
                amount: refundAmount,
                notes: `Refund Pesanan #${existing.order.orderNumber} (ACC Superadmin)`,
              })
            } catch (irisErr) {
              console.warn('[MIDTRANS_IRIS_REFUND_FAIL]:', irisErr)
            }
          }

          const adminNote =
            body.adminNotes?.trim() ||
            '[Disetujui Superadmin] ACC Final Refund disetujui.'
          const updatedReturn = await prisma.returnRequest.update({
            where: { id },
            data: {
              status: 'COMPLETED',
              type: 'REFUND',
              refundAmount,
              storeResponse: `${adminNote} Dana sebesar Rp ${Math.round(refundAmount).toLocaleString('id-ID')} telah otomatis dicairkan kembali ke rekening tujuan pembeli.`,
              resolvedAt: new Date(),
            },
            include: {
              order: true,
              user: { select: { id: true, name: true, email: true } },
            },
          })

          const isPartialOrderRefund = Boolean(
            (existing.order.items && existing.order.items.length > 1) ||
            (existing.refundAmount &&
              existing.order.total &&
              existing.refundAmount < existing.order.total * 0.95)
          )

          if (existing.orderId) {
            await prisma.order.update({
              where: { id: existing.orderId },
              data: {
                status: isPartialOrderRefund
                  ? existing.order.status
                  : 'RETURNED',
                updatedAt: new Date(),
              },
            })

            if (existing.order.payment) {
              await prisma.payment.update({
                where: { id: existing.order.payment.id },
                data: {
                  notes: `Refund Midtrans diproses otomatis pasca-ACC Superadmin pada ${new Date().toLocaleString('id-ID')}`,
                },
              })
            }
          }

          // Notifikasi ke pembeli
          await prisma.notification
            .create({
              data: {
                userId: existing.userId,
                type: 'COMPLAINT_RESOLVED',
                title: 'Dana Refund Berhasil Dicairkan (ACC Superadmin)',
                message: `Pengembalian dana sebesar Rp ${Math.round(refundAmount).toLocaleString('id-ID')} untuk pesanan #${existing.order.orderNumber} telah di-ACC oleh Superadmin dan ditransfer kembali ke rekening ${existing.bankName || 'bank Anda'}.`,
                link: `/dashboard/customer/orders/${existing.orderId}`,
              },
            })
            .catch(() => {})

          // Notifikasi ke After Sales
          const afterSalesStaff = await prisma.user.findMany({
            where: { role: 'AFTER_SALES', isActive: true },
            select: { id: true },
          })
          for (const staff of afterSalesStaff) {
            await prisma.notification
              .create({
                data: {
                  userId: staff.id,
                  type: 'COMPLAINT_RESOLVED',
                  title: 'ACC Final Retur Disetujui Superadmin (Refund)',
                  message: `Superadmin telah menyetujui ACC Final refund untuk pesanan #${existing.order.orderNumber}. Dana sebesar Rp ${Math.round(refundAmount).toLocaleString('id-ID')} telah berhasil dicairkan.`,
                  link: '/dashboard/after-sales/returns',
                },
              })
              .catch(() => {})
          }

          return NextResponse.json({
            success: true,
            message: `ACC Final berhasil disetujui Superadmin. Dana refund sebesar Rp ${Math.round(refundAmount).toLocaleString('id-ID')} telah otomatis dicairkan.`,
            data: updatedReturn,
          })
        }
      }

      // Tentukan kurir pengembalian sesuai dengan kurir pilihan awal saat checkout
      let returnCourierCode: 'GOJEK' | 'JNE' = 'JNE'
      if ((existing.order?.courierCode || '').toUpperCase().includes('GOJEK')) {
        returnCourierCode = 'GOJEK'
      }
      const returnCourierService =
        returnCourierCode === 'GOJEK'
          ? 'INSTANT'
          : existing.order?.courierService || 'REG'

      let generatedTrackingNumber = existing.returnTrackingNumber
      let calculatedReturnShippingCost =
        Number((existing as any).returnShippingCost) || 0
      if (isApprove && !generatedTrackingNumber) {
        const orderUser = (existing.order as any)?.user
        const defaultAddr = orderUser?.addresses?.[0]
        const customerName = orderUser?.name || 'Customer'
        const userAddress = {
          address: defaultAddr?.fullAddress || 'Alamat Pelanggan',
          city: defaultAddr?.city || orderUser?.city || 'Jakarta',
          province:
            defaultAddr?.province || orderUser?.province || 'DKI Jakarta',
          postalCode: defaultAddr?.postalCode || '10110',
          phone: defaultAddr?.phone || orderUser?.phone || '08123456789',
          latitude: defaultAddr?.latitude,
          longitude: defaultAddr?.longitude,
        }
        const storeAddress = existing.order?.store || {
          name: 'Toko Cabang Affiliate Gadget',
          companyName: 'Toko Cabang',
          address: 'Alamat Toko Cabang Pengirim',
          city: 'Jakarta',
          province: 'DKI Jakarta',
          phone: '081299887766',
          postalCode: '10150',
          latitude: null,
          longitude: null,
        }

        const allOrdItems = existing.order?.items || []
        const matchedRetItems = allOrdItems.filter((it: any) =>
          doesReturnMatchOrderItem(existing, it, allOrdItems.length)
        )
        const targetRetItems =
          matchedRetItems.length > 0 ? matchedRetItems : allOrdItems
        const retShippingItems =
          targetRetItems.length > 0
            ? targetRetItems.map((i: any) => ({
                name:
                  i.product?.name ||
                  i.rentalItem?.name ||
                  i.service?.name ||
                  'Unit Gadget Retur',
                quantity: extractReturnedQuantityFromDescription(
                  existing.description,
                  i.quantity || 1
                ),
                weightGram: i.product?.weightGram || 500,
                price: i.price,
              }))
            : [
                {
                  name: 'Unit Gadget Retur',
                  quantity: 1,
                  weightGram: 500,
                  price: existing.order?.total || 5_000_000,
                },
              ]

        calculatedReturnShippingCost =
          await calculateBiteshipReturnShippingCost({
            origin: {
              city: userAddress.city,
              province: userAddress.province,
              latitude: userAddress.latitude,
              longitude: userAddress.longitude,
              postalCode: userAddress.postalCode,
            },
            destination: {
              city: storeAddress.city,
              province: (storeAddress as any).province || storeAddress.city,
              latitude: (storeAddress as any).latitude,
              longitude: (storeAddress as any).longitude,
              postalCode: storeAddress.postalCode,
            },
            items: retShippingItems,
            courierCode: returnCourierCode,
            courierService: returnCourierService,
          })

        try {
          const booking = await bookShippingPickup({
            orderId: `RET-${existing.id}`,
            orderNumber: `RET-${existing.order.orderNumber}`,
            courierCode: returnCourierCode,
            courierService: returnCourierService,
            originStore: {
              name: `${customerName} (Pengirim Retur)`,
              companyName: 'Pelanggan Retur',
              address: userAddress.address,
              city: userAddress.city,
              phone: userAddress.phone,
              postalCode: userAddress.postalCode,
              latitude: userAddress.latitude,
              longitude: userAddress.longitude,
            },
            destinationCustomer: {
              name: `${storeAddress.name} (Penerima Retur Cabang)`,
              address: storeAddress.address,
              city: storeAddress.city,
              province: (storeAddress as any).province || storeAddress.city,
              postalCode: storeAddress.postalCode,
              phone: storeAddress.phone || '08123456789',
              latitude: (storeAddress as any).latitude,
              longitude: (storeAddress as any).longitude,
            },
            items: retShippingItems,
          })
          generatedTrackingNumber = booking.trackingNumber
        } catch {
          const { generateWaybill } =
            await import('@/lib/shipping/biteship-client')
          generatedTrackingNumber = generateWaybill(returnCourierCode)
        }
      }

      // Default approval / reject note untuk alur standar awal
      const defaultApproveNote = isSuperAdmin
        ? `[Disetujui Superadmin] Resi retur cashless resmi telah diterbitkan via Biteship (${returnCourierCode} ${returnCourierService}): ${generatedTrackingNumber}. Ongkos kirim tercover escrow garansi. Silakan tunjukkan resi/barcode ke gerai ${returnCourierCode} terdekat tanpa membayar tunai.`
        : `[Disetujui After Sales] Resi retur cashless resmi telah diterbitkan via Biteship (${returnCourierCode} ${returnCourierService}): ${generatedTrackingNumber}. Ongkos kirim tercover escrow garansi. Silakan tunjukkan resi/barcode ke gerai ${returnCourierCode} terdekat tanpa membayar tunai.`

      const defaultRejectNote = isSuperAdmin
        ? '[Ditolak Superadmin] Pengajuan pengembalian ditolak oleh Superadmin.'
        : 'Pengajuan pengembalian ditolak oleh After Sales.'

      const updatedReturn = await prisma.returnRequest.update({
        where: { id },
        data: {
          status: isApprove ? 'APPROVED' : 'REJECTED',
          returnCourier: isApprove ? returnCourierCode : null,
          returnTrackingNumber: isApprove ? generatedTrackingNumber : null,
          returnShippingCost: isApprove ? calculatedReturnShippingCost : 0,
          resolvedAt: isApprove ? null : new Date(),
          storeResponse: isApprove
            ? body.adminNotes || defaultApproveNote
            : body.rejectionReason || defaultRejectNote,
        },
        include: {
          order: true,
          user: { select: { id: true, name: true, email: true } },
        },
      })

      if (existing.orderId) {
        await prisma.order
          .update({
            where: { id: existing.orderId },
            data: { updatedAt: new Date() },
          })
          .catch(() => {})
        if (!isApprove) {
          await releaseOrderFromEscrowIfRejectedFinal(existing.orderId)
        }
      }

      // Send notification to customer
      await prisma.notification
        .create({
          data: {
            userId: existing.userId,
            type: 'COMPLAINT_RESOLVED',
            title: isApprove
              ? isSuperAdmin
                ? 'Pengajuan Retur Disetujui Superadmin'
                : `Pengajuan Retur Disetujui (Resi: ${generatedTrackingNumber})`
              : isSuperAdmin
                ? 'Pengajuan Retur Ditolak Superadmin'
                : 'Pengajuan Retur Ditolak',
            message: isApprove
              ? `Pengajuan retur untuk pesanan #${existing.order.orderNumber} telah DISETUJUI. No. Resi resmi ${returnCourierCode} (${generatedTrackingNumber}) telah diterbitkan otomatis (Gratis / Cashless). Tunjukkan kode AWB ini ke agen kurir terdekat.`
              : `Pengajuan pengembalian untuk pesanan #${existing.order.orderNumber} DITOLAK oleh ${isSuperAdmin ? 'Superadmin' : 'After Sales'}: ${body.rejectionReason || 'Tidak memenuhi kriteria'}`,
            link: `/dashboard/customer/orders/${existing.orderId}`,
          },
        })
        .catch(() => {})

      return NextResponse.json({
        success: true,
        message: isApprove
          ? `Pengembalian berhasil disetujui. No. Resi AWB ${generatedTrackingNumber} telah diterbitkan otomatis.`
          : 'Pengajuan pengembalian ditolak',
        data: updatedReturn,
      })
    }

    // Action: CONFIRM_PACKAGE_RECEIVED (Barang Retur Fisik Tiba di Toko Cabang & Mulai QC)
    if (body.action === 'CONFIRM_PACKAGE_RECEIVED') {
      if (
        session.user.role !== 'AFTER_SALES' &&
        session.user.role !== 'SUPER_ADMIN' &&
        session.user.role !== 'ADMIN' &&
        !isSelfManagedStoreAdmin
      ) {
        return NextResponse.json(
          {
            error:
              'Konfirmasi penerimaan barang retur di cabang hanya dapat dilakukan oleh After Sales atau Superadmin',
          },
          { status: 403 }
        )
      }

      const receivedNotes = (
        body.qcNotes ||
        body.notes ||
        'Unit fisik barang retur telah tiba di cabang toko. Teknisi sedang melakukan pemeriksaan fisik dan pengujian fungsi (QC).'
      ).trim()

      const receivedAt = new Date()
      const formattedDate = receivedAt.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })

      const recipientRole =
        session.user.role === 'SUPER_ADMIN' || session.user.role === 'ADMIN'
          ? 'Superadmin'
          : session.user.role === 'STORE_ADMIN'
            ? 'Admin Toko'
            : 'After Sales'

      const arrivalLog = `[Paket Fisik Tiba di Cabang] Dikonfirmasi oleh ${recipientRole} pada ${formattedDate}. Catatan QC: ${receivedNotes}`
      const newStoreResponse = existing.storeResponse
        ? `${existing.storeResponse}\n\n${arrivalLog}`
        : arrivalLog

      // Cek apakah client runtime mendukung field packageReceivedAt di model in-memory
      const hasQcSupport =
        (prisma as any)._runtimeDataModel?.models?.ReturnRequest?.fields?.some(
          (f: any) => f.name === 'packageReceivedAt'
        ) ?? false

      let updatedReturn: any

      if (hasQcSupport) {
        try {
          updatedReturn = await prisma.returnRequest.update({
            where: { id },
            data: {
              packageReceivedAt: receivedAt,
              qcStatus: body.qcStatus || 'IN_QC',
              qcNotes: receivedNotes,
              storeResponse: newStoreResponse,
            },
            include: {
              order: {
                include: {
                  store: true,
                },
              },
              user: { select: { id: true, name: true, email: true } },
            },
          })
        } catch {
          updatedReturn = null
        }
      }

      if (!updatedReturn) {
        // Fallback update SQL langsung ke PostgreSQL agar tidak memicu PrismaClientValidationError
        await prisma.$executeRawUnsafe(
          `UPDATE "return_requests" 
           SET "packageReceivedAt" = $1, "qcStatus" = $2, "qcNotes" = $3, "storeResponse" = $4, "updatedAt" = $5 
           WHERE "id" = $6`,
          receivedAt,
          body.qcStatus || 'IN_QC',
          receivedNotes,
          newStoreResponse,
          new Date(),
          id
        )

        await prisma.returnRequest
          .update({
            where: { id },
            data: {
              storeResponse: newStoreResponse,
            },
          })
          .catch(() => {})

        updatedReturn = await prisma.returnRequest.findUnique({
          where: { id },
          include: {
            order: {
              include: {
                store: true,
              },
            },
            user: { select: { id: true, name: true, email: true } },
          },
        })

        if (updatedReturn) {
          updatedReturn.packageReceivedAt = receivedAt.toISOString()
          updatedReturn.qcStatus = body.qcStatus || 'IN_QC'
          updatedReturn.qcNotes = receivedNotes
          updatedReturn.storeResponse = newStoreResponse
        }
      }

      // Update aktivitas order agar naik ke urutan paling atas di tabel pesanan
      if (existing.orderId) {
        await prisma.order
          .update({
            where: { id: existing.orderId },
            data: { updatedAt: new Date() },
          })
          .catch(() => {})
      }

      // Kirim notifikasi ke pembeli
      await prisma.notification
        .create({
          data: {
            userId: existing.userId,
            type: 'ORDER_STATUS_CHANGED',
            title: 'Paket Retur Telah Tiba di Toko Cabang',
            message: `Paket unit retur untuk pesanan #${existing.order.orderNumber} telah diterima dengan baik di ${
              existing.order.store?.name || 'toko cabang'
            }. Teknisi saat ini sedang melakukan pemeriksaan fisik (QC).`,
            link: `/dashboard/customer/orders/${existing.orderId}`,
          },
        })
        .catch(() => {})

      // Notifikasi ke seluruh staf After Sales dan Superadmin lain
      const notifyUsers = await prisma.user.findMany({
        where: {
          role: { in: ['SUPER_ADMIN', 'AFTER_SALES'] },
          id: { not: session.user.id },
          isActive: true,
        },
        select: { id: true },
      })

      for (const u of notifyUsers) {
        await prisma.notification
          .create({
            data: {
              userId: u.id,
              type: 'ORDER_STATUS_CHANGED',
              title: 'Unit Retur Tiba di Cabang (Mulai QC)',
              message: `Paket retur pesanan #${existing.order.orderNumber} telah dikonfirmasi tiba di ${
                existing.order.store?.name || 'cabang'
              } oleh ${recipientRole}. Status: Sedang QC Fisik.`,
              link: '/dashboard/admin/returns',
            },
          })
          .catch(() => {})
      }

      return NextResponse.json({
        success: true,
        message:
          'Konfirmasi paket retur tiba di cabang berhasil dicatat. Status beralih ke QC Fisik.',
        data: updatedReturn,
      })
    }

    const {
      status,
      storeResponse,
      returnCourier,
      returnTrackingNumber,
      resolutionAction, // 'REPLACEMENT' | 'REFUND' | 'REPAIR_IN_PROGRESS' | 'REPAIR_COMPLETED'
      estimatedRepairDays,
      repairNotes,
      replacementCourier,
      replacementTrackingNumber,
    } = body

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updateData: any = {}
    let bookedShippingRecord: any = null

    // Customer can update return tracking number ONLY when return is APPROVED (or IN_REVIEW before arrival)
    if (session.user.role === 'CUSTOMER') {
      if (existing.userId !== session.user.id) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
      if (existing.status !== 'APPROVED' && existing.status !== 'IN_REVIEW') {
        return NextResponse.json(
          {
            error:
              'Nomor resi pengembalian hanya dapat diinput setelah pengajuan disetujui.',
          },
          { status: 400 }
        )
      }
      if (returnCourier !== undefined) updateData.returnCourier = returnCourier
      if (returnTrackingNumber !== undefined) {
        updateData.returnTrackingNumber = returnTrackingNumber
        updateData.status = 'IN_REVIEW' // Paket retur sedang dalam perjalanan & menunggu penerimaan fisik/QC

        // Kirim notifikasi ke Admin After Sales grup cabang terkait,
        // atau langsung ke Admin Toko cabang jika belum masuk grup / grup belum punya After Sales.
        const targetStoreId = existing.order?.storeId || existing.storeId
        const storeWithGroup = targetStoreId
          ? await prisma.store.findUnique({
              where: { id: targetStoreId },
              include: {
                group: {
                  include: {
                    afterSalesUser: { select: { id: true } },
                  },
                },
              },
            })
          : null

        const targetAfterSalesId = storeWithGroup?.group?.afterSalesUser?.id

        if (targetAfterSalesId) {
          await prisma.notification
            .create({
              data: {
                userId: targetAfterSalesId,
                type: 'ORDER_STATUS_CHANGED',
                title: 'Unit Retur Dikirim oleh Pembeli',
                message: `Pembeli pesanan #${existing.order.orderNumber} telah menginput nomor resi pengiriman balik: ${returnTrackingNumber} (${returnCourier || 'Ekspedisi'}). Paket fisik sedang menuju Service Center/Toko untuk QC.`,
                link: `/dashboard/after-sales/returns`,
              },
            })
            .catch(() => {})
        } else if (targetStoreId) {
          const storeAdmins = await prisma.user.findMany({
            where: {
              storeId: targetStoreId,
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
                  type: 'ORDER_STATUS_CHANGED',
                  title: 'Unit Retur Dikirim oleh Pembeli',
                  message: `Pembeli pesanan #${existing.order.orderNumber} telah menginput nomor resi pengiriman balik: ${returnTrackingNumber} (${returnCourier || 'Ekspedisi'}). Paket fisik sedang menuju toko Anda untuk QC.`,
                  link: `/dashboard/admin/returns`,
                },
              })
              .catch(() => {})
          }
        }
      }
    } else {
      if (
        (session.user.role === 'STORE_ADMIN' ||
          session.user.role === 'STORE_SALES') &&
        !isSelfManagedStoreAdmin
      ) {
        return NextResponse.json(
          {
            error:
              'Admin Toko Cabang tidak memiliki wewenang mengelola klaim garansi dan retur. Seluruh klaim dieksekusi oleh Admin After Sales.',
          },
          { status: 403 }
        )
      }

      // Validasi perlindungan ganda: Barang wajib dikonfirmasi telah tiba di cabang sebelum dieksekusi QC & kirim unit / refund
      if (resolutionAction === 'REPLACEMENT' || resolutionAction === 'REFUND') {
        const isPackageArrived = Boolean(
          existing.packageReceivedAt ||
          existing.storeResponse?.includes('[Paket Fisik Tiba di Cabang]')
        )

        if (existing.returnTrackingNumber && !isPackageArrived) {
          return NextResponse.json(
            {
              error:
                'Paket fisik barang retur dari pembeli belum dikonfirmasi tiba di toko cabang. Anda wajib mengonfirmasi penerimaan fisik dan melakukan QC terlebih dahulu.',
            },
            { status: 400 }
          )
        }
      }

      // After Sales, Superadmin, and Admin handle functional resolution actions
      if (resolutionAction === 'REPLACEMENT') {
        // 0. Validasi & Pengurangan Stok Unit Pengganti di Toko Cabang Pengirim (HANYA untuk barang & unit yang diajukan retur)
        const allOrderItems = existing.order?.items || []
        const matchedOrderItems = allOrderItems.filter((item: any) =>
          doesReturnMatchOrderItem(existing, item, allOrderItems.length)
        )
        const targetOrderItems =
          matchedOrderItems.length > 0 ? matchedOrderItems : allOrderItems
        const productItems = targetOrderItems.filter(
          (item) => item.productId && item.product
        )

        for (const item of productItems) {
          const requiredQty = Math.min(
            Math.max(
              1,
              extractReturnedQuantityFromDescription(
                existing.description,
                item.quantity || 1
              )
            ),
            item.quantity || 1
          )
          const prod = item.product!
          let hasStock = false
          let currentStock = 0
          let targetVariantName = item.variantName || 'Standar'

          if (
            item.variantId &&
            Array.isArray(prod.variants) &&
            prod.variants.length > 0
          ) {
            const matchedVariant = prod.variants.find(
              (v) => v.id === item.variantId
            )
            if (matchedVariant) {
              currentStock = matchedVariant.stock
              targetVariantName = matchedVariant.name || targetVariantName
              hasStock = matchedVariant.stock >= requiredQty
            } else {
              currentStock = prod.stock
              hasStock = prod.stock >= requiredQty
            }
          } else {
            currentStock = prod.stock
            hasStock = prod.stock >= requiredQty
          }

          if (!hasStock) {
            return NextResponse.json(
              {
                error: `Stok unit baru "${prod.name} (${targetVariantName})" di toko ${existing.order.store?.name || 'cabang'} tidak mencukupi (Sisa stok: ${currentStock} unit, dibutuhkan: ${requiredQty} unit). Harap lakukan restock unit toko terlebih dahulu atau alihkan ke opsi Retur & Refund.`,
              },
              { status: 400 }
            )
          }

          // Kurangi stok varian jika ada
          if (item.variantId) {
            await prisma.productVariant
              .update({
                where: { id: item.variantId },
                data: { stock: { decrement: requiredQty } },
              })
              .catch((err) => {
                console.warn('Non-fatal variant stock decrement error:', err)
              })
          }

          // Kurangi stok master produk
          await prisma.product.update({
            where: { id: prod.id },
            data: { stock: { decrement: requiredQty } },
          })

          // Catat mutasi inventori di AuditLog
          await prisma.auditLog
            .create({
              data: {
                userId: session.user.id,
                action: 'INVENTORY_DEDUCT_REPLACEMENT',
                entityType: 'ORDER',
                entityId: existing.orderId,
                details: {
                  orderNumber: existing.order.orderNumber,
                  returnId: existing.id,
                  storeId: existing.order.storeId,
                  storeName: existing.order.store?.name,
                  productId: prod.id,
                  productName: prod.name,
                  variantId: item.variantId,
                  variantName: targetVariantName,
                  quantityDeducted: requiredQty,
                  previousStock: currentStock,
                  remainingStock: currentStock - requiredQty,
                  reason:
                    'Pengeluaran unit baru pengganti retur garansi 30 hari',
                },
              },
            })
            .catch(() => {})
        }

        // Notifikasi ke staf/admin toko cabang tentang pemotongan stok untuk retur garansi
        if (existing.order?.storeId) {
          const storeStaff = await prisma.user.findMany({
            where: {
              storeId: existing.order.storeId,
              role: { in: ['STORE_ADMIN', 'STORE_SALES'] },
              isActive: true,
            },
            select: { id: true },
          })

          for (const staff of storeStaff) {
            await prisma.notification
              .create({
                data: {
                  userId: staff.id,
                  type: 'ORDER_STATUS_CHANGED',
                  title: 'Stok Berkurang: Unit Pengganti Retur Diproses',
                  message: `Admin After Sales telah memproses unit baru pengganti untuk pesanan #${existing.order.orderNumber}. 1 unit telah otomatis dipotong dari inventori toko cabang.`,
                  link: `/dashboard/admin/orders?search=${existing.order.orderNumber}`,
                },
              })
              .catch(() => {})
          }
        }

        // 1. Ganti Unit Baru: Mulai dari awal pengiriman lagi dan bisa dilacak via Biteship
        const selectedCourier = (
          replacementCourier ||
          returnCourier ||
          'JNE'
        ).toUpperCase()
        const isGojek = selectedCourier.includes('GOJEK')
        const courierCode: 'GOJEK' | 'JNE' = isGojek ? 'GOJEK' : 'JNE'
        const courierService = selectedCourier.includes('YES')
          ? 'YES'
          : isGojek
            ? 'INSTANT'
            : 'REG'

        let tracking = (
          replacementTrackingNumber ||
          returnTrackingNumber ||
          ''
        ).trim()

        // Jika tracking kosong atau auto, booking otomatis via Biteship API
        if (!tracking || tracking === 'AUTO' || tracking.startsWith('⚡')) {
          if (existing.order) {
            const originStore = {
              name: existing.order.store?.name || 'Toko Gadget Pusat',
              companyName:
                existing.order.store?.companyName ||
                existing.order.store?.name ||
                'PT Gadget Jaya Sentosa',
              address:
                existing.order.store?.address || 'ITC Roxy Mas Lt. 2 No. 15',
              city: existing.order.store?.city || 'Jakarta',
              phone: existing.order.store?.phone || '081234567890',
              latitude: existing.order.store?.latitude,
              longitude: existing.order.store?.longitude,
              postalCode: existing.order.store?.postalCode,
            }

            const defaultAddress = existing.order.user?.addresses?.[0]
            const destinationCustomer = {
              name: existing.order.user?.name || 'Customer',
              address:
                defaultAddress?.fullAddress ||
                existing.order.user?.address ||
                'Alamat Lengkap Customer Belum Terisi',
              city:
                defaultAddress?.city || existing.order.user?.city || 'Jakarta',
              province:
                defaultAddress?.province ||
                existing.order.user?.province ||
                'DKI Jakarta',
              postalCode:
                defaultAddress?.postalCode || existing.order.user?.postalCode,
              phone:
                defaultAddress?.phone ||
                existing.order.user?.phone ||
                '081298765432',
              latitude: defaultAddress?.latitude,
              longitude: defaultAddress?.longitude,
            }

            const items =
              existing.order.items && existing.order.items.length > 0
                ? existing.order.items.map((item) => ({
                    name:
                      item.product?.name ||
                      item.rentalItem?.name ||
                      item.service?.name ||
                      'Gadget Replacement Unit',
                    quantity: item.quantity,
                    weightGram: item.product?.weightGram || 500,
                    price: item.price,
                  }))
                : [
                    {
                      name: 'Unit Baru Pengganti (Garansi 30 Hari)',
                      quantity: 1,
                      weightGram: 500,
                      price: existing.order.total,
                    },
                  ]

            updateData.replacementShippingCost =
              await calculateBiteshipReturnShippingCost({
                origin: {
                  city: originStore.city,
                  province: existing.order.store?.province || originStore.city,
                  latitude: originStore.latitude,
                  longitude: originStore.longitude,
                  postalCode: originStore.postalCode,
                },
                destination: {
                  city: destinationCustomer.city,
                  province: destinationCustomer.province,
                  latitude: destinationCustomer.latitude,
                  longitude: destinationCustomer.longitude,
                  postalCode: destinationCustomer.postalCode,
                },
                items,
                courierCode,
                courierService,
              })

            try {
              bookedShippingRecord = await bookShippingPickup({
                orderId: existing.order.id,
                orderNumber: existing.order.orderNumber,
                courierCode,
                courierService,
                originStore,
                destinationCustomer,
                items,
              })
              tracking = bookedShippingRecord.trackingNumber
            } catch (bookingErr) {
              console.error('Biteship booking error:', bookingErr)
              const { generateWaybill } =
                await import('@/lib/shipping/biteship-client')
              tracking = generateWaybill(courierCode)
            }
          }
        }

        updateData.status = 'COMPLETED'
        updateData.type = 'REPLACEMENT'
        updateData.returnCourier = courierCode
        updateData.returnTrackingNumber = tracking
        updateData.storeResponse =
          storeResponse ||
          `[GANTI_UNIT_BARU] Unit baru pengganti telah diproses otomatis via Biteship (${courierCode} ${courierService}) dengan nomor resi ${tracking}. Garansi 30 hari aktif kembali untuk unit baru ini.`
        updateData.resolvedAt = new Date()

        // Update order status back to SHIPPED with new tracking number so customer tracks like a normal order
        if (existing.orderId) {
          await prisma.order.update({
            where: { id: existing.orderId },
            data: {
              status: 'SHIPPED',
              courierCode,
              courierService,
              trackingNumber: tracking,
              customerConfirmedAt: null,
              completedAt: null,
            },
          })
        }

        // Notify customer
        await prisma.notification.create({
          data: {
            userId: existing.userId,
            type: 'ORDER_SHIPPED',
            title: 'Unit Baru Pengganti Telah Dikirim',
            message: `Unit baru pengganti pesanan #${existing.order.orderNumber} telah dikirim via Biteship (${courierCode} ${courierService}) dengan resi ${tracking}. Lacak pengiriman Anda sekarang.`,
            link: `/dashboard/customer/orders/${existing.orderId}`,
          },
        })
      } else if (resolutionAction === 'REFUND') {
        // 2. Kembalikan Duit: Otomatis transfer dana bersih balik ke customer (setelah potong ongkir, pajak, operasional)
        const { calculateNetRefundAmount } =
          await import('@/lib/returns/refund-calculator')
        const refundCalc = calculateNetRefundAmount({
          total: existing.order.total,
          subtotal: existing.order.subtotal,
          shippingCost: existing.order.shippingCost,
          tax: existing.order.tax,
          insuranceFee: existing.order.insuranceFee,
        })
        const refundAmount =
          existing.refundAmount && existing.refundAmount < existing.order.total
            ? existing.refundAmount
            : refundCalc.netRefundAmount
        updateData.refundAmount = refundAmount

        // Security: Atomic lock on ReturnRequest before calling Midtrans/Iris (prevents concurrent double-refund)
        const refundLock = await prisma.returnRequest.updateMany({
          where: { id, status: { notIn: ['COMPLETED', 'REJECTED'] } },
          data: { status: 'COMPLETED', resolvedAt: new Date() },
        })
        if (refundLock.count === 0) {
          return NextResponse.json(
            { error: 'Pengembalian dana sudah diproses sebelumnya.' },
            { status: 409 }
          )
        }

        // Trigger Midtrans refund helper for escrow reversal
        try {
          const { refundMidtransTransaction } = await import('@/lib/midtrans')
          await refundMidtransTransaction(
            existing.order.orderNumber,
            existing.id,
            refundAmount,
            storeResponse || 'Garansi 30 Hari Pengembalian Dana'
          )
        } catch (midtransErr) {
          console.warn('[MIDTRANS_REFUND_FAIL]:', midtransErr)
        }

        // If customer provided bank info, trigger / simulate Midtrans Iris payout
        if (existing.bankAccountNumber && existing.bankName) {
          try {
            const { createIrisPayout } = await import('@/lib/midtrans-iris')
            await createIrisPayout({
              referenceNo: `REFUND-${existing.order.orderNumber}`,
              beneficiaryName:
                existing.bankAccountName || existing.order.orderNumber,
              beneficiaryAccount: existing.bankAccountNumber,
              beneficiaryBank: existing.bankName,
              amount: refundAmount,
              notes: `Refund Pesanan #${existing.order.orderNumber}`,
            })
          } catch (irisErr) {
            console.warn('[MIDTRANS_IRIS_REFUND_FAIL]:', irisErr)
          }
        }

        updateData.status = 'COMPLETED'
        updateData.type = 'REFUND'
        updateData.storeResponse =
          storeResponse ||
          `[REFUND_MIDTRANS] Pengembalian dana tertahan sebesar Rp ${Math.round(
            refundAmount
          ).toLocaleString(
            'id-ID'
          )} telah berhasil ditransfer balik via Midtrans ke rekening tujuan.`
        updateData.resolvedAt = new Date()

        const isPartialOrderRefund = Boolean(
          (existing.order.items && existing.order.items.length > 1) ||
          (existing.refundAmount &&
            existing.order.total &&
            existing.refundAmount < existing.order.total * 0.95)
        )

        // Update order status to RETURNED if full return, or keep current status if partial
        if (existing.orderId) {
          await prisma.order.update({
            where: { id: existing.orderId },
            data: {
              status: isPartialOrderRefund ? existing.order.status : 'RETURNED',
            },
          })

          // Update payment if exists
          if (existing.order.payment) {
            await prisma.payment.update({
              where: { id: existing.order.payment.id },
              data: {
                notes: `Refund Midtrans diproses pada ${new Date().toLocaleString('id-ID')}`,
              },
            })
          }
        }

        // Send refund proof email
        try {
          const { sendOrderRefundedEmail } = await import('@/lib/email')
          await sendOrderRefundedEmail({
            orderId: existing.orderId,
            refundAmount,
            reason: existing.reason,
            returnCourier: existing.returnCourier ?? undefined,
            returnTrackingNumber: existing.returnTrackingNumber ?? undefined,
            bankName: existing.bankName || 'Midtrans / Rekening Asal',
            bankAccountNumber: existing.bankAccountNumber || '-',
            bankAccountHolder:
              existing.bankAccountName || existing.order.orderNumber,
          })
        } catch (emailErr) {
          console.error('Failed to send refund email:', emailErr)
        }

        // Notify customer
        await prisma.notification.create({
          data: {
            userId: existing.userId,
            type: 'ORDER_STATUS_CHANGED',
            title: 'Pengembalian Dana Berhasil Diproses',
            message: `Dana tertahan pesanan #${existing.order.orderNumber} sebesar Rp ${Math.round(
              refundAmount
            ).toLocaleString(
              'id-ID'
            )} telah ditransfer kembali ke rekening Anda.`,
            link: `/dashboard/customer/orders/${existing.orderId}`,
          },
        })
      } else if (resolutionAction === 'REPAIR_IN_PROGRESS') {
        // 3a. Perbaiki Barang - Tahap 1: Tunggu barang diperbaiki sebelum dikirim
        const estDays = estimatedRepairDays || '1 - 2 Hari Kerja'
        const notes = repairNotes ? ` (${repairNotes})` : ''

        updateData.status = 'IN_REVIEW'
        updateData.storeResponse =
          storeResponse ||
          `[SEDANG_DIPERBAIKI] Unit sedang dalam proses perbaikan/servis oleh tim teknisi resmi. Estimasi pengerjaan: ${estDays}.${notes} Unit akan diuji fungsi 100% sebelum dikirimkan kembali.`

        // Notify customer
        await prisma.notification.create({
          data: {
            userId: existing.userId,
            type: 'ORDER_STATUS_CHANGED',
            title: 'Unit Masuk Tahap Perbaikan Teknisi',
            message: `Unit pesanan #${existing.order.orderNumber} sedang dalam tahap perbaikan oleh teknisi toko (Estimasi: ${estDays}).`,
            link: `/dashboard/customer/orders/${existing.orderId}`,
          },
        })
      } else if (resolutionAction === 'REPAIR_COMPLETED') {
        // 3b. Perbaiki Barang - Tahap 2: Selesai perbaikan & dikirim balik via Biteship
        const selectedCourier = (
          replacementCourier ||
          returnCourier ||
          'JNE'
        ).toUpperCase()
        const isGojek = selectedCourier.includes('GOJEK')
        const courierCode: 'GOJEK' | 'JNE' = isGojek ? 'GOJEK' : 'JNE'
        const courierService = selectedCourier.includes('YES')
          ? 'YES'
          : isGojek
            ? 'INSTANT'
            : 'REG'

        let tracking = (
          replacementTrackingNumber ||
          returnTrackingNumber ||
          ''
        ).trim()

        if (!tracking || tracking === 'AUTO' || tracking.startsWith('⚡')) {
          if (existing.order) {
            const originStore = {
              name: existing.order.store?.name || 'Toko Gadget Pusat',
              companyName:
                existing.order.store?.companyName ||
                existing.order.store?.name ||
                'PT Gadget Jaya Sentosa',
              address:
                existing.order.store?.address || 'ITC Roxy Mas Lt. 2 No. 15',
              city: existing.order.store?.city || 'Jakarta',
              phone: existing.order.store?.phone || '081234567890',
              latitude: existing.order.store?.latitude,
              longitude: existing.order.store?.longitude,
              postalCode: existing.order.store?.postalCode,
            }

            const defaultAddress = existing.order.user?.addresses?.[0]
            const destinationCustomer = {
              name: existing.order.user?.name || 'Customer',
              address:
                defaultAddress?.fullAddress ||
                existing.order.user?.address ||
                'Alamat Lengkap Customer Belum Terisi',
              city:
                defaultAddress?.city || existing.order.user?.city || 'Jakarta',
              province:
                defaultAddress?.province ||
                existing.order.user?.province ||
                'DKI Jakarta',
              postalCode:
                defaultAddress?.postalCode || existing.order.user?.postalCode,
              phone:
                defaultAddress?.phone ||
                existing.order.user?.phone ||
                '081298765432',
              latitude: defaultAddress?.latitude,
              longitude: defaultAddress?.longitude,
            }

            const items =
              existing.order.items && existing.order.items.length > 0
                ? existing.order.items.map((item) => ({
                    name:
                      item.product?.name ||
                      item.rentalItem?.name ||
                      item.service?.name ||
                      'Gadget Hasil Servis Bergaransi',
                    quantity: item.quantity,
                    weightGram: item.product?.weightGram || 500,
                    price: item.price,
                  }))
                : [
                    {
                      name: 'Unit Gadget Hasil Servis Bergaransi',
                      quantity: 1,
                      weightGram: 500,
                      price: existing.order.total,
                    },
                  ]

            updateData.replacementShippingCost =
              await calculateBiteshipReturnShippingCost({
                origin: {
                  city: originStore.city,
                  province: existing.order.store?.province || originStore.city,
                  latitude: originStore.latitude,
                  longitude: originStore.longitude,
                  postalCode: originStore.postalCode,
                },
                destination: {
                  city: destinationCustomer.city,
                  province: destinationCustomer.province,
                  latitude: destinationCustomer.latitude,
                  longitude: destinationCustomer.longitude,
                  postalCode: destinationCustomer.postalCode,
                },
                items,
                courierCode,
                courierService,
              })

            try {
              bookedShippingRecord = await bookShippingPickup({
                orderId: existing.order.id,
                orderNumber: existing.order.orderNumber,
                courierCode,
                courierService,
                originStore,
                destinationCustomer,
                items,
              })
              tracking = bookedShippingRecord.trackingNumber
            } catch (bookingErr) {
              console.error('Biteship booking error in repair:', bookingErr)
              const { generateWaybill } =
                await import('@/lib/shipping/biteship-client')
              tracking = generateWaybill(courierCode)
            }
          }
        }

        updateData.status = 'COMPLETED'
        updateData.returnCourier = courierCode
        updateData.returnTrackingNumber = tracking
        updateData.storeResponse =
          storeResponse ||
          `[PERBAIKAN_SELESAI] Perbaikan unit telah selesai 100% dan lulus uji QC teknisi. Unit telah dikirim kembali via Biteship (${courierCode} ${courierService}) dengan nomor resi ${tracking}.`
        updateData.resolvedAt = new Date()

        // Reship order with repaired unit tracking
        if (existing.orderId) {
          await prisma.order.update({
            where: { id: existing.orderId },
            data: {
              status: 'SHIPPED',
              courierCode,
              courierService,
              trackingNumber: tracking,
              customerConfirmedAt: null,
              completedAt: null,
            },
          })
        }

        // Notify customer
        await prisma.notification.create({
          data: {
            userId: existing.userId,
            type: 'ORDER_SHIPPED',
            title: 'Unit Selesai Diperbaiki & Sedang Dikirim',
            message: `Perbaikan unit pesanan #${existing.order.orderNumber} telah selesai! Unit dikirim kembali via Biteship (${courierCode} ${courierService}) dengan resi ${tracking}. Lacak pengiriman Anda sekarang.`,
            link: `/dashboard/customer/orders/${existing.orderId}`,
          },
        })
      } else {
        // Generic status update (APPROVE, REJECT, RESPONSE)
        if (status) updateData.status = status
        if (storeResponse !== undefined)
          updateData.storeResponse = storeResponse
        if (returnCourier !== undefined)
          updateData.returnCourier = returnCourier
        if (returnTrackingNumber !== undefined)
          updateData.returnTrackingNumber = returnTrackingNumber
        if (
          status === 'COMPLETED' ||
          status === 'APPROVED' ||
          status === 'REJECTED'
        ) {
          updateData.resolvedAt = new Date()
        }

        // If completed as refund by default (hanya ubah order ke RETURNED jika bukan partial multi-item refund)
        if (
          status === 'COMPLETED' &&
          existing.orderId &&
          existing.type === 'REFUND'
        ) {
          const isPartialOrderRefund = Boolean(
            (existing.order.items && existing.order.items.length > 1) ||
            (existing.refundAmount &&
              existing.order.subtotal &&
              existing.refundAmount < existing.order.subtotal)
          )
          if (!isPartialOrderRefund) {
            await prisma.order.update({
              where: { id: existing.orderId },
              data: { status: 'RETURNED' },
            })
          }

          try {
            const { sendOrderRefundedEmail } = await import('@/lib/email')
            await sendOrderRefundedEmail({
              orderId: existing.orderId,
              refundAmount: existing.refundAmount || undefined,
              reason: existing.reason,
              returnCourier: existing.returnCourier || returnCourier,
              returnTrackingNumber:
                existing.returnTrackingNumber || returnTrackingNumber,
              bankName: existing.bankName || undefined,
              bankAccountNumber: existing.bankAccountNumber || undefined,
              bankAccountHolder: existing.bankAccountName || undefined,
            })
          } catch (emailErr) {
            console.error('Failed to send refund email:', emailErr)
          }
        }
      }
    }

    const updated = await prisma.returnRequest.update({
      where: { id },
      data: updateData,
    })

    if (updateData.status === 'REJECTED' && existing.orderId) {
      await releaseOrderFromEscrowIfRejectedFinal(existing.orderId)
    }

    return NextResponse.json({
      success: true,
      message: 'Pengajuan pengembalian berhasil diperbarui',
      data: updated,
      booking: bookedShippingRecord,
    })
  } catch (error) {
    console.error('Error updating return request:', error)
    return NextResponse.json(
      { error: 'Gagal memperbarui pengajuan pengembalian' },
      { status: 500 }
    )
  }
}

export const PATCH = PUT

// DELETE - Customer cancels their own active return request before package arrives at store
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id } = await params
    const existing = await prisma.returnRequest.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        orderId: true,
        type: true,
        status: true,
        packageReceivedAt: true,
        storeResponse: true,
      },
    })

    if (!existing || existing.userId !== session.user.id) {
      return NextResponse.json(
        { error: 'Pengajuan pengembalian tidak ditemukan' },
        { status: 404 }
      )
    }

    if (existing.status !== 'PENDING') {
      return NextResponse.json(
        {
          error:
            'Pengajuan retur yang sudah disetujui atau diproses tidak dapat dibatalkan.',
        },
        { status: 409 }
      )
    }

    const isPackageArrived = Boolean(
      existing.packageReceivedAt ||
      existing.storeResponse?.includes('[Paket Fisik Tiba di Cabang]')
    )
    if (isPackageArrived) {
      return NextResponse.json(
        {
          error:
            'Paket retur sudah tiba di toko cabang untuk pemeriksaan (QC) dan tidak dapat dibatalkan.',
        },
        { status: 409 }
      )
    }

    await prisma.returnRequest.delete({
      where: { id: existing.id },
    })

    if (existing.orderId) {
      await prisma.order
        .update({
          where: { id: existing.orderId },
          data: { updatedAt: new Date() },
        })
        .catch(() => {})
    }

    const isRefundReq = existing.type === 'REFUND'
    return NextResponse.json({
      success: true,
      message: isRefundReq
        ? 'Pengajuan refund berhasil dibatalkan.'
        : 'Pengajuan retur berhasil dibatalkan.',
    })
  } catch (error) {
    console.error('Error cancelling return request:', error)
    return NextResponse.json(
      { error: 'Gagal membatalkan pengajuan retur' },
      { status: 500 }
    )
  }
}
