import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('Mobile Floating Glass Top Nav & Unified Smart Search Suite', () => {
  const rootDir = process.cwd()
  const mobileTopNavPath = path.join(
    rootDir,
    'src',
    'components',
    'layouts',
    'mobile-top-nav.tsx'
  )
  const mobileCatalogViewPath = path.join(
    rootDir,
    'src',
    'components',
    'gadget',
    'mobile-catalog-view.tsx'
  )

  const mobileTopNavContent = fs.readFileSync(mobileTopNavPath, 'utf-8')
  const mobileCatalogViewContent = fs.readFileSync(
    mobileCatalogViewPath,
    'utf-8'
  )

  describe('1. MobileTopNav Floating Glass Capsule', () => {
    it('renders floating glass capsule matching bottom dock with logo, blank-placeholder search bar + right magnifier, chat, and cart', () => {
      expect(mobileTopNavContent).toContain('rounded-full')
      expect(mobileTopNavContent).toContain('backdrop-blur-xl')
      expect(mobileTopNavContent).toContain('bg-white/75')

      // Search bar tanpa placeholder ramai, magnifier berada di dalam search bar di sebelah kanan
      expect(mobileTopNavContent).toContain('placeholder=""')
      expect(mobileTopNavContent).toContain('type="search"')
      expect(mobileTopNavContent).toContain('<Search className="h-4 w-4" />')

      // Urutan: Logo -> Search Form -> Magnifier -> Chat -> Keranjang
      const logoIdx = mobileTopNavContent.indexOf('src="/logo.webp"')
      const inputIdx = mobileTopNavContent.indexOf('type="search"')
      const magnifierIdx = mobileTopNavContent.indexOf(
        '<Search className="h-4 w-4" />'
      )
      const chatIdx = mobileTopNavContent.indexOf('<MessageSquare')
      const cartIdx = mobileTopNavContent.indexOf('<ShoppingBag')

      expect(logoIdx).toBeGreaterThan(-1)
      expect(logoIdx).toBeLessThan(inputIdx)
      expect(inputIdx).toBeLessThan(magnifierIdx)
      expect(magnifierIdx).toBeLessThan(chatIdx)
      expect(chatIdx).toBeLessThan(cartIdx)
    })
  })

  describe('2. MobileCatalogView Clean Integration', () => {
    it('removes duplicate search bar, filter icon button, and brand pills from catalog body', () => {
      expect(mobileCatalogViewContent).toContain('<MobileTopNav')
      expect(mobileCatalogViewContent).toContain('searchable')
      expect(mobileCatalogViewContent).toContain('searchValue={search}')
      expect(mobileCatalogViewContent).toContain('onSearchChange={setSearch}')

      expect(mobileCatalogViewContent).not.toContain(
        'Cari iPhone, Galaxy, Xiaomi...'
      )
      expect(mobileCatalogViewContent).not.toContain(
        'Urutkan dan filter produk katalog'
      )
      expect(mobileCatalogViewContent).not.toContain(
        'HORIZONTAL BRAND SELECTOR'
      )
    })
  })
})
