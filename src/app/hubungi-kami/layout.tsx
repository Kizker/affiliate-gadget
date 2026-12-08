import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Pusat Bantuan & Hubungi Kami | Affiliate Gadget',
  description:
    'Pusat bantuan resmi Affiliate Gadget. Temukan jawaban FAQ seputar garansi 30 hari, bonus aksesoris 3-in-1, asuransi pengiriman, atau hubungi tim CS kami.',
  alternates: {
    canonical: '/hubungi-kami',
  },
  openGraph: {
    title: 'Pusat Bantuan & Hubungi Kami | Affiliate Gadget',
    description:
      'FAQ garansi 30 hari tukar unit, asuransi kurir JNE & Gojek, lokasi toko fisik, dan live chat CS resmi Affiliate Gadget.',
    url: '/hubungi-kami',
    type: 'website',
  },
}

const faqSchema = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: [
    {
      '@type': 'Question',
      name: 'Bagaimana prosedur klaim Garansi 30 Hari Tukar Unit Gadget Second?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Jika smartphone second Anda mengalami kendala fungsional non-kelalaian dalam kurun 30 hari sejak barang diterima, Anda cukup memasukkan nomor pesanan di halaman Garansi atau langsung membawa unit ke counter toko terdekat untuk pemeriksaan teknisi kilat.',
      },
    },
    {
      '@type': 'Question',
      name: 'Apakah semua unit second sudah termasuk paket bonus 3-in-1?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Ya, setiap pembelian gadget second original di platform kami otomatis mendapatkan paket bundling aksesoris gratis senilai Rp 350.000 (Case Premium, Tempered Glass HD, dan Adaptor Fast Charging).',
      },
    },
    {
      '@type': 'Question',
      name: 'Apakah pengiriman ke luar kota tercover asuransi penuh?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Seluruh pesanan wajib diasuransikan 100% via kurir resmi rekanan kami (JNE Express & Gojek Instant). Jika paket hilang atau rusak selama perjalanan, unit diganti unit normal teruji atau dana dikembalikan penuh.',
      },
    },
    {
      '@type': 'Question',
      name: 'Bisakah saya datang langsung mengecek kondisi fisik barang di toko?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Tentu bisa. Anda dapat mengecek ketersediaan unit second di halaman Toko, lalu datang langsung ke cabang untuk melihat kondisi fisik, battery health, dan mencoba unit sebelum membeli.',
      },
    },
  ],
}

export default function HubungiKamiLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(faqSchema).replace(/</g, '\\u003c'),
        }}
      />
      {children}
    </>
  )
}
