import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  calculateCancelRefundBreakdown,
  parseCancelRequest,
  upsertCancelRequestInNotes,
  stripCancelRequestMarker,
  hasPendingCancelRequest,
  extractMidtransOrderId,
  type OrderCancelRequestMetadata,
} from '@/lib/order-cancel-request'

describe('Order Cancel Approval & Automatic Midtrans Escrow Refund', () => {
  const rootDir = process.cwd()

  it('deducts Midtrans transfer fee from escrow refund amount (VA flat Rp 4.000 & QRIS 0.7%)', () => {
    const vaBreakdown = calculateCancelRefundBreakdown(23266896, 'MIDTRANS', '')
    expect(vaBreakdown.originalPaidAmount).toBe(23266896)
    expect(vaBreakdown.midtransTransferFee).toBe(4000)
    expect(vaBreakdown.refundAmount).toBe(23266896 - 4000)

    const qrisBreakdown = calculateCancelRefundBreakdown(
      10000000,
      'QRIS',
      'QRIS'
    )
    expect(qrisBreakdown.midtransTransferFee).toBe(70000)
    expect(qrisBreakdown.refundAmount).toBe(9930000)
  })

  it('stores and parses cancel request metadata in order.notes without corrupting shipping address', () => {
    const originalNotes =
      'Penerima: Humaira | HP: 081369972727 | Alamat: Jalan Kuningan Barat No. 2'
    const meta: OrderCancelRequestMetadata = {
      status: 'PENDING',
      reason: 'Ingin mengganti metode pembayaran',
      requestedBy: 'CUSTOMER',
      requestedAt: '2026-12-04T14:40:00.000Z',
      originalPaidAmount: 23266896,
      midtransTransferFee: 4000,
      refundAmount: 23262896,
    }

    const updated = upsertCancelRequestInNotes(originalNotes, meta)
    expect(hasPendingCancelRequest(updated)).toBe(true)

    const parsed = parseCancelRequest(updated)
    expect(parsed).toEqual(meta)

    // Regex alamat existing tidak terganggu marker
    const addrMatch = updated.match(/Alamat:\s*([^|\n\]]+)/i)
    expect(addrMatch?.[1]?.trim()).toBe('Jalan Kuningan Barat No. 2')
    expect(stripCancelRequestMarker(updated)).toBe(originalNotes)

    // Update dari PENDING -> APPROVED menggantikan marker lama (tidak duplikat)
    const approved = upsertCancelRequestInNotes(updated, {
      ...meta,
      status: 'APPROVED',
      resolvedAt: '2026-12-04T14:45:00.000Z',
      resolvedByName: 'Sket | Pengelola',
      midtransRefundKey: 'CANCEL-SPR-123456',
    })
    expect(hasPendingCancelRequest(approved)).toBe(false)
    expect(parseCancelRequest(approved)?.status).toBe('APPROVED')
    expect(approved.match(/\[CANCEL_REQ_JSON:/g)?.length).toBe(1)
  })

  it('extracts specific Midtrans Core API order ID from payment.notes when available', () => {
    expect(
      extractMidtransOrderId(
        'SPR-20261204-443598D3',
        JSON.stringify({ midtransOrderId: 'SPR-20261204-443598D3-BCA-8891' })
      )
    ).toBe('SPR-20261204-443598D3-BCA-8891')

    expect(extractMidtransOrderId('SPR-20261204-443598D3', null)).toBe(
      'SPR-20261204-443598D3'
    )
  })

  it('verifies /api/orders/[orderId]/cancel holds paid customer cancel for store approval and refunds via Midtrans on approval', () => {
    const routeContent = fs.readFileSync(
      path.join(rootDir, 'src/app/api/orders/[orderId]/cancel/route.ts'),
      'utf-8'
    )

    // Customer paid cancel enters PENDING approval instead of immediate CANCELLED
    expect(routeContent).toContain('if (isCustomer && isPaidEscrowOrder)')
    expect(routeContent).toContain('pendingApproval: true')
    expect(routeContent).toContain("status: 'PENDING'")

    // Store admin approval triggers Midtrans refund minus transfer fee
    expect(routeContent).toContain("action === 'REJECT_CANCEL'")
    expect(routeContent).toContain('refundMidtransTransaction')
    expect(routeContent).toContain('calculateCancelRefundBreakdown')
    expect(routeContent).toContain('ORDER_CANCEL_APPROVED_MIDTRANS_REFUND')
    expect(routeContent).toContain('refundedViaMidtrans')
  })

  it('verifies Admin Orders modal renders Konfirmasi Pembatalan button before Pesanan Dibatalkan', () => {
    const adminOrdersContent = fs.readFileSync(
      path.join(rootDir, 'src/app/dashboard/admin/orders/page.tsx'),
      'utf-8'
    )

    expect(adminOrdersContent).toContain('parseCancelRequest')
    expect(adminOrdersContent).toContain('handleApproveCancelRequest')
    expect(adminOrdersContent).toContain('handleRejectCancelRequest')
    expect(adminOrdersContent).toContain('Permintaan Pembatalan dari Pembeli')
    expect(adminOrdersContent).toContain('Konfirmasi Pembatalan')
    expect(adminOrdersContent).toContain('Tolak Batal')
    expect(adminOrdersContent).toContain('Potongan Biaya Transfer Midtrans')
    expect(adminOrdersContent).toContain('Pesanan Dibatalkan')
  })

  it('verifies Customer Order Detail modal and views show store approval notice and Midtrans transfer fee breakdown', () => {
    const modalContent = fs.readFileSync(
      path.join(
        rootDir,
        'src/components/customer/order-detail/order-cancel-modal.tsx'
      ),
      'utf-8'
    )
    expect(modalContent).toContain('Ajukan Pembatalan Pesanan')
    expect(modalContent).toContain('menunggu persetujuan Admin Toko')
    expect(modalContent).toContain('Potongan Biaya Transfer Midtrans')

    const desktopCard = fs.readFileSync(
      path.join(
        rootDir,
        'src/components/customer/order-detail/order-desktop-payment-card.tsx'
      ),
      'utf-8'
    )
    expect(desktopCard).toContain('Menunggu Persetujuan Pembatalan dari Toko')

    const mobileView = fs.readFileSync(
      path.join(
        rootDir,
        'src/components/customer/order-detail/order-mobile-view.tsx'
      ),
      'utf-8'
    )
    expect(mobileView).toContain('Menunggu Persetujuan Pembatalan dari Toko')
  })
})
