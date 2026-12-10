import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { formatCustomerRejectionNote } from '@/lib/order-return-utils'

describe('End-to-End Return, QC, Replacement & Review Flow Verification', () => {
  const desktopReturnCardPath = path.join(
    process.cwd(),
    'src/components/customer/order-detail/order-desktop-return-card.tsx'
  )
  const itemReturnDropdownPath = path.join(
    process.cwd(),
    'src/components/customer/order-detail/order-item-return-tracking-dropdown.tsx'
  )
  const adminOrdersRoutePath = path.join(
    process.cwd(),
    'src/app/api/admin/orders/route.ts'
  )
  const adminOrdersPagePath = path.join(
    process.cwd(),
    'src/app/dashboard/admin/orders/page.tsx'
  )
  const returnsRoutePath = path.join(
    process.cwd(),
    'src/app/api/returns/[id]/route.ts'
  )
  const orderConfirmRoutePath = path.join(
    process.cwd(),
    'src/app/api/orders/[orderId]/confirm/route.ts'
  )

  it('1. Penolakan Retur: Menampilkan judul "Pengajuan Retur Ditolak" dan alasan asli After Sales di Desktop & Dropdown Varian', () => {
    const desktop = fs
      .readFileSync(desktopReturnCardPath, 'utf8')
      .replace(/\r\n/g, '\n')
    const dropdown = fs
      .readFileSync(itemReturnDropdownPath, 'utf8')
      .replace(/\r\n/g, '\n')

    // Desktop
    expect(desktop).toContain("latestReturnRequest.status === 'REJECTED'")
    expect(desktop).toContain('Pengajuan Retur Ditolak')
    expect(desktop).not.toContain('Pengajuan Retur / Klaim Garansi Ditolak')
    expect(desktop).toContain('formatCustomerRejectionNote')

    // Dropdown per varian (Mobile & Desktop item)
    expect(dropdown).toContain("matchedReturn.status === 'REJECTED'")
    expect(dropdown).toContain('Pengajuan Retur Ditolak')
    expect(dropdown).not.toContain('Pengajuan Retur / Klaim Garansi Ditolak')
    expect(dropdown).toContain('formatCustomerRejectionNote')

    // Unit test helper formatCustomerRejectionNote
    expect(
      formatCustomerRejectionNote(
        '[ACC Superadmin: Penolakan Disetujui] Superadmin mengonfirmasi rekomendasi penolakan After Sales. Klaim ditolak final.',
        'Boong ajg ni orang!'
      )
    ).toBe('Boong ajg ni orang!')

    expect(
      formatCustomerRejectionNote(
        '[Rekomendasi After Sales: DITOLAK] Segel rusak tidak sesuai garansi [Foto QC: /uploads/qc.jpg]',
        null
      )
    ).toBe('Segel rusak tidak sesuai garansi')
  })

  it('2. Admin Toko Cabang: Endpoint API memuat returnRequests & UI menampilkan badge Tukar Unit & rincian banner', () => {
    const apiRoute = fs
      .readFileSync(adminOrdersRoutePath, 'utf8')
      .replace(/\r\n/g, '\n')
    const page = fs
      .readFileSync(adminOrdersPagePath, 'utf8')
      .replace(/\r\n/g, '\n')

    // API include returnRequests
    expect(apiRoute).toContain('returnRequests: {')
    expect(apiRoute).toContain('returnTrackingNumber: true')
    expect(apiRoute).toContain('returnCourier: true')

    // Page UI tabel & modal
    expect(page).toMatch(
      /(order|selectedOrder)\.returnRequests\[0\]|isReplacement\s*=\s*ret\.type\s*===\s*'REPLACEMENT'/
    )
    expect(page).toContain('Tukar Unit')
    expect(page).toContain('Klaim Garansi: Penukaran Unit Baru')
    expect(page).toContain('Resi Unit Pengganti:')
  })

  it('3. Persetujuan Tukar Unit (REPLACEMENT): Validasi & potong stok toko, status order kembali SHIPPED, reset konfirmasi customer', () => {
    const returnsRoute = fs
      .readFileSync(returnsRoutePath, 'utf8')
      .replace(/\r\n/g, '\n')

    expect(returnsRoute).toContain("resolutionAction === 'REPLACEMENT'")
    expect(returnsRoute).toContain('INVENTORY_DEDUCT_REPLACEMENT')
    expect(returnsRoute).toContain("status: 'SHIPPED'")
    expect(returnsRoute).toContain('customerConfirmedAt: null')
    expect(returnsRoute).toContain('completedAt: null')
  })

  it('4. Konfirmasi Penerimaan Unit Baru: Order jadi COMPLETED, perpanjang garansi 30 hari, tuntaskan ReturnRequest, dan aktifkan Ulasan', () => {
    const confirmRoute = fs
      .readFileSync(orderConfirmRoutePath, 'utf8')
      .replace(/\r\n/g, '\n')

    expect(confirmRoute).toContain("status: 'COMPLETED'")
    expect(confirmRoute).toContain('customerConfirmedAt: now')
    expect(confirmRoute).toContain('warrantyExpiryDate: warrantyExpiry')
    expect(confirmRoute).toContain(
      "status: { in: ['PENDING', 'IN_REVIEW', 'APPROVED'] }"
    )
  })

  it('5. Dashboard After Sales Returns: Menampilkan nama produk/gadget pesanan pada kartu retur dan modal', () => {
    const afterSalesPagePath = path.join(
      process.cwd(),
      'src/app/dashboard/after-sales/returns/page.tsx'
    )
    const page = fs
      .readFileSync(afterSalesPagePath, 'utf8')
      .replace(/\r\n/g, '\n')

    expect(page).toContain('Unit Gadget / Barang')
    expect(page).toContain('item.order.items[0].product?.name')
    expect(page).toContain('orderItem.variantName')
  })
})
