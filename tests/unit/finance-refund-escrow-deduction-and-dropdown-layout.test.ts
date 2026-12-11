import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { resolveReturnShippingCosts } from '@/lib/shipping/return-shipping'

describe('Finance Refund Escrow Deduction, Mutation Emission, & Return Dropdown Layout', () => {
  const financeApiPath = path.resolve('src/app/api/admin/finance/route.ts')
  const orderMobileViewPath = path.resolve(
    'src/components/customer/order-detail/order-mobile-view.tsx'
  )
  const orderDesktopItemsCardPath = path.resolve(
    'src/components/customer/order-detail/order-desktop-items-card.tsx'
  )
  const dropdownComponentPath = path.resolve(
    'src/components/customer/order-detail/order-item-return-tracking-dropdown.tsx'
  )

  it('1. Finance API mendeteksi tiket refund yang COMPLETED dan memancarkan mutasi PAYOUT (Pencairan Refund)', () => {
    const content = fs.readFileSync(financeApiPath, 'utf-8')
    expect(content).toContain("r.status === 'COMPLETED' && r.type === 'REFUND'")
    expect(content).toContain("categoryLabel: 'Pencairan Refund'")
    expect(content).toContain("type: 'PAYOUT'")
    expect(content).toContain("statusLabel: 'Dana Dikembalikan ke Pembeli'")
  })

  it('2. Finance API memotong dana escrow (escrowBalance & mutasi escrow) sebesar total nominal refund yang dicairkan', () => {
    const content = fs.readFileSync(financeApiPath, 'utf-8')
    expect(content).toContain(
      'const escrowAmount = Math.max(0, baseEscrowAmount - escrowDeduction)'
    )
    expect(content).toContain('escrowBalance += escrowAmount')
    expect(content).toContain('allTimeRefundedAmount')
  })

  it('3. Mobile View memisahkan OrderItemReturnTrackingDropdown ke baris tersendiri (full-width) agar tidak terhimpit di samping gambar', () => {
    const content = fs.readFileSync(orderMobileViewPath, 'utf-8')
    // Dropdown berada di luar flex container gambar dan di dalam div w-full
    expect(content).toContain('<div className="mt-3 w-full">')
    expect(content).toContain('<OrderItemReturnTrackingDropdown')
    expect(content).toContain('matchedReturn={displayItem.matchedReturn}')
  })

  it('4. Desktop Items Card juga memisahkan OrderItemReturnTrackingDropdown ke baris tersendiri (full-width)', () => {
    const content = fs.readFileSync(orderDesktopItemsCardPath, 'utf-8')
    expect(content).toContain('<div className="mt-3 w-full">')
    expect(content).toContain('<OrderItemReturnTrackingDropdown')
    expect(content).toContain('matchedReturn={displayItem.matchedReturn}')
  })

  it('5. Dropdown component memiliki max-w-full dan overflow-hidden untuk mencegah overlap di mobile', () => {
    const content = fs.readFileSync(dropdownComponentPath, 'utf-8')
    expect(content).toContain('max-w-full overflow-hidden rounded-2xl')
    expect(content).toContain('w-full max-w-full space-y-3.5 overflow-hidden')
  })

  it('6. Refund memotong saldo penjualan akhir & escrow beserta ongkir retur Biteship, dan merender detail refund ringkas & rincian potongan di buku kas', () => {
    const financeContent = fs.readFileSync(financeApiPath, 'utf-8')
    expect(financeContent).toContain('resolveReturnShippingCosts')
    expect(financeContent).toContain(
      'netStoreAmount - totalRefundedAmount - totalReturnShippingCost'
    )
    expect(financeContent).toContain('amount: settledNetRevenue')
    expect(financeContent).toContain('isRefundPayout: true')
    expect(financeContent).toContain('totalEscrowDeducted')

    const mutationsContent = fs.readFileSync(
      path.resolve('src/components/admin/finance/views/mutations-view.tsx'),
      'utf-8'
    )
    expect(mutationsContent).toContain('Barang &amp; Varian yang Di-Refund')
    expect(mutationsContent).toContain('Ongkos Kirim Retur (')
    expect(mutationsContent).toContain('Total Potongan Dana Escrow')
    expect(mutationsContent).toContain('Refund: {itemLabel}')
    expect(mutationsContent).toContain('Ongkir Retur (')

    const returnsApi = fs.readFileSync(
      path.resolve('src/app/api/returns/[id]/route.ts'),
      'utf-8'
    )
    expect(returnsApi).toContain('calculateBiteshipReturnShippingCost')
    expect(returnsApi).toContain('returnShippingCost')
    expect(returnsApi).toContain('replacementShippingCost')

    // Math verification for resolveReturnShippingCosts
    expect(
      resolveReturnShippingCosts(
        {
          status: 'COMPLETED',
          type: 'REFUND',
          returnShippingCost: 19000,
          replacementShippingCost: 0,
        },
        36000
      )
    ).toEqual({
      returnShippingCost: 19000,
      replacementShippingCost: 0,
      totalShippingCost: 19000,
    })

    expect(
      resolveReturnShippingCosts(
        {
          status: 'COMPLETED',
          type: 'REPLACEMENT',
          returnShippingCost: 12000,
          replacementShippingCost: 12000,
        },
        12000
      )
    ).toEqual({
      returnShippingCost: 12000,
      replacementShippingCost: 12000,
      totalShippingCost: 24000,
    })
  })
})
