import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('Mobile Order Detail & Return Modal Simplified Layout Suite', () => {
  const rootDir = process.cwd()

  it('1. Memvalidasi order-detail-client.tsx menggunakan judul "Rincian Pesanan" pada MobileTopNav', () => {
    const filePath = path.join(
      rootDir,
      'src',
      'app',
      'dashboard',
      'customer',
      'orders',
      '[orderId]',
      'order-detail-client.tsx'
    )
    const content = fs.readFileSync(filePath, 'utf-8')

    expect(content).toContain('title="Rincian Pesanan"')
  })

  it('2. Memvalidasi order-mobile-view.tsx merender struktur kartu terpisah yang ringkas', () => {
    const filePath = path.join(
      rootDir,
      'src',
      'components',
      'customer',
      'order-detail',
      'order-mobile-view.tsx'
    )
    const content = fs.readFileSync(filePath, 'utf-8')

    // Card 1: Status Pesanan & Waktu Transaksi (Tanpa nomor pesanan terlipat & tanpa salin)
    expect(content).toContain('Status Pesanan')
    expect(content).toContain('Waktu Transaksi')
    expect(content).not.toContain('No. Pesanan')

    // Card 2: Produk Dipesan
    expect(content).toContain('PRODUK DIPESAN')
    expect(content).toContain('Bonus Tambahan')
    expect(content).toContain('Paket Aksesoris 3-in-1 (Gratis)')

    // Card 3: Pengiriman
    expect(content).toContain('PENGIRIMAN')
    expect(content).toContain('Toko Penjual')
    expect(content).toContain('Kurir & Layanan')
    expect(content).toContain('No. Resi')
    expect(content).toContain('Status Pengiriman')

    // Card 4: Rincian Pembayaran
    expect(content).toContain('RINCIAN PEMBAYARAN')
    expect(content).toContain('Subtotal Produk')
    expect(content).toContain('Ongkos Kirim Kurir')
    expect(content).toContain('Asuransi Pengiriman 100%')
    expect(content).toContain('Total Pembayaran')

    // Card 5: Riwayat Transaksi
    expect(content).toContain('RIWAYAT TRANSAKSI')
    expect(content).toContain('Diterima')

    // Tombol Aksi Utama di Rincian (tombol Ulasan dipindah keluar ke Pesanan Saya)
    expect(content).toContain('Konfirmasi Pesanan Diterima')
    expect(content).toContain('canConfirmReceived && (')
    expect(content).not.toContain('Beri Ulasan Produk')
    expect(content).toContain('Ajukan Komplain / Klaim Garansi')

    // Ulasan Anda & Media
    expect(content).toContain('Ulasan Anda')
    expect(content).toContain('currentReview.images?.map')
    expect(content).toContain('currentReview.videos?.map')
    expect(content).toContain('onOpenMedia?: (index: number) => void')
  })

  it('3. Memvalidasi return-modal.tsx merefleksikan form pengembalian yang simpel & presisi', () => {
    const filePath = path.join(
      rootDir,
      'src',
      'components',
      'customer',
      'return-modal.tsx'
    )
    const content = fs.readFileSync(filePath, 'utf-8')

    // Header
    expect(content).toContain('Ajukan Komplain')
    expect(content).not.toContain('ID Pesanan:')

    // Resolusi yang Diinginkan
    expect(content).toContain('Bentuk Resolusi Garansi yang Diinginkan')
    expect(content).toContain('1. Refund')
    expect(content).toContain('2. Tukar Unit Baru')
    expect(content).not.toContain('Pengembalian dana ke rekening bank')
    expect(content).not.toContain('Pengiriman unit gadget pengganti')

    // Kategori Alasan (1 baris ringkas tanpa wrap)
    expect(content).toContain('Kategori Kendala Unit')
    expect(content).toContain("label: 'Cacat Fisik'")
    expect(content).toContain("label: 'Mati Total (DOA)'")
    expect(content).toContain("label: 'Salah Varian'")
    expect(content).toContain("label: 'Fungsi Rusak'")
    expect(content).toContain("label: 'Bonus Kurang'")
    expect(content).toContain("label: 'Lainnya'")
    expect(content).toContain('Bukti Foto / Video')
    expect(content).toContain('!initialSelectedItemId && items.length > 1')
    expect(content).not.toContain('Pilih berapa unit yang ingin')

    // Penjelasan Sederhana & Rekening
    expect(content).toContain('Penjelasan Detail Kendala')
    expect(content).toContain('Rekening Tujuan Pengembalian Dana')
    expect(content).toContain('Nama Bank')
    expect(content).toContain('Nomor Rekening')
    expect(content).toContain('Atas Nama Rekening')

    // Dropdown tidak menempel di footer
    expect(content).toContain('pb-16')

    // Tombol Footer
    expect(content).toContain('Batal')
    expect(content).toContain('Kirim Pengajuan Klaim Garansi')
  })

  it('4. Memvalidasi rating-modal.tsx menampilkan poin kepuasan cepat 2 baris 2 kolom tanpa emot', () => {
    const filePath = path.join(
      rootDir,
      'src',
      'components',
      'modals',
      'rating-modal.tsx'
    )
    const content = fs.readFileSync(filePath, 'utf-8')

    // Poin Kepuasan Cepat 2 baris 2 kolom
    expect(content).toContain('Poin Kepuasan Cepat (Opsional):')
    expect(content).toContain('grid grid-cols-2 gap-2')
    expect(content).toContain('Pengiriman Cepat')
    expect(content).toContain('Packing Aman')
    expect(content).toContain('Unit 100% Original')
    expect(content).toContain('Respon Ramah')

    // Tidak ada emoji di QUICK_TAGS
    expect(content).not.toContain('⚡')
    expect(content).not.toContain('📦')
    expect(content).not.toContain('📱')
    expect(content).not.toContain('🎁')
    expect(content).not.toContain('💬')
  })

  it('5. Memvalidasi complaint-modal.tsx (Klaim Garansi) menggunakan dropdown kategori dan layout bersih', () => {
    const filePath = path.join(
      rootDir,
      'src',
      'components',
      'customer',
      'complaint-modal.tsx'
    )
    const content = fs.readFileSync(filePath, 'utf-8')

    // Header & Subtitle
    expect(content).toContain('Klaim Garansi')
    expect(content).toContain('Pesanan')
    expect(content).toContain('#{orderNumber}')

    // Dropdown Kategori Kendala
    expect(content).toContain('Kategori Kendala')
    expect(content).toContain('ChevronDown')
    expect(content).toContain('Layar & LCD')
    expect(content).toContain('Baterai & Daya')
    expect(content).toContain('Kamera & Audio')
    expect(content).toContain('Mati Total / Mesin')
    expect(content).toContain('Lainnya / Fisik')

    // Subjek & Rincian Masalah
    expect(content).toContain('Subjek Kendala')
    expect(content).toContain('Contoh: Layar sentuh tidak merespons sebagian')
    expect(content).toContain('Rincian Masalah')
    expect(content).toContain(
      'Tuliskan kronologi dan kendala yang dialami secara singkat...'
    )

    // Bukti Foto / Video & Tombol
    expect(content).toContain('Bukti Foto / Video')
    expect(content).toContain('Opsional (Maks. 5 file)')
    expect(content).toContain('Unggah Foto atau Video')
    expect(content).toContain('Batal')
    expect(content).toContain('Ajukan Klaim')
  })
})
