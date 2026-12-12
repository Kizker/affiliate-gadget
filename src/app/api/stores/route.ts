import { NextResponse } from 'next/server'
import prisma from '@/lib/db'
import { auth } from '@/auth'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const city = searchParams.get('city') || ''
    const scoped = searchParams.get('scoped') === 'true'

    const where: any = {
      isActive: true,
    }

    if (city) {
      where.city = { contains: city, mode: 'insensitive' }
    }

    // If scoped=true and request is from a STORE_ADMIN, restrict strictly to their store only
    if (scoped) {
      const session = await auth()
      if (
        session?.user?.role === 'STORE_ADMIN' ||
        session?.user?.role === 'STORE_SALES'
      ) {
        let storeId = session.user.storeId
        if (!storeId && session.user.id) {
          const u = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: { storeId: true },
          })
          storeId = u?.storeId || null
        }
        if (!storeId) {
          return NextResponse.json(
            { success: true, data: [] },
            {
              headers: {
                'Cache-Control': 'no-store, no-cache, must-revalidate',
              },
            }
          )
        }
        where.id = storeId
      }
    }

    // Security: Public select whitelist — NEVER leak bankAccounts, taxId/NPWP, commissionRate, or bankAccountUpdatedAt!
    const stores = await prisma.store.findMany({
      where,
      select: {
        id: true,
        name: true,
        slug: true,
        companyName: true,
        tagline: true,
        description: true,
        logo: true,
        banner: true,
        address: true,
        city: true,
        province: true,
        postalCode: true,
        latitude: true,
        longitude: true,
        phone: true,
        whatsapp: true,
        rating: true,
        totalReview: true,
        totalSales: true,
        isActive: true,
        isOwnerStore: true,
        schedules: {
          select: {
            id: true,
            day: true,
            openTime: true,
            closeTime: true,
            isClosed: true,
          },
        },
        _count: {
          select: {
            products: true,
            orders: true,
          },
        },
      },
      orderBy: [{ isOwnerStore: 'desc' }, { rating: 'desc' }],
    })

    const normalizedStores = stores.map((s) => ({
      ...s,
      rating: (s.totalReview || 0) > 0 ? Number(s.rating || 0) : 0,
    }))

    const headers: Record<string, string> = scoped
      ? { 'Cache-Control': 'no-store, no-cache, must-revalidate' }
      : { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' }

    return NextResponse.json(
      {
        success: true,
        data: normalizedStores,
      },
      { headers }
    )
  } catch (error) {
    console.error('Error fetching stores:', error)
    return NextResponse.json(
      { success: false, error: 'Gagal memuat daftar toko afiliasi' },
      { status: 500 }
    )
  }
}
