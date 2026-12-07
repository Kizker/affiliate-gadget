import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'

import { isAdminStaffRole } from '@/lib/dashboard-utils'

// GET - Search orders for sharing in chat
export async function GET(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Check if user is admin or staff
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, storeId: true },
    })

    const allowedOrderChatRoles = [
      'SUPER_ADMIN',
      'STORE_ADMIN',
      'STORE_SALES',
      'AFTER_SALES',
    ]
    if (!user || !allowedOrderChatRoles.includes(user.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { searchParams } = new URL(request.url)
    const search = searchParams.get('search') || ''
    const customerId = searchParams.get('customerId')
    const limit = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get('limit') || '10') || 10)
    )

    const isStoreStaff =
      user.role === 'STORE_ADMIN' || user.role === 'STORE_SALES'
    const userStoreId = user.storeId || (session.user as any).storeId

    if (isStoreStaff && !userStoreId) {
      return NextResponse.json({ orders: [] })
    }

    const where: any = {
      ...(customerId && { userId: customerId }),
      ...(search && {
        orderNumber: { contains: search, mode: 'insensitive' },
      }),
    }

    if (isStoreStaff && userStoreId) {
      where.OR = [
        { storeId: userStoreId },
        { items: { some: { product: { storeId: userStoreId } } } },
      ]
    } else if (user.role === 'AFTER_SALES') {
      const groups = await prisma.storeGroup.findMany({
        where: { afterSalesUserId: session.user.id },
        include: { stores: { select: { id: true } } },
      })
      const allowedStoreIds = groups.flatMap((g) => g.stores.map((s) => s.id))
      if (allowedStoreIds.length === 0) {
        return NextResponse.json({ orders: [] })
      }
      where.OR = [
        { storeId: { in: allowedStoreIds } },
        { items: { some: { product: { storeId: { in: allowedStoreIds } } } } },
      ]
    }

    const orders = await prisma.order.findMany({
      where,
      select: {
        id: true,
        orderNumber: true,
        status: true,
        total: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        items: {
          select: {
            id: true,
            quantity: true,
            price: true,
            rentalDays: true,
            product: {
              select: { name: true, images: true },
            },
            rentalItem: {
              select: { name: true, images: true },
            },
            service: {
              select: { name: true },
            },
          },
        },
      },
      take: limit,
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json({ orders })
  } catch (error) {
    console.error('Error searching orders:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
