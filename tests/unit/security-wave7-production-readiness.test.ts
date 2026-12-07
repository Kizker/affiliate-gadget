import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  escapeHtml,
  orderCreatedEmailTemplate,
  newDeviceSecurityEmailTemplate,
  orderComplainedEmailTemplate,
} from '@/lib/notifications/templates/email-templates'

describe('Security Wave 7 — Production Readiness (tokenVersion, Email Escaping, Atomic Stores, Dockerfile.ws, Dynamic Pages)', () => {
  it('1. escapeHtml dan template email men-escape HTML injection & memblokir javascript: href', () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'
    )

    const orderHtml = orderCreatedEmailTemplate({
      customerName: '<img src=x onerror=alert(1)>',
      orderNumber: 'ORD-1',
      totalFormatted: 'Rp 100.000',
      viewOrderUrl: 'javascript:alert(1)',
    })
    expect(orderHtml).not.toContain('<img src=x onerror=alert(1)>')
    expect(orderHtml).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(orderHtml).not.toContain('href="javascript:')

    const devHtml = newDeviceSecurityEmailTemplate({
      name: '<b>Hacker</b>',
      deviceLabel: '<script>evil()</script>',
      ipAddress: '1.2.3.4',
      loginTime: 'now',
      revokeUrl: 'javascript:evil()',
    })
    expect(devHtml).not.toContain('<script>evil()</script>')
    expect(devHtml).not.toContain('href="javascript:')

    const compHtml = orderComplainedEmailTemplate({
      customerName: 'User',
      orderNumber: 'ORD-2',
      complaintSubject: '<svg onload=alert(1)>',
      complaintDescription: '"><script>x</script>',
      viewOrderUrl: 'https://affiliategadget.id/orders',
    })
    expect(compHtml).not.toContain('<svg onload=alert(1)>')
    expect(compHtml).not.toContain('<script>x</script>')
  })

  it('2. Prisma schema & auth.ts mendukung tokenVersion untuk revokasi JWT instan', () => {
    const schema = fs.readFileSync(
      path.resolve('prisma/schema.prisma'),
      'utf-8'
    )
    expect(schema).toContain('tokenVersion')

    const authFile = fs.readFileSync(path.resolve('src/auth.ts'), 'utf-8')
    expect(authFile).toContain('tokenVersion: true')
    expect(authFile).toContain('token.tokenVersion !== dbTokenVersion')

    const revokeFile = fs.readFileSync(
      path.resolve('src/app/api/user/security/revoke-session/route.ts'),
      'utf-8'
    )
    expect(revokeFile).toContain('tokenVersion: { increment: 1 }')

    const pwFile = fs.readFileSync(
      path.resolve('src/app/api/user/password/route.ts'),
      'utf-8'
    )
    expect(pwFile).toContain('tokenVersion: { increment: 1 }')

    const forgotFile = fs.readFileSync(
      path.resolve('src/app/api/auth/forgot-password/route.ts'),
      'utf-8'
    )
    expect(forgotFile).toContain('tokenVersion: { increment: 1 }')
    expect(forgotFile).toContain('bcrypt.hash(newPassword, 12)')
  })

  it('3. Flat JSON stores menggunakan atomic write-temp-and-rename & crypto.randomBytes', () => {
    const deals = fs.readFileSync(
      path.resolve('src/lib/live-deals.ts'),
      'utf-8'
    )
    expect(deals).toContain('fs.renameSync(tmpFile, DEALS_FILE)')

    const tax = fs.readFileSync(
      path.resolve('src/lib/tax/tax-config-store.ts'),
      'utf-8'
    )
    expect(tax).toContain('fs.renameSync(tmpFile, TAX_STORE_FILE)')
    expect(tax).not.toContain('Math.random()')

    const twoFa = fs.readFileSync(
      path.resolve('src/lib/two-factor-store.ts'),
      'utf-8'
    )
    expect(twoFa).toContain('fs.renameSync(tempFile, dataFile)')
  })

  it('4. Dockerfile.ws tidak menjalankan chown -R lambat setelah pnpm install', () => {
    const dfWs = fs.readFileSync(path.resolve('Dockerfile.ws'), 'utf-8')
    const userPos = dfWs.indexOf('USER wsuser')
    const installPos = dfWs.indexOf('RUN pnpm install')
    expect(userPos).toBeGreaterThan(-1)
    expect(installPos).toBeGreaterThan(userPos)
    expect(dfWs).toContain('COPY --chown=wsuser:nodejs')
  })

  it('5. 4 halaman publik (rekomendasi, sewa-alat, sparepart, teknisi) memakai force-dynamic', () => {
    const pages = [
      'src/app/rekomendasi/page.tsx',
      'src/app/sewa-alat/page.tsx',
      'src/app/sparepart/page.tsx',
      'src/app/teknisi/page.tsx',
    ]
    for (const p of pages) {
      const code = fs.readFileSync(path.resolve(p), 'utf-8')
      expect(code).toContain("export const dynamic = 'force-dynamic'")
    }
  })
})
