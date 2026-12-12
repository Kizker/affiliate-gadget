import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { statusConfig } from '@/components/customer/order-detail/order-detail-types'

describe('Default 0.0 Rating (No Reviews) & Self-Managed After Sales Handover', () => {
  it('1. Prisma schema dan endpoint pembuatan Store/Product/Mitra menetapkan default rating 0 (bukan 5.0)', () => {
    const schema = fs.readFileSync(
      path.resolve('prisma/schema.prisma'),
      'utf-8'
    )
    expect(schema).not.toMatch(/rating\s+Float\s+@default\(5(\.0)?\)/)

    const creationFiles = [
      'src/app/api/auth/register/route.ts',
      'src/app/api/admin/users/route.ts',
      'src/app/api/admin/users/[id]/route.ts',
      'src/app/api/products/route.ts',
      'src/app/api/admin/profile/route.ts',
      'src/app/api/admin/mitras/route.ts',
      'src/app/api/admin/mitras/[id]/route.ts',
      'src/app/api/admin/mitras/approve/route.ts',
      'src/app/api/admin/mitras/services/route.ts',
      'src/app/api/admin/onboarding/route.ts',
    ]

    for (const file of creationFiles) {
      const content = fs.readFileSync(path.resolve(file), 'utf-8')
      expect(content).not.toMatch(/rating:\s*5(\.0)?\b/)
    }
  })

  it('2. Laporan Keuangan & API terkait menormalisasi rating menjadi 0.0 jika belum ada ulasan', () => {
    const reportsView = fs.readFileSync(
      path.resolve('src/components/admin/finance/views/reports-view.tsx'),
      'utf-8'
    )
    expect(reportsView).not.toContain('rawStore.rating || 5.0')

    const reportsApi = fs.readFileSync(
      path.resolve('src/app/api/admin/reports/route.ts'),
      'utf-8'
    )
    expect(reportsApi).toContain('normalizedTopStores')
    expect(reportsApi).toContain('hasReviews ? Number(s.rating || 0) : 0')

    const etalaseUtils = fs.readFileSync(
      path.resolve('src/lib/etalase-utils.ts'),
      'utf-8'
    )
    expect(etalaseUtils).not.toContain(': 5.0')

    const reviewEndpoints = [
      'src/app/api/gadgets/[id]/reviews/route.ts',
      'src/app/api/orders/[orderId]/review/route.ts',
    ]
    for (const ep of reviewEndpoints) {
      const content = fs.readFileSync(path.resolve(ep), 'utf-8')
      expect(content).not.toContain(': 5.0')
    }
  })

  it('3. Admin Toko tanpa grup / tanpa After Sales menangani retur sendiri (bukan Mode Pantau)', () => {
    const afterSalesReturnsPage = fs.readFileSync(
      path.resolve('src/app/dashboard/after-sales/returns/page.tsx'),
      'utf-8'
    )
    expect(afterSalesReturnsPage).toContain('storeAfterSalesInfo')
    expect(afterSalesReturnsPage).toContain(
      'isStoreAdminRole && Boolean(item.hasAssignedAfterSales)'
    )
    expect(afterSalesReturnsPage).toContain('Purna Jual Mandiri (Toko)')
    expect(afterSalesReturnsPage).toContain('Manajemen Retur & Garansi Toko')

    const ordersPage = fs.readFileSync(
      path.resolve('src/app/dashboard/admin/orders/page.tsx'),
      'utf-8'
    )
    expect(ordersPage).toContain('selectedOrder.store?.group?.afterSalesUserId')
    expect(ordersPage).toContain('Dalam Proses Retur / Purna Jual (Toko)')

    const orderDetailModal = fs.readFileSync(
      path.resolve('src/components/admin/orders/admin-order-detail-modal.tsx'),
      'utf-8'
    )
    expect(orderDetailModal).toContain('order.store?.group?.afterSalesUserId')
    expect(orderDetailModal).toContain('Dalam Proses Retur / Purna Jual (Toko)')
  })

  it('4. Penggabungan toko ke grup ber-After Sales otomatis mengestafetkan chat & retur berjalan ke After Sales', () => {
    const handoverHelper = fs.readFileSync(
      path.resolve('src/lib/after-sales-handover.ts'),
      'utf-8'
    )
    expect(handoverHelper).toContain(
      'export async function handoverStoresToAfterSales'
    )
    expect(handoverHelper).toContain(
      'export async function releaseStoresFromAfterSales'
    )
    expect(handoverHelper).toContain('adminChatRoom.updateMany')
    expect(handoverHelper).toContain('Estafet Purna Jual')

    const groupsPost = fs.readFileSync(
      path.resolve('src/app/api/admin/groups/route.ts'),
      'utf-8'
    )
    expect(groupsPost).toContain('handoverStoresToAfterSales')

    const groupsIdRoute = fs.readFileSync(
      path.resolve('src/app/api/admin/groups/[id]/route.ts'),
      'utf-8'
    )
    expect(groupsIdRoute).toContain('handoverStoresToAfterSales')
    expect(groupsIdRoute).toContain('releaseStoresFromAfterSales')

    const mitrasIdRoute = fs.readFileSync(
      path.resolve('src/app/api/admin/mitras/[id]/route.ts'),
      'utf-8'
    )
    expect(mitrasIdRoute).toContain('handoverStoresToAfterSales')
    expect(mitrasIdRoute).toContain('releaseStoresFromAfterSales')

    const returnsPost = fs.readFileSync(
      path.resolve('src/app/api/returns/route.ts'),
      'utf-8'
    )
    expect(returnsPost).toContain('storeAfterSalesInfo')
    expect(returnsPost).toContain("role: 'STORE_ADMIN'")

    const returnsPut = fs.readFileSync(
      path.resolve('src/app/api/returns/[id]/route.ts'),
      'utf-8'
    )
    expect(returnsPut).toContain("role: 'STORE_ADMIN'")
  })

  it('5. Rincian retur customer mengganti teks antrean 1x24 jam dengan Bukti Unboxing / Kerusakan + tombol Video yang bisa di-play', () => {
    const dropdownContent = fs.readFileSync(
      path.resolve(
        'src/components/customer/order-detail/order-item-return-tracking-dropdown.tsx'
      ),
      'utf-8'
    )
    expect(dropdownContent).not.toContain('antrean verifikasi toko cabang')
    expect(dropdownContent).toContain('Bukti Unboxing / Kerusakan:')
    expect(dropdownContent).toContain('evidenceVideos')
    expect(dropdownContent).toContain('videoUrls={evidenceVideos}')

    const desktopCardContent = fs.readFileSync(
      path.resolve(
        'src/components/customer/order-detail/order-desktop-return-card.tsx'
      ),
      'utf-8'
    )
    expect(desktopCardContent).not.toContain('antrean verifikasi toko cabang')
    expect(desktopCardContent).toContain('Bukti Unboxing / Kerusakan:')
    expect(desktopCardContent).toContain('evidenceVideos')
    expect(desktopCardContent).toContain('videoUrls={evidenceVideos}')
  })

  it('6. statusConfig memiliki key SHIPPED & COMPLAINED dengan badgeBg agar rincian order replacementInTransit tidak crash', () => {
    expect(statusConfig.SHIPPED).toBeDefined()
    expect(statusConfig.SHIPPED.badgeBg).toBeTruthy()
    expect(statusConfig.SHIPPED.label).toBe('Sedang Dikirim')
    expect(statusConfig.COMPLAINED).toBeDefined()
    expect(statusConfig.COMPLAINED.badgeBg).toBeTruthy()
  })

  it('7. Halaman retur Admin Toko & After Sales menyediakan tombol Cetak AWB di kanan Alasan & Bukti Cacat Produk saat replacement disetujui Superadmin', () => {
    const returnsPage = fs.readFileSync(
      path.resolve('src/app/dashboard/after-sales/returns/page.tsx'),
      'utf-8'
    )
    expect(returnsPage).toContain('Alasan &amp; Bukti Cacat Produk')
    expect(returnsPage).toContain('Cetak AWB')
    expect(returnsPage).toContain('handleViewReplacementThermalLabel')
    expect(returnsPage).toContain(
      "item.status === 'COMPLETED' &&\n                          item.type === 'REPLACEMENT'"
    )

    const awbLookup = fs.readFileSync(
      path.resolve('src/app/api/shipping/tracking/awb-lookup/route.ts'),
      'utf-8'
    )
    expect(awbLookup).toContain('isReplacementOutbound')
  })

  it('8. Pesanan multi-item mempertahankan semua item di detail order dan menyediakan dropdown pelacakan retur per item di daftar Pesanan Saya', () => {
    const orderDetailClient = fs.readFileSync(
      path.resolve(
        'src/app/dashboard/customer/orders/[orderId]/order-detail-client.tsx'
      ),
      'utf-8'
    )
    expect(orderDetailClient).toContain(
      'const effectiveOrderForDisplay = order'
    )
    expect(orderDetailClient).not.toContain('returnRequests: []')

    const desktopItemsCard = fs.readFileSync(
      path.resolve(
        'src/components/customer/order-detail/order-desktop-items-card.tsx'
      ),
      'utf-8'
    )
    expect(desktopItemsCard).toContain('{displayItem.matchedReturn && (')

    const ordersClient = fs.readFileSync(
      path.resolve('src/app/dashboard/customer/orders/orders-client.tsx'),
      'utf-8'
    )
    expect(ordersClient).toContain('OrderItemReturnTrackingDropdown')
    expect(ordersClient).toContain('openTrackingItemKey')
    expect(ordersClient).toContain('firstTrackingKey')
    expect(ordersClient).toContain('extraTrackingKey')
  })
})
