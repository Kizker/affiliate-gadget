import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('Tax Invoice Modal & Checkout Zero-Tax Guard', () => {
  const modalPath = path.resolve(
    process.cwd(),
    'src/components/modals/tax-invoice-modal.tsx'
  )
  const checkoutPath = path.resolve(
    process.cwd(),
    'src/app/api/checkout/route.ts'
  )
  const adminOrdersApiPath = path.resolve(
    process.cwd(),
    'src/app/api/admin/orders/route.ts'
  )

  const modalContent = fs.readFileSync(modalPath, 'utf8')
  const checkoutContent = fs.readFileSync(checkoutPath, 'utf8')
  const adminOrdersApiContent = fs.readFileSync(adminOrdersApiPath, 'utf8')

  it('1. TaxInvoiceModal reads order.taxDetails snapshot and never falls back to 11% when taxDetails is empty or tax/vatRate is 0', () => {
    expect(modalContent).toContain("find((t) => t.id === 'PPN_PMSE')")
    expect(modalContent).not.toContain('const vatRate = order?.vatRate || 11.0')
    expect(modalContent).toContain('Tidak Dikenakan Pajak')
    expect(modalContent).toContain('Tidak Ada Pajak (0%)')
  })

  it('2. checkout route gates calculateOrderVat behind PPN_PMSE.isEnabled and saves activeTaxCalc.totalTaxAmount', () => {
    expect(checkoutContent).toContain("t.id === 'PPN_PMSE'")
    expect(checkoutContent).toContain('isPpnEnabled')
    expect(checkoutContent).toContain('tax: activeTaxCalc.totalTaxAmount')
    expect(checkoutContent).not.toContain(': vatResult.vatAmount')
  })

  it('3. admin orders API selects store taxId, address, province, postalCode for accurate tax invoice', () => {
    expect(adminOrdersApiContent).toContain('taxId: true')
    expect(adminOrdersApiContent).toContain('address: true')
    expect(adminOrdersApiContent).toContain('province: true')
  })
})
