import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

function walkTsxFiles(dir: string): string[] {
  const full = path.resolve(process.cwd(), dir)
  if (!fs.existsSync(full)) return []
  const res: string[] = []
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const p = path.join(full, entry.name)
    if (entry.isDirectory()) {
      res.push(...walkTsxFiles(path.relative(process.cwd(), p)))
    } else if (p.endsWith('.tsx')) {
      res.push(p)
    }
  }
  return res
}

describe('Superadmin 3-Color Tone (Black, Gray, Orange) & Variant Image Fullscreen Preview', () => {
  it('1. enforces strictly Black/Slate/White/Orange Tailwind palette across all superadmin & store admin pages and components', () => {
    const files = [
      ...walkTsxFiles('src/app/dashboard/admin'),
      ...walkTsxFiles('src/app/dashboard/after-sales'),
      ...walkTsxFiles('src/components/admin'),
      ...walkTsxFiles('src/components/dashboard'),
      path.resolve(
        process.cwd(),
        'src/components/live/live-stream-broadcaster.tsx'
      ),
      path.resolve(process.cwd(), 'src/components/live/live-chat-panel.tsx'),
      path.resolve(process.cwd(), 'src/components/live/live-product-pin.tsx'),
      path.resolve(
        process.cwd(),
        'src/components/live/live-stream-status-bar.tsx'
      ),
      path.resolve(process.cwd(), 'src/components/live/live-frame-guides.tsx'),
      path.resolve(
        process.cwd(),
        'src/components/chat/chat-template-modal.tsx'
      ),
      path.resolve(
        process.cwd(),
        'src/components/modals/tax-invoice-modal.tsx'
      ),
      path.resolve(
        process.cwd(),
        'src/components/shipping/thermal-shipping-label.tsx'
      ),
      path.resolve(
        process.cwd(),
        'src/components/shipping/check-resi-modal.tsx'
      ),
    ]
    expect(files.length).toBeGreaterThan(50)

    const offPaletteRe =
      /\b(?:bg|text|border|ring|from|via|to|shadow|fill|stroke|divide|accent)-(?:emerald|green|teal|amber|yellow|lime|blue|sky|cyan|indigo|purple|violet|fuchsia|pink|rose|red)(?:-\d+(?:\/\d+)?)?\b/g

    const violations: Array<{ file: string; matches: string[] }> = []
    for (const f of files) {
      const content = fs.readFileSync(f, 'utf-8')
      const matches = content.match(offPaletteRe)
      if (matches && matches.length > 0) {
        violations.push({
          file: path.relative(process.cwd(), f),
          matches: Array.from(new Set(matches)),
        })
      }
    }

    expect(violations).toEqual([])
  })

  it('2. store-table avoids horizontal clipping of Tangguhkan button on standard desktop viewports', () => {
    const tableContent = fs.readFileSync(
      path.resolve(
        process.cwd(),
        'src/components/admin/mitras/store-table.tsx'
      ),
      'utf-8'
    )
    expect(tableContent).toContain('min-w-[900px]')
    expect(tableContent).not.toContain('min-w-[1080px]')
  })

  it('3. products/new desktop & mobile and products/[id]/edit show clickable small variant preview opening Etalase-style ProductGalleryLightbox', () => {
    const newPage = fs.readFileSync(
      path.resolve(
        process.cwd(),
        'src/app/dashboard/admin/products/new/page.tsx'
      ),
      'utf-8'
    )
    const mobileNew = fs.readFileSync(
      path.resolve(
        process.cwd(),
        'src/components/admin/products/product-new-mobile-view.tsx'
      ),
      'utf-8'
    )
    const editPage = fs.readFileSync(
      path.resolve(
        process.cwd(),
        'src/app/dashboard/admin/products/[id]/edit/page.tsx'
      ),
      'utf-8'
    )

    expect(newPage).toContain('ProductGalleryLightbox')
    expect(newPage).toContain('openVariantLightbox')
    expect(newPage).toContain('onPreviewVariantImage={openVariantLightbox}')
    expect(newPage).toContain('alt={`Foto Varian ${i + 1}`}')
    expect(newPage).toContain('Klik untuk melihat foto ukuran penuh')

    expect(mobileNew).toContain('onPreviewVariantImage')
    expect(mobileNew).toContain('Klik untuk melihat foto ukuran penuh')

    expect(editPage).toContain('ProductGalleryLightbox')
    expect(editPage).toContain('openVariantLightbox')
    expect(editPage).toContain('Klik untuk melihat foto ukuran penuh')
  })
})
