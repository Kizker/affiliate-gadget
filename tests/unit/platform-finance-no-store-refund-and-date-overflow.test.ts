import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('Platform Finance No Store Refund & Date Input Anti-Overflow Test Suite', () => {
  it('1. Finance API: Mutasi Pencairan Refund barang toko diblokir dari buku kas Pendapatan Platform Saja', () => {
    const financeApiPath = path.join(
      process.cwd(),
      'src/app/api/admin/finance/route.ts'
    )
    const content = fs.readFileSync(financeApiPath, 'utf-8')

    // Harus ada guard !isPlatformCommissionOnly pada emisi mutasi refund
    expect(content).toContain('!isPlatformCommissionOnly')
    expect(content).toContain('completedRefundRequests.length > 0')

    // Pada status RETURNED juga harus diblokir dari isPlatformCommissionOnly
    expect(content).toContain(
      '!isReturnActivityInPeriod || isPlatformCommissionOnly'
    )

    // Pada escrow platform, deduction komisi adalah proporsional (refundedCommission), bukan harga HP penuh
    expect(content).toContain('const refundedCommission = Math.round(')
    expect(content).toContain(
      'const escrowDeduction = isPlatformCommissionOnly'
    )
  })

  it('2. Date Input Anti-Overflow: globals.css mereset WebKit date input box-sizing & max-width 100%', () => {
    const globalsCssPath = path.join(process.cwd(), 'src/styles/globals.css')
    const content = fs.readFileSync(globalsCssPath, 'utf-8')

    expect(content).toContain("input[type='date']")
    expect(content).toContain('box-sizing: border-box !important;')
    expect(content).toContain('max-width: 100% !important;')
    expect(content).toContain('::-webkit-date-and-time-value')
  })

  it('3. Create Ad Modal: Input tanggal menggunakan overflow-hidden, max-w-full, dan box-border anti-overflow', () => {
    const modalPath = path.join(
      process.cwd(),
      'src/components/admin/ads/modals/create-ad-modal.tsx'
    )
    const content = fs.readFileSync(modalPath, 'utf-8')

    expect(content).toContain('w-full max-w-full overflow-hidden rounded-2xl')
    expect(content).toContain(
      "style={{ maxWidth: '100%', boxSizing: 'border-box' }}"
    )
    expect(content).toContain('box-border')
    expect(content).toContain('appearance-none')
  })
})
