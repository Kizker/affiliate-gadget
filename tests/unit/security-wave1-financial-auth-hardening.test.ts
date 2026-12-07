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

vi.mock('@/lib/midtrans', () => ({
  checkMidtransTransactionStatus: vi.fn(),
  verifyMidtransSignature: vi.fn().mockReturnValue(true),
}))

import { auth } from '@/auth'
import prisma from '@/lib/db'
import { checkMidtransTransactionStatus } from '@/lib/midtrans'
import { validateAccountNameMatch } from '@/lib/withdrawal-security'
import { GET as paymentStatusGet } from '@/app/api/payment/status/route'
import {
  POST as liveDealPost,
  DELETE as liveDealDelete,
} from '@/app/api/live-streams/[id]/deals/route'
import { POST as onboardingPost } from '@/app/api/admin/onboarding/route'
import { POST as storeDataPost } from '@/app/api/auth/register/store-data/route'
import { POST as login2FaPost } from '@/app/api/auth/login-2fa/route'
import { PATCH as orderStatusPatch } from '@/app/api/orders/[orderId]/status/route'
import { POST as mitraApprovePost } from '@/app/api/admin/mitras/approve/route'
import { DELETE as mitraDelete } from '@/app/api/admin/mitras/[id]/route'

describe('Security Wave 1 — Financial & Auth Hardening Regression Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('1. GET /api/payment/status memblokir IDOR lintas customer & free-order midtransOrderId exploit', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { id: 'attacker-1', role: 'CUSTOMER', email: 'atk@test.com' },
    } as any)

    // 1a. Cross-user order IDOR -> 404
    vi.spyOn(prisma.order, 'findFirst').mockResolvedValueOnce({
      id: 'ord-victim',
      orderNumber: 'SPR-20261207-VICTIM01',
      userId: 'victim-1',
      storeId: 'store-1',
      status: 'PENDING_PAYMENT',
      total: 25000000,
      payment: { id: 'pay-1', status: 'PENDING', notes: null },
    } as any)

    const idorReq = new NextRequest(
      'http://localhost:3000/api/payment/status?orderId=ord-victim'
    )
    const idorRes = await paymentStatusGet(idorReq)
    expect(idorRes.status).toBe(404)

    // 1b. Attacker owns expensive order (25jt) but supplies settled cheap midtransOrderId (10rb)
    vi.spyOn(prisma.order, 'findFirst').mockResolvedValueOnce({
      id: 'ord-expensive',
      orderNumber: 'SPR-20261207-EXP25JT',
      userId: 'attacker-1',
      storeId: 'store-1',
      status: 'PENDING_PAYMENT',
      total: 25000000,
      createdAt: new Date(),
      payment: {
        id: 'pay-exp',
        status: 'PENDING',
        notes: JSON.stringify({
          midtransOrderId: 'SPR-20261207-EXP25JT-QRIS-1111',
        }),
      },
    } as any)

    vi.mocked(checkMidtransTransactionStatus).mockResolvedValueOnce({
      order_id: 'SPR-20261207-CHEAP10K-QRIS-9999',
      transaction_status: 'settlement',
      gross_amount: '10000.00',
    } as any)

    const updateSpy = vi.spyOn(prisma, '$transaction')
    const spoofReq = new NextRequest(
      'http://localhost:3000/api/payment/status?orderId=ord-expensive&midtransOrderId=SPR-20261207-CHEAP10K-QRIS-9999'
    )
    const spoofRes = await paymentStatusGet(spoofReq)
    const spoofJson = await spoofRes.json()

    // Must NOT use attacker's spoofed midtransOrderId and must NOT mark order PAID
    expect(checkMidtransTransactionStatus).toHaveBeenCalledWith(
      'SPR-20261207-EXP25JT-QRIS-1111'
    )
    expect(spoofJson.isPaid).toBe(false)
    expect(updateSpy).not.toHaveBeenCalled()
  })

  it('2. /api/live-streams/[id]/deals menolak CUSTOMER membuat deal Rp 1 & menolak DELETE anonim', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'cust-1', role: 'CUSTOMER', email: 'c@test.com' },
    } as any)

    const postReq = new NextRequest(
      'http://localhost:3000/api/live-streams/stream-1/deals',
      {
        method: 'POST',
        body: JSON.stringify({
          productId: 'prod-iphone',
          originalPrice: 25000000,
          discountPrice: 1,
        }),
      }
    )
    const postRes = await liveDealPost(postReq, {
      params: Promise.resolve({ id: 'stream-1' }),
    })
    expect(postRes.status).toBe(403)

    // Unauthenticated DELETE -> 401
    vi.mocked(auth).mockResolvedValueOnce(null as any)
    const delReq = new NextRequest(
      'http://localhost:3000/api/live-streams/stream-1/deals',
      { method: 'DELETE' }
    )
    const delRes = await liveDealDelete(delReq, {
      params: Promise.resolve({ id: 'stream-1' }),
    })
    expect(delRes.status).toBe(401)
  })

  it('3. POST /api/admin/onboarding menolak CUSTOMER mempromosikan diri jadi STORE_ADMIN (403)', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'cust-1', role: 'CUSTOMER', email: 'c@test.com' },
    } as any)
    vi.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({
      id: 'cust-1',
      name: 'Customer',
      email: 'c@test.com',
      phone: '081234567890',
      role: 'CUSTOMER',
      isActive: true,
      mitraStatus: null,
      storeId: null,
    } as any)

    const req = new NextRequest('http://localhost:3000/api/admin/onboarding', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Toko Palsu',
        companyName: 'PT Palsu',
        address: 'Jl. Palsu No 123 Jakarta',
        city: 'Jakarta',
        province: 'DKI Jakarta',
        phone: '081234567890',
      }),
    })
    const res = await onboardingPost(req)
    expect(res.status).toBe(403)
  })

  it('4. POST /api/auth/register/store-data menolak request anonim dengan body.userId (401)', async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as any)
    const req = new NextRequest(
      'http://localhost:3000/api/auth/register/store-data',
      {
        method: 'POST',
        body: JSON.stringify({
          userId: 'victim-store-admin',
          storeName: 'Hijacked',
        }),
      }
    )
    const res = await storeDataPost(req)
    expect(res.status).toBe(401)
  })

  it('5. POST /api/auth/login-2fa memblokir cross-account identifierUsed bypass (403)', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: 'victim-1',
      email: 'victim@example.com',
      phone: '081200001111',
      role: 'CUSTOMER',
    } as any)

    const req = new NextRequest('http://localhost:3000/api/auth/login-2fa', {
      method: 'POST',
      body: JSON.stringify({
        action: 'verify',
        email: 'victim@example.com',
        identifierUsed: 'attacker@evil.com',
        otp: '123456',
      }),
    })
    const res = await login2FaPost(req)
    expect(res.status).toBe(403)
  })

  it('6. PATCH /api/orders/[orderId]/status menolak STORE_ADMIN mengubah PENDING_PAYMENT langsung jadi COMPLETED', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: {
        id: 'sa-1',
        email: 'sa@store.com',
        role: 'STORE_ADMIN',
        storeId: 'store-1',
      },
    } as any)
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: 'sa-1',
      email: 'sa@store.com',
      role: 'STORE_ADMIN',
      storeId: 'store-1',
    } as any)
    vi.spyOn(prisma.order, 'findUnique').mockResolvedValueOnce({
      id: 'ord-1',
      storeId: 'store-1',
      status: 'PENDING_PAYMENT',
      items: [],
      user: { name: 'Buyer', email: 'b@test.com' },
      store: { name: 'Store 1' },
    } as any)

    const req = new NextRequest(
      'http://localhost:3000/api/orders/ord-1/status',
      {
        method: 'PATCH',
        body: JSON.stringify({ status: 'COMPLETED' }),
      }
    )
    const res = await orderStatusPatch(req, {
      params: Promise.resolve({ orderId: 'ord-1' }),
    })
    expect(res.status).toBe(403)
  })

  it('7. validateAccountNameMatch memblokir bypass nama rekening 1 huruf ("A")', () => {
    const res = validateAccountNameMatch('PT A', 'PT Gadget Jaya Sentosa', {
      bypass: false,
    })
    expect(res.isValid).toBe(false)
    expect(res.similarityScore).toBeLessThan(0.7)

    // Nama valid masih tetap lulus
    const validRes = validateAccountNameMatch(
      'PT Gadget Jaya Sentosa',
      'PT Gadget Jaya Sentosa',
      { bypass: false }
    )
    expect(validRes.isValid).toBe(true)
  })

  it('8. Admin mitra approve & delete menolak menyentuh target SUPER_ADMIN (403)', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: {
        id: 'admin-1',
        role: 'ADMIN',
        email: 'admin@affiliategadget.com',
      },
    } as any)

    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: 'super-1',
      role: 'SUPER_ADMIN',
      email: 'superadmin@affiliategadget.com',
    } as any)

    const delReq = new NextRequest(
      'http://localhost:3000/api/admin/mitras/user_super-1',
      { method: 'DELETE' }
    )
    const delRes = await mitraDelete(delReq, {
      params: Promise.resolve({ id: 'user_super-1' }),
    })
    expect(delRes.status).toBe(403)

    vi.spyOn(
      (prisma as any).storeApplication,
      'findFirst'
    ).mockResolvedValueOnce(null)
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: 'super-1',
      role: 'SUPER_ADMIN',
      email: 'superadmin@affiliategadget.com',
    } as any)

    const appReq = new NextRequest(
      'http://localhost:3000/api/admin/mitras/approve',
      {
        method: 'POST',
        body: JSON.stringify({ userId: 'super-1' }),
      }
    )
    const appRes = await mitraApprovePost(appReq)
    expect(appRes.status).toBe(403)
  })

  it('9. Tidak ada lagi kebocoran whatsappUrl di 5 endpoint OTP & password select aman di user/profile', () => {
    const otpRoutes = [
      'src/app/api/auth/login-2fa/route.ts',
      'src/app/api/user/profile/route.ts',
      'src/app/api/user/password/route.ts',
      'src/app/api/user/security/route.ts',
      'src/app/api/admin/profile/route.ts',
    ]
    for (const rel of otpRoutes) {
      const code = fs.readFileSync(path.resolve(rel), 'utf-8')
      expect(code).not.toContain('whatsappUrl:')
      expect(code).not.toMatch(/,\s*whatsappUrl\b/)
    }

    const userProfileCode = fs.readFileSync(
      path.resolve('src/app/api/user/profile/route.ts'),
      'utf-8'
    )
    expect(userProfileCode).toContain('select: safeUserSelect')

    const verifyOtpCode = fs.readFileSync(
      path.resolve('src/app/api/auth/verify-otp/route.ts'),
      'utf-8'
    )
    expect(verifyOtpCode).not.toContain(': undefined }')
  })

  it('10. src/auth.ts tidak menerima role/storeId dari client session update & middleware melindungi after-sales dari customer', () => {
    const authCode = fs.readFileSync(path.resolve('src/auth.ts'), 'utf-8')
    expect(authCode).not.toContain('if (updateData.role !== undefined)')
    expect(authCode).not.toContain('if (updateData.storeId !== undefined)')

    const mwCode = fs.readFileSync(path.resolve('src/middleware.ts'), 'utf-8')
    expect(mwCode).toContain('isExplicitlyAllowedSubRoute')
    expect(mwCode).toContain('isAfterSalesRoute')
    expect(mwCode).toContain('isAllowedHost')
  })
})
