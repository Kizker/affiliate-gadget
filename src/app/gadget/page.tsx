import { Metadata } from 'next'
import { headers } from 'next/headers'
import { parseUserAgent } from '@/lib/user-agent-parser'
import { getGadgetCatalogInitialData } from '@/lib/gadget-catalog-data'
import GadgetCatalogClient from './gadget-catalog-client'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  searchParams,
}: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>
}): Promise<Metadata> {
  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL || 'https://affiliategadget.id'
  const sp = searchParams ? await searchParams : undefined
  const rawBrand = typeof sp?.brand === 'string' ? sp.brand.trim() : ''
  const rawSearch = typeof sp?.search === 'string' ? sp.search.trim() : ''
  const hasBrand = rawBrand && rawBrand.toUpperCase() !== 'ALL'

  const title = rawSearch
    ? `Jual ${rawSearch} Second Bergaransi 30 Hari | Affiliate Gadget`
    : hasBrand
      ? `Jual HP ${rawBrand} Second Original Bergaransi 30 Hari | Affiliate Gadget`
      : 'Katalog HP & Gadget Second Original Bergaransi 30 Hari | Affiliate Gadget'

  const description = hasBrand
    ? `Temukan HP & gadget ${rawBrand} second like new original teruji teknisi resmi di Affiliate Gadget. Garansi toko 30 hari tukar unit, bonus 3-in-1 gratis, dan asuransi pengiriman.`
    : 'Temukan smartphone & gadget second berkualitas teruji teknisi resmi di jaringan toko fisik Affiliate Gadget. Jual iPhone, Samsung, Xiaomi, MacBook second garansi 30 hari tukar unit & bonus 3-in-1.'

  const canonical = hasBrand
    ? `${baseUrl}/gadget?brand=${encodeURIComponent(rawBrand)}`
    : `${baseUrl}/gadget`

  return {
    title,
    description,
    keywords: [
      'katalog hp second',
      'jual handphone second',
      'hp bekas bergaransi 30 hari',
      'iphone second ibox',
      'samsung second sein',
      'xiaomi second original',
      ...(hasBrand
        ? [
            `${rawBrand} second`,
            `jual ${rawBrand} bekas`,
            `harga ${rawBrand} second`,
          ]
        : []),
      ...(rawSearch ? [rawSearch, `jual ${rawSearch} second`] : []),
    ],
    alternates: {
      canonical,
    },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: 'Affiliate Gadget',
      locale: 'id_ID',
      type: 'website',
    },
  }
}

function buildNextImageSrcSet(src: string, quality = 70): string {
  const widths = [640, 750, 828, 1080, 1200, 1920]
  const encoded = encodeURIComponent(src)
  return widths
    .map((w) => `/_next/image?url=${encoded}&w=${w}&q=${quality} ${w}w`)
    .join(', ')
}

export default async function GadgetKatalogPage() {
  const headerList = await headers()
  const ua = headerList.get('user-agent') || ''
  const isMobileDevice = parseUserAgent(ua).deviceType === 'mobile'

  const catalogData = await getGadgetCatalogInitialData(
    isMobileDevice ? 20 : 24
  )

  const lcpHeroImg = catalogData.initialHeroSlides[0]?.image || null

  return (
    <>
      {/* Frame-1 LCP Hero Image Preload (Eliminates Resource Load Delay) */}
      {lcpHeroImg &&
        (lcpHeroImg.endsWith('.webp') ? (
          <link
            rel="preload"
            as="image"
            href={lcpHeroImg}
            fetchPriority="high"
          />
        ) : (
          <link
            rel="preload"
            as="image"
            imageSrcSet={buildNextImageSrcSet(lcpHeroImg, 70)}
            imageSizes="(max-width: 768px) 100vw, 1200px"
            fetchPriority="high"
          />
        ))}
      <GadgetCatalogClient
        initialIsMobile={isMobileDevice}
        initialGadgets={catalogData.initialGadgets}
        totalCatalogCount={catalogData.totalCatalogCount}
        hasMoreFromServer={catalogData.hasMoreFromServer}
        initialHeroSlides={catalogData.initialHeroSlides}
        initialPromotedAds={catalogData.initialPromotedAds}
        initialLiveStreams={catalogData.initialLiveStreams}
      />
    </>
  )
}
