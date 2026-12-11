import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  DEFAULT_INDONESIAN_TAXES,
  calculateActiveTaxesForOrder,
} from '@/lib/tax/tax-config-store'

describe('Admin Tax Management & Indonesian Tax Compliance Suite', () => {
  const rootDir = process.cwd()

  it('1. verifies sidebar contains Pajak navigation for store admin and superadmin', () => {
    const sidebarPath = path.join(
      rootDir,
      'src',
      'components',
      'dashboard',
      'sidebar.tsx'
    )
    const sidebarContent = fs.readFileSync(sidebarPath, 'utf-8')

    expect(sidebarContent).toContain("label: 'Pajak'")
    expect(sidebarContent).toContain("href: '/dashboard/admin/tax'")
  })

  it('2. verifies middleware and auth-guard configure subroute access for /dashboard/admin/tax', () => {
    const middlewarePath = path.join(rootDir, 'src', 'middleware.ts')
    const middlewareContent = fs.readFileSync(middlewarePath, 'utf-8')

    const authGuardPath = path.join(rootDir, 'src', 'lib', 'auth-guard.ts')
    const authGuardContent = fs.readFileSync(authGuardPath, 'utf-8')

    expect(middlewareContent).toContain("'/dashboard/admin/tax'")
    expect(authGuardContent).toContain("'/dashboard/admin/tax'")
  })

  it('3. verifies default Indonesian tax compliance rules (PPh 22 PMSE active, legal basis, etc.)', () => {
    const pph22 = DEFAULT_INDONESIAN_TAXES.find(
      (t) => t.id === 'PPH22_ECOMMERCE'
    )
    expect(pph22).toBeDefined()
    expect(pph22?.isEnabled).toBe(true)
    expect(pph22?.rate).toBe(0.5)
    expect(pph22?.legalBasis).toContain('UU No. 7 Tahun 2021')
    expect(pph22?.ebillingKapKjs).toContain('411122')

    const ppn = DEFAULT_INDONESIAN_TAXES.find((t) => t.id === 'PPN_PMSE')
    expect(ppn).toBeDefined()
    expect(ppn?.rate).toBe(11)

    const pphFinal = DEFAULT_INDONESIAN_TAXES.find(
      (t) => t.id === 'PPH_FINAL_UMKM'
    )
    expect(pphFinal).toBeDefined()
    expect(pphFinal?.rate).toBe(0.5)
  })

  it('4. verifies tax calculation helper for orders', () => {
    // Subtotal Rp 10.000.000, commission Rp 200.000
    const calc = calculateActiveTaxesForOrder({
      subtotalAfterDiscount: 10000000,
      platformCommissionAmount: 200000,
      activeTaxes: DEFAULT_INDONESIAN_TAXES,
    })

    // PPh 22 PMSE is 0.5% of 10.000.000 = Rp 50.000
    expect(calc.totalTaxAmount).toBe(50000)
    expect(calc.items.length).toBe(1)
    expect(calc.items[0].id).toBe('PPH22_ECOMMERCE')
    expect(calc.items[0].amount).toBe(50000)
  })

  it('5. verifies admin tax page exists, has page guard, and contains exclusive tax withdrawal', () => {
    const taxPagePath = path.join(
      rootDir,
      'src',
      'app',
      'dashboard',
      'admin',
      'tax',
      'page.tsx'
    )
    expect(fs.existsSync(taxPagePath)).toBe(true)
    const content = fs.readFileSync(taxPagePath, 'utf-8')
    expect(content).toContain("usePageGuard('/dashboard/admin/tax')")
    expect(content).toContain('Tarik Saldo')
    expect(content).toContain('SUPERADMIN_HOLDING_BANK_ACCOUNT')
    expect(content).toContain('Saldo Pajak Siap Tarik')
    expect(content).toContain('Riwayat Penarikan Dana Pajak')
    // Verifies removal of cumbersome manual NTPN submission button
    expect(content).not.toContain('Catat Bukti Setor NTPN')
  })

  it('7. verifies tax balance and finance balance are strictly separated and both withdraw to the same superadmin bank account', () => {
    const financeApi = fs.readFileSync(
      path.join(rootDir, 'src/app/api/admin/finance/route.ts'),
      'utf-8'
    )
    const withdrawApi = fs.readFileSync(
      path.join(rootDir, 'src/app/api/admin/finance/withdraw/route.ts'),
      'utf-8'
    )
    const taxApi = fs.readFileSync(
      path.join(rootDir, 'src/app/api/admin/tax/route.ts'),
      'utf-8'
    )
    const taxPage = fs.readFileSync(
      path.join(rootDir, 'src/app/dashboard/admin/tax/page.tsx'),
      'utf-8'
    )
    const returnsApi = fs.readFileSync(
      path.join(rootDir, 'src/app/api/returns/[id]/route.ts'),
      'utf-8'
    )

    // Both Finance & Tax reference the exact same Superadmin holding bank account constant
    expect(financeApi).toContain('SUPERADMIN_HOLDING_BANK_ACCOUNT')
    expect(withdrawApi).toContain('SUPERADMIN_HOLDING_BANK_ACCOUNT')
    expect(taxApi).toContain('SUPERADMIN_HOLDING_BANK_ACCOUNT')
    expect(taxPage).toContain('SUPERADMIN_HOLDING_BANK_ACCOUNT')

    // Finance treats rejected-return escrow orders as settled (siap cair) even in legacy status or consolidated view
    expect(financeApi).toContain('isAllRejectedFinal')
    expect(financeApi).toContain('isConsolidated')
    expect(taxApi).toContain('calculateRejectedReturnShareRatio')

    // All REJECTED paths call releaseOrderFromEscrowIfRejectedFinal
    const rejectCalls = returnsApi.match(
      /releaseOrderFromEscrowIfRejectedFinal\(existing\.orderId\)/g
    )
    expect(rejectCalls?.length).toBeGreaterThanOrEqual(3)
  })

  it('6. verifies removal of info box and all emojis from tax policy descriptions for professional appearance', () => {
    const taxPagePath = path.join(
      rootDir,
      'src',
      'app',
      'dashboard',
      'admin',
      'tax',
      'page.tsx'
    )
    const content = fs.readFileSync(taxPagePath, 'utf-8')

    // Box info biru kepatuhan telah dihapus
    expect(content).not.toContain(
      'Informasi Kepatuhan Pajak Platform Affiliate Gadget'
    )

    // Seluruh emoji di label deskripsi telah dibersihkan
    expect(content).not.toContain('⚖️')
    expect(content).not.toContain('🎯')
    expect(content).not.toContain('🔄')
    expect(content).not.toContain('🏦')

    // Label bersih tetap ada
    expect(content).toContain('Dasar Hukum:')
    expect(content).toContain('Tujuan &amp; Penjelasan:')
    expect(content).toContain('Alur Dana:')
    expect(content).toContain('Kode e-Billing DJP:')
  })

  it('8. verifies inline OTP form in both tax withdrawal modal and finance withdrawal modal (no stacked step-up modal)', () => {
    const taxPage = fs.readFileSync(
      path.join(rootDir, 'src/app/dashboard/admin/tax/page.tsx'),
      'utf-8'
    )
    const taxApi = fs.readFileSync(
      path.join(rootDir, 'src/app/api/admin/tax/route.ts'),
      'utf-8'
    )
    const withdrawalModal = fs.readFileSync(
      path.join(
        rootDir,
        'src/components/admin/finance/modals/withdrawal-modal.tsx'
      ),
      'utf-8'
    )

    // Tax page has inline OTP field right inside the withdrawal modal & auto-requests OTP without stacked dialog
    expect(taxPage).toContain('Kode OTP WhatsApp (6 Digit)')
    expect(taxPage).toContain('otpCode: withdrawOtpCode.trim()')
    expect(taxPage).not.toContain('STEP_UP_REQUIRED')
    expect(taxApi).toContain('confirmSuperadminStepUpOtp')

    // Finance withdrawal modal has single-form inline OTP without multi-step Tahap 1/2 or extra description screen
    expect(withdrawalModal).toContain('Kode OTP WhatsApp (6 Digit)')
    expect(withdrawalModal).toContain('Konfirmasi Tarik Saldo')
    expect(withdrawalModal).not.toContain('Tahap 1/2')
    expect(withdrawalModal).not.toContain('Kirim OTP & Lanjutkan')
  })
})
