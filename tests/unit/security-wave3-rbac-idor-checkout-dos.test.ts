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
  getClientIp: vi.fn().mockReturnValue('203.0.113.5'),
}))

import { auth } from '@/auth'
import prisma from '@/lib/db'
import { extractClientIp } from '@/lib/login-security'
import { POST as adminProductPost } from '@/app/api/admin/products/route'
import { GET as etalaseDetailGet } from '@/app/api/admin/etalase/[id]/route'
import {
  GET as adDetailGet,
  PATCH as adDetailPatch,
} from '@/app/api/admin/ads/[id]/route'
import { GET as adminUsersGet } from '@/app/api/admin/users/route'
import { GET as adminFinanceGet } from '@/app/api/admin/finance/route'
import { GET as adminReportsGet } from '@/app/api/admin/reports/route'
import { GET as returnDetailGet } from '@/app/api/returns/[id]/route'
import { GET as orderDetailGet } from '@/app/api/orders/[orderId]/route'
import { GET as trackingGet } from '@/app/api/shipping/tracking/[orderId]/route'
import { GET as regionsGet } from '@/app/api/regions/route'

describe('Security Wave 3 — Cross-Tenant RBAC, IDOR, Checkout, Tracking & DoS Hardening', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('1. POST /api/admin/products mengunci STORE_ADMIN ke storeId miliknya (blokir cross-tenant injection via body.storeId)', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: {
        id: 'sa-a',
        role: 'STORE_ADMIN',
        storeId: 'store-A',
        email: 'a@store.com',
      },
    } as any)

    const createSpy = vi
      .spyOn(prisma.product, 'create')
      .mockResolvedValueOnce({ id: 'prod-1', storeId: 'store-A' } as any)

    const req = new NextRequest('http://localhost:3000/api/admin/products', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Fake Rp 1 Phone',
        category: 'Smartphone',
        price: 1,
        stock: 10,
        storeId: 'store-B-VICTIM',
      }),
    })

    const res = await adminProductPost(req)
    expect(res.status).toBe(201)
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ storeId: 'store-A' }),
      })
    )
  })

  it('2. GET /api/admin/etalase/[id] & GET /api/admin/ads/[id] menolak CUSTOMER (403)', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { id: 'cust-1', role: 'CUSTOMER', email: 'c@test.com' },
    } as any)

    const etaRes = await etalaseDetailGet(
      new Request('http://localhost:3000/api/admin/etalase/eta-1'),
      { params: Promise.resolve({ id: 'eta-1' }) }
    )
    expect(etaRes.status).toBe(403)

    const adRes = await adDetailGet(
      new NextRequest('http://localhost:3000/api/admin/ads/ad-1'),
      { params: Promise.resolve({ id: 'ad-1' }) }
    )
    expect(adRes.status).toBe(403)
  })

  it('3. PATCH /api/admin/ads/[id] menolak STORE_ADMIN melakukan action: extend (self-activate iklan gratis)', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: {
        id: 'sa-1',
        role: 'STORE_ADMIN',
        storeId: 'store-1',
        email: 'sa@store.com',
      },
    } as any)
    vi.spyOn(prisma.internalAd, 'findUnique').mockResolvedValueOnce({
      id: 'ad-1',
      storeId: 'store-1',
      status: 'REJECTED',
      isActive: false,
    } as any)

    const req = new NextRequest('http://localhost:3000/api/admin/ads/ad-1', {
      method: 'PATCH',
      body: JSON.stringify({ action: 'extend', days: 9999 }),
    })
    const res = await adDetailPatch(req, {
      params: Promise.resolve({ id: 'ad-1' }),
    })
    expect(res.status).toBe(403)
  })

  it('4. Strict RBAC: STORE_ADMIN ditolak di /api/admin/users, STORE_SALES di /api/admin/finance, ADMIN di /api/admin/reports', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'sa-1', role: 'STORE_ADMIN', storeId: 'store-1' },
    } as any)
    const uRes = await adminUsersGet(
      new NextRequest('http://localhost:3000/api/admin/users')
    )
    expect(uRes.status).toBe(403)

    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'sales-1', role: 'STORE_SALES', storeId: 'store-1' },
    } as any)
    const fRes = await adminFinanceGet(
      new NextRequest('http://localhost:3000/api/admin/finance')
    )
    expect(fRes.status).toBe(403)

    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'adm-1', role: 'ADMIN' },
    } as any)
    const rRes = await adminReportsGet(
      new NextRequest('http://localhost:3000/api/admin/reports')
    )
    expect(rRes.status).toBe(403)
  })

  it('5. GET /api/returns/[id] menolak MITRA/TECHNICIAN & GET /api/orders/[orderId] menolak AFTER_SALES tanpa grup (404)', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'mitra-1', role: 'MITRA' },
    } as any)
    vi.spyOn(prisma.returnRequest, 'findUnique').mockResolvedValueOnce({
      id: 'ret-1',
      userId: 'cust-victim',
      storeId: 'store-1',
      bankAccountNumber: '1234567890',
      order: { storeId: 'store-1', items: [] },
    } as any)

    const retRes = await returnDetailGet(
      new NextRequest('http://localhost:3000/api/returns/ret-1'),
      { params: Promise.resolve({ id: 'ret-1' }) }
    )
    expect(retRes.status).toBe(404)

    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'as-unassigned', role: 'AFTER_SALES' },
    } as any)
    vi.spyOn(prisma.storeGroup, 'findMany').mockResolvedValueOnce([] as any)

    const ordRes = await orderDetailGet(
      new NextRequest('http://localhost:3000/api/orders/ord-any'),
      { params: Promise.resolve({ orderId: 'ord-any' }) }
    )
    expect(ordRes.status).toBe(404)
  })

  it('6. GET /api/shipping/tracking/[orderId] menolak akses anonim tanpa login (401)', async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as any)
    const res = await trackingGet(
      new NextRequest('http://localhost:3000/api/shipping/tracking/ord-1'),
      { params: Promise.resolve({ orderId: 'ord-1' }) }
    )
    expect(res.status).toBe(401)
  })

  it('7. GET /api/regions menolak path traversal & parameter non-numerik (400)', async () => {
    const res = await regionsGet(
      new NextRequest(
        'http://localhost:3000/api/regions?type=regencies&provinceId=../../etc/passwd'
      )
    )
    expect(res.status).toBe(400)
  })

  it('8. extractClientIp memprioritaskan X-Real-IP & elemen kanan X-Forwarded-For (anti IP spoofing)', () => {
    const spoofedHeaders = new Headers({
      'x-forwarded-for': '1.2.3.4, 203.0.113.99',
      'x-real-ip': '203.0.113.99',
    })
    expect(extractClientIp({ headers: spoofedHeaders })).toBe('203.0.113.99')

    const xffOnlyHeaders = new Headers({
      'x-forwarded-for': '10.0.0.1, 198.51.100.77',
    })
    expect(extractClientIp({ headers: xffOnlyHeaders })).toBe('198.51.100.77')
  })

  it('9. Checkout memverifikasi kepemilikan addressId & stok varian secara atomik, dan Excel import membatasi size/row serta scope etalase', () => {
    const checkoutCode = fs.readFileSync(
      path.resolve('src/app/api/checkout/route.ts'),
      'utf-8'
    )
    expect(checkoutCode).toContain('getClientIp(request.headers)')
    expect(checkoutCode).toContain('{ id: addressId, userId: session.user.id }')
    expect(checkoutCode).toContain('tx.productVariant.updateMany')

    const importCode = fs.readFileSync(
      path.resolve('src/app/api/admin/products/import-excel/route.ts'),
      'utf-8'
    )
    expect(importCode).toContain('MAX_EXCEL_BYTES')
    expect(importCode).toContain('worksheet.rowCount > 5000')
    expect(importCode).toContain('storeId: storeScope')
  })
})
