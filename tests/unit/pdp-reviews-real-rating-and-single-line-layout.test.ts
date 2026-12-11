import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('Product Detail Page Reviews Real Rating & Single-Line Card Layout', () => {
  const pdpMobilePath = path.resolve(
    __dirname,
    '../../src/components/gadget/shopee-mobile-product-detail.tsx'
  )
  const reviewsSectionPath = path.resolve(
    __dirname,
    '../../src/components/gadget/product-reviews-section.tsx'
  )
  const etalaseUtilsPath = path.resolve(
    __dirname,
    '../../src/lib/etalase-utils.ts'
  )

  it('1. Shopee Mobile PDP: Eliminasi total dummy "1.2k+ Transaksi" dan sinkronisasi rating & bintang dinamis', () => {
    const content = fs.readFileSync(pdpMobilePath, 'utf8')

    // Dummy "1.2k+ Transaksi" tidak boleh ada di PDP
    expect(content).not.toContain('1.2k+ Transaksi')

    // Menggunakan live review stats atau review count riil
    expect(content).toContain('liveReviewStats')
    expect(content).toContain('onStatisticsLoaded={setLiveReviewStats}')

    // Bintang dinamis sesuai rating aktual, bukan kuning 5 bintang statis
    expect(content).toContain('s <= Math.round(currentAverageRating)')
  })

  it('2. Reviews Section: Tanggal & Varian terkunci dalam satu baris tanpa word-wrap ganjil', () => {
    const content = fs.readFileSync(reviewsSectionPath, 'utf8')

    // Tanggal menggunakan whitespace-nowrap agar tidak terbelah "27 Nov" dan "2026"
    expect(content).toContain('whitespace-nowrap')
    expect(content).toContain('{formattedDate}')

    // Varian menggunakan truncate dan pembersih prefix
    expect(content).toContain("replace(/^Varian:\\s*/i, '')")
  })

  it('3. Reviews Section: Footer disederhanakan "Bermanfaat?" dan tombol compact 1 baris', () => {
    const content = fs.readFileSync(reviewsSectionPath, 'utf8')

    // Kalimat panjang "Apakah ulasan ini bermanfaat?" diganti ringkas
    expect(content).not.toContain('Apakah ulasan ini bermanfaat?')
    expect(content).toContain('Bermanfaat?')
  })

  it('4. Etalase Utils: Rata-rata rating etalase dihitung dari produk yang benar-benar memiliki ulasan', () => {
    const content = fs.readFileSync(etalaseUtilsPath, 'utf8')

    // Menghitung reviewedItems untuk mencegah produk tanpa review mendistorsi rata-rata rating
    expect(content).toContain('reviewedItems = etalaseItems.filter')
  })

  it('5. Product Gallery Lightbox: Judul di atas dan varian menyesuaikan dinamis per gambar (atas produk, bawah varian)', () => {
    const lightboxPath = path.resolve(
      __dirname,
      '../../src/components/gadget/product-gallery-lightbox.tsx'
    )
    const content = fs.readFileSync(lightboxPath, 'utf8')

    // Menerima metadata dinamis per gambar
    expect(content).toContain('imagesMeta?: GalleryImageMeta[]')
    expect(content).toContain('currentProductName = currentMeta?.productName')
    expect(content).toContain('currentVariantName = currentMeta?.variantName')

    // Desain kapsul: atas produk, bawah varian
    expect(content).toContain('{currentProductName}')
    expect(content).toContain('{currentVariantName}')
    expect(content).toContain('{currentIndex + 1} / {images.length}')
  })

  it('6. Product Reviews Section: Tombol "Berikan Ulasan" di etalase telah dihapus total (ulasan hanya via pesanan selesai)', () => {
    const content = fs.readFileSync(reviewsSectionPath, 'utf8')

    // Tombol "Berikan Ulasan" di etalase tidak boleh ada
    expect(content).not.toContain('Berikan Ulasan')
    expect(content).not.toContain('Ubah Ulasan Saya')
    expect(content).not.toContain('Ubah Ulasan Anda')
  })

  it('7. Product Reviews Section: Scope hanya ada Ulasan Etalase dan Ulasan Toko, tombol Ulasan Produk dan Semua telah dihapus', () => {
    const content = fs.readFileSync(reviewsSectionPath, 'utf8')

    // Ulasan Produk dan tombol Semua dihapus
    expect(content).not.toContain('Ulasan Produk')
    expect(content).not.toContain('Semua ({statistics.totalReviews})')

    // Hanya ada Ulasan Etalase dan Ulasan Toko
    expect(content).toContain('Ulasan Etalase')
    expect(content).toContain('Ulasan Toko')
  })

  it('8. Product Reviews Section & API: Ulasan menyertakan etalase, produk, dan varian masing-masing 1 baris sesuai konteks tampilan', () => {
    const content = fs.readFileSync(reviewsSectionPath, 'utf8')
    const apiPath = path.resolve(
      __dirname,
      '../../src/app/api/gadgets/[id]/reviews/route.ts'
    )
    const apiContent = fs.readFileSync(apiPath, 'utf8')

    // API meng-include product { id, name, brand } dan etalaseName
    expect(apiContent).toContain('product: {')
    expect(apiContent).toContain('select: {')
    expect(apiContent).toContain('name: true,')
    expect(apiContent).toContain('etalaseName:')

    // UI merender masing-masing 1 baris dengan aturan konteks (Toko -> 3 baris; Etalase -> Produk & Varian; Produk -> Varian saja)
    expect(content).toContain('showEtalase')
    expect(content).toContain('showProduct')
    expect(content).toContain('showVariant')
    expect(content).toContain('isSingleProductView')
  })

  it('9. Product Reviews Card: Hapus badge Pembeli Terverifikasi & jenis pengiriman, tampilkan Etalase/Produk/Varian masing-masing 1 baris truncate', () => {
    const content = fs.readFileSync(reviewsSectionPath, 'utf8')

    // Tidak lagi menampilkan badge Pembeli Terverifikasi di kartu ulasan maupun kurir (Diterima)
    expect(content).not.toContain('<span>Pembeli Terverifikasi</span>')
    expect(content).not.toContain('Pembeli Merekomendasikan')
    expect(content).not.toContain('(Diterima)')
    expect(content).not.toContain('<Truck')

    // Masing-masing baris menggunakan truncate 1 baris
    expect(content).toContain('<p className="truncate" title={etaName}>')
    expect(content).toContain('<p className="truncate" title={prodName}>')
    expect(content).toContain('<p className="truncate" title={rawVariant}>')
  })
})
