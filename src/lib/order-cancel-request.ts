import { calculatePaymentGatewayFee } from '@/lib/tax/tax-engine'

export type CancelRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

export interface OrderCancelRequestMetadata {
  status: CancelRequestStatus
  reason: string
  requestedBy: 'CUSTOMER' | 'STORE' | 'SUPER_ADMIN'
  requestedAt: string
  resolvedAt?: string
  resolvedByName?: string
  rejectionReason?: string
  originalPaidAmount: number
  midtransTransferFee: number
  refundAmount: number
  midtransRefundKey?: string
  midtransRefundStatus?: string
}

const CANCEL_REQ_MARKER_PREFIX = '[CANCEL_REQ_JSON:'
const CANCEL_REQ_REGEX = /\[CANCEL_REQ_JSON:(\{[\s\S]*?\})\]/

/**
 * Menghitung rincian dana pengembalian pembatalan pesanan yang sudah dibayar (escrow).
 * Dana yang dikembalikan ke pembeli melalui Midtrans otomatis dipotong biaya transfer / gateway Midtrans.
 */
export function calculateCancelRefundBreakdown(
  orderTotal: number,
  paymentMethod?: string | null,
  paymentNotes?: string | null
): {
  originalPaidAmount: number
  midtransTransferFee: number
  refundAmount: number
  feeFormula: string
} {
  const originalPaidAmount = Math.max(0, Math.round(orderTotal || 0))
  const feeResult = calculatePaymentGatewayFee(
    paymentMethod,
    originalPaidAmount,
    paymentNotes
  )
  // Minimal Rp 4.000 biaya transfer balik Midtrans bila transaksi via gateway/escrow
  const midtransTransferFee = Math.min(
    originalPaidAmount,
    Math.max(4000, Math.round(feeResult.feeAmount || 4000))
  )
  const refundAmount = Math.max(0, originalPaidAmount - midtransTransferFee)

  return {
    originalPaidAmount,
    midtransTransferFee,
    refundAmount,
    feeFormula: feeResult.feeFormula || 'Potongan biaya transfer Midtrans',
  }
}

/**
 * Mengekstrak metadata permintaan pembatalan pesanan dari order.notes.
 */
export function parseCancelRequest(
  notes?: string | null
): OrderCancelRequestMetadata | null {
  if (!notes || !notes.includes(CANCEL_REQ_MARKER_PREFIX)) return null
  const match = notes.match(CANCEL_REQ_REGEX)
  if (!match?.[1]) return null

  try {
    const parsed = JSON.parse(match[1])
    if (
      parsed &&
      (parsed.status === 'PENDING' ||
        parsed.status === 'APPROVED' ||
        parsed.status === 'REJECTED')
    ) {
      return parsed as OrderCancelRequestMetadata
    }
    return null
  } catch {
    return null
  }
}

/**
 * Mengecek apakah pesanan memiliki pengajuan pembatalan yang sedang menunggu persetujuan toko.
 */
export function hasPendingCancelRequest(notes?: string | null): boolean {
  const req = parseCancelRequest(notes)
  return req?.status === 'PENDING'
}

/**
 * Menghapus marker internal cancel request dari teks catatan untuk tampilan bersih.
 */
export function stripCancelRequestMarker(notes?: string | null): string {
  if (!notes) return ''
  return notes.replace(/\n?\[CANCEL_REQ_JSON:\{[\s\S]*?\}\]/g, '').trim()
}

/**
 * Menyisipkan atau memperbarui metadata permintaan pembatalan pada order.notes.
 */
export function upsertCancelRequestInNotes(
  notes: string | null | undefined,
  metadata: OrderCancelRequestMetadata
): string {
  const cleanNotes = stripCancelRequestMarker(notes)
  const marker = `${CANCEL_REQ_MARKER_PREFIX}${JSON.stringify(metadata)}]`
  return cleanNotes ? `${cleanNotes}\n${marker}` : marker
}

/**
 * Ekstrak Midtrans Order ID spesifik (bila pembayaran dibuat lewat Core API charge
 * dengan format orderNumber-METHOD-XXXX), fallback ke orderNumber.
 */
export function extractMidtransOrderId(
  orderNumber: string,
  paymentNotes?: string | null
): string {
  if (paymentNotes) {
    try {
      const parsed = JSON.parse(paymentNotes)
      if (
        parsed?.midtransOrderId &&
        typeof parsed.midtransOrderId === 'string'
      ) {
        return parsed.midtransOrderId
      }
      if (parsed?.order_id && typeof parsed.order_id === 'string') {
        return parsed.order_id
      }
    } catch {
      const m = paymentNotes.match(
        new RegExp(
          `(${orderNumber.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-[A-Z0-9_-]+)`,
          'i'
        )
      )
      if (m?.[1]) return m[1]
    }
  }
  return orderNumber
}
