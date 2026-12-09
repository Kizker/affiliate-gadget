import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'fs'
import path from 'path'
import { NextRequest } from 'next/server'

const mockOrderFindFirst = vi.fn()

vi.mock('@/lib/db', () => ({
  default: {
    order: {
      findFirst: (...args: unknown[]) => mockOrderFindFirst(...args),
    },
  },
}))

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
  getClientIp: vi.fn().mockReturnValue('127.0.0.1'),
}))

import { GET as checkWarrantyGET } from '@/app/api/warranty/check/route'

describe('Real Warranty Check API & /garansi Page Fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('1. Returns EXPIRED warranty with real Product + Variant name when order is COMPLETED (manually finished)', async () => {
    mockOrderFindFirst.mockResolvedValue({
      id: 'ord-1',
      orderNumber: 'SPR-20261204-ABC12345',
      trackingNumber: 'GK-261204716785',
      status: 'COMPLETED',
      total: 9992500,
      createdAt: new Date('2026-12-04T07:10:00Z'),
      updatedAt: new Date('2026-12-04T07:19:00Z'),
      customerConfirmedAt: new Date('2026-12-04T07:18:00Z'),
      completedAt: new Date('2026-12-04T07:18:00Z'),
      warrantyExpiryDate: new Date('2026-12-04T07:18:00Z'),
      storeId: 'store-hafiyan',
      store: {
        id: 'store-hafiyan',
        name: 'Hafiyan Gadget',
        city: 'Jakarta Selatan',
        groupId: 'grp-1',
        group: {
          id: 'grp-1',
          name: 'Hafiyan Group',
          afterSalesUserId: 'as-user-1',
        },
      },
      items: [
        {
          id: 'item-1',
          quantity: 1,
          price: 10000000,
          variantId: 'var-1',
          variantName: 'Standar',
          product: {
            id: 'prod-1',
            name: 'SEIN | Samsung Galaxy S21 Plus 8/128GB Second Resmi Indo Minus ringan',
            images: ['/uploads/products/s21.jpg'],
            variants: [{ id: 'var-1', name: 'Standar' }],
          },
        },
      ],
    })

    const req = new NextRequest(
      'http://localhost:3000/api/warranty/check?q=GK-261204716785'
    )
    const res = await checkWarrantyGET(req)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.success).toBe(true)
    expect(json.data.productName).toBe(
      'SEIN | Samsung Galaxy S21 Plus 8/128GB Second Resmi Indo Minus ringan (Standar)'
    )
    expect(json.data.storeName).toBe('Hafiyan Gadget')
    expect(json.data.warrantyStatus).toBe('EXPIRED')
    expect(json.data.daysLeft).toBe(0)
    expect(json.data.hasAfterSalesGroup).toBe(true)
  })

  it('2. Returns ACTIVE warranty with remaining days when received and not yet manually completed', async () => {
    const futureExpiry = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000)
    mockOrderFindFirst.mockResolvedValue({
      id: 'ord-2',
      orderNumber: 'SPR-20261201-ACTIVE99',
      trackingNumber: 'JNE-99887766',
      status: 'SHIPPED',
      total: 12000000,
      createdAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
      updatedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
      customerConfirmedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
      completedAt: null,
      warrantyExpiryDate: futureExpiry,
      storeId: 'store-roxy',
      store: {
        id: 'store-roxy',
        name: 'Roxy Mas Jakarta',
        city: 'Jakarta Pusat',
        groupId: 'grp-roxy',
        group: {
          id: 'grp-roxy',
          name: 'Roxy Group',
          afterSalesUserId: 'as-roxy',
        },
      },
      items: [
        {
          id: 'item-2',
          quantity: 1,
          price: 12000000,
          variantId: 'var-2',
          variantName: '256GB - Titanium Black',
          product: {
            id: 'prod-2',
            name: 'iPhone 15 Pro Second Like New',
            images: ['/uploads/products/ip15.jpg'],
            variants: [{ id: 'var-2', name: '256GB - Titanium Black' }],
          },
        },
      ],
    })

    const req = new NextRequest(
      'http://localhost:3000/api/warranty/check?q=JNE-99887766'
    )
    const res = await checkWarrantyGET(req)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.data.warrantyStatus).toBe('ACTIVE')
    expect(json.data.daysLeft).toBeGreaterThanOrEqual(19)
    expect(json.data.productName).toBe(
      'iPhone 15 Pro Second Like New (256GB - Titanium Black)'
    )
  })

  it('3. /garansi page queries real API, routes claim button to after_sales chat, and removes dark help banner', () => {
    const content = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/garansi/page.tsx'),
      'utf-8'
    )

    expect(content).toContain('/api/warranty/check?q=')
    expect(content).not.toContain('iPhone 15 Pro 128GB Natural Titanium')
    expect(content).not.toContain('wa.me/6281198765431')
    expect(content).toContain("chatParams.set('type', 'after_sales')")
    expect(content).toContain('/dashboard/customer/chat?')
    expect(content).not.toContain(
      'Punya Pertanyaan Mengenai Status Garansi Anda?'
    )
    expect(content).not.toContain('Hubungi Pusat Bantuan')
  })
})
