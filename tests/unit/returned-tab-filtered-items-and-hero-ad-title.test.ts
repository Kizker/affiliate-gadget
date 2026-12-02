import { describe, it, expect } from 'vitest'
import {
  splitOrderItemsForDisplay,
  findReturnForOrderItem,
} from '@/lib/order-return-utils'

describe('Returned Tab Filtered Items & Hero Ad Title Test Suite', () => {
  const multiItemOrder = {
    id: 'ord-cart-multi-123',
    orderNumber: 'SPR-20261128-9D284F2C',
    status: 'COMPLETED',
    total: 79995997,
    returnRequests: [
      {
        id: 'ret-iphone-256',
        status: 'COMPLETED',
        type: 'REFUND',
        reason: 'DOA',
        reasonLabel: 'Mati Total (DOA)',
        description:
          '[Unit yang Diretur: iPhone 15 Pro - 2 unit @ Rp 19.999.999 | ItemID:item-ip15-256 | Qty:2] Mati total setelah unboxing',
      },
    ],
    items: [
      {
        id: 'item-s26-ultra',
        productId: 'prod-s26',
        quantity: 1,
        price: 21000000,
        subtotal: 21000000,
        product: { id: 'prod-s26', name: 'Samsung Galaxy S26 Ultra' },
        variantName: '256GB',
      },
      {
        id: 'item-ip15-128',
        productId: 'prod-ip15',
        quantity: 1,
        price: 18999999,
        subtotal: 18999999,
        product: { id: 'prod-ip15', name: 'iPhone 15 Pro' },
        variantName: '128GB - Titanium',
      },
      {
        id: 'item-ip15-256',
        productId: 'prod-ip15',
        quantity: 2,
        price: 19999999,
        subtotal: 39999998,
        product: { id: 'prod-ip15', name: 'iPhone 15 Pro' },
        variantName: '256GB - White Titanium',
      },
    ],
  }

  it('1. Di tab RETURNED: hanya varian yang dikembalikan yang diekstrak untuk tampil', () => {
    const isReturnedTab = true

    const splitted = splitOrderItemsForDisplay(
      multiItemOrder.items,
      multiItemOrder.returnRequests
    )
    const returnedSplitted = splitted.filter((d) => d.isReturnedUnit)

    const displayItems =
      isReturnedTab && returnedSplitted.length > 0
        ? returnedSplitted.map((d) => ({
            ...d.item,
            quantity: d.displayQuantity,
            price: d.item.price,
            subtotal: d.displaySubtotal,
          }))
        : multiItemOrder.items

    // Pastikan HANYA 1 varian (iPhone 256GB) yang tampil di tab RETURNED
    expect(displayItems).toHaveLength(1)
    expect(displayItems[0].id).toBe('item-ip15-256')
    expect(displayItems[0].variantName).toBe('256GB - White Titanium')
    expect(displayItems[0].quantity).toBe(2)
    expect(displayItems[0].subtotal).toBe(39999998)

    // Pastikan Samsung dan iPhone 128GB tidak ikut tampil
    const names = displayItems.map((d) => d.product?.name)
    expect(names).not.toContain('Samsung Galaxy S26 Ultra')

    // Hitung total pengembalian murni untuk barang yang dikembalikan
    const totalPengembalian = displayItems.reduce(
      (sum, it) => sum + (it.price || 0) * (it.quantity || 1),
      0
    )
    expect(totalPengembalian).toBe(39999998)
  })

  it('2. Di tab ALL (Semua Pesanan): seluruh varian sisa tetap tampil lengkap', () => {
    const isReturnedTab = false

    const splitted = splitOrderItemsForDisplay(
      multiItemOrder.items,
      multiItemOrder.returnRequests
    )
    const returnedSplitted = splitted.filter((d) => d.isReturnedUnit)

    const displayItems =
      isReturnedTab && returnedSplitted.length > 0
        ? returnedSplitted.map((d) => ({
            ...d.item,
            quantity: d.displayQuantity,
            price: d.item.price,
            subtotal: d.displaySubtotal,
          }))
        : multiItemOrder.items

    // Di tab ALL, semua 3 item tetap utuh
    expect(displayItems).toHaveLength(3)
    expect(displayItems[0].id).toBe('item-s26-ultra')
    expect(displayItems[1].id).toBe('item-ip15-128')
    expect(displayItems[2].id).toBe('item-ip15-256')

    // Total pembayaran tetap total penuh seluruh pesanan
    expect(multiItemOrder.total).toBe(79995997)
  })

  it('3. Verifikasi findReturnForOrderItem mengenali tiket pengembalian varian spesifik', () => {
    const s26Return = findReturnForOrderItem(
      multiItemOrder.returnRequests,
      multiItemOrder.items[0],
      multiItemOrder.items.length
    )
    expect(s26Return).toBeUndefined()

    const ip128Return = findReturnForOrderItem(
      multiItemOrder.returnRequests,
      multiItemOrder.items[1],
      multiItemOrder.items.length
    )
    expect(ip128Return).toBeUndefined()

    const ip256Return = findReturnForOrderItem(
      multiItemOrder.returnRequests,
      multiItemOrder.items[2],
      multiItemOrder.items.length
    )
    expect(ip256Return).toBeDefined()
    expect(ip256Return?.status).toBe('COMPLETED')
    expect(ip256Return?.type).toBe('REFUND')
  })

  it('4. Verifikasi komponen ad-card: Level 1 pill, antrean 1 baris tanpa status kanan, dan tombol hapus terisolasi', async () => {
    const fs = await import('fs')
    const path = await import('path')
    const adCardPath = path.join(
      process.cwd(),
      'src/components/admin/ads/ad-card.tsx'
    )
    const adCardContent = fs.readFileSync(adCardPath, 'utf-8')

    // Antrean ke-X dibuat 1 baris bersih
    expect(adCardContent).toContain('Antrean ke-{queueIndex}')
    expect(adCardContent).toContain('Sedang Ditayangkan')
    expect(adCardContent).toContain('Menunggu Persetujuan')
    expect(adCardContent).toContain('Sisa {timing.compactRemainingText}')
    expect(adCardContent).not.toContain('Perpanjang (+7 Hari)')
    expect(adCardContent).not.toContain(
      'ANTREAN KE-{queueIndex}: AKAN TAYANG BERIKUTNYA'
    )

    // Teks placement disederhanakan menjadi Level 1 dan Level 2
    expect(adCardContent).toContain(
      "{ad.placement === 'HOMEPAGE_HERO' ? 'Level 1' : 'Level 2'}"
    )

    // Tombol Ganti Foto / Video dihapus dari footer
    expect(adCardContent).not.toContain('<span>Ganti Foto / Video</span>')

    // Tombol Hapus tidak muncul jika isPending dan bukan Superadmin (karena ada Batalkan Pengajuan)
    expect(adCardContent).toContain(
      'canDeleteAd && !(isPending && !isSuperAdmin)'
    )
  })

  it('5. Verifikasi create-ad-modal: input tanggal anti-overlap dengan flex-col dan touch-target h-11', async () => {
    const fs = await import('fs')
    const path = await import('path')
    const modalPath = path.join(
      process.cwd(),
      'src/components/admin/ads/modals/create-ad-modal.tsx'
    )
    const modalContent = fs.readFileSync(modalPath, 'utf-8')

    // Layout tanggal anti-overlap
    expect(modalContent).toContain('flex-col gap-4 sm:grid sm:grid-cols-2')
    expect(modalContent).toContain('h-11 w-full')
    expect(modalContent).toContain('appearance-none')
    expect(modalContent).toContain('box-border')
  })

  it('6. Verifikasi kartu bubble chat service_reference: Nama di baris 1, Lokasi di baris 2, tanpa "Booking & Estimasi Servis"', async () => {
    const fs = await import('fs')
    const path = await import('path')
    const bubblePath = path.join(
      process.cwd(),
      'src/components/customer/chat/chat-message-bubble.tsx'
    )
    const bubbleContent = fs.readFileSync(bubblePath, 'utf-8')

    // Keterangan 'Booking & Estimasi Servis' dihapus total
    expect(bubbleContent).not.toContain('Booking &amp; Estimasi Servis')
    expect(bubbleContent).not.toContain('Booking & Estimasi Servis')

    // Nama dan Lokasi masing-masing 1 baris
    expect(bubbleContent).toContain(
      'truncate whitespace-nowrap text-xs font-bold'
    )
    expect(bubbleContent).toContain(
      'truncate whitespace-nowrap text-[11px] text-slate-500'
    )
  })
})
