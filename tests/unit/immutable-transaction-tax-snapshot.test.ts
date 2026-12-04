import { describe, it, expect } from 'vitest'
import {
  calculateActiveTaxesForOrder,
  IndonesianTaxConfig,
  DEFAULT_INDONESIAN_TAXES,
  OrderTaxLineItem,
} from '@/lib/tax/tax-config-store'

describe('Immutable Transaction Tax Snapshot & Non-Retroactive Enforcement Suite', () => {
  it('1. should not charge taxes on historical orders created when taxes were disabled, even if taxes are enabled later', () => {
    // Skenario Transaksi 1 (dibuat saat seluruh pajak nonaktif)
    const taxesDisabled = DEFAULT_INDONESIAN_TAXES.map((t) => ({
      ...t,
      isEnabled: false,
    }))

    const order1Subtotal = 10000000
    const order1Discount = 50000
    const order1Commission = 200000
    const gatewayFee = 4000
    const subtotalAfterDiscount1 = order1Subtotal - order1Discount

    // Saat checkout Order 1 terjadi:
    const order1TaxCalc = calculateActiveTaxesForOrder({
      subtotalAfterDiscount: subtotalAfterDiscount1,
      platformCommissionAmount: order1Commission,
      activeTaxes: taxesDisabled,
    })

    // Snapshot disimpan di database Order 1
    const order1Snapshot: OrderTaxLineItem[] = order1TaxCalc.items // []
    const order1TaxDeducted = order1Snapshot.reduce(
      (acc, t) => acc + (t.amount || 0),
      0
    ) // 0

    const order1NetStoreAmount = Math.max(
      0,
      order1Subtotal -
        order1Discount -
        order1Commission -
        gatewayFee -
        order1TaxDeducted
    )

    expect(order1Snapshot).toHaveLength(0)
    expect(order1TaxDeducted).toBe(0)
    expect(order1NetStoreAmount).toBe(9746000)

    // BEBERAPA HARI KEMUDIAN: Superadmin mengaktifkan PPh 22 PMSE (0.5%)
    const taxesEnabledLater: IndonesianTaxConfig[] =
      DEFAULT_INDONESIAN_TAXES.map((t) =>
        t.id === 'PPH22_ECOMMERCE'
          ? { ...t, isEnabled: true, rate: 0.5 }
          : { ...t, isEnabled: false }
      )

    // Sistem membaca Order 1 dari snapshot database (BUKAN me-recompute dari pajak hari ini)
    const order1TaxFromSnapshot = order1Snapshot.reduce(
      (acc, t) => acc + (t.amount || 0),
      0
    )
    const order1NetStoreAfterTaxActivation = Math.max(
      0,
      order1Subtotal -
        order1Discount -
        order1Commission -
        gatewayFee -
        order1TaxFromSnapshot
    )

    // Saldo Order 1 TETAP UTUH Rp 9.746.000, TIDAK TERTARIK/TERPOTONG!
    expect(order1NetStoreAfterTaxActivation).toBe(9746000)

    // Skenario Transaksi 2 (dibuat SETELAH pajak diaktifkan)
    const order2Subtotal = 5000000
    const order2Discount = 0
    const order2Commission = 100000
    const subtotalAfterDiscount2 = order2Subtotal - order2Discount

    const order2TaxCalc = calculateActiveTaxesForOrder({
      subtotalAfterDiscount: subtotalAfterDiscount2,
      platformCommissionAmount: order2Commission,
      activeTaxes: taxesEnabledLater,
    })

    // Snapshot disimpan di database Order 2
    const order2Snapshot: OrderTaxLineItem[] = order2TaxCalc.items
    const order2TaxDeducted = order2Snapshot.reduce(
      (acc, t) => acc + (t.amount || 0),
      0
    )

    // PPh 22 0.5% dari Rp 5.000.000 = Rp 25.000
    expect(order2Snapshot).toHaveLength(1)
    expect(order2Snapshot[0].id).toBe('PPH22_ECOMMERCE')
    expect(order2TaxDeducted).toBe(25000)

    const order2NetStoreAmount = Math.max(
      0,
      order2Subtotal -
        order2Discount -
        order2Commission -
        gatewayFee -
        order2TaxDeducted
    )
    expect(order2NetStoreAmount).toBe(4871000) // 5.000.000 - 100.000 - 4.000 - 25.000

    // Total kas penampungan pajak yang ditarik HANYA dari Order 2 (Rp 25.000), Order 1 tetap 0
    const totalTaxCollectedSettled = order1TaxFromSnapshot + order2TaxDeducted
    expect(totalTaxCollectedSettled).toBe(25000)
  })
})
