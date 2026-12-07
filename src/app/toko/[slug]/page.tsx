import { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { headers } from 'next/headers'
import { parseUserAgent } from '@/lib/user-agent-parser'
import { getStoreDetailData } from '@/lib/store-data'
import StoreDetailClient from './store-detail-client'

interface PageProps {
  params: Promise<{ slug: string }>
}

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params
  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL || 'https://affiliategadget.id'

  const store = await getStoreDetailData(slug)
  if (!store) {
    return {
      title: 'Toko Tidak Ditemukan | Affiliate Gadget',
      description: 'Cabang toko resmi tidak ditemukan di Affiliate Gadget.',
      robots: { index: false, follow: true },
      alternates: {
        canonical: `${baseUrl}/toko/${slug}`,
      },
    }
  }

  const canonicalSlug = store.slug || slug
  const canonicalUrl = `${baseUrl}/toko/${canonicalSlug}`
  const cleanStoreName = store.name.replace(/^Affiliate Gadget\s*[-–—]\s*/i, '')
  const cityLabel = store.city || 'Indonesia'
  const title = `${cleanStoreName} — Toko HP Second Bergaransi ${cityLabel} | Affiliate Gadget`
  const description = `Kunjungi gerai resmi ${store.name} di ${store.address || cityLabel}. Jual iPhone, Samsung, Xiaomi second like new bergaransi tukar unit 30 hari & bonus aksesoris 3-in-1.`
  const coverImage =
    store.banner || store.heroImage || store.logo || `${baseUrl}/logo.webp`

  return {
    title,
    description,
    keywords: [
      cleanStoreName,
      store.name,
      `toko hp second ${cityLabel}`,
      `jual iphone second ${cityLabel}`,
      `jual hp bekas ${cityLabel}`,
      `hp second bergaransi ${cityLabel}`,
      'affiliate gadget',
    ],
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      siteName: 'Affiliate Gadget',
      locale: 'id_ID',
      type: 'website',
      images: [
        {
          url: coverImage,
          width: 1200,
          height: 630,
          alt: store.name,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [coverImage],
    },
  }
}

export default async function StoreDetailPage({ params }: PageProps) {
  const { slug } = await params
  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL || 'https://affiliategadget.id'

  const store = await getStoreDetailData(slug)

  if (!store) {
    notFound()
  }

  // 301 Permanent Redirect jika diakses via ID mentah daripada slug bersih
  if (store.slug && decodeURIComponent(slug).trim() !== store.slug) {
    permanentRedirect(`/toko/${store.slug}`)
  }

  const headersList = await headers()
  const ua = headersList.get('user-agent') || ''
  const clientDevice = parseUserAgent(ua)
  const isMobileDevice = clientDevice.deviceType === 'mobile'

  const canonicalUrl = `${baseUrl}/toko/${store.slug || slug}`

  // Schema.org ElectronicsStore + BreadcrumbList rich snippet
  const schemaJson = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ElectronicsStore',
        name: store.name,
        image:
          store.banner ||
          store.heroImage ||
          store.logo ||
          `${baseUrl}/logo.webp`,
        telephone: store.phone || store.whatsapp || '+6281234567890',
        address: {
          '@type': 'PostalAddress',
          streetAddress: store.address || '',
          addressLocality: store.city || '',
          addressCountry: 'ID',
        },
        url: canonicalUrl,
        ...(store.latitude && store.longitude
          ? {
              geo: {
                '@type': 'GeoCoordinates',
                latitude: Number(store.latitude),
                longitude: Number(store.longitude),
              },
            }
          : {}),
        ...(store.totalReview > 0
          ? {
              aggregateRating: {
                '@type': 'AggregateRating',
                ratingValue: store.rating || 5.0,
                reviewCount: store.totalReview,
                bestRating: 5,
                worstRating: 1,
              },
            }
          : {}),
        ...(store.schedules && store.schedules.length > 0
          ? {
              openingHoursSpecification: store.schedules.map((sched: any) => ({
                '@type': 'OpeningHoursSpecification',
                dayOfWeek: sched.day,
                opens: sched.openTime || '10:00',
                closes: sched.closeTime || '21:00',
              })),
            }
          : {}),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Beranda', item: baseUrl },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Toko Resmi',
            item: `${baseUrl}/toko`,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: store.name,
            item: canonicalUrl,
          },
        ],
      },
    ],
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(schemaJson).replace(/</g, '\\u003c'),
        }}
      />
      <StoreDetailClient
        initialStore={store}
        initialIsMobile={isMobileDevice}
      />
    </>
  )
}
