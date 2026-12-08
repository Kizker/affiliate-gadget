import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Lacak Resi & Status Pengiriman Kurir | Affiliate Gadget',
  description:
    'Lacak posisi paket pesanan gadget second Anda secara real-time via kurir JNE Express, Gojek Instant, dan Biteship di Affiliate Gadget.',
  alternates: {
    canonical: '/resi',
  },
}

export default function ResiLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return children
}
