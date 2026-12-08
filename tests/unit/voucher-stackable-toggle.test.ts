import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'fs'
import path from 'path'
import { NextRequest } from 'next/server'

const mockAuth = vi.fn()
const mockVoucherFindUnique = vi.fn()
const mockVoucherFindMany = vi.fn()
const mockVoucherUsageCount = vi.fn()

vi.mock('@/auth', () => ({
  auth: () => mockAuth(),
}))

vi.mock('@/lib/db', () => ({
  default: {
    voucher: {
      findUnique: (...args: unknown[]) => mockVoucherFindUnique(...args),
      findMany: (...args: unknown[]) => mockVoucherFindMany(...args),
    },
    voucherUsage: {
      count: (...args: unknown[]) => mockVoucherUsageCount(...args),
    },
  },
}))

import { POST as validateVoucherPOST } from '@/app/api/vouchers/validate/route'

describe('Voucher Stackable Toggle (Voucher dapat ditumpuk)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth.mockResolvedValue({ user: { id: 'cust-1', role: 'CUSTOMER' } })
    mockVoucherUsageCount.mockResolvedValue(0)
  })

  const makeVoucher = (overrides: Record<string, unknown> = {}) => ({
    id: 'v-1',
    code: 'NOSTK10',
    description: 'Promo Eksklusif',
    discountType: 'PERCENTAGE',
    discountPercent: 10,
    discountAmount: null,
    maxDiscountAmount: 500000,
    minimumPurchase: 0,
    totalQuota: 100,
    usedCount: 0,
    usagePerUser: 5,
    applicableOrderType: 'PRODUCT',
    storeId: null,
    store: null,
    isActive: true,
    isStackable: false,
    validFrom: new Date(Date.now() - 86400000),
    validUntil: new Date(Date.now() + 86400000),
    ...overrides,
  })

  it('1. Rejects applying a non-stackable voucher when another voucher is already applied', async () => {
    mockVoucherFindUnique.mockResolvedValue(
      makeVoucher({ code: 'NOSTK10', isStackable: false })
    )

    const req = new NextRequest('http://localhost:3000/api/vouchers/validate', {
      method: 'POST',
      body: JSON.stringify({
        code: 'NOSTK10',
        subtotal: 5000000,
        orderType: 'PRODUCT',
        appliedCodes: ['SUPERGADGET'],
      }),
    })

    const res = await validateVoucherPOST(req)
    const data = await res.json()

    expect(data.valid).toBe(false)
    expect(data.code).toBe('VOUCHER_NOT_STACKABLE')
    expect(data.reason).toBe('Voucher tidak dapat ditumpuk')
  })

  it('2. Rejects applying a stackable voucher when an already-applied voucher is non-stackable', async () => {
    mockVoucherFindUnique.mockResolvedValue(
      makeVoucher({ code: 'STACK5', discountPercent: 5, isStackable: true })
    )
    mockVoucherFindMany.mockResolvedValue([
      { code: 'NOSTK10', isStackable: false },
    ])

    const req = new NextRequest('http://localhost:3000/api/vouchers/validate', {
      method: 'POST',
      body: JSON.stringify({
        code: 'STACK5',
        subtotal: 5000000,
        orderType: 'PRODUCT',
        appliedCodes: ['NOSTK10'],
      }),
    })

    const res = await validateVoucherPOST(req)
    const data = await res.json()

    expect(data.valid).toBe(false)
    expect(data.code).toBe('VOUCHER_NOT_STACKABLE')
    expect(data.reason).toBe('Voucher tidak dapat ditumpuk')
  })

  it('3. Allows applying a non-stackable voucher when no other voucher is applied yet', async () => {
    mockVoucherFindUnique.mockResolvedValue(
      makeVoucher({ code: 'NOSTK10', isStackable: false })
    )

    const req = new NextRequest('http://localhost:3000/api/vouchers/validate', {
      method: 'POST',
      body: JSON.stringify({
        code: 'NOSTK10',
        subtotal: 5000000,
        orderType: 'PRODUCT',
        appliedCodes: [],
      }),
    })

    const res = await validateVoucherPOST(req)
    const data = await res.json()

    expect(data.valid).toBe(true)
    expect(data.isStackable).toBe(false)
    expect(data.voucherCode).toBe('NOSTK10')
  })

  it('4. Allows stacking when both new and existing vouchers are stackable', async () => {
    mockVoucherFindUnique.mockResolvedValue(
      makeVoucher({ code: 'STACK5', discountPercent: 5, isStackable: true })
    )
    mockVoucherFindMany.mockResolvedValue([
      { code: 'STACK10', isStackable: true },
    ])

    const req = new NextRequest('http://localhost:3000/api/vouchers/validate', {
      method: 'POST',
      body: JSON.stringify({
        code: 'STACK5',
        subtotal: 5000000,
        orderType: 'PRODUCT',
        appliedCodes: ['STACK10'],
      }),
    })

    const res = await validateVoucherPOST(req)
    const data = await res.json()

    expect(data.valid).toBe(true)
    expect(data.isStackable).toBe(true)
  })

  it('5. Schema, Admin UI, Checkout UI, and Checkout API all wire isStackable and toast message', () => {
    const schemaContent = fs.readFileSync(
      path.resolve(process.cwd(), 'prisma/schema.prisma'),
      'utf-8'
    )
    const adminPageContent = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/dashboard/admin/vouchers/page.tsx'),
      'utf-8'
    )
    const adminApiContent = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/api/admin/vouchers/route.ts'),
      'utf-8'
    )
    const adminDetailApiContent = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/api/admin/vouchers/[id]/route.ts'),
      'utf-8'
    )
    const checkoutPageContent = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/checkout/page.tsx'),
      'utf-8'
    )
    const checkoutApiContent = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/api/checkout/route.ts'),
      'utf-8'
    )
    const pickerContent = fs.readFileSync(
      path.resolve(
        process.cwd(),
        'src/components/checkout/voucher-picker-modal.tsx'
      ),
      'utf-8'
    )

    expect(schemaContent).toContain('isStackable')
    expect(adminPageContent).toContain('Voucher dapat ditumpuk')
    expect(adminPageContent).toContain('role="switch"')
    expect(adminPageContent).toContain('isStackable: formData.isStackable')
    expect(adminApiContent).toContain('isStackable')
    expect(adminDetailApiContent).toContain('isStackable')
    expect(checkoutPageContent).toContain('Voucher tidak dapat ditumpuk')
    expect(checkoutPageContent).toContain('appliedCodes:')
    expect(checkoutApiContent).toContain('Voucher tidak dapat ditumpuk')
    expect(pickerContent).toContain('isStackable')
    expect(pickerContent).toContain('Tidak dapat ditumpuk')
  })

  it('6. Supports multi-voucher checkout without VoucherUsage.orderId unique constraint crash', () => {
    const schemaContent = fs.readFileSync(
      path.resolve(process.cwd(), 'prisma/schema.prisma'),
      'utf-8'
    )
    const checkoutApiContent = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/api/checkout/route.ts'),
      'utf-8'
    )

    // Order -> VoucherUsage is 1-to-many so 1 order can record multiple stacked vouchers
    expect(schemaContent).toContain(
      'voucherUsages                  VoucherUsage[]'
    )
    const voucherUsageBlock = schemaContent.slice(
      schemaContent.indexOf('model VoucherUsage {'),
      schemaContent.indexOf('@@map("voucher_usages")')
    )
    expect(voucherUsageBlock).not.toContain('orderId         String   @unique')
    expect(voucherUsageBlock).toContain('@@unique([voucherId, orderId])')

    // Checkout API honors >2 stackable vouchers and only retries P2002 on orderNumber
    expect(checkoutApiContent).not.toContain('.slice(0, 2)')
    expect(checkoutApiContent).toContain('isOrderNumberCollision')
  })
})
