import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import fs from 'fs'
import path from 'path'

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  default: {
    user: { findUnique: vi.fn() },
    store: { findUnique: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
    order: { findMany: vi.fn(), aggregate: vi.fn() },
    returnRequest: { aggregate: vi.fn() },
  },
}))

vi.mock('@/lib/store-withdrawal-store', () => ({
  getStoreWithdrawals: vi.fn().mockResolvedValue([]),
  getTotalWithdrawn: vi.fn().mockResolvedValue(0),
}))

vi.mock('@/lib/withdrawal-security', () => ({
  checkBankAccountCooldown: vi.fn().mockResolvedValue({ isLocked: false }),
}))

vi.mock('@/lib/tax/tax-config-store', () => ({
  getTaxConfigData: vi.fn().mockReturnValue({ taxes: [] }),
  calculateActiveTaxesForOrder: vi
    .fn()
    .mockReturnValue({ totalTaxAmount: 0, items: [] }),
}))

import { auth } from '@/auth'
import prisma from '@/lib/db'
import { GET as financeGET } from '@/app/api/admin/finance/route'

describe('Finance Today Filter: Return & Refund Activity on Previous-Day Orders', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;(auth as any).mockResolvedValue({
      user: {
        id: 'store-admin-1',
        email: 'hafiyan@store.id',
        role: 'STORE_ADMIN',
        storeId: 'store-hafiyan',
      },
    })
    ;(prisma.store.findUnique as any).mockResolvedValue({
      id: 'store-hafiyan',
      name: 'Hafiyan Gadget',
      companyName: 'PT Hafiyan Gadget',
      taxId: '01.234.567.8-011.000',
      city: 'Jakarta Selatan',
      bankAccounts: [],
    })
    ;(prisma.store.findMany as any).mockResolvedValue([{ id: 'store-hafiyan' }])
    ;(prisma.order.aggregate as any).mockResolvedValue({
      _sum: { subtotal: 0, discountAmount: 0, commissionAmount: 0 },
      _count: { _all: 0 },
    })
    ;(prisma.returnRequest.aggregate as any).mockResolvedValue({
      _sum: { refundAmount: 0 },
    })
  })

  it('1. Menampilkan mutasi Pencairan Refund & Escrow pada filter Hari Ini untuk pesanan kemarin yang direfund/tukar unit hari ini', async () => {
    const yesterday = new Date('2026-12-09T07:26:00.000Z')
    const todayMorning = new Date('2026-12-10T03:06:00.000Z')
    const todayStart = '2026-12-09T17:00:00.000Z'
    const todayEnd = '2026-12-10T16:59:59.999Z'

    ;(prisma.order.findMany as any).mockResolvedValue([
      {
        id: 'order-multi-1',
        orderNumber: 'SPR-20261209-70594C26',
        status: 'SHIPPED',
        total: 17650000,
        subtotal: 17598000,
        discountAmount: 0,
        commissionAmount: 263970,
        commissionRate: 1.5,
        shippingCost: 12000,
        insuranceFee: 40000,
        tax: 0,
        taxDetails: [],
        courierCode: 'JNE',
        courierService: 'REG',
        trackingNumber: 'WYB-1796800678659',
        createdAt: yesterday,
        updatedAt: todayMorning,
        completedAt: null,
        user: { name: 'ASRock', email: 'buyer@test.com', phone: '081234' },
        store: {
          id: 'store-hafiyan',
          name: 'Hafiyan Gadget',
          companyName: 'PT Hafiyan Gadget',
        },
        payment: { method: 'BCA_VA', status: 'VERIFIED', notes: null },
        items: [
          {
            quantity: 1,
            price: 10000000,
            costPrice: 8000000,
            subtotal: 10000000,
            variantId: 'v1',
            variantName: 'Standar',
            product: {
              name: 'SEIN Samsung Galaxy S21 Plus 8/128GB',
              costPrice: 8000000,
              images: [],
              brand: 'Samsung',
              variants: [],
            },
          },
          {
            quantity: 1,
            price: 7598000,
            costPrice: 6000000,
            subtotal: 7598000,
            variantId: 'v2',
            variantName: '8/256GB',
            product: {
              name: 'SEIN Samsung Galaxy S21 Plus 8/256GB',
              costPrice: 6000000,
              images: [],
              brand: 'Samsung',
              variants: [],
            },
          },
        ],
        returnRequests: [
          {
            id: 'ret-refund-1',
            status: 'COMPLETED',
            type: 'REFUND',
            refundAmount: 10000000,
            reason: 'Fungsi Rusak',
            bankName: 'BCA',
            bankAccountNumber: '123456',
            bankAccountName: 'Hafiyan Al Muqaffi',
            createdAt: yesterday,
            updatedAt: todayMorning,
            resolvedAt: todayMorning,
          },
        ],
      },
    ])

    const req = new NextRequest(
      `http://localhost:3000/api/admin/finance?startDate=${encodeURIComponent(todayStart)}&endDate=${encodeURIComponent(todayEnd)}`
    )
    const res = await financeGET(req)
    expect(res.status).toBe(200)

    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.transactions.length).toBeGreaterThanOrEqual(2)

    // Security regression guard: storeWhereClause OR must NOT be overwritten by dateWhereClause OR
    const findManyCall = (prisma.order.findMany as any).mock.calls[0][0]
    expect(findManyCall.where.AND).toBeDefined()
    expect(findManyCall.where.AND).toHaveLength(2)
    expect(JSON.stringify(findManyCall.where.AND)).toContain('store-hafiyan')
    expect(JSON.stringify(findManyCall.where.AND)).toContain('returnRequests')

    const refundTx = json.transactions.find((t: any) =>
      String(t.id).startsWith('refund-')
    )
    expect(refundTx).toBeDefined()
    expect(refundTx.categoryLabel).toBe('Pencairan Refund')
    expect(refundTx.amount).toBe(10000000)

    const escrowTx = json.transactions.find((t: any) =>
      String(t.id).startsWith('escrow-')
    )
    expect(escrowTx).toBeDefined()
    expect(json.stats.escrowBalance).toBeGreaterThan(0)
  })

  it('2. Menampilkan mutasi Pencairan Refund untuk pesanan kemarin yang berstatus RETURNED hari ini', async () => {
    const yesterday = new Date('2026-12-09T07:26:00.000Z')
    const todayMorning = new Date('2026-12-10T03:06:00.000Z')
    const todayStart = '2026-12-09T17:00:00.000Z'
    const todayEnd = '2026-12-10T16:59:59.999Z'

    ;(prisma.order.findMany as any).mockResolvedValue([
      {
        id: 'order-ret-1',
        orderNumber: 'SPR-20261209-RETURN01',
        status: 'RETURNED',
        total: 10050000,
        subtotal: 10000000,
        discountAmount: 0,
        commissionAmount: 150000,
        commissionRate: 1.5,
        shippingCost: 10000,
        insuranceFee: 40000,
        tax: 0,
        taxDetails: [],
        courierCode: 'JNE',
        courierService: 'REG',
        trackingNumber: 'WYB-123',
        createdAt: yesterday,
        updatedAt: todayMorning,
        completedAt: null,
        user: { name: 'ASRock', email: 'buyer@test.com', phone: '081234' },
        store: {
          id: 'store-hafiyan',
          name: 'Hafiyan Gadget',
          companyName: 'PT Hafiyan Gadget',
        },
        payment: { method: 'BCA_VA', status: 'VERIFIED', notes: null },
        items: [],
        returnRequests: [
          {
            id: 'ret-1',
            status: 'COMPLETED',
            type: 'REFUND',
            refundAmount: 10000000,
            reason: 'Fungsi Rusak',
            bankName: 'BCA',
            bankAccountNumber: '123456',
            bankAccountName: 'Hafiyan',
            createdAt: yesterday,
            updatedAt: todayMorning,
            resolvedAt: todayMorning,
          },
        ],
      },
    ])

    const req = new NextRequest(
      `http://localhost:3000/api/admin/finance?startDate=${encodeURIComponent(todayStart)}&endDate=${encodeURIComponent(todayEnd)}`
    )
    const res = await financeGET(req)
    expect(res.status).toBe(200)

    const json = await res.json()
    const refundTx = json.transactions.find((t: any) =>
      String(t.id).startsWith('refund-')
    )
    expect(refundTx).toBeDefined()
    expect(refundTx.amount).toBe(10000000)
  })

  it('3. Query Reports API & Finance API menyertakan updatedAt retur/pengiriman serta returnRequests dalam filter tanggal', () => {
    const financeContent = fs.readFileSync(
      path.resolve('src/app/api/admin/finance/route.ts'),
      'utf8'
    )
    const reportsContent = fs.readFileSync(
      path.resolve('src/app/api/admin/reports/route.ts'),
      'utf8'
    )

    expect(financeContent).toContain('returnRequests: {')
    expect(financeContent).toContain('resolvedAt: { gte: s, lte: e }')
    expect(reportsContent).toContain('returnRequests: {')
    expect(reportsContent).toContain(
      'resolvedAt: { gte: startDate, lte: endDate }'
    )
  })
})
