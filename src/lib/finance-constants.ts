/**
 * Finance Constants for Affiliate Gadget Platform
 *
 * Rules:
 * - Komisi Platform: 2% per transaksi (LOCKED)
 * - Biaya Gateway Midtrans: Flat Rp 4.000 per transaksi (dibebankan ke Toko)
 */

export const PLATFORM_COMMISSION_RATE = 0.02 // 2% per transaksi (Locked)
export const GATEWAY_FEE_PER_TRANSACTION = 4000 // Rp 4.000 flat per transaksi sukses (Beban Toko)

/**
 * Status order yang dianggap transaksi berbayar/aktif
 */
export const ACTIVE_ORDER_STATUSES = [
  'PAID',
  'IN_PROGRESS',
  'SHIPPED',
  'COMPLETED',
  'COMPLAINED',
] as const

/**
 * Status order yang dananya masih tertahan di Escrow (belum selesai)
 */
export const ESCROW_STATUSES = [
  'PAID',
  'IN_PROGRESS',
  'SHIPPED',
  'COMPLAINED',
] as const

/**
 * Status order yang sudah selesai dan dananya masuk ke saldo siap cair toko
 */
export const SETTLED_STATUSES = ['COMPLETED'] as const

/**
 * Status order yang batal / retur / belum dibayar (tidak masuk omzet maupun saldo toko)
 */
export const VOID_STATUSES = [
  'CANCELLED',
  'RETURNED',
  'PENDING_PAYMENT',
] as const

/**
 * Virtual store identifiers untuk kas Holding / Komisi Platform Superadmin
 */
export const SUPERADMIN_HOLDING_STORE_IDS = [
  'ALL',
  'holding-01',
  'HOLDING',
  'PLATFORM_COMMISSION',
] as const

/**
 * Rekening bank resmi Superadmin (Holding Platform) yang digunakan bersama
 * pada penarikan saldo Keuangan maupun Kas Pajak Negara.
 */
export const SUPERADMIN_HOLDING_BANK_ACCOUNT = {
  id: 'bank-holding-01',
  storeId: 'PLATFORM_COMMISSION',
  bankName: 'Bank Mandiri (Pusat)',
  accountNumber: '1180099887766',
  accountName: 'PT Affiliate Gadget Nusantara',
  companyName: 'PT Affiliate Gadget Nusantara',
  isPrimary: true,
} as const
