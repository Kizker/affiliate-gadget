import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  filterMitrasWithSmartSearch,
  filterStoresWithSmartSearch,
} from '@/lib/smart-search'

describe('Mobile Floating Glass Top Nav, Expandable Search & Smart Search Suite', () => {
  const rootDir = process.cwd()
  const mobileTopNavPath = path.join(
    rootDir,
    'src/components/layouts/mobile-top-nav.tsx'
  )
  const mobileCatalogViewPath = path.join(
    rootDir,
    'src/components/gadget/mobile-catalog-view.tsx'
  )
  const serviceViewPath = path.join(
    rootDir,
    'src/components/service/integrated-service-view.tsx'
  )
  const storeViewPath = path.join(
    rootDir,
    'src/components/store/mobile-store-directory-view.tsx'
  )
  const accountViewPath = path.join(
    rootDir,
    'src/components/customer/mobile-customer-account-view.tsx'
  )

  const mobileTopNavContent = fs.readFileSync(mobileTopNavPath, 'utf-8')
  const mobileCatalogViewContent = fs.readFileSync(
    mobileCatalogViewPath,
    'utf-8'
  )
  const serviceViewContent = fs.readFileSync(serviceViewPath, 'utf-8')
  const storeViewContent = fs.readFileSync(storeViewPath, 'utf-8')
  const accountViewContent = fs.readFileSync(accountViewPath, 'utf-8')

  describe('1. MobileTopNav Expandable Animated Glass Capsule', () => {
    it('hides gray pill by default and animates left-expansion on magnifier click with spacing from content', () => {
      expect(mobileTopNavContent).toContain('rounded-full')
      expect(mobileTopNavContent).toContain('backdrop-blur-xl')
      expect(mobileTopNavContent).toContain('bg-white/75')
      expect(mobileTopNavContent).toContain('top-1.5')
      expect(mobileTopNavContent).toContain('pb-2.5')

      // Expandable state: collapsed w-9 bg-transparent -> expanded w-full
      expect(mobileTopNavContent).toContain('isSearchOpen')
      expect(mobileTopNavContent).toContain(
        'transition-all duration-300 ease-out'
      )
      expect(mobileTopNavContent).toContain(
        'w-9 border border-transparent bg-transparent'
      )
      expect(mobileTopNavContent).toContain('placeholder=""')

      // Urutan: Logo v4 Lockup ("Affiliate Gadget") / Mark -> Search Form -> Magnifier -> Chat -> Keranjang
      const navbarLogoIdx = mobileTopNavContent.indexOf(
        'src="/brand/logo-navbar-light.svg"'
      )
      const navbarDarkLogoIdx = mobileTopNavContent.indexOf(
        'src="/brand/logo-navbar-dark.svg"'
      )
      const logoIdx = mobileTopNavContent.indexOf(
        'src="/brand/logo-mark-light.svg"'
      )
      const inputIdx = mobileTopNavContent.indexOf('type="search"')
      const magnifierIdx = mobileTopNavContent.search(/<Search\b/)
      const chatIdx = mobileTopNavContent.indexOf('<MessageSquare')
      const cartIdx = mobileTopNavContent.indexOf('<ShoppingBag')

      expect(navbarLogoIdx).toBeGreaterThan(-1)
      expect(navbarDarkLogoIdx).toBeGreaterThan(-1)
      expect(mobileTopNavContent).toContain('alt="Affiliate Gadget"')
      expect(logoIdx).toBeGreaterThan(-1)
      expect(logoIdx).toBeLessThan(inputIdx)
      expect(navbarLogoIdx).toBeLessThan(inputIdx)
      expect(inputIdx).toBeLessThan(magnifierIdx)
      expect(magnifierIdx).toBeLessThan(chatIdx)
      expect(chatIdx).toBeLessThan(cartIdx)
    })

    it('keeps search input visible (no opacity-0) and pointer-pass-through on collapsed icon so iPhone/iOS WebKit opens keyboard on first tap', () => {
      // iOS WebKit blocks virtual keyboard when focus() is invoked on an opacity-0 input or blocked by overlay button
      expect(mobileTopNavContent).not.toContain("'opacity-0'")
      expect(mobileTopNavContent).toContain(
        'pointer-events-none absolute inset-0'
      )
      expect(mobileTopNavContent).toContain(
        'text-transparent caret-transparent'
      )
      expect(mobileTopNavContent).toContain('flushSync')
      expect(mobileTopNavContent).toContain('appearance-none')
    })
  })

  describe('2. Clean Mobile Views (Produk, Servis, Toko, Profil)', () => {
    it('removes duplicate search & brand/city pills on Produk, Servis, and Toko mobile views', () => {
      expect(mobileCatalogViewContent).not.toContain(
        'Cari iPhone, Galaxy, Xiaomi...'
      )
      expect(mobileCatalogViewContent).not.toContain(
        'HORIZONTAL BRAND SELECTOR'
      )

      expect(serviceViewContent).not.toContain('Mobile Search & City Filter')
      expect(serviceViewContent).toContain('filterMitrasWithSmartSearch')

      expect(storeViewContent).not.toContain('Cari cabang toko atau mall...')
      expect(storeViewContent).toContain('onSearchChange={setSearch}')
    })

    it('removes floating MobileTopNav from Profile overview tab', () => {
      expect(accountViewContent).not.toContain('<MobileTopNav')
    })
  })

  describe('3. Smart Search Servis & Toko (Location, Name, Typo & Synonyms)', () => {
    const mockMitras = [
      {
        id: 'm1',
        businessName: 'Ahli Ponsel Pontianak',
        city: 'Pontianak',
        province: 'Kalimantan Barat',
        address: 'Jl. Melati No. 103, Ruko Niaga Blok A',
        services: [
          { name: 'Ganti Baterai iPhone Original', price: 'Rp 350.000' },
        ],
      },
      {
        id: 'm2',
        businessName: 'Dokter LCD Bekasi',
        city: 'Bekasi',
        province: 'Jawa Barat',
        address: 'Summarecon Mall Bekasi',
        services: [{ name: 'Servis LCD OLED Samsung', price: 'Rp 1.200.000' }],
      },
    ]

    const mockStores = [
      {
        id: 's1',
        name: 'AffiliateGadget Store - Roxy Mas Jakarta',
        companyName: 'PT Gadget Jaya Sentosa',
        city: 'Jakarta Pusat',
        province: 'DKI Jakarta',
        address: 'ITC Roxy Mas Lt. 2 No. 45-47',
      },
      {
        id: 's2',
        name: 'AffiliateGadget Store - WTC Surabaya',
        companyName: 'PT Sinar Gadget Nusantara',
        city: 'Surabaya',
        province: 'Jawa Timur',
        address: 'WTC Surabaya Lt. 3',
      },
    ]

    it('finds service workshops by city abbreviation, typo, service synonym, and name', () => {
      expect(filterMitrasWithSmartSearch(mockMitras, 'ptk')).toHaveLength(1)
      expect(filterMitrasWithSmartSearch(mockMitras, 'pontinak')[0]?.id).toBe(
        'm1'
      )
      expect(filterMitrasWithSmartSearch(mockMitras, 'batre')[0]?.id).toBe('m1')
      expect(filterMitrasWithSmartSearch(mockMitras, 'bks')[0]?.id).toBe('m2')
      expect(filterMitrasWithSmartSearch(mockMitras, 'layar')[0]?.id).toBe('m2')
    })

    it('finds stores by city abbreviation, mall typo, address, and store name', () => {
      expect(filterStoresWithSmartSearch(mockStores, 'jakpus')[0]?.id).toBe(
        's1'
      )
      expect(filterStoresWithSmartSearch(mockStores, 'roksi')[0]?.id).toBe('s1')
      expect(filterStoresWithSmartSearch(mockStores, 'sby')[0]?.id).toBe('s2')
      expect(filterStoresWithSmartSearch(mockStores, 'surabya')[0]?.id).toBe(
        's2'
      )
    })
  })
})
