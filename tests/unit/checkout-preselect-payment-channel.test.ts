import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  MIDTRANS_PAYMENT_CHANNELS,
  isValidPaymentChannel,
} from '@/lib/constants/payment-channels'

describe('Checkout Pre-Select Midtrans Payment Channel Before Creating Order', () => {
  it('1. menyediakan 5 kanal Midtrans resmi (QRIS, BCA VA, Mandiri, BNI VA, BRI VA) dengan validator ketat', () => {
    const ids = MIDTRANS_PAYMENT_CHANNELS.map((c) => c.id)
    expect(ids).toEqual(['qris', 'bca_va', 'mandiri_va', 'bni_va', 'bri_va'])

    expect(isValidPaymentChannel('qris')).toBe(true)
    expect(isValidPaymentChannel('bca_va')).toBe(true)
    expect(isValidPaymentChannel('mandiri_va')).toBe(true)
    expect(isValidPaymentChannel('bni_va')).toBe(true)
    expect(isValidPaymentChannel('bri_va')).toBe(true)
    expect(isValidPaymentChannel('invalid_channel')).toBe(false)
    expect(isValidPaymentChannel(null)).toBe(false)
  })

  it('2. Mobile & Desktop Checkout menampilkan pilihan kanal pembayaran interaktif sebelum tombol Buat Pesanan', () => {
    const mobileCheckout = fs.readFileSync(
      path.resolve('src/components/checkout/mobile-shopee-checkout-view.tsx'),
      'utf-8'
    )
    expect(mobileCheckout).toContain('MIDTRANS_PAYMENT_CHANNELS.map')
    expect(mobileCheckout).toContain('role="radiogroup"')
    expect(mobileCheckout).toContain('selectedPaymentChannel')
    expect(mobileCheckout).toContain('setSelectedPaymentChannel')

    const desktopCheckout = fs.readFileSync(
      path.resolve('src/app/checkout/page.tsx'),
      'utf-8'
    )
    expect(desktopCheckout).toContain('MIDTRANS_PAYMENT_CHANNELS.map')
    expect(desktopCheckout).toContain('selectedPaymentChannel')
    expect(desktopCheckout).toContain('paymentChannel=')
  })

  it('3. Order Confirmation & CustomPaymentModal langsung mengeksekusi tagihan kanal terpilih tanpa popup pilih ulang', () => {
    const confirmPage = fs.readFileSync(
      path.resolve('src/app/order-confirmation/multiple/page.tsx'),
      'utf-8'
    )
    expect(confirmPage).toContain("searchParams.get('paymentChannel')")
    expect(confirmPage).toContain(
      'initialPaymentMethod={initialPaymentChannel}'
    )

    const paymentModal = fs.readFileSync(
      path.resolve('src/components/payment/custom-payment-modal.tsx'),
      'utf-8'
    )
    expect(paymentModal).toContain(
      'initialPaymentMethod?: CustomPaymentMethod | null'
    )
    expect(paymentModal).toContain(
      'await handleSelectPayment(initialPaymentMethod)'
    )
  })

  it('4. menggunakan logo asli penyedia layanan (QRIS, BCA, Mandiri, BNI, BRI) pada modal pembayaran & checkout', () => {
    const logoFiles = [
      'public/images/banks/qris.svg',
      'public/images/banks/bca.svg',
      'public/images/banks/mandiri.svg',
      'public/images/banks/bni.svg',
      'public/images/banks/bri.svg',
    ]
    for (const file of logoFiles) {
      const fullPath = path.resolve(file)
      expect(fs.existsSync(fullPath)).toBe(true)
      const svgContent = fs.readFileSync(fullPath, 'utf-8')
      expect(svgContent).toContain('<svg')
      expect(svgContent).toContain('<path')
      expect(svgContent).not.toContain('<text')
    }

    const paymentModal = fs.readFileSync(
      path.resolve('src/components/payment/custom-payment-modal.tsx'),
      'utf-8'
    )
    expect(paymentModal).toContain('<PaymentProviderLogo')

    const mobileCheckout = fs.readFileSync(
      path.resolve('src/components/checkout/mobile-shopee-checkout-view.tsx'),
      'utf-8'
    )
    expect(mobileCheckout).toContain('<PaymentProviderLogo')

    const desktopCheckout = fs.readFileSync(
      path.resolve('src/app/checkout/page.tsx'),
      'utf-8'
    )
    expect(desktopCheckout).toContain('<PaymentProviderLogo')
  })
})
