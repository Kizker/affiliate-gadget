import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

function read(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

describe('Web Quality Audit Comprehensive Fixes (addyosmani/web-quality-skills)', () => {
  it('enforces head-rendered metadata via htmlLimitedBots and disables browser source maps in next.config.js', () => {
    const cfg = read('next.config.js')
    expect(cfg).toContain('htmlLimitedBots: /.*/')
    expect(cfg).toContain('productionBrowserSourceMaps: false')
  })

  it('prevents duplicate security headers, enables bfcache on public routes, and splits mobile/desktop proxy cache in nginx/nginx.conf', () => {
    const nginx = read('nginx/nginx.conf')
    expect(nginx).toContain('proxy_hide_header X-Frame-Options;')
    expect(nginx).toContain('proxy_hide_header X-Content-Type-Options;')
    expect(nginx).toContain('proxy_hide_header Referrer-Policy;')
    expect(nginx).toContain('proxy_hide_header Strict-Transport-Security;')
    expect(nginx).toContain('proxy_hide_header Permissions-Policy;')
    expect(nginx).toContain('map $http_user_agent $device_type')
    expect(nginx).toContain('map $skip_cache $page_cache_control')
    expect(nginx).toContain('0 "public, max-age=0, must-revalidate";')
  })

  it('provides clean self-referencing canonicals per public route and excludes query-param duplicates from sitemap.ts', () => {
    const rootLayout = read('src/app/layout.tsx')
    expect(rootLayout).not.toContain('canonical: SITE_URL')
    expect(rootLayout).toContain('href="#main-content"')
    expect(rootLayout).toContain('className="skip-link"')

    expect(read('src/app/page.tsx')).toContain("canonical: '/'")
    expect(read('src/app/garansi/layout.tsx')).toContain(
      "canonical: '/garansi'"
    )
    expect(read('src/app/hubungi-kami/layout.tsx')).toContain(
      "canonical: '/hubungi-kami'"
    )
    expect(read('src/app/hubungi-kami/layout.tsx')).toContain(
      "'@type': 'FAQPage'"
    )
    expect(read('src/app/resi/layout.tsx')).toContain("canonical: '/resi'")
    expect(read('src/app/login/layout.tsx')).toContain("canonical: '/login'")

    const sitemap = read('src/app/sitemap.ts')
    expect(sitemap).not.toContain('/gadget?brand=')
  })

  it('fixes ARIA & Agentic Browsing tree failures (no role=button on label, accessible name on select)', () => {
    const mobileNav = read('src/components/layouts/mobile-top-nav.tsx')
    expect(mobileNav).not.toMatch(/<label[^>]*role="button"/)
    expect(mobileNav).toContain('aria-label="Buka kolom pencarian"')

    const storeReviews = read('src/components/store/store-reviews-section.tsx')
    expect(storeReviews).toContain('id="store-reviews-sort"')
    expect(storeReviews).toContain('aria-label="Urutkan ulasan pelanggan"')
  })

  it('includes WCAG 2.2 global styles (skip-link, focus-visible, focus-not-obscured scroll-margin, prefers-reduced-motion)', () => {
    const css = read('src/styles/globals.css')
    expect(css).toContain('.skip-link')
    expect(css).toContain(':focus-visible')
    expect(css).toContain('scroll-margin-top:')
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
  })

  it('enforces WCAG AA color contrast & touch target sizes across public pages', () => {
    const mobileCatalog = read('src/components/gadget/mobile-catalog-view.tsx')
    expect(mobileCatalog).toContain('text-orange-700')
    expect(mobileCatalog).toContain('id="main-content"')

    const hero = read('src/components/landing/section-hero-clean.tsx')
    expect(hero).toContain('bg-orange-700')
    expect(hero).toContain('flex h-6 min-w-6 items-center justify-center')

    const login = read('src/app/login/page.tsx')
    expect(login).toContain('width={154}')
    expect(login).toContain('width={160}')
    expect(login).toContain('h-8 w-8 items-center justify-center')
    expect(login).toContain('text-orange-700')

    const mobileStoreDir = read(
      'src/components/store/mobile-store-directory-view.tsx'
    )
    expect(mobileStoreDir).toContain('<main id="main-content"')
    expect(mobileStoreDir).toContain('bg-orange-700')

    const storeDetail = read('src/app/toko/[slug]/store-detail-client.tsx')
    expect(storeDetail).toContain('<main id="main-content">')

    const pdpMobile = read(
      'src/components/gadget/shopee-mobile-product-detail.tsx'
    )
    expect(pdpMobile).toContain('<main id="main-content">')
    expect(pdpMobile).toContain('text-rose-700')
    expect(pdpMobile).toContain('bg-orange-700')
  })

  it('uses Next/Image for review avatars and passive touchstart listeners in navbar and chat bar', () => {
    const reviewCard = read('src/components/reviews/review-card.tsx')
    expect(reviewCard).toContain('width={compact ? 36 : 44}')
    expect(reviewCard).toContain('loading="lazy"')

    const navbar = read('src/components/layouts/navbar.tsx')
    expect(navbar).toContain(
      "addEventListener('touchstart', handleClickOutside, {"
    )
    expect(navbar).toContain('aria-label="Navigasi utama"')

    const chatBar = read('src/components/customer/chat/chat-input-bar.tsx')
    expect(chatBar).toContain(
      "addEventListener('touchstart', handleClickOutside, {"
    )
  })
})
