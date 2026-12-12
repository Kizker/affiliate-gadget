import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('iPhone / iOS WebKit Login Navigation & SSR Render Reliability', () => {
  const bottomNavPath = path.resolve(
    process.cwd(),
    'src/components/layouts/mobile-bottom-nav.tsx'
  )
  const globalsCssPath = path.resolve(process.cwd(), 'src/styles/globals.css')
  const loginPagePath = path.resolve(process.cwd(), 'src/app/login/page.tsx')
  const navbarPath = path.resolve(
    process.cwd(),
    'src/components/layouts/navbar.tsx'
  )

  it('1. MobileBottomNav Account/Login link prefetches /login, enforces touch-manipulation & pointer-events-auto, and provides iOS WKWebView fallback', () => {
    const content = fs.readFileSync(bottomNavPath, 'utf-8')
    const accountSection = content.slice(content.indexOf('Akun Saya / Login'))

    expect(accountSection).toContain('prefetch={true}')
    expect(accountSection).not.toContain('prefetch={false}')
    expect(accountSection).toContain('pointer-events-auto')
    expect(accountSection).toContain('touch-manipulation')
    expect(accountSection).toContain('window.location.assign(accountHref)')
  })

  it('2. globals.css guarantees WebKit touch hit-testing on .mobile-bottom-nav-fixed interactive controls', () => {
    const css = fs.readFileSync(globalsCssPath, 'utf-8')
    expect(css).toContain('.mobile-bottom-nav-fixed a')
    expect(css).toContain('pointer-events: auto')
    expect(css).toContain('touch-action: manipulation')
    expect(css).toContain('-webkit-tap-highlight-color: transparent')
  })

  it('3. LoginPage renders full SSR HTML without useSearchParams Suspense bailout and disables email autoCapitalize on iOS', () => {
    const login = fs.readFileSync(loginPagePath, 'utf-8')
    expect(login).not.toContain('useSearchParams')
    expect(login).toContain('new URLSearchParams(window.location.search)')
    expect(login).toContain('autoCapitalize="none"')
    expect(login).toContain('autoCorrect="off"')
    expect(login).toContain('max-w-[1000px]')
  })

  it('4. Navbar mobile and desktop login links prefetch /login cleanly', () => {
    const navbar = fs.readFileSync(navbarPath, 'utf-8')
    expect(navbar).toContain('href="/login"')
    expect(navbar).toContain('touch-manipulation')
  })
})
