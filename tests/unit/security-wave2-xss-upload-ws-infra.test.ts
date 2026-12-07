import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import fs from 'fs'
import path from 'path'

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi
    .fn()
    .mockResolvedValue({
      success: true,
      limit: 20,
      remaining: 19,
      resetInSeconds: 0,
    }),
  getClientIp: vi.fn().mockReturnValue('127.0.0.1'),
}))

import { auth } from '@/auth'
import { POST as uploadPost } from '@/app/api/upload/route'
import { GET as serveUploadGet } from '@/app/uploads/[...path]/route'
import { GET as liveThumbGet } from '@/app/api/live-streams/[id]/thumbnail/route'

describe('Security Wave 2 — Upload XSS, Path Traversal, Print XSS, WS & Infra Hardening', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('1. POST /api/upload menolak file .html / .svg meskipun Content-Type image/jpeg & diawali magic bytes JPEG', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { id: 'cust-1', role: 'CUSTOMER', email: 'c@test.com' },
    } as any)

    const polyglotBytes = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
      Buffer.from('<script>alert(1)</script>'),
    ])
    const formData = new FormData()
    formData.append(
      'file',
      new File([polyglotBytes], 'evil.html', { type: 'image/jpeg' })
    )
    formData.append('folder', 'reviews')

    const req = new NextRequest('http://localhost:3000/api/upload', {
      method: 'POST',
      body: formData,
    })
    const res = await uploadPost(req)
    expect(res.status).toBe(400)
  })

  it('2. POST /api/upload menolak CUSTOMER mengunggah ke folder admin-only seperti ads atau products', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { id: 'cust-1', role: 'CUSTOMER', email: 'c@test.com' },
    } as any)

    const formData = new FormData()
    formData.append(
      'file',
      new File([Buffer.from([0xff, 0xd8, 0xff, 0xe0])], 'photo.jpg', {
        type: 'image/jpeg',
      })
    )
    formData.append('folder', 'ads')

    const req = new NextRequest('http://localhost:3000/api/upload', {
      method: 'POST',
      body: formData,
    })
    const res = await uploadPost(req)
    expect(res.status).toBe(403)
  })

  it('3. GET /uploads/[...path] menolak path traversal & menolak menyajikan .svg/.html', async () => {
    const travRes = await serveUploadGet(
      new NextRequest('http://localhost:3000/uploads/../../.env'),
      { params: Promise.resolve({ path: ['..', '..', '.env'] }) }
    )
    expect(travRes.status).toBe(403)

    const svgRes = await serveUploadGet(
      new NextRequest('http://localhost:3000/uploads/reviews/evil.svg'),
      { params: Promise.resolve({ path: ['reviews', 'evil.svg'] }) }
    )
    expect(svgRes.status).toBe(403)

    const htmlRes = await serveUploadGet(
      new NextRequest('http://localhost:3000/uploads/reviews/evil.html'),
      { params: Promise.resolve({ path: ['reviews', 'evil.html'] }) }
    )
    expect(htmlRes.status).toBe(403)
  })

  it('4. GET /api/live-streams/[id]/thumbnail menolak path traversal stream ID & melakukan XML escaping', async () => {
    const travRes = await liveThumbGet(
      new NextRequest(
        'http://localhost:3000/api/live-streams/..%2F..%2F.env/thumbnail'
      ),
      { params: Promise.resolve({ id: '../../.env' }) }
    )
    expect(travRes.status).toBe(400)

    const thumbCode = fs.readFileSync(
      path.resolve('src/app/api/live-streams/[id]/thumbnail/route.ts'),
      'utf-8'
    )
    expect(thumbCode).toContain('function escapeXml')
    expect(thumbCode).toContain(
      "Content-Security-Policy': \"default-src 'none'; sandbox\""
    )
  })

  it('5. ThermalShippingLabel & TaxInvoiceModal melakukan HTML escaping sebelum doc.write', () => {
    const thermalCode = fs.readFileSync(
      path.resolve('src/components/shipping/thermal-shipping-label.tsx'),
      'utf-8'
    )
    expect(thermalCode).toContain('const escapeHtml =')
    expect(thermalCode).toContain('escapeHtml(data.destinationCustomer?.name')
    expect(thermalCode).toContain(
      'escapeHtml(data.destinationCustomer?.address'
    )

    const invoiceCode = fs.readFileSync(
      path.resolve('src/components/modals/tax-invoice-modal.tsx'),
      'utf-8'
    )
    expect(invoiceCode).toContain('const escapeHtml =')
    expect(invoiceCode).toContain('escapeHtml(buyerName)')
    expect(invoiceCode).toContain('escapeHtml(buyerAddress)')
  })

  it('6. Seluruh JSON-LD script pages melakukan escape < menjadi \\u003c', () => {
    const pages = [
      'src/app/gadget/[id]/page.tsx',
      'src/app/toko/[slug]/page.tsx',
      'src/app/servis/page.tsx',
      'src/app/toko/page.tsx',
      'src/app/rekomendasi/[id]/page.tsx',
      'src/app/page.tsx',
    ]
    for (const rel of pages) {
      const code = fs.readFileSync(path.resolve(rel), 'utf-8')
      expect(code).toContain(".replace(/</g, '\\\\u003c')")
    }
  })

  it('7. ws-server/index.ts menegakkan strict hostname origin check, DB broadcaster auth, maxPayload & clamp like', () => {
    const wsCode = fs.readFileSync(path.resolve('ws-server/index.ts'), 'utf-8')
    expect(wsCode).toContain('function isAllowedWsOrigin')
    expect(wsCode).toContain('async function verifyBroadcasterAuth')
    expect(wsCode).toContain('maxPayload: 16 * 1024')
    expect(wsCode).not.toContain("normOrigin.includes('affiliategadget')")
    expect(wsCode).not.toContain(
      "session.userName.toLowerCase().includes('admin')"
    )
    expect(wsCode).not.toContain('msg.payload?.isBroadcaster === true ||')
  })

  it('8. next.config.js menghilangkan wildcard hostname ** & mengaktifkan attachment disposition', () => {
    const nextCfg = fs.readFileSync(path.resolve('next.config.js'), 'utf-8')
    expect(nextCfg).toContain("contentDispositionType: 'attachment'")
    expect(nextCfg).not.toContain("hostname: '**'")
  })

  it('9. nginx/nginx.conf memblokir file aktif di /uploads/, tidak mengabaikan Set-Cookie cache, dan memasang rate limit /api/', () => {
    const nginxCfg = fs.readFileSync(path.resolve('nginx/nginx.conf'), 'utf-8')
    expect(nginxCfg).toContain(
      'location ~* ^/uploads/.*\\.(html?|svg|js|mjs|xhtml|xml|php)$'
    )
    expect(nginxCfg).toContain('limit_req zone=general_api')
    expect(nginxCfg).toContain(
      'login|register|forgot-password|checkout|cart|order-confirmation'
    )
    expect(nginxCfg).not.toContain('proxy_ignore_headers Set-Cookie')
  })
})
