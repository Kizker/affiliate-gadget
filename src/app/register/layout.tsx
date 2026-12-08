import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Daftar Akun Baru | Affiliate Gadget',
  description:
    'Daftar akun pembeli, admin toko, atau mitra servis resmi di platform Affiliate Gadget.',
  alternates: {
    canonical: '/register',
  },
  robots: {
    index: false,
    follow: false,
  },
}

export default function RegisterLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return children
}
