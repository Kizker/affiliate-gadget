import type { Metadata, Viewport } from 'next'
import { Poppins } from 'next/font/google'
import '@/styles/globals.css'
import { Toaster } from '@/components/ui/toaster'
import { BrandSonnerToaster } from '@/components/ui/brand-sonner-toaster'
import { BrandConfirmDialogHost } from '@/components/ui/brand-confirm-dialog'
import { SessionProvider } from '@/components/providers/session-provider'
import { IosScrollGuard } from '@/components/shared/ios-scroll-guard'
import { RouteTransitionLoader } from '@/components/shared/route-transition-loader'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  // WCAG 1.4.4 & Lighthouse 100 scaling enabled (formerly maximumScale: 1, userScalable: false)
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#EA580C' },
    { media: '(prefers-color-scheme: dark)', color: '#111111' },
  ],
}

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-poppins',
  display: 'swap',
  preload: true,
})

const SITE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://affiliategadget.id'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default:
      'Affiliate Gadget — Jual Beli HP Second Bergaransi 30 Hari & Servis LCD Resmi',
    template: '%s',
  },
  description:
    'Marketplace HP second / handphone bekas berkualitas terverifikasi se-Indonesia. Jual iPhone, Samsung, Xiaomi, MacBook second like new dengan garansi toko 30 hari tukar unit, lolos uji 30 titik teknisi, bonus 3-in-1, dan servis LCD kilat 2 jam.',
  keywords: [
    'hp second',
    'handphone second',
    'jual beli hp second',
    'hp bekas bergaransi',
    'iphone second ibox',
    'samsung second sein',
    'xiaomi second original',
    'macbook second like new',
    'toko hp second terpercaya',
    'hp second like new',
    'garansi 30 hari tukar unit',
    'servis lcd hp kilat',
    'affiliate gadget',
  ],
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  icons: {
    icon: [
      { url: '/favicon.svg?v=4', type: 'image/svg+xml' },
      { url: '/favicon.ico?v=4' },
      { url: '/favicon-96x96.png?v=4', sizes: '96x96', type: 'image/png' },
    ],
    shortcut: '/favicon.ico?v=4',
    apple: '/apple-touch-icon.png?v=4',
  },
  manifest: '/site.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Affiliate Gadget',
    statusBarStyle: 'default',
  },
  openGraph: {
    title:
      'Affiliate Gadget — Jual Beli HP Second Bergaransi 30 Hari & Servis LCD Resmi',
    description:
      'Marketplace HP second berkualitas terverifikasi se-Indonesia. iPhone, Samsung, Xiaomi second like new, garansi 30 hari tukar unit, lolos uji teknisi, dan paket bonus aksesoris 3-in-1.',
    url: SITE_URL,
    siteName: 'Affiliate Gadget',
    locale: 'id_ID',
    type: 'website',
    images: [
      {
        url: `${SITE_URL}/brand/v4/social/v4-og-image.png`,
        width: 1200,
        height: 630,
        alt: 'Affiliate Gadget — Marketplace HP Second Bergaransi 30 Hari',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Affiliate Gadget — Jual Beli HP Second Bergaransi 30 Hari',
    description:
      'Jual iPhone, Samsung, Xiaomi second like new bergaransi 30 hari tukar unit & bonus 3-in-1.',
    images: [`${SITE_URL}/brand/v4/social/v4-twitter-card.png`],
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="id" className={poppins.variable} suppressHydrationWarning>
      <body className="font-sans antialiased">
        <a href="#main-content" className="skip-link">
          Lewati ke konten utama
        </a>
        <IosScrollGuard />
        <RouteTransitionLoader />
        <SessionProvider>{children}</SessionProvider>
        <Toaster />
        <BrandSonnerToaster
          position="top-right"
          visibleToasts={1}
          expand={false}
        />
        <BrandConfirmDialogHost />
      </body>
    </html>
  )
}
