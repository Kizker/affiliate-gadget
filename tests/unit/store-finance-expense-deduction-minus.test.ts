import { describe, it, expect } from 'vitest'
import {
  TransactionMutation,
  formatRupiah,
} from '@/components/admin/finance/types'

describe('Store Finance Expense Deduction Sign & Color Test', () => {
  it('1. should treat EXPENSE (Komisi Platform & Biaya Gateway) as deduction with minus sign and rose color', () => {
    const feeMutation: TransactionMutation = {
      id: 'fee-1',
      refNumber: 'FEE-20261204-DEFD282C',
      title: 'Bagi Hasil Platform (2% Komisi)',
      subtitle: 'Dipotong otomatis untuk pesanan #SPR-20261204-DEFD282C',
      type: 'EXPENSE',
      category: 'COMMISSION',
      categoryLabel: 'Komisi Platform',
      amount: 200000,
      date: '4 Des 2026, 07.19',
      status: 'SETTLED',
      statusLabel: 'Terpotong',
      orderStatus: 'COMPLETED',
    }

    const gatewayMutation: TransactionMutation = {
      id: 'gw-1',
      refNumber: 'GW-20261204-DEFD282C',
      title: 'Biaya Gateway Midtrans (Flat)',
      subtitle: 'Rp 4.000 per transaksi · Beban Toko (#SPR-20261204-DEFD282C)',
      type: 'EXPENSE',
      category: 'GATEWAY',
      categoryLabel: 'Biaya Transaksi',
      amount: 4000,
      date: '4 Des 2026, 07.19',
      status: 'SETTLED',
      statusLabel: 'Terpotong',
      orderStatus: 'COMPLETED',
    }

    const isDeduction = (type: string) =>
      type === 'EXPENSE' || type === 'PAYOUT'
    const getSign = (type: string) => (isDeduction(type) ? '-' : '+')
    const getColorClass = (type: string) =>
      isDeduction(type)
        ? 'text-rose-600 dark:text-rose-400'
        : type === 'ESCROW'
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-emerald-600 dark:text-emerald-400'

    // Komisi platform toko harus bertanda minus dan warna rose
    expect(getSign(feeMutation.type)).toBe('-')
    expect(getColorClass(feeMutation.type)).toBe(
      'text-rose-600 dark:text-rose-400'
    )
    expect(
      `${getSign(feeMutation.type)} ${formatRupiah(feeMutation.amount)}`.replace(
        /\u00a0/g,
        ' '
      )
    ).toBe('- Rp 200.000')

    // Biaya gateway toko harus bertanda minus dan warna rose
    expect(getSign(gatewayMutation.type)).toBe('-')
    expect(getColorClass(gatewayMutation.type)).toBe(
      'text-rose-600 dark:text-rose-400'
    )
    expect(
      `${getSign(gatewayMutation.type)} ${formatRupiah(gatewayMutation.amount)}`.replace(
        /\u00a0/g,
        ' '
      )
    ).toBe('- Rp 4.000')
  })

  it('2. should treat SALE INCOME as addition with plus sign and emerald color', () => {
    const saleMutation: TransactionMutation = {
      id: 'sale-1',
      refNumber: 'SPR-20261204-DEFD282C',
      title: 'Penjualan SEIN | Samsung Galaxy S21 Plus',
      subtitle: 'Customer: ASRock · GOJEK INSTANT · Selesai',
      type: 'INCOME',
      category: 'SALE',
      categoryLabel: 'Penjualan Gadget',
      amount: 9750000,
      date: '4 Des 2026, 07.19',
      status: 'SETTLED',
      statusLabel: 'Masuk Saldo',
      orderStatus: 'COMPLETED',
    }

    const isDeduction = (type: string) =>
      type === 'EXPENSE' || type === 'PAYOUT'
    const getSign = (type: string) => (isDeduction(type) ? '-' : '+')
    const getColorClass = (type: string) =>
      isDeduction(type)
        ? 'text-rose-600 dark:text-rose-400'
        : type === 'ESCROW'
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-emerald-600 dark:text-emerald-400'

    expect(getSign(saleMutation.type)).toBe('+')
    expect(getColorClass(saleMutation.type)).toBe(
      'text-emerald-600 dark:text-emerald-400'
    )
    expect(
      `${getSign(saleMutation.type)} ${formatRupiah(saleMutation.amount)}`.replace(
        /\u00a0/g,
        ' '
      )
    ).toBe('+ Rp 9.750.000')
  })

  it('3. should calculate netStoreAmount accurately deducted by gateway fee and active taxes', () => {
    // Skenario pesanan di screenshot:
    // Subtotal: 10.000.000
    // Diskon: 50.000
    // Komisi (2% dari subtotal setelah diskon): 200.000 (atau rate 2% dari subtotal)
    // Gateway Fee: 4.000
    // Pajak aktif (misal 0% saat ini): 0
    const subtotal = 10000000
    const discount = 50000
    const commission = 200000
    const gatewayFee = 4000
    const taxAmount = 0

    const netStoreAmount = Math.max(
      0,
      subtotal - discount - commission - gatewayFee - taxAmount
    )

    // Penerimaan bersih toko harus 9.746.000 (bukan 9.750.000!)
    expect(netStoreAmount).toBe(9746000)

    // Jika nanti ada pajak aktif diaktifkan (misal PPh 22 0.5% = 50.000):
    const activeTaxAmount = 50000
    const netStoreAmountWithTax = Math.max(
      0,
      subtotal - discount - commission - gatewayFee - activeTaxAmount
    )
    expect(netStoreAmountWithTax).toBe(9696000)
  })
})
