import { describe, it, expect } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'

describe('Mobile Bottom Nav Floating Glass Always-Visible Dock', () => {
  const navPath = path.resolve(
    process.cwd(),
    'src/components/layouts/mobile-bottom-nav.tsx'
  )
  const cssPath = path.resolve(process.cwd(), 'src/styles/globals.css')

  it('memvalidasi navbar bawah selalu tampil tanpa auto-hide saat scroll', () => {
    const content = fs.readFileSync(navPath, 'utf-8')

    // Tidak menyembunyikan navbar saat scroll
    expect(content).not.toContain('mobile-bottom-nav-hidden')
    expect(content).not.toContain('SCROLL_DOWN_THRESHOLD')
    expect(content).not.toContain("addEventListener('scroll'")

    // Selalu visible dan floating glass icon-only
    expect(content).toContain(
      'mobile-bottom-nav-fixed mobile-bottom-nav-visible'
    )
    expect(content).toContain('pointer-events-none')
    expect(content).toContain('pointer-events-auto')
    expect(content).toContain('rounded-full')
    expect(content).toContain('backdrop-blur-xl')
  })

  it('memvalidasi CSS hardware compositor di globals.css', () => {
    const css = fs.readFileSync(cssPath, 'utf-8')

    expect(css).toContain('.mobile-bottom-nav-fixed')
    expect(css).toContain('will-change: transform')
    expect(css).toContain('.mobile-bottom-nav-visible')
    expect(css).toContain('transform: translate3d(0, 0, 0) !important')
  })
})
