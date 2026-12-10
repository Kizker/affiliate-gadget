import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { isReceivedOrder, BaseOrderForReturn } from '@/lib/order-return-utils'

describe('Order "Diterima" (RECEIVED) Tab & Shipped Exclusion Suite', () => {
  it('1. isReceivedOrder returns true only for confirmed received orders not yet completed/cancelled/returned', () => {
    const receivedOrder: BaseOrderForReturn = {
      status: 'SHIPPED',
      customerConfirmedAt: new Date(),
      completedAt: null,
      warrantyExpiryDate: new Date(Date.now() + 29 * 24 * 60 * 60 * 1000),
      returnRequests: [],
    }
    expect(isReceivedOrder(receivedOrder)).toBe(true)

    // Replacement unit received back is also in Diterima state
    const replacementReceivedOrder: BaseOrderForReturn = {
      status: 'SHIPPED',
      customerConfirmedAt: new Date(),
      completedAt: null,
      returnRequests: [{ status: 'COMPLETED', type: 'REPLACEMENT' }],
    }
    expect(isReceivedOrder(replacementReceivedOrder)).toBe(true)

    // Still in transit (not confirmed yet) -> false
    const inTransitOrder: BaseOrderForReturn = {
      status: 'SHIPPED',
      customerConfirmedAt: null,
      completedAt: null,
      returnRequests: [],
    }
    expect(isReceivedOrder(inTransitOrder)).toBe(false)

    // Finalized / Completed -> false
    const completedOrder: BaseOrderForReturn = {
      status: 'COMPLETED',
      customerConfirmedAt: new Date(),
      completedAt: new Date(),
      returnRequests: [],
    }
    expect(isReceivedOrder(completedOrder)).toBe(false)

    // Active return request -> false
    const activeReturnOrder: BaseOrderForReturn = {
      status: 'SHIPPED',
      customerConfirmedAt: new Date(),
      completedAt: null,
      returnRequests: [{ status: 'PENDING', type: 'REFUND' }],
    }
    expect(isReceivedOrder(activeReturnOrder)).toBe(false)
  })

  it('2. mobile-orders-view.tsx adds Diterima tab and excludes received orders from Dikirim tab', () => {
    const content = fs.readFileSync(
      path.resolve('src/components/customer/mobile-orders-view.tsx'),
      'utf8'
    )
    expect(content).toContain(
      "{ key: 'RECEIVED', label: 'Diterima', count: counts.RECEIVED }"
    )
    expect(content).toContain('RECEIVED: orders.filter(isReceivedOrder).length')
    expect(content).toContain("else if (activeTab === 'RECEIVED')")
    expect(content).toContain('!o.customerConfirmedAt')
    expect(content).toContain('Boolean(order.customerConfirmedAt)')
  })

  it('3. orders-client.tsx adds Diterima tab and excludes received orders from Sedang Dikirim tab', () => {
    const content = fs.readFileSync(
      path.resolve('src/app/dashboard/customer/orders/orders-client.tsx'),
      'utf8'
    )
    expect(content).toContain(
      "{ value: 'RECEIVED', label: 'Diterima', count: counts.RECEIVED }"
    )
    expect(content).toContain(
      'RECEIVED: initialOrders.filter(isReceivedOrder).length'
    )
    expect(content).toContain("else if (selectedStatus === 'RECEIVED')")
    expect(content).toContain('!o.customerConfirmedAt')
    expect(content).toContain('Boolean(order.customerConfirmedAt)')
  })

  it('4. order-detail-client.tsx falls back backHref to ?status=RECEIVED for received orders', () => {
    const content = fs.readFileSync(
      path.resolve(
        'src/app/dashboard/customer/orders/[orderId]/order-detail-client.tsx'
      ),
      'utf8'
    )
    expect(content).toContain('if (isReceivedOrder(order))')
    expect(content).toContain(
      "return '/dashboard/customer/orders?status=RECEIVED'"
    )
  })
})
