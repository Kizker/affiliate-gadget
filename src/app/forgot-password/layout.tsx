import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Lupa Kata Sandi | Affiliate Gadget',
  description:
    'Atur ulang kata sandi akun Affiliate Gadget Anda secara aman melalui verifikasi OTP.',
  alternates: {
    canonical: '/forgot-password',
  },
  robots: {
    index: false,
    follow: false,
  },
}

export default function ForgotPasswordLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return children
}
