import { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  const baseUrl = (
    process.env.NEXT_PUBLIC_APP_URL || 'https://affiliategadget.id'
  ).replace(/\/+$/, '')

  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/gadget',
          '/gadget/',
          '/toko',
          '/toko/',
          '/servis',
          '/rekomendasi/',
          '/garansi',
          '/hubungi-kami',
          '/resi',
        ],
        disallow: [
          '/dashboard/',
          '/api/',
          '/cart',
          '/checkout',
          '/checkout/',
          '/order-confirmation/',
          '/login',
          '/register',
          '/forgot-password',
          '/clear-cookies',
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  }
}
