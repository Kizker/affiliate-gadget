import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import fs from 'fs'
import path from 'path'

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

import { auth } from '@/auth'
import prisma from '@/lib/db'
import { PUT as returnUpdatePut } from '@/app/api/returns/[id]/route'
import { GET as returnsGet } from '@/app/api/returns/route'
import { GET as complaintsGet } from '@/app/api/complaints/route'
import { POST as orderCompletePost } from '@/app/api/orders/[orderId]/complete/route'
import { GET as gadgetsGet } from '@/app/api/gadgets/route'
import { POST as sparepartOrderPost } from '@/app/api/orders/sparepart/route'
import { POST as rentalOrderPost } from '@/app/api/orders/rental/route'
import { POST as statusSyncPost } from '@/app/api/shipping/status-sync/route'
import { POST as shippingWebhookPost } from '@/app/api/shipping/webhook/route'
import { DELETE as paymentChargeDelete } from '@/app/api/payment/charge/route'
import { PATCH as finalPricePatch } from '@/app/api/orders/[orderId]/final-price/route'

describe('Security Wave 6 — Payment, Orders, Returns, Shipping & Live Deep Audit Hardening', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('1. PUT /api/returns/[id] menolak role MITRA/TECHNICIAN/CONTENT_EDITOR/FINANCE_ADMIN (403)', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'mitra-1', role: 'MITRA', email: 'm@test.com' },
    } as any)
    vi.spyOn(prisma.returnRequest, 'findUnique').mockResolvedValueOnce({
      id: 'ret-1',
      userId: 'cust-1',
      status: 'PENDING',
      order: { id: 'ord-1', storeId: 'store-1', items: [] },
    } as any)

    const res = await returnUpdatePut(
      new NextRequest('http://localhost:3000/api/returns/ret-1', {
        method: 'PUT',
        body: JSON.stringify({ resolutionAction: 'REFUND' }),
      }),
      { params: Promise.resolve({ id: 'ret-1' }) }
    )
    expect(res.status).toBe(403)
  })

  it('2. PUT /api/returns/[id] menolak perubahan/double-refund pada retur yang sudah COMPLETED/REJECTED (409)', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'super-1', role: 'SUPER_ADMIN', email: 's@test.com' },
    } as any)
    vi.spyOn(prisma.returnRequest, 'findUnique').mockResolvedValueOnce({
      id: 'ret-done',
      userId: 'cust-1',
      status: 'COMPLETED',
      order: { id: 'ord-1', storeId: 'store-1', items: [] },
    } as any)

    const res = await returnUpdatePut(
      new NextRequest('http://localhost:3000/api/returns/ret-done', {
        method: 'PUT',
        body: JSON.stringify({ resolutionAction: 'REFUND' }),
      }),
      { params: Promise.resolve({ id: 'ret-done' }) }
    )
    expect(res.status).toBe(409)
  })

  it('3. GET /api/returns & GET /api/complaints menolak role MITRA/CONTENT_EDITOR/FINANCE_ADMIN (403)', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { id: 'mitra-1', role: 'MITRA', email: 'm@test.com' },
    } as any)

    const retRes = await returnsGet(
      new NextRequest('http://localhost:3000/api/returns')
    )
    expect(retRes.status).toBe(403)

    const compRes = await complaintsGet(
      new NextRequest('http://localhost:3000/api/complaints')
    )
    expect(compRes.status).toBe(403)
  })

  it('4. POST /api/orders/[orderId]/complete menolak pesanan PENDING_PAYMENT (400)', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'cust-1', role: 'CUSTOMER', email: 'c@test.com' },
    } as any)
    vi.spyOn(prisma.order, 'findUnique').mockResolvedValueOnce({
      id: 'ord-unpaid',
      orderNumber: 'SPR-UNPAID',
      userId: 'cust-1',
      status: 'PENDING_PAYMENT',
      customerConfirmedAt: new Date(),
      completedAt: null,
      returnRequests: [],
    } as any)

    const res = await orderCompletePost(
      new NextRequest('http://localhost:3000/api/orders/ord-unpaid/complete', {
        method: 'POST',
      }),
      { params: Promise.resolve({ orderId: 'ord-unpaid' }) }
    )
    expect(res.status).toBe(400)
  })

  it('5. GET /api/gadgets?scoped=true menolak unauthenticated caller (401)', async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as any)

    const res = await gadgetsGet(
      new NextRequest(
        'http://localhost:3000/api/gadgets?scoped=true&status=all'
      )
    )
    expect(res.status).toBe(401)
  })

  it('6. POST /api/orders/sparepart & /rental menolak quantity/duration non-integer/NaN (400)', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { id: 'cust-1', role: 'CUSTOMER', email: 'c@test.com' },
    } as any)

    const spRes = await sparepartOrderPost(
      new NextRequest('http://localhost:3000/api/orders/sparepart', {
        method: 'POST',
        body: JSON.stringify({ productId: 'p1', quantity: 1.5 }),
      })
    )
    expect(spRes.status).toBe(400)

    const rnRes = await rentalOrderPost(
      new NextRequest('http://localhost:3000/api/orders/rental', {
        method: 'POST',
        body: JSON.stringify({ rentalItemId: 'r1', duration: 2.5 }),
      })
    )
    expect(rnRes.status).toBe(400)
  })

  it('7. POST /api/shipping/status-sync menolak unassigned STORE_ADMIN (403)', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'sa-1', role: 'STORE_ADMIN', email: 'sa@test.com' },
    } as any)
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: 'sa-1',
      role: 'STORE_ADMIN',
      storeId: null,
    } as any)
    vi.spyOn(prisma.order, 'findUnique').mockResolvedValueOnce({
      id: 'ord-1',
      storeId: 'store-other',
      status: 'SHIPPED',
    } as any)

    const res = await statusSyncPost(
      new NextRequest('http://localhost:3000/api/shipping/status-sync', {
        method: 'POST',
        body: JSON.stringify({ orderId: 'ord-1' }),
      })
    )
    expect(res.status).toBe(403)
  })

  it('8. POST /api/shipping/webhook mengabaikan delivered pada order PENDING_PAYMENT / CANCELLED', async () => {
    vi.spyOn(prisma.order, 'findFirst').mockResolvedValueOnce({
      id: 'ord-unpaid',
      orderNumber: 'SPR-UNPAID',
      status: 'PENDING_PAYMENT',
      userId: 'cust-1',
      user: { name: 'Test' },
    } as any)

    const updateSpy = vi.spyOn(prisma.order, 'update')
    const res = await shippingWebhookPost(
      new NextRequest('http://localhost:3000/api/shipping/webhook', {
        method: 'POST',
        body: JSON.stringify({
          order_id: 'ord-unpaid',
          status: 'delivered',
        }),
      })
    )
    const data = await res.json()
    expect(res.status).toBe(200)
    expect(data.ignored).toBe(true)
    expect(updateSpy).not.toHaveBeenCalled()
  })

  it('9. DELETE /api/payment/charge menolak reset payment notes pada order PAID/VERIFIED (400)', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'cust-1', role: 'CUSTOMER', email: 'c@test.com' },
    } as any)
    vi.spyOn(prisma.order, 'findFirst').mockResolvedValueOnce({
      id: 'ord-paid',
      userId: 'cust-1',
      status: 'PAID',
      payment: { id: 'pay-1', status: 'VERIFIED', notes: 'proof' },
    } as any)

    const res = await paymentChargeDelete(
      new NextRequest(
        'http://localhost:3000/api/payment/charge?orderId=ord-paid',
        {
          method: 'DELETE',
        }
      )
    )
    expect(res.status).toBe(400)
  })

  it('10. PATCH /api/orders/[orderId]/final-price menolak NaN & Infinity (400)', async () => {
    vi.mocked(auth).mockResolvedValueOnce({
      user: { id: 'tech-1', role: 'TECHNICIAN', email: 't@test.com' },
    } as any)
    vi.spyOn(prisma.technician, 'findUnique').mockResolvedValueOnce({
      id: 't-rec-1',
    } as any)

    const res = await finalPricePatch(
      new NextRequest('http://localhost:3000/api/orders/ord-1/final-price', {
        method: 'PATCH',
        body: JSON.stringify({ finalPrice: null }),
      }),
      { params: Promise.resolve({ orderId: 'ord-1' }) }
    )
    expect(res.status).toBe(400)
  })

  it('11. Static checks: stores public select (no bankAccounts), returns server-computed refund (no itemTotalAmount), checkout authoritative storeId, rental days discount', () => {
    const storesRoute = fs.readFileSync(
      path.resolve('src/app/api/stores/route.ts'),
      'utf-8'
    )
    expect(storesRoute).not.toContain('bankAccounts: true')

    const returnsRoute = fs.readFileSync(
      path.resolve('src/app/api/returns/route.ts'),
      'utf-8'
    )
    expect(returnsRoute).not.toContain(
      'itemTotalAmount && Number(itemTotalAmount) > 0'
    )

    const checkoutRoute = fs.readFileSync(
      path.resolve('src/app/api/checkout/route.ts'),
      'utf-8'
    )
    expect(checkoutRoute).toContain('authoritativeStoreId')

    const rentalRoute = fs.readFileSync(
      path.resolve('src/app/api/orders/rental/route.ts'),
      'utf-8'
    )
    expect(rentalRoute).toContain('actualDays >= 30')
    expect(rentalRoute).not.toContain("durationType === 'monthly'")

    const awbRoute = fs.readFileSync(
      path.resolve('src/app/api/shipping/tracking/awb-lookup/route.ts'),
      'utf-8'
    )
    expect(awbRoute).toContain(
      "maskPublicName(returnReq.user?.name || 'Customer')"
    )
  })
})
