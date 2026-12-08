import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'

import { isAdminStaffRole } from '@/lib/dashboard-utils'

// POST - Claim a chat room
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ roomId: string }> }
) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Check if user is admin or staff
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, name: true, storeId: true },
    })

    const allowedClaimRoles = [
      'SUPER_ADMIN',
      'ADMIN',
      'STORE_ADMIN',
      'STORE_SALES',
      'AFTER_SALES',
    ]
    if (!user || !allowedClaimRoles.includes(user.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { roomId } = await params

    // Get the room
    const room = await prisma.adminChatRoom.findUnique({
      where: { id: roomId },
      include: {
        claimedBy: {
          select: { id: true, name: true },
        },
        order: {
          select: { id: true, storeId: true },
        },
      },
    })

    if (!room) {
      return NextResponse.json({ error: 'Room not found' }, { status: 404 })
    }

    // Check store scope for STORE_ADMIN / STORE_SALES (never allow claiming null-storeId CS/Mitra rooms or other stores!)
    if (user.role === 'STORE_ADMIN' || user.role === 'STORE_SALES') {
      let userStoreId = user.storeId
      if (!userStoreId && session.user.email) {
        const s = await prisma.store.findFirst({
          where: { email: session.user.email },
          select: { id: true },
        })
        userStoreId = s?.id || null
      }
      if (!userStoreId || !room.storeId || room.storeId !== userStoreId) {
        return NextResponse.json(
          {
            error: 'Akses klaim chat toko lain atau kanal CS platform ditolak',
          },
          { status: 403 }
        )
      }
    }

    // Check store group scope for AFTER_SALES even on unclaimed rooms (prevent claiming CS Superadmin or foreign store rooms)
    if (user.role === 'AFTER_SALES') {
      const groups = await prisma.storeGroup.findMany({
        where: { afterSalesUserId: session.user.id },
        include: { stores: { select: { id: true } } },
      })
      const storeIds = Array.from(
        new Set(groups.flatMap((g) => g.stores.map((s) => s.id)))
      )
      const roomStoreId = room.storeId || (room.order as any)?.storeId
      if (!roomStoreId || !storeIds.includes(roomStoreId)) {
        return NextResponse.json(
          { error: 'Room chat ini bukan milik grup cabang binaan Anda' },
          { status: 403 }
        )
      }
    }

    // Check if room is already claimed
    if (room.claimedById) {
      if (room.claimedById === session.user.id) {
        return NextResponse.json({
          message: 'Room already claimed by you',
          room,
        })
      }

      // Allow handover to AFTER_SALES if store belongs to their group
      let allowHandover = false
      if (user.role === 'AFTER_SALES') {
        const groups = await prisma.storeGroup.findMany({
          where: { afterSalesUserId: session.user.id },
          include: { stores: { select: { id: true } } },
        })
        const storeIds = Array.from(
          new Set(groups.flatMap((g) => g.stores.map((s) => s.id)))
        )
        const roomStoreId = room.storeId || (room.order as any)?.storeId
        if (storeIds.includes(roomStoreId || '')) {
          allowHandover = true
        }
      }

      if (!allowHandover) {
        return NextResponse.json(
          {
            error: `Room already claimed by ${room.claimedBy?.name || 'another admin'}`,
          },
          { status: 409 }
        )
      }
    }

    // Claim the room
    const updatedRoom = await prisma.adminChatRoom.update({
      where: { id: roomId },
      data: {
        claimedById: session.user.id,
        claimedAt: new Date(),
        ...(user.role === 'STORE_ADMIN' && user.storeId && !room.storeId
          ? { storeId: user.storeId }
          : {}),
      },
      include: {
        claimedBy: {
          select: { id: true, name: true },
        },
        customer: {
          select: { id: true, name: true, email: true },
        },
        order: {
          select: { id: true, orderNumber: true, status: true },
        },
      },
    })

    return NextResponse.json({
      message: 'Room claimed successfully',
      room: updatedRoom,
    })
  } catch (error) {
    console.error('Error claiming room:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
