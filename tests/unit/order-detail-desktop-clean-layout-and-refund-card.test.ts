import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('Order Detail Desktop Layout & Return Card Simplification', () => {
  const desktopItemsCardPath = path.resolve(
    __dirname,
    '../../src/components/customer/order-detail/order-desktop-items-card.tsx'
  )
  const mobileViewPath = path.resolve(
    __dirname,
    '../../src/components/customer/order-detail/order-mobile-view.tsx'
  )
  const returnDropdownPath = path.resolve(
    __dirname,
    '../../src/components/customer/order-detail/order-item-return-tracking-dropdown.tsx'
  )

  it('1. Desktop Items Card: Dropdown tracking ditempatkan di bawah baris produk, bukan sejajar kolom flex horizontal', () => {
    const content = fs.readFileSync(desktopItemsCardPath, 'utf8')
    // Pembungkus item per baris mandiri
    expect(content).toContain(
      'key={displayItem.id}\n              className="py-4 first:pt-0 last:pb-0 sm:py-5"'
    )
    // Di dalamnya ada flex items-start untuk thumbnail dan info produk
    expect(content).toContain('className="flex items-start gap-4"')
    // Dropdown berada di bawah baris flex (full-width)
    expect(content).toContain('displayItem.matchedReturn')
    expect(content).toContain('<OrderItemReturnTrackingDropdown')
    expect(content).toContain('openTrackingItemId === displayItem.id')
  })

  it('2. Desktop & Mobile: Keterangan (Refund: ...) di samping badge status dihapus, status di kiri dan di samping kanannya chat', () => {
    const desktopContent = fs.readFileSync(desktopItemsCardPath, 'utf8')
    const mobileContent = fs.readFileSync(mobileViewPath, 'utf8')

    // Desktop: Tidak menampilkan teks (Refund: ...) / (Tukar Unit: ...) di samping badge
    expect(desktopContent).not.toMatch(
      /itemSpecificReturn\.type === 'REPLACEMENT'\s*\?\s*'Tukar Unit:\s*'\s*:\s*'Refund:\s*'/
    )

    // Mobile: Tidak menampilkan teks (Refund: ...) / (Tukar: ...) di samping badge
    expect(mobileContent).not.toMatch(
      /itemSpecificReturn\.type === 'REPLACEMENT'\s*\?\s*'Tukar:\s*'\s*:\s*'Refund:\s*'/
    )

    // Mobile: Flex container aksi menata status di kiri dan chat langsung di sampingnya
    expect(mobileContent).toContain(
      'className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100/80 pt-2 dark:border-slate-800/80"'
    )
  })

  it('3. Return Tracking Dropdown: Menghapus badge status ganda di header, deskripsi kendala panjang, dan storeResponse di box hijau', () => {
    const dropdownContent = fs.readFileSync(returnDropdownPath, 'utf8')

    // 1. Badge status kedua di header dropdown telah dihapus
    expect(dropdownContent).not.toContain('Refund Berhasil')

    // 2. Deskripsi kendala panjang di bawah Kendala telah dihapus
    expect(dropdownContent).not.toContain(
      '&ldquo;{matchedReturn.description}&rdquo;'
    )

    // 3. storeResponse di box hijau Pengembalian Dana Selesai telah dihapus
    expect(dropdownContent).not.toContain(
      '{matchedReturn.storeResponse.replace(/\\['
    )
  })

  it('4. Tombol dropdown "Lacak Status & Kurir" menyatu satu baris dengan Status Retur dan Chat Toko tanpa box deskripsi berlebih', () => {
    const desktopContent = fs.readFileSync(desktopItemsCardPath, 'utf8')
    const mobileContent = fs.readFileSync(mobileViewPath, 'utf8')

    // Desktop: Tombol dropdown berada di flex row yang sama dengan chat toko dan status retur
    expect(desktopContent).toContain('Lacak Status & Kurir')
    expect(desktopContent).toContain('openTrackingItemId === displayItem.id')
    expect(desktopContent).toContain('hideTrigger')

    // Mobile: Tombol dropdown berada di flex row yang sama dengan chat dan status
    expect(mobileContent).toContain('Lacak Status & Kurir')
    expect(mobileContent).toContain('openTrackingItemId === displayItem.id')
    expect(mobileContent).toContain('hideTrigger')
  })
})
