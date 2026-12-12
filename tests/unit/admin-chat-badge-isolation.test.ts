import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'fs'
import path from 'path'
import prisma from '@/lib/db'
import { GET as getAdminNavNotifications } from '@/app/api/admin/nav-notifications/route'
import { GET as getAdminChatRooms } from '@/app/api/admin/chat/rooms/route'

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

import { auth } from '@/auth'

describe('Admin Chat Notification Badge Isolation & Accuracy', () => {
  const storeId = 'store-badge-test-001'
  const storeAdminId = 'admin-badge-test-001'
  const afterSalesId = 'as-badge-test-001'
  const superAdminId = 'superadmin-badge-test-001'
  const mitraId = 'mitra-badge-test-001'
  const customerId = 'cust-badge-test-001'
  const groupId = 'group-badge-test-001'
  const completedOrderId = 'order-badge-completed-001'
  const paidOrderId = 'order-badge-paid-001'

  beforeEach(async () => {
    vi.clearAllMocks()

    await prisma.store.upsert({
      where: { id: storeId },
      update: { name: 'Toko Badge Test' },
      create: {
        id: storeId,
        name: 'Toko Badge Test',
        companyName: 'PT Toko Badge Test',
        slug: 'toko-badge-test',
        city: 'Jakarta',
        province: 'DKI Jakarta',
        address: 'Jl. Test 1',
        phone: '081200001111',
      },
    })

    await prisma.user.upsert({
      where: { id: storeAdminId },
      update: { role: 'STORE_ADMIN', storeId, isActive: true },
      create: {
        id: storeAdminId,
        email: 'admin.badge@test.local',
        name: 'Admin Badge',
        role: 'STORE_ADMIN',
        storeId,
        isActive: true,
      },
    })

    await prisma.user.upsert({
      where: { id: afterSalesId },
      update: { role: 'AFTER_SALES', isActive: true },
      create: {
        id: afterSalesId,
        email: 'as.badge@test.local',
        name: 'AfterSales Badge',
        role: 'AFTER_SALES',
        isActive: true,
      },
    })

    await prisma.user.upsert({
      where: { id: superAdminId },
      update: { role: 'SUPER_ADMIN', isActive: true },
      create: {
        id: superAdminId,
        email: 'super.badge@test.local',
        name: 'SuperAdmin Badge',
        role: 'SUPER_ADMIN',
        isActive: true,
      },
    })

    await prisma.user.upsert({
      where: { id: mitraId },
      update: { role: 'MITRA', mitraStatus: 'APPROVED', isActive: true },
      create: {
        id: mitraId,
        email: 'mitra.badge@test.local',
        name: 'Mitra Badge',
        role: 'MITRA',
        mitraStatus: 'APPROVED',
        isActive: true,
      },
    })

    await prisma.storeGroup.upsert({
      where: { id: groupId },
      update: { afterSalesUserId: afterSalesId },
      create: {
        id: groupId,
        name: 'Group Badge',
        afterSalesUserId: afterSalesId,
      },
    })

    await prisma.store.update({
      where: { id: storeId },
      data: { groupId },
    })

    await prisma.user.upsert({
      where: { id: customerId },
      update: { role: 'CUSTOMER', isActive: true },
      create: {
        id: customerId,
        email: 'cust.badge@test.local',
        name: 'Customer Badge',
        role: 'CUSTOMER',
        isActive: true,
      },
    })

    await prisma.order.deleteMany({
      where: { id: { in: [completedOrderId, paidOrderId] } },
    })

    await prisma.adminChatMessage.deleteMany({
      where: {
        room: {
          OR: [
            { customerId },
            { customerId: storeAdminId },
            { claimedById: mitraId },
            { storeId },
          ],
        },
      },
    })
    await prisma.adminChatRoom.deleteMany({
      where: {
        OR: [
          { customerId },
          { customerId: storeAdminId },
          { claimedById: mitraId },
          { storeId },
        ],
      },
    })
  })

  it('1. excludes After Sales unread messages and separates Bantuan Superadmin from Store Admin Pesan badge, inside unified Bell total', async () => {
    await prisma.order.create({
      data: {
        id: completedOrderId,
        orderNumber: 'SPR-BADGE-COMP-1',
        status: 'COMPLETED',
        total: 5000000,
        subtotal: 5000000,
        storeId,
        userId: customerId,
      },
    })

    // Create After Sales room with 3 unread messages from customer
    const asRoom = await prisma.adminChatRoom.create({
      data: {
        customerId,
        storeId,
        orderId: completedOrderId,
        claimedById: afterSalesId,
        lastMessageAt: new Date(),
      },
    })
    await prisma.adminChatMessage.createMany({
      data: [
        {
          roomId: asRoom.id,
          senderId: customerId,
          content: 'p1',
          isRead: false,
        },
        {
          roomId: asRoom.id,
          senderId: customerId,
          content: 'p2',
          isRead: false,
        },
        {
          roomId: asRoom.id,
          senderId: customerId,
          content: 'p3',
          isRead: false,
        },
      ],
    })

    // Create Bantuan Superadmin help room for storeAdmin with 1 unread reply from Superadmin
    const helpRoom = await prisma.adminChatRoom.create({
      data: {
        customerId: storeAdminId,
        storeId: null,
        claimedById: superAdminId,
        lastMessageAt: new Date(),
      },
    })
    await prisma.adminChatMessage.create({
      data: {
        roomId: helpRoom.id,
        senderId: superAdminId,
        content: 'Halo admin toko',
        isRead: false,
      },
    })

    vi.mocked(auth).mockResolvedValue({
      user: {
        id: storeAdminId,
        role: 'STORE_ADMIN',
        storeId,
        email: 'admin.badge@test.local',
      },
    } as any)

    const [navRes, roomsRes] = await Promise.all([
      getAdminNavNotifications(),
      getAdminChatRooms(),
    ])
    const navJson = await navRes.json()
    const roomsJson = await roomsRes.json()

    // Admin customer chat list has 0 unread customer rooms (After Sales excluded, Help separated)
    const unreadCustomerRooms = (roomsJson.rooms || []).filter(
      (r: any) => !r.isStoreHelpToSuperAdmin && (r._count?.messages || 0) > 0
    ).length
    const unreadHelpRooms = (roomsJson.rooms || []).filter(
      (r: any) => r.isStoreHelpToSuperAdmin && (r._count?.messages || 0) > 0
    ).length
    expect(unreadCustomerRooms).toBe(0)
    expect(unreadHelpRooms).toBe(1)
    // Nav badge Pesan MUST match 0 (must not count the 3 After Sales msgs or help room)
    expect(navJson.counts.chat).toBe(0)
    // Bantuan Superadmin has its own separate sidebar badge
    expect(navJson.counts.chatHelp).toBe(1)
    // Unified Bell total includes all notifications including chatHelp
    expect(navJson.counts.total).toBe(1)
  })

  it('2. matches Unread (N) room count for Store Admin, returns activeIds, and unifies Bell total', async () => {
    await prisma.order.create({
      data: {
        id: paidOrderId,
        orderNumber: 'SPR-BADGE-PAID-1',
        status: 'PAID',
        total: 8000000,
        subtotal: 8000000,
        storeId,
        userId: customerId,
      },
    })

    // 1 Store Admin room with 3 consecutive unread messages from customer
    const storeRoom = await prisma.adminChatRoom.create({
      data: {
        customerId,
        storeId,
        claimedById: storeAdminId,
        lastMessageAt: new Date(),
      },
    })
    await prisma.adminChatMessage.createMany({
      data: [
        {
          roomId: storeRoom.id,
          senderId: customerId,
          content: 'halo 1',
          isRead: false,
        },
        {
          roomId: storeRoom.id,
          senderId: customerId,
          content: 'halo 2',
          isRead: false,
        },
        {
          roomId: storeRoom.id,
          senderId: customerId,
          content: 'halo 3',
          isRead: false,
        },
      ],
    })

    vi.mocked(auth).mockResolvedValue({
      user: {
        id: storeAdminId,
        role: 'STORE_ADMIN',
        storeId,
        email: 'admin.badge@test.local',
      },
    } as any)

    const [navRes, roomsRes] = await Promise.all([
      getAdminNavNotifications(),
      getAdminChatRooms(),
    ])
    const navJson = await navRes.json()
    const roomsJson = await roomsRes.json()

    // 1 unread room in /dashboard/admin/chat === 1 in Pesan badge!
    expect(roomsJson.stats.unreadRooms).toBe(1)
    expect(navJson.counts.chat).toBe(1)
    expect(navJson.counts.orders).toBe(1)
    expect(navJson.activeIds.orders).toContain(paidOrderId)
    expect(navJson.activeIds.chat).toContain(storeRoom.id)
    // Unified Bell total includes both 1 PAID order and 1 unread chat room
    expect(navJson.counts.total).toBe(2)
  })

  it('3. prevents phantom Pesan badges for SUPER_ADMIN from Mitra Servis chats or stale duplicate CS rooms', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: {
        id: superAdminId,
        role: 'SUPER_ADMIN',
        email: 'super.badge@test.local',
      },
    } as any)

    const baselineRes = await getAdminNavNotifications()
    const baselineJson = await baselineRes.json()
    const baseChat = baselineJson.counts.chat

    // Create unread Mitra Servis consultation room (storeId: null, claimedBy: MITRA)
    const mitraRoom = await prisma.adminChatRoom.create({
      data: {
        customerId,
        storeId: null,
        claimedById: mitraId,
        lastMessageAt: new Date(),
      },
    })
    await prisma.adminChatMessage.create({
      data: {
        roomId: mitraRoom.id,
        senderId: customerId,
        content: 'Halo bengkel mitra',
        isRead: false,
      },
    })

    // Create duplicate CS rooms (storeId: null): newer room is READ, older room is UNREAD
    const olderUnreadCs = await prisma.adminChatRoom.create({
      data: {
        customerId,
        storeId: null,
        claimedById: superAdminId,
        lastMessageAt: new Date(Date.now() - 60_000),
      },
    })
    await prisma.adminChatMessage.create({
      data: {
        roomId: olderUnreadCs.id,
        senderId: customerId,
        content: 'Pesan lama belum terbaca',
        isRead: false,
      },
    })

    const newerReadCs = await prisma.adminChatRoom.create({
      data: {
        customerId,
        storeId: null,
        claimedById: superAdminId,
        lastMessageAt: new Date(),
      },
    })
    await prisma.adminChatMessage.create({
      data: {
        roomId: newerReadCs.id,
        senderId: customerId,
        content: 'Pesan terbaru sudah dibaca',
        isRead: true,
      },
    })

    const [afterRes, afterRoomsRes] = await Promise.all([
      getAdminNavNotifications(),
      getAdminChatRooms(),
    ])
    const afterJson = await afterRes.json()
    const afterRoomsJson = await afterRoomsRes.json()

    const superAdminUnreadList = (afterRoomsJson.rooms || []).filter(
      (r: any) =>
        ((!r.storeId && r.claimedBy?.role !== 'MITRA') ||
          r.claimedById === superAdminId) &&
        (r._count?.messages || 0) > 0
    )

    expect(afterJson.counts.chat).toBe(baseChat)
    expect(afterJson.counts.chat).toBe(superAdminUnreadList.length)
  })

  it('4. keeps unified Bell, consistent rose sidebar badges, and per-item order tracking', () => {
    const sidebarContent = fs.readFileSync(
      path.resolve('src/components/dashboard/sidebar.tsx'),
      'utf-8'
    )
    const bellContent = fs.readFileSync(
      path.resolve('src/components/dashboard/admin-notification-bell.tsx'),
      'utf-8'
    )
    const layoutContent = fs.readFileSync(
      path.resolve('src/components/dashboard/admin-layout-client.tsx'),
      'utf-8'
    )
    const ordersPageContent = fs.readFileSync(
      path.resolve('src/app/dashboard/admin/orders/page.tsx'),
      'utf-8'
    )

    expect(sidebarContent).toContain('bg-orange-600 text-white')
    expect(sidebarContent).not.toContain('bg-blue-600 text-white')
    expect(sidebarContent).not.toContain('bg-indigo-600 text-white')
    expect(sidebarContent).toContain('counts.chatHelp')
    expect(bellContent).toContain("id: 'chat'")
    expect(bellContent).toContain("id: 'chatHelp'")
    expect(layoutContent).not.toContain('unreadChatCount')
    expect(ordersPageContent).toContain(
      "markItemAsRead('orders', selectedOrder.id)"
    )
  })
})
