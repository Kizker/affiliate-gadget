import { Metadata } from 'next'
import { headers } from 'next/headers'
import { permanentRedirect } from 'next/navigation'
import { parseUserAgent } from '@/lib/user-agent-parser'
import { getGadgetDetail } from '@/lib/gadget-data'
import GadgetDetailClient from './gadget-detail-client'

interface PageProps {
  params: Promise<{ id: string }>
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>
}

function buildSearchQueryString(searchParams?: {
  [key: string]: string | string[] | undefined
}): string {
  if (!searchParams) return ''
  const qs = new URLSearchParams()
  for (const [key, value] of Object.entries(searchParams)) {
    if (Array.isArray(value)) {
      value.forEach((v) => {
        if (v !== undefined) qs.append(key, v)
      })
    } else if (value !== undefined) {
      qs.set(key, value)
    }
  }
  const str = qs.toString()
  return str ? `?${str}` : ''
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { id } = await params
  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL || 'https://affiliategadget.id'

  try {
    const product = await getGadgetDetail(id)

    if (!product) {
      return {
        title: 'Gadget Tidak Ditemukan | Affiliate Gadget',
        description:
          'Produk gadget tidak ditemukan atau sudah tidak tersedia di Affiliate Gadget.',
        robots: { index: false, follow: true },
        alternates: {
          canonical: `${baseUrl}/gadget/${id}`,
        },
      }
    }

    const canonicalSlug = product.slug || id
    const canonicalUrl = `${baseUrl}/gadget/${canonicalSlug}`

    // Hitung harga minimum (varian termurah atau harga produk dasar)
    const minVariantPrice = product.variants?.length
      ? Math.min(...product.variants.map((v: any) => Number(v.price)))
      : Number(product.price)
    const effectivePrice =
      minVariantPrice > 0 ? minVariantPrice : Number(product.price)
    const formattedPrice = `Rp ${effectivePrice.toLocaleString('id-ID')}`

    const storeName =
      product.store?.name?.replace(/^Affiliate Gadget\s*[-–—]\s*/i, '') ||
      product.store?.name ||
      'Toko Resmi'
    const cityName = product.store?.city ? ` • ${product.store.city}` : ''
    const cityPlain = product.store?.city || 'Indonesia'

    const conditionMap: Record<string, string> = {
      LIKE_NEW: 'Like New 99%',
      SECOND_MULUS: 'Second Mulus 95%',
      GRADE_A: 'Second Grade A',
    }
    const conditionLabel =
      conditionMap[product.condition] || 'Second Original Terverifikasi'

    const brandName = product.brand || 'Gadget'
    const title = `Jual ${product.name} — ${formattedPrice} | Affiliate Gadget`
    const description = `${conditionLabel} • ${formattedPrice} • Garansi 30 Hari Tukar Unit Baru • Paket Bonus 3-in-1 Lengkap. Tersedia di ${storeName}${cityName}. Beli HP second bergaransi resmi sekarang!`
    const primaryImage = product.images?.[0] || `${baseUrl}/icon.png`

    const keywords = Array.from(
      new Set(
        [
          product.name,
          `jual ${product.name}`,
          `harga ${product.name} second`,
          `${product.name} bekas`,
          `${brandName} second`,
          `${brandName} second ${cityPlain}`,
          `hp second ${cityPlain}`,
          'handphone second bergaransi',
          'hp bekas like new',
          'garansi 30 hari tukar unit',
          'affiliate gadget',
        ].filter(Boolean)
      )
    )

    return {
      title,
      description,
      keywords,
      alternates: {
        canonical: canonicalUrl,
      },
      openGraph: {
        title,
        description,
        url: canonicalUrl,
        siteName: 'Affiliate Gadget',
        locale: 'id_ID',
        images: [
          {
            url: primaryImage,
            width: 1200,
            height: 630,
            alt: product.name,
          },
        ],
        type: 'website',
      },
      twitter: {
        card: 'summary_large_image',
        title,
        description,
        images: [primaryImage],
      },
    }
  } catch (error) {
    console.error('[Gadget Metadata Error]:', error)
    return {
      title: 'Detail Gadget | Affiliate Gadget',
      description:
        'Marketplace Gadget Second Terpercaya Bergaransi 30 Hari Tukar Unit & Asuransi Pengiriman.',
      alternates: {
        canonical: `${baseUrl}/gadget/${id}`,
      },
    }
  }
}

export default async function Page({ params, searchParams }: PageProps) {
  const { id } = await params
  const resolvedSearchParams = searchParams ? await searchParams : undefined
  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL || 'https://affiliategadget.id'

  // Preload gadget data on the server for instant SSR hydration
  const product = await getGadgetDetail(id)

  // 301 Permanent Redirect dari legacy ID (mis. sd_eta_205 / CUID) ke URL SEO slug bersih
  if (product?.slug) {
    const decodedParam = decodeURIComponent(id).trim()
    if (decodedParam !== product.slug) {
      const qs = buildSearchQueryString(resolvedSearchParams)
      permanentRedirect(`/gadget/${product.slug}${qs}`)
    }
  }

  // Detect mobile device on server to eliminate mobile hydration flash & double-mount
  const headerList = await headers()
  const ua = headerList.get('user-agent') || ''
  const isMobileDevice = parseUserAgent(ua).deviceType === 'mobile'

  const canonicalSlug = product?.slug || id
  const canonicalUrl = `${baseUrl}/gadget/${canonicalSlug}`

  let jsonLd: any = null
  if (product) {
    const variantPrices = (product.variants || [])
      .map((v: any) => Number(v.price))
      .filter((p: number) => p > 0)
    const minVariantPrice =
      variantPrices.length > 0
        ? Math.min(...variantPrices)
        : Number(product.price)
    const maxVariantPrice =
      variantPrices.length > 0
        ? Math.max(...variantPrices)
        : Number(product.price)
    const effectivePrice =
      minVariantPrice > 0 ? minVariantPrice : Number(product.price)

    const availability =
      (product.etalaseTotalStock ?? product.stock ?? 0) > 0
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock'

    const productSchema: Record<string, any> = {
      '@type': 'Product',
      name: product.name,
      sku: product.etalaseId || product.id,
      image:
        product.images && product.images.length > 0
          ? product.images
          : [`${baseUrl}/icon.png`],
      description:
        product.description ||
        `${product.name} second original bergaransi 30 hari tukar unit dan paket bonus aksesoris 3-in-1 di Affiliate Gadget.`,
      brand: {
        '@type': 'Brand',
        name: product.brand || 'Affiliate Gadget',
      },
      category: product.category || 'Smartphone Second',
      itemCondition: 'https://schema.org/UsedCondition',
      offers:
        variantPrices.length > 1 && maxVariantPrice > minVariantPrice
          ? {
              '@type': 'AggregateOffer',
              priceCurrency: 'IDR',
              lowPrice: effectivePrice,
              highPrice: maxVariantPrice,
              offerCount: variantPrices.length,
              availability,
              itemCondition: 'https://schema.org/UsedCondition',
              url: canonicalUrl,
              seller: {
                '@type': 'Organization',
                name: product.store?.name || 'Affiliate Gadget Official',
              },
            }
          : {
              '@type': 'Offer',
              priceCurrency: 'IDR',
              price: effectivePrice,
              availability,
              itemCondition: 'https://schema.org/UsedCondition',
              url: canonicalUrl,
              seller: {
                '@type': 'Organization',
                name: product.store?.name || 'Affiliate Gadget Official',
              },
              hasMerchantReturnPolicy: {
                '@type': 'MerchantReturnPolicy',
                applicableCountry: 'ID',
                returnPolicyCategory:
                  'https://schema.org/MerchantReturnFiniteReturnWindow',
                merchantReturnDays: product.warrantyDays || 30,
                returnMethod: 'https://schema.org/ReturnByMail',
                returnFees: 'https://schema.org/FreeReturn',
              },
            },
      ...(product.totalReview > 0
        ? {
            aggregateRating: {
              '@type': 'AggregateRating',
              ratingValue: product.rating || 5.0,
              reviewCount: product.totalReview,
              bestRating: 5,
              worstRating: 1,
            },
          }
        : {}),
    }

    const breadcrumbItems = [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Beranda',
        item: baseUrl,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Katalog Gadget Second',
        item: `${baseUrl}/gadget`,
      },
      ...(product.brand
        ? [
            {
              '@type': 'ListItem',
              position: 3,
              name: `${product.brand} Second`,
              item: `${baseUrl}/gadget?brand=${encodeURIComponent(product.brand)}`,
            },
            {
              '@type': 'ListItem',
              position: 4,
              name: product.name,
              item: canonicalUrl,
            },
          ]
        : [
            {
              '@type': 'ListItem',
              position: 3,
              name: product.name,
              item: canonicalUrl,
            },
          ]),
    ]

    jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        productSchema,
        {
          '@type': 'BreadcrumbList',
          itemListElement: breadcrumbItems,
        },
      ],
    }
  }

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
          }}
        />
      )}
      <GadgetDetailClient
        initialProduct={product}
        initialIsMobile={isMobileDevice}
      />
    </>
  )
}
