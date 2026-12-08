import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Cek & Klaim Garansi 30 Hari Tukar Unit | Affiliate Gadget',
  description:
    'Periksa status garansi toko 30 hari tukar unit gadget second di Affiliate Gadget dengan nomor pesanan atau resi. Proses verifikasi transparan dan cepat.',
  alternates: {
    canonical: '/garansi',
  },
  openGraph: {
    title: 'Cek & Klaim Garansi 30 Hari Tukar Unit | Affiliate Gadget',
    description:
      'Cek masa aktif garansi toko 30 hari tukar unit dan ajukan klaim purna jual langsung ke tim After Sales Affiliate Gadget.',
    url: '/garansi',
    type: 'website',
  },
}

export default function GaransiLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <div id="main-content">{children}</div>
}
