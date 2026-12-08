import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { parseUserAgent } from '@/lib/user-agent-parser'
import { getGadgetCatalogInitialData } from '@/lib/gadget-catalog-data'
import { HomeClient } from '@/components/landing/home-client'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  alternates: {
    canonical: '/',
  },
}

export default async function HomePage() {
  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL || 'https://affiliategadget.id'
  const headerList = await headers()
  const ua = headerList.get('user-agent') || ''
  const isMobileDevice = parseUserAgent(ua).deviceType === 'mobile'

  const initialCatalogData = isMobileDevice
    ? await getGadgetCatalogInitialData(20)
    : undefined

  // Schema.org Organization + WebSite SearchAction agar Google menampilkan Sitelinks Search Box
  const websiteSchema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: 'Affiliate Gadget',
        url: baseUrl,
        logo: `${baseUrl}/icon.png`,
        description:
          'Marketplace handphone & gadget second original bergaransi toko 30 hari tukar unit se-Indonesia.',
      },
      {
        '@type': 'WebSite',
        name: 'Affiliate Gadget',
        url: baseUrl,
        potentialAction: {
          '@type': 'SearchAction',
          target: `${baseUrl}/gadget?search={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(websiteSchema).replace(/</g, '\\u003c'),
        }}
      />
      <HomeClient
        initialIsMobile={isMobileDevice}
        initialCatalogData={initialCatalogData}
      />
    </>
  )
}
