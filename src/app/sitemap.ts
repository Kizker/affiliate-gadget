import type { MetadataRoute } from 'next'
import prisma from '@/lib/db'
import { getEtalases } from '@/lib/etalase-db'
import { getMitraServiceListData } from '@/lib/mitra-service-data'

export const dynamic = 'force-dynamic'

const POPULAR_BRANDS = [
  'Apple',
  'Samsung',
  'Xiaomi',
  'OPPO',
  'Vivo',
  'ASUS',
  'Realme',
]

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = (
    process.env.NEXT_PUBLIC_APP_URL || 'https://affiliategadget.id'
  ).replace(/\/+$/, '')
  const now = new Date()

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${baseUrl}/gadget`,
      lastModified: now,
      changeFrequency: 'hourly',
      priority: 0.95,
    },
    {
      url: `${baseUrl}/toko`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/servis`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/garansi`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.75,
    },
    {
      url: `${baseUrl}/hubungi-kami`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${baseUrl}/resi`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    ...POPULAR_BRANDS.map((brand) => ({
      url: `${baseUrl}/gadget?brand=${encodeURIComponent(brand)}`,
      lastModified: now,
      changeFrequency: 'daily' as const,
      priority: 0.85,
    })),
  ]

  const [etalases, stores, mitras] = await Promise.all([
    getEtalases({ onlyActive: true }).catch(() => []),
    prisma.store
      .findMany({
        where: { isActive: true },
        select: { slug: true, updatedAt: true },
      })
      .catch(() => []),
    getMitraServiceListData().catch(() => []),
  ])

  const gadgetRoutes: MetadataRoute.Sitemap = etalases.map((eta) => ({
    url: `${baseUrl}/gadget/${encodeURIComponent(eta.slug || eta.id)}`,
    lastModified: eta.updatedAt ? new Date(eta.updatedAt) : now,
    changeFrequency: 'daily',
    priority: 0.9,
  }))

  const storeRoutes: MetadataRoute.Sitemap = stores
    .filter((s) => Boolean(s.slug))
    .map((store) => ({
      url: `${baseUrl}/toko/${encodeURIComponent(store.slug)}`,
      lastModified: store.updatedAt || now,
      changeFrequency: 'weekly',
      priority: 0.85,
    }))

  const mitraRoutes: MetadataRoute.Sitemap = mitras.map((mitra) => ({
    url: `${baseUrl}/rekomendasi/${encodeURIComponent(mitra.slug || mitra.id)}`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.85,
  }))

  return [...staticRoutes, ...gadgetRoutes, ...storeRoutes, ...mitraRoutes]
}
