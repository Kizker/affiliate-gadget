import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('Mobile Store Directory Clean Stats & Static Mobile Store Hero Banner', () => {
  it('1. mobile-store-directory-view.tsx tidak menampilkan angka ulasan palsu (1.4k ulasan) dan tag Official Flagship / Official Store', () => {
    const filePath = path.resolve(
      'src/components/store/mobile-store-directory-view.tsx'
    )
    const content = fs.readFileSync(filePath, 'utf8')

    expect(content).not.toContain('1.4k ulasan')
    expect(content).not.toContain('2.1k ulasan')
    expect(content).not.toContain('980 ulasan')
    expect(content).not.toContain('730 ulasan')
    expect(content).not.toContain('Official Flagship')
    expect(content).not.toContain('Official Store')
    expect(content).toContain('Number(store.totalReview) || 0')
    expect(content).toContain('`${actualReviewCount} ulasan`')
  })

  it('2. store-detail-client.tsx mobile hero banner tidak memakai 100lvh atau mask-image efek paralax/curtain saat scroll', () => {
    const filePath = path.resolve('src/app/toko/[slug]/store-detail-client.tsx')
    const content = fs.readFileSync(filePath, 'utf8')

    expect(content).not.toContain('100lvh')
    expect(content).not.toContain('mask-image')
    expect(content).toContain('content.hero.mobileImage')
  })
})
