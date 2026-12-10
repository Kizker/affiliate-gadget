import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import fs from 'fs'
import path from 'path'
import prisma from '@/lib/db'
import { GET as financeHandler } from '@/app/api/admin/finance/route'

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

describe('Store Finance Unified Sale Mutation (No Split Deduction Rows)', () => {
  const mockStore = {
    id: 'store-jaksel',
    name: 'Hafiyan Gadget',
    companyName: 'PT Hafiyan Gadget',
    taxId: '01.000.000.0-000.000',
    city: 'Jakarta Selatan',
    phone: '08123456789',
    whatsapp: '628123456789',
    bankAccountUpdatedAt: null,
    isActive: true,
    bankAccounts: [
      {
        id: 'bank-1',
        storeId: 'store-jaksel',
        bankName: 'Bank Mandiri',
        accountNumber: '1140033614788',
        accountName: 'PT Hafiyan Gadget',
        isPrimary: true,
      },
    ],
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('1. Store Admin finance emits single SALE mutation with netStoreAmount and all deductions in breakdown', async () => {
    const { auth } = await import('@/auth')
    vi.mocked(auth).mockResolvedValue({
      user: {
        id: 'usr-store-1',
        name: 'Sket',
        email: 'sket@test.com',
        role: 'STORE_ADMIN',
        storeId: mockStore.id,
      },
    } as any)

    const order = {
      id: 'ord-1',
      orderNumber: 'SPR-20261210-51AF4D39',
      userId: 'cust-1',
      storeId: mockStore.id,
      status: 'COMPLETED',
      subtotal: 24997000,
      total: 25066994,
      discountAmount: 0,
      commissionRate: 2,
      commissionAmount: 499940,
      shippingCost: 20000,
      insuranceFee: 49994,
      tax: 0,
      taxDetails: [
        {
          id: 'pph22',
          shortName: 'PPh 22 (0.5%)',
          amount: 124985,
        },
      ],
      courierCode: 'JNE',
      courierService: 'REG',
      trackingNumber: 'WYB-1796884525331',
      createdAt: new Date(),
      updatedAt: new Date(),
      completedAt: new Date(),
      user: { name: 'ASRock', email: 'asrock@test.com', phone: '0811' },
      store: mockStore,
      payment: {
        method: 'MANDIRI_VA',
        status: 'VERIFIED',
        notes: 'MANDIRI_VA',
      },
      items: [
        {
          quantity: 1,
          price: 24997000,
          costPrice: 0,
          subtotal: 24997000,
          variantName: 'Standar',
          product: { name: 'Samsung S21 Ultra', images: [] },
        },
      ],
      returnRequests: [],
    }

    vi.spyOn(prisma.store, 'findUnique').mockResolvedValue(mockStore as any)
    vi.spyOn(prisma.store, 'findMany').mockResolvedValue([mockStore] as any)
    vi.spyOn(prisma.order, 'findMany').mockResolvedValue([order] as any)
    vi.spyOn(prisma.order, 'aggregate').mockResolvedValue({
      _sum: {
        subtotal: 24997000,
        discountAmount: 0,
        commissionAmount: 499940,
      },
      _count: { _all: 1 },
    } as any)
    vi.spyOn(prisma.returnRequest, 'aggregate').mockResolvedValue({
      _sum: { refundAmount: 0 },
    } as any)

    const req = new NextRequest('http://localhost:3000/api/admin/finance')
    const res = await financeHandler(req)
    expect(res.status).toBe(200)

    const json = await res.json()
    // 24.997.000 - 499.940 - 4.000 - 124.985 = 24.368.075
    const expectedNet = 24997000 - 499940 - 4000 - 124985

    expect(json.transactions).toHaveLength(1)
    const saleTx = json.transactions[0]
    expect(saleTx.id).toBe('sale-ord-1')
    expect(saleTx.category).toBe('SALE')
    expect(saleTx.type).toBe('INCOME')
    expect(saleTx.amount).toBe(expectedNet)

    // Tidak ada baris terpisah untuk FEE-, GW-, atau TAX-
    expect(
      json.transactions.some(
        (t: any) =>
          t.id.startsWith('fee-') ||
          t.id.startsWith('gw-') ||
          t.id.startsWith('tax-')
      )
    ).toBe(false)

    // Semua rincian potongan tetap ada di breakdown untuk dropdown
    expect(saleTx.breakdown.commissionAmount).toBe(499940)
    expect(saleTx.breakdown.gatewayFee).toBe(4000)
    expect(saleTx.breakdown.taxAmount).toBe(124985)
    expect(saleTx.breakdown.taxItems).toHaveLength(1)
    expect(saleTx.breakdown.netStoreAmount).toBe(expectedNet)
  })

  it('2. MutationsView removes Biaya Gateway tab and hides Bagi Hasil tab for Store Admin', () => {
    const mutationsViewPath = path.join(
      process.cwd(),
      'src/components/admin/finance/views/mutations-view.tsx'
    )
    const content = fs.readFileSync(mutationsViewPath, 'utf8')

    expect(content).not.toContain("{ key: 'GATEWAY', label: 'Biaya Gateway' }")
    expect(content).toContain('showCommissionTab')
    expect(content).toContain(
      "showCommissionTab\n                  ? [{ key: 'COMMISSION', label: 'Bagi Hasil' }]"
    )
  })
})
