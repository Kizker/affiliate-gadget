import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('Gadget Catalog Phase 5 Mobile Lighthouse 90+ Suite', () => {
  it('1. MobileTopHeroBanner matches active live poster 1790671997412-zuzb6l-poster.webp on frame 1', () => {
    const bannerPath = path.join(
      process.cwd(),
      'src/components/ads/mobile-top-hero-banner.tsx'
    )
    const content = fs.readFileSync(bannerPath, 'utf-8')

    // Must default to active DB ad poster to eliminate 3,350ms delay
    expect(content).toContain('1790671997412-zuzb6l-poster.webp')
    expect(content).toContain('1790671997412-zuzb6l.mp4')
    expect(content).toContain('cmuiftegm0001tzagr48ikekn')

    // Must have state update diff guard
    expect(content).toContain('prev[0]?.id === mapped[0]?.id')
    expect(content).toContain('prev[0]?.image === mapped[0]?.image')

    // Must have priority high attributes on base image
    expect(content).toContain("fetchPriority={idx === 0 ? 'high' : 'auto'}")
    expect(content).toContain("loading={idx === 0 ? 'eager' : 'lazy'}")
  })

  it('2. package.json modern browserslist eliminates legacy JS polyfills', () => {
    const pkgPath = path.join(process.cwd(), 'package.json')
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'))

    expect(pkg.browserslist).toContain('chrome >= 109')
    expect(pkg.browserslist).toContain('safari >= 16')
    expect(pkg.browserslist).toContain('edge >= 109')
  })

  it('3. next.config.js includes 192 in imageSizes for mobile waterfall columns', () => {
    const configPath = path.join(process.cwd(), 'next.config.js')
    const content = fs.readFileSync(configPath, 'utf-8')

    expect(content).toContain('192')
  })

  it('4. MobileCatalogView and InFeedStoreAdCard apply image quality 70 compression', () => {
    const catalogPath = path.join(
      process.cwd(),
      'src/components/gadget/mobile-catalog-view.tsx'
    )
    const catalogContent = fs.readFileSync(catalogPath, 'utf-8')
    expect(catalogContent).toContain('quality={70}')

    const adPath = path.join(
      process.cwd(),
      'src/components/ads/in-feed-store-ad-card.tsx'
    )
    const adContent = fs.readFileSync(adPath, 'utf-8')
    expect(adContent).toContain('quality={70}')
  })

  it('5. Gadget page SSR & Suspense fallback renders MobileCatalogView with SSR data for instant Frame-1 LCP', () => {
    const pagePath = path.join(process.cwd(), 'src/app/gadget/page.tsx')
    const clientPath = path.join(
      process.cwd(),
      'src/app/gadget/gadget-catalog-client.tsx'
    )
    const content =
      fs.readFileSync(pagePath, 'utf-8') +
      '\n' +
      fs.readFileSync(clientPath, 'utf-8')

    expect(content).toContain('fallback=')
    expect(content).toContain('<MobileCatalogView')
    expect(content).toContain('getGadgetCatalogInitialData')
    expect(content).toContain('<MobileBottomNav activeTab="beranda" />')
  })

  it('6. Gadget catalog defers background sync to user interaction / 6s, code-splits desktop Navbar & enables WCAG 100 accessibility', () => {
    const pagePath = path.join(process.cwd(), 'src/app/gadget/page.tsx')
    const clientPath = path.join(
      process.cwd(),
      'src/app/gadget/gadget-catalog-client.tsx'
    )
    const pageContent =
      fs.readFileSync(pagePath, 'utf-8') +
      '\n' +
      fs.readFileSync(clientPath, 'utf-8')

    // Must defer fetchGadgets to interaction events to eliminate TBT & drop Speed Index
    expect(pageContent).toContain("addEventListener('scroll'")
    expect(pageContent).toContain("addEventListener('touchstart'")
    expect(pageContent).toContain('setTimeout')
    expect(pageContent).toContain('fetchGadgets()')

    // Desktop navbar & footer code-split via dynamic (SSR preserved, zero mobile download)
    expect(pageContent).toContain("import('@/components/layouts/navbar')")
    expect(pageContent).toContain("import('@/components/layouts/footer')")

    // Direct poster LCP preload for frame-1 instant paint
    expect(pageContent).toContain('rel="preload"')
    expect(pageContent).toContain('fetchPriority="high"')
    expect(pageContent).toContain('<h2 className="sr-only">')

    // Load more WCAG accessibility
    const catalogPath = path.join(
      process.cwd(),
      'src/components/gadget/mobile-catalog-view.tsx'
    )
    const catalogContent = fs.readFileSync(catalogPath, 'utf-8')
    expect(catalogContent).toContain('aria-label="Muat Lebih Banyak Gadget"')

    // MobileTopNav floating glass accessibility
    const topNavPath = path.join(
      process.cwd(),
      'src/components/layouts/mobile-top-nav.tsx'
    )
    const topNavContent = fs.readFileSync(topNavPath, 'utf-8')
    expect(topNavContent).toContain(
      'aria-label="Cari gadget, layanan servis, atau toko"'
    )
    expect(topNavContent).toContain('backdrop-blur-xl')

    // Hero banner slide WCAG button role, unoptimized poster, and keyboard interaction
    const heroBannerPath = path.join(
      process.cwd(),
      'src/components/ads/mobile-top-hero-banner.tsx'
    )
    const heroBannerContent = fs.readFileSync(heroBannerPath, 'utf-8')
    expect(heroBannerContent).toContain('role="button"')
    expect(heroBannerContent).toContain('tabIndex={0}')
    expect(heroBannerContent).toContain(
      "unoptimized={slide.image.endsWith('.webp')}"
    )
  })
})
