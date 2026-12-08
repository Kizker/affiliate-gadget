import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Masuk Akun | Affiliate Gadget',
  description:
    'Masuk ke akun Affiliate Gadget untuk melacak pesanan, klaim garansi 30 hari, dan live chat dengan toko resmi.',
  alternates: {
    canonical: '/login',
  },
  robots: {
    index: false,
    follow: false,
  },
}

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return children
}
