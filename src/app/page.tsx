import { headers } from 'next/headers'
import { parseUserAgent } from '@/lib/user-agent-parser'
import { getGadgetCatalogInitialData } from '@/lib/gadget-catalog-data'
import { HomeClient } from '@/components/landing/home-client'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const headerList = await headers()
  const ua = headerList.get('user-agent') || ''
  const isMobileDevice = parseUserAgent(ua).deviceType === 'mobile'

  const initialCatalogData = isMobileDevice
    ? await getGadgetCatalogInitialData(12)
    : undefined

  return (
    <HomeClient
      initialIsMobile={isMobileDevice}
      initialCatalogData={initialCatalogData}
    />
  )
}
