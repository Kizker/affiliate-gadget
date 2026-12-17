import prisma from '@/lib/db'

/**
 * Satu-satunya sumber angka "Terjual" produk.
 * Hanya pesanan yang sudah COMPLETED yang dihitung. Status lain (belum bayar,
 * diproses, dikirim, dibatalkan, diretur) tidak dihitung sebagai terjual.
 */
export async function getCompletedSalesByProductIds(
  productIds: string[]
): Promise<Map<string, number>> {
  const salesMap = new Map<string, number>()
  if (productIds.length === 0) return salesMap

  const salesGroup = await prisma.orderItem.groupBy({
    by: ['productId'],
    where: {
      productId: { in: productIds },
      order: { status: 'COMPLETED' },
    },
    _sum: { quantity: true },
  })

  salesGroup.forEach((s) => {
    if (s.productId) {
      salesMap.set(s.productId, s._sum.quantity || 0)
    }
  })

  return salesMap
}
