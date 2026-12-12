'use client'

import React from 'react'
import type { MidtransPaymentChannel } from '@/lib/constants/payment-channels'

const LOGO_MAP: Record<MidtransPaymentChannel, { src: string; alt: string }> = {
  qris: { src: '/images/banks/qris.svg', alt: 'Logo QRIS' },
  bca_va: { src: '/images/banks/bca.svg', alt: 'Logo Bank BCA' },
  mandiri_va: { src: '/images/banks/mandiri.svg', alt: 'Logo Bank Mandiri' },
  bni_va: { src: '/images/banks/bni.svg', alt: 'Logo Bank BNI' },
  bri_va: { src: '/images/banks/bri.svg', alt: 'Logo Bank BRI' },
}

export function PaymentProviderLogo({
  channel,
  size = 'md',
  className = '',
}: {
  channel: MidtransPaymentChannel
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const logo = LOGO_MAP[channel] || LOGO_MAP.qris
  const sizeClass =
    size === 'sm'
      ? 'h-8 w-14 px-1.5 py-1 rounded-lg'
      : size === 'lg'
        ? 'h-11 w-[74px] px-2 py-1.5 rounded-xl'
        : 'h-10 w-16 px-1.5 py-1 rounded-xl'

  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden border border-slate-200/80 bg-white dark:border-slate-700/80 ${sizeClass} ${className}`}
    >
      <img
        src={logo.src}
        alt={logo.alt}
        className="h-full w-full object-contain"
      />
    </div>
  )
}
