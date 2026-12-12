import type { Prisma } from '@prisma/client'

type PrismaTx = Prisma.TransactionClient

/**
 * Menyerahkan estafet seluruh proses purna jual (chat retur/selesai + notifikasi retur berjalan)
 * ke akun Admin After Sales saat satu atau lebih toko masuk ke grup yang memiliki After Sales,
 * atau saat grup yang sudah berisi toko baru ditugaskan Admin After Sales.
 */
export async function handoverStoresToAfterSales(
  tx: PrismaTx,
  storeIds: string[],
  afterSalesUserId: string
): Promise<{ transferredChatRooms: number; activeReturnsCount: number }> {
  const uniqueStoreIds = Array.from(
    new Set(storeIds.map((id) => String(id || '').trim()).filter(Boolean))
  )
  if (uniqueStoreIds.length === 0 || !afterSalesUserId) {
    return { transferredChatRooms: 0, activeReturnsCount: 0 }
  }

  const now = new Date()

  // 1. Transfer seluruh room chat purna jual / retur / pesanan selesai milik toko-toko tersebut ke Admin After Sales
  const storeScope = {
    OR: [
      { storeId: { in: uniqueStoreIds } },
      { order: { storeId: { in: uniqueStoreIds } } },
      {
        order: {
          items: {
            some: {
              product: { storeId: { in: uniqueStoreIds } },
            },
          },
        },
      },
    ],
  }

  const roomUpdate = await tx.adminChatRoom.updateMany({
    where: {
      AND: [
        storeScope,
        {
          OR: [
            { order: { status: { in: ['COMPLETED', 'RETURNED'] } } },
            { order: { returnRequests: { some: {} } } },
            { order: { complaints: { some: {} } } },
            {
              messages: {
                some: {
                  OR: [
                    { messageType: 'return_reference' },
                    { content: { contains: 'return_reference' } },
                  ],
                },
              },
            },
            { claimedBy: { role: 'AFTER_SALES' } },
          ],
        },
      ],
    },
    data: {
      claimedById: afterSalesUserId,
      claimedAt: now,
    },
  })

  // 2. Hitung proses retur yang masih berjalan (PENDING, APPROVED, IN_REVIEW) agar After Sales langsung melanjutkannya
  const activeReturnsCount = await tx.returnRequest.count({
    where: {
      status: { in: ['PENDING', 'APPROVED', 'IN_REVIEW'] },
      OR: [
        { storeId: { in: uniqueStoreIds } },
        { order: { storeId: { in: uniqueStoreIds } } },
        {
          order: {
            items: {
              some: {
                product: { storeId: { in: uniqueStoreIds } },
              },
            },
          },
        },
      ],
    },
  })

  if (activeReturnsCount > 0) {
    await tx.notification
      .create({
        data: {
          userId: afterSalesUserId,
          type: 'ORDER_STATUS_CHANGED',
          title: `Estafet Purna Jual: ${activeReturnsCount} Retur Aktif`,
          message: `Toko binaan baru bergabung dengan proses retur yang sedang berjalan (${activeReturnsCount} pengajuan aktif). Seluruh tahapan yang sudah diproses toko kini dialihkan untuk Anda lanjutkan.`,
          link: '/dashboard/after-sales/returns',
        },
      })
      .catch(() => {})
  }

  return {
    transferredChatRooms: roomUpdate.count,
    activeReturnsCount,
  }
}

/**
 * Mengembalikan wewenang purna jual mandiri ke Admin Toko saat toko dilepas dari grup
 * atau saat Admin After Sales grup dicopot (afterSalesUserId = null).
 */
export async function releaseStoresFromAfterSales(
  tx: PrismaTx,
  storeIds: string[]
): Promise<{ releasedChatRooms: number }> {
  const uniqueStoreIds = Array.from(
    new Set(storeIds.map((id) => String(id || '').trim()).filter(Boolean))
  )
  if (uniqueStoreIds.length === 0) {
    return { releasedChatRooms: 0 }
  }

  const released = await tx.adminChatRoom.updateMany({
    where: {
      claimedBy: { role: 'AFTER_SALES' },
      OR: [
        { storeId: { in: uniqueStoreIds } },
        { order: { storeId: { in: uniqueStoreIds } } },
        {
          order: {
            items: {
              some: {
                product: { storeId: { in: uniqueStoreIds } },
              },
            },
          },
        },
      ],
    },
    data: {
      claimedById: null,
      claimedAt: null,
    },
  })

  return { releasedChatRooms: released.count }
}
