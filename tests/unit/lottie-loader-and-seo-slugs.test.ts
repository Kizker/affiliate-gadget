import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  slugifySeo,
  buildEtalaseSlugIndex,
  buildMitraSlugIndex,
  buildStoreSlug,
  getGadgetHref,
  getMitraHref,
} from '@/lib/seo-slug'

describe('SEO Slug Engine & Ultra-Light 3D Lottie Loading System', () => {
  describe('1. SEO Slug Engine (Produk/Etalase, Toko, Mitra Servis)', () => {
    it('slugifies Indonesian gadget & etalase names into clean SEO slugs', () => {
      expect(slugifySeo('iPhone 14 Pro Max 256GB Like New')).toBe(
        'iphone-14-pro-max-256gb-like-new'
      )
      expect(slugifySeo('SAMSUNG GALAXY Z FOLD 5 | S24 ULTRA 5G (SEIN)')).toBe(
        'samsung-galaxy-z-fold-5-s24-ultra-5g-sein'
      )
      expect(slugifySeo('AirPods Pro 2 Second Mulus')).toBe(
        'airpods-pro-2-second-mulus'
      )
    })

    it('uses exact etalase name slug when unique, and improvises with branch/city + counter on duplicates', () => {
      const index = buildEtalaseSlugIndex([
        {
          id: 'sd_eta_205',
          name: 'iPhone 14 Pro Max 256GB Like New',
          storeName: 'Affiliate Gadget - Malang Town Square',
          storeCity: 'Malang',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'sd_eta_301',
          name: 'AirPods Pro 2 Second Mulus',
          storeName: 'Affiliate Gadget - Ayani Pontianak',
          storeCity: 'Pontianak',
          createdAt: '2026-01-02T00:00:00.000Z',
        },
        {
          id: 'sd_eta_206',
          name: 'iPhone 14 Pro Max 256GB Like New',
          storeName: 'Affiliate Gadget - Roxy Mas Jakarta',
          storeCity: 'Jakarta Pusat',
          createdAt: '2026-01-03T00:00:00.000Z',
        },
        {
          id: 'sd_eta_207',
          name: 'iPhone 14 Pro Max 256GB Like New',
          storeName: 'Affiliate Gadget - Malang Town Square',
          storeCity: 'Malang',
          createdAt: '2026-01-04T00:00:00.000Z',
        },
      ])

      // Unique name -> exact slug without suffix
      expect(index.idToSlug.get('sd_eta_301')).toBe(
        'airpods-pro-2-second-mulus'
      )
      expect(index.slugToId.get('airpods-pro-2-second-mulus')).toBe(
        'sd_eta_301'
      )

      // Duplicate names across stores -> disambiguated with clean branch name
      expect(index.idToSlug.get('sd_eta_205')).toBe(
        'iphone-14-pro-max-256gb-like-new-malang-town-square'
      )
      expect(index.idToSlug.get('sd_eta_206')).toBe(
        'iphone-14-pro-max-256gb-like-new-roxy-mas-jakarta'
      )

      // Duplicate name in same store -> clean numeric suffix
      expect(index.idToSlug.get('sd_eta_207')).toBe(
        'iphone-14-pro-max-256gb-like-new-malang-town-square-2'
      )

      // Bijective reverse lookups
      expect(
        index.slugToId.get(
          'iphone-14-pro-max-256gb-like-new-malang-town-square'
        )
      ).toBe('sd_eta_205')
      expect(index.idToSlug.size).toBe(index.slugToId.size)
    })

    it('generates local-SEO-optimized mitra service slugs without duplicating city names', () => {
      const index = buildMitraSlugIndex([
        {
          id: 'cmuf8nn730035tz78j91j3tte',
          businessName: 'Ahli Ponsel Pontianak',
          city: 'Pontianak',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'cmuf8nn730035tz78j91j3ttf',
          businessName: 'Dokter LCD',
          city: 'Bekasi',
          createdAt: '2026-01-02T00:00:00.000Z',
        },
        {
          id: 'cmuf8nn730035tz78j91j3ttg',
          businessName: 'Dokter LCD',
          city: 'Bekasi',
          createdAt: '2026-01-03T00:00:00.000Z',
        },
      ])

      expect(index.idToSlug.get('cmuf8nn730035tz78j91j3tte')).toBe(
        'ahli-ponsel-pontianak'
      )
      expect(index.idToSlug.get('cmuf8nn730035tz78j91j3ttf')).toBe(
        'dokter-lcd-bekasi'
      )
      expect(index.idToSlug.get('cmuf8nn730035tz78j91j3ttg')).toBe(
        'dokter-lcd-bekasi-2'
      )
    })

    it('builds clean store slugs and href helpers', () => {
      expect(
        buildStoreSlug({
          id: 'cm12345678901234567890',
          slug: 'roxy-mas-jakarta',
          name: 'Affiliate Gadget - Roxy Mas Jakarta',
          city: 'Jakarta Pusat',
        })
      ).toBe('roxy-mas-jakarta')

      expect(
        getGadgetHref({
          id: 'sd_eta_205',
          slug: 'iphone-14-pro-max-256gb-like-new',
        })
      ).toBe('/gadget/iphone-14-pro-max-256gb-like-new')

      expect(
        getMitraHref({
          id: 'cmuf8nn730035tz78j91j3tte',
          slug: 'ahli-ponsel-pontianak',
        })
      ).toBe('/rekomendasi/ahli-ponsel-pontianak')
    })
  })

  describe('2. SEO Routes, Sitemap, Robots & 301 Redirects', () => {
    const rootDir = process.cwd()

    it('provides dynamic sitemap.ts and optimized robots.ts', () => {
      const sitemapPath = path.join(rootDir, 'src/app/sitemap.ts')
      const robotsPath = path.join(rootDir, 'src/app/robots.ts')
      expect(fs.existsSync(sitemapPath)).toBe(true)
      expect(fs.existsSync(robotsPath)).toBe(true)

      const sitemapContent = fs.readFileSync(sitemapPath, 'utf-8')
      expect(sitemapContent).toContain('getEtalases')
      expect(sitemapContent).toContain('getMitraServiceListData')
      expect(sitemapContent).toContain('/gadget/${encodeURIComponent(eta.slug')
      expect(sitemapContent).toContain('/toko/${encodeURIComponent(store.slug')
      expect(sitemapContent).toContain(
        '/rekomendasi/${encodeURIComponent(mitra.slug'
      )

      const robotsContent = fs.readFileSync(robotsPath, 'utf-8')
      expect(robotsContent).toContain('/sitemap.xml')
      expect(robotsContent).toContain("'/dashboard/'")
      expect(robotsContent).toContain("'/checkout'")
    })

    it('redirects legacy ugly IDs permanently (301) on gadget, store, and service pages', () => {
      const gadgetPage = fs.readFileSync(
        path.join(rootDir, 'src/app/gadget/[id]/page.tsx'),
        'utf-8'
      )
      const mitraPage = fs.readFileSync(
        path.join(rootDir, 'src/app/rekomendasi/[id]/page.tsx'),
        'utf-8'
      )
      const storePage = fs.readFileSync(
        path.join(rootDir, 'src/app/toko/[slug]/page.tsx'),
        'utf-8'
      )

      expect(gadgetPage).toContain('permanentRedirect(')
      expect(gadgetPage).toContain('BreadcrumbList')
      expect(gadgetPage).toContain('UsedCondition')

      expect(mitraPage).toContain('permanentRedirect(')
      expect(mitraPage).toContain('resolveMitraIdAndSlug')
      expect(mitraPage).toContain('AutoRepair')

      expect(storePage).toContain('permanentRedirect(')
      expect(storePage).toContain('ElectronicsStore')
      expect(storePage).toContain('BreadcrumbList')
    })
  })

  describe('3. Ultra-Light 3D Retro Camera Lottie Loading System', () => {
    const rootDir = process.cwd()

    it('serves both v4 Lottie JSON assets statically in public/brand/lottie', () => {
      const camPath = path.join(
        rootDir,
        'public/brand/lottie/v4-camera-loading-3d.json'
      )
      const agPath = path.join(
        rootDir,
        'public/brand/lottie/v4-camera-ag-loading-3d.json'
      )
      expect(fs.existsSync(camPath)).toBe(true)
      expect(fs.existsSync(agPath)).toBe(true)

      const parsed = JSON.parse(fs.readFileSync(camPath, 'utf-8'))
      expect(parsed.fr).toBe(60)
      expect(parsed.w).toBe(512)
    })

    it('uses lazy dynamic lottie_light import, singleton JSON cache, and mounts route transition + App Router loading.tsx', () => {
      const loaderContent = fs.readFileSync(
        path.join(rootDir, 'src/components/ui/brand-lottie-loader.tsx'),
        'utf-8'
      )
      const transitionContent = fs.readFileSync(
        path.join(rootDir, 'src/components/shared/route-transition-loader.tsx'),
        'utf-8'
      )
      const layoutContent = fs.readFileSync(
        path.join(rootDir, 'src/app/layout.tsx'),
        'utf-8'
      )

      expect(loaderContent).toContain(
        "import('lottie-web/build/player/lottie_light')"
      )
      expect(loaderContent).toContain('jsonCache')
      expect(loaderContent).toContain('anim.destroy()')
      expect(loaderContent).toContain('prefers-reduced-motion')

      expect(transitionContent).toContain('preloadBrandLottie')
      expect(transitionContent).toContain('requestIdleCallback')
      expect(transitionContent).toContain('SHOW_DELAY_MS = 320')
      expect(transitionContent).not.toContain('backdrop-blur-[2px]')
      expect(layoutContent).toContain('<RouteTransitionLoader />')

      // Root app/loading.tsx tidak dipasang agar Next.js tidak meng-unmount layar saat transisi SWR instan (< 30ms)
      expect(fs.existsSync(path.join(rootDir, 'src/app/loading.tsx'))).toBe(
        false
      )
      expect(
        fs.existsSync(path.join(rootDir, 'src/app/dashboard/loading.tsx'))
      ).toBe(true)
    })
  })

  describe('4. iOS Chrome Pull-to-Refresh Top-Clip & Auto-Bounce Guard', () => {
    const rootDir = process.cwd()

    it('ensures IosScrollGuard only scrolls on actual SPA pathname changes and never fights iOS WKWebView pull-to-refresh', () => {
      const guardContent = fs
        .readFileSync(
          path.join(rootDir, 'src/components/shared/ios-scroll-guard.tsx'),
          'utf-8'
        )
        .replace(/\/\*[\s\S]*?\*\//g, '')
      expect(guardContent).toContain('prevPathnameRef')
      expect(guardContent).toContain(
        'if (prevPathname === null || prevPathname === pathname)'
      )
      expect(guardContent).toContain('if (window.scrollY > 0)')
      expect(guardContent).not.toContain('visualViewport')
      expect(guardContent).not.toContain("scrollRestoration = 'manual'")
      expect(guardContent).not.toContain('documentElement.scrollTop = 0')
    })

    it('ensures ShopeeMobileProductDetail does not force window.scrollTo(0, 0) on initial mount / reload', () => {
      const pdpContent = fs.readFileSync(
        path.join(
          rootDir,
          'src/components/gadget/shopee-mobile-product-detail.tsx'
        ),
        'utf-8'
      )
      expect(pdpContent).toContain('prevProductIdRef')
      expect(pdpContent).toContain('prevId !== product.id')
      expect(pdpContent).not.toContain('document.documentElement.scrollTop = 0')
    })
  })
})
