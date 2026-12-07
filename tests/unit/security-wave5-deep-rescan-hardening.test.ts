import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import fs from 'fs'
import path from 'path'

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

import { auth } from '@/auth'
import prisma from '@/lib/db'
import { verifyStepUpToken } from '@/lib/superadmin-stepup'
import { extractClientDeviceInfo } from '@/lib/device-fingerprint'
import { DELETE as liveStreamDelete } from '@/app/api/live-streams/[id]/route'
import { POST as orderConfirmPost } from '@/app/api/orders/[orderId]/confirm/route'
import {
  PATCH as voucherPatch,
  DELETE as voucherDelete,
} from '@/app/api/admin/vouchers/[id]/route'
import { POST as adminAdPost } from '@/app/api/admin/ads/route'
import { PUT as mitraAppPut } from '@/app/api/mitra/store-application/route'

describe('Security Wave 5 — Deep Re-Scan Hardening (RSC Leaks, Secrets, Live DELETE, Confirm, Chat, Voucher, XSS, Infra)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('1. DELETE /api/live-streams/[id] menolak CUSTOMER menghapus live stream (403)', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'cust-1', role: 'CUSTOMER', email: 'c@test.com' },
    } as any)

    const res = await liveStreamDelete(
      new NextRequest('http://localhost:3000/api/live-streams/stream-1', {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: 'stream-1' }) }
    )
    expect(res.status).toBe(403)
  })

  it('2. POST /api/orders/[orderId]/confirm menolak pesanan PENDING_PAYMENT (400)', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'cust-1', role: 'CUSTOMER', email: 'c@test.com' },
    } as any)
    vi.spyOn(prisma.order, 'findUnique').mockResolvedValueOnce({
      id: 'ord-unpaid',
      orderNumber: 'SPR-20261207-UNPAID01',
      userId: 'cust-1',
      status: 'PENDING_PAYMENT',
      customerConfirmedAt: null,
      items: [],
    } as any)

    const res = await orderConfirmPost(
      new NextRequest('http://localhost:3000/api/orders/ord-unpaid/confirm', {
        method: 'POST',
      }),
      { params: Promise.resolve({ orderId: 'ord-unpaid' }) }
    )
    expect(res.status).toBe(400)
  })

  it('3. PATCH/DELETE /api/admin/vouchers/[id] menolak unassigned STORE_ADMIN menyentuh voucher GLOBAL (storeId: null)', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: {
        id: 'sa-unassigned',
        role: 'STORE_ADMIN',
        storeId: null,
        email: 'new@store.com',
      },
    } as any)
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      storeId: null,
    } as any)
    vi.spyOn(prisma.voucher as any, 'findUnique').mockResolvedValue({
      id: 'v-global',
      code: 'SUPERGLOBAL',
      storeId: null,
      usedCount: 0,
    })

    const patchRes = await voucherPatch(
      new NextRequest('http://localhost:3000/api/admin/vouchers/v-global', {
        method: 'PATCH',
        body: JSON.stringify({ discountPercent: 99 }),
      }),
      { params: Promise.resolve({ id: 'v-global' }) }
    )
    expect(patchRes.status).toBe(404)

    const delRes = await voucherDelete(
      new NextRequest('http://localhost:3000/api/admin/vouchers/v-global', {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: 'v-global' }) }
    )
    expect(delRes.status).toBe(404)
  })

  it('4. POST /api/admin/ads menolak javascript: URI pada targetUrl & bannerUrl (400)', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'super-1', role: 'SUPER_ADMIN', email: 's@test.com' },
    } as any)

    const req = new NextRequest('http://localhost:3000/api/admin/ads', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Promo',
        placement: 'HOMEPAGE_HERO',
        bannerUrl: '/uploads/ads/banner.jpg',
        targetUrl: 'javascript:alert(1)',
      }),
    })
    const res = await adminAdPost(req)
    expect(res.status).toBe(400)
  })

  it('5. PUT /api/mitra/store-application menolak CUSTOMER (403)', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'cust-1', role: 'CUSTOMER', email: 'c@test.com' },
    } as any)
    vi.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({
      id: 'cust-1',
      role: 'CUSTOMER',
      mitraStatus: null,
      storeId: null,
    } as any)

    const res = await mitraAppPut(
      new NextRequest('http://localhost:3000/api/mitra/store-application', {
        method: 'PUT',
        body: JSON.stringify({ storeName: 'Fake' }),
      })
    )
    expect(res.status).toBe(403)
  })

  it('6. verifyStepUpToken tidak melempar RangeError pada UTF-8 multi-byte signature', () => {
    const payload = Buffer.from(
      JSON.stringify({ userId: 'u1', issuedAt: 1, expiresAt: 9999999999 })
    ).toString('base64url')
    const multiByteSig = 'é'.repeat(43)
    expect(() =>
      verifyStepUpToken(`${payload}.${multiByteSig}`, 'u1')
    ).not.toThrow()
    expect(verifyStepUpToken(`${payload}.${multiByteSig}`, 'u1')).toBe(false)
  })

  it('7. extractClientDeviceInfo memprioritaskan X-Real-IP & elemen kanan X-Forwarded-For', () => {
    const info = extractClientDeviceInfo(
      new Headers({
        'user-agent': 'Mozilla/5.0',
        'x-forwarded-for': '1.2.3.4, 198.51.100.88',
        'x-real-ip': '198.51.100.88',
      })
    )
    expect(info.ipAddress).toBe('198.51.100.88')
  })

  it('8. Tidak ada hardcoded credentials produksi/Neon/Biteship di scripts/ & prisma/, dan .dockerignore mengecualikan .env', () => {
    const filesToCheck = [
      'scripts/deploy-hostinger.cjs',
      'scripts/deploy-and-seed-live.cjs',
      'scripts/reset-live-fresh-zero.cjs',
      'prisma/copy-to-neon.ts',
      'prisma/fix-availability.ts',
      'scripts/test-biteship.cjs',
      'scripts/test-biteship-rates-full.cjs',
      'scripts/test-biteship-okujaksel.cjs',
    ]
    for (const rel of filesToCheck) {
      const code = fs.readFileSync(path.resolve(rel), 'utf-8')
      expect(code).not.toContain('AgProd2026Secure')
      expect(code).not.toContain('npg_A1RSuEpmTU2q')
      expect(code).not.toContain('biteship_test.eyJ')
    }

    const dockerignore = fs.readFileSync(path.resolve('.dockerignore'), 'utf-8')
    expect(dockerignore).toMatch(/^\.env$/m)
  })

  it('9. Public RSC loaders (store-data, etalase-db, gadget-data) tidak lagi menarik bankAccounts atau membocorkan costPrice', () => {
    const storeData = fs.readFileSync(
      path.resolve('src/lib/store-data.ts'),
      'utf-8'
    )
    expect(storeData).not.toContain('bankAccounts: true')
    expect(storeData).toContain('delete copy.costPrice')

    const etalaseDb = fs.readFileSync(
      path.resolve('src/lib/etalase-db.ts'),
      'utf-8'
    )
    expect(etalaseDb).not.toContain('bankAccounts: true')
    expect(etalaseDb).toContain('delete safeProd.costPrice')

    const gadgetData = fs.readFileSync(
      path.resolve('src/lib/gadget-data.ts'),
      'utf-8'
    )
    expect(gadgetData).not.toContain('bankAccounts: true')
    expect(gadgetData).toContain('delete product.costPrice')
  })

  it('10. Mitra chat tidak lagi mencocokkan businessName, Nginx bypass cache /live, dan CSP memiliki object-src none + base-uri self', () => {
    const adminRooms = fs.readFileSync(
      path.resolve('src/app/api/admin/chat/rooms/route.ts'),
      'utf-8'
    )
    expect(adminRooms).not.toContain(
      '"mitraName":"${myMitraProfile.businessName}"'
    )

    const nginx = fs.readFileSync(path.resolve('nginx/nginx.conf'), 'utf-8')
    expect(nginx).toContain('|resi|live)')

    const mw = fs.readFileSync(path.resolve('src/middleware.ts'), 'utf-8')
    expect(mw).toContain(
      "object-src 'none'; base-uri 'self'; form-action 'self'"
    )
  })
})
