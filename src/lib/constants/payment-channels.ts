export type MidtransPaymentChannel =
  | 'qris'
  | 'bca_va'
  | 'mandiri_va'
  | 'bni_va'
  | 'bri_va'

export interface PaymentChannelOption {
  id: MidtransPaymentChannel
  name: string
  shortName: string
  desc: string
  badge?: string
  logoSrc: string
  iconType: 'qris' | 'bank'
  iconColorClass: string
}

export const MIDTRANS_PAYMENT_CHANNELS: PaymentChannelOption[] = [
  {
    id: 'qris',
    name: 'QRIS Instan',
    shortName: 'QRIS',
    desc: 'BCA Mobile, Livin, GoPay, OVO, Dana, ShopeePay',
    logoSrc: '/images/banks/qris.svg',
    iconType: 'qris',
    iconColorClass: 'text-orange-500',
  },
  {
    id: 'bca_va',
    name: 'BCA Virtual Account',
    shortName: 'BCA VA',
    desc: 'Verifikasi otomatis 24 jam via m-BCA / ATM',
    logoSrc: '/images/banks/bca.svg',
    iconType: 'bank',
    iconColorClass: 'text-blue-600',
  },
  {
    id: 'mandiri_va',
    name: 'Mandiri Bill Payment',
    shortName: 'Mandiri VA',
    desc: "Livin' by Mandiri & ATM Mandiri",
    logoSrc: '/images/banks/mandiri.svg',
    iconType: 'bank',
    iconColorClass: 'text-amber-600',
  },
  {
    id: 'bni_va',
    name: 'BNI Virtual Account',
    shortName: 'BNI VA',
    desc: 'BNI Mobile Banking, SMS Banking & ATM',
    logoSrc: '/images/banks/bni.svg',
    iconType: 'bank',
    iconColorClass: 'text-teal-600',
  },
  {
    id: 'bri_va',
    name: 'BRI Virtual Account (BRIVA)',
    shortName: 'BRI VA',
    desc: 'BRImo & ATM Bank BRI',
    logoSrc: '/images/banks/bri.svg',
    iconType: 'bank',
    iconColorClass: 'text-blue-700',
  },
]

const VALID_CHANNELS = new Set<string>(
  MIDTRANS_PAYMENT_CHANNELS.map((c) => c.id)
)

export function isValidPaymentChannel(
  value: unknown
): value is MidtransPaymentChannel {
  return typeof value === 'string' && VALID_CHANNELS.has(value)
}
