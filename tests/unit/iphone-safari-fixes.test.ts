import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('iPhone Safari Fixes Suite (Bottom Nav, Auto-Zoom, Uniform Grid)', () => {
  const layoutPath = path.resolve(process.cwd(), 'src/app/layout.tsx')
  const globalsCssPath = path.resolve(process.cwd(), 'src/styles/globals.css')
  const mobileBottomNavPath = path.resolve(
    process.cwd(),
    'src/components/layouts/mobile-bottom-nav.tsx'
  )
  const mobileCatalogViewPath = path.resolve(
    process.cwd(),
    'src/components/gadget/mobile-catalog-view.tsx'
  )
  const inFeedAdCardPath = path.resolve(
    process.cwd(),
    'src/components/ads/in-feed-store-ad-card.tsx'
  )
  const loginPagePath = path.resolve(process.cwd(), 'src/app/login/page.tsx')

  it('1. should export Viewport in layout.tsx with viewportFit cover and zoom lock', () => {
    const content = fs.readFileSync(layoutPath, 'utf-8')
    expect(content).toContain("viewportFit: 'cover'")
    expect(content).toContain('maximumScale: 1')
    expect(content).toContain('userScalable: false')
    expect(content).toContain("width: 'device-width'")
  })

  it('2. should maintain iOS bottom nav compositor layer and text size adjustment in globals.css', () => {
    const css = fs.readFileSync(globalsCssPath, 'utf-8')
    expect(css).toContain('.mobile-bottom-nav-fixed')
    expect(css).toContain('-webkit-text-size-adjust: 100%')
  })

  it('3. should attach mobile-bottom-nav-fixed and floating glass pill with safe-area padding to mobile bottom nav', () => {
    const navContent = fs.readFileSync(mobileBottomNavPath, 'utf-8')
    expect(navContent).toContain('mobile-bottom-nav-fixed')
    expect(navContent).toContain('env(safe-area-inset-bottom,0px)')
    expect(navContent).toContain('rounded-full')
    expect(navContent).toContain('backdrop-blur-xl')
  })

  it('4. should use natural height image boxes and 2-column masonry waterfall without warranty badges in mobile catalog', () => {
    const catalog = fs.readFileSync(mobileCatalogViewPath, 'utf-8')
    expect(catalog).toContain('h-auto w-full max-w-full')
    expect(catalog).not.toContain('Garansi 30 Hari')
    expect(catalog).not.toContain('Bonus 3-in-1')
    expect(catalog).toContain('grid grid-cols-2 items-start')
    expect(catalog).toContain('leftColumnItems')
    expect(catalog).toContain('rightColumnItems')
  })

  it('5. should use natural aspect-[4/5] with constrained width for in-feed ad card in masonry layout', () => {
    const adCard = fs.readFileSync(inFeedAdCardPath, 'utf-8')
    expect(adCard).toContain('aspect-[4/5] w-full min-w-0 max-w-full')
  })

  it('6. should ensure login inputs use balanced medium text-sm font size on mobile', () => {
    const login = fs.readFileSync(loginPagePath, 'utf-8')
    expect(login).toContain('text-sm font-medium')
    expect(login).not.toContain('text-base font-medium')
  })

  it('7. should enforce 16px input font size and manipulation touch-action in globals.css to prevent iOS Safari auto-zoom', () => {
    const css = fs.readFileSync(globalsCssPath, 'utf-8')
    expect(css).toContain('font-size: 16px !important')
    expect(css).toContain('touch-action: manipulation')
    expect(css).toContain('@media screen and (max-width: 768px)')
  })
})
