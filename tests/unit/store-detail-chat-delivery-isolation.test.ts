import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import prisma from '@/lib/db'

import { POST as openStoreRoom } from '@/app/api/customer/chat/store-room/route'
import { GET as getAllCustomerRooms } from '@/app/api/customer/chat/all-rooms/route'
import { POST as sendCustomerMessage } from '@/app/api/customer/chat/message/route'
import { GET as getCustomerMessages } from '@/app/api/customer/chat/messages/route'
import { GET as getAdminRooms } from '@/app/api/admin/chat/rooms/route'
import {
  GET as getAdminRoomMessages,
  POST as sendAdminReply,
} from '@/app/api/admin/chat/rooms/[roomId]/messages/route'

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

import { auth } from '@/auth'

describe('Store Detail Direct Chat Delivery vs After Sales Hijacking Regression', () => {
  const storeId = 'store-test-budi-phone-reg-001'
  const customerId = 'cust-test-fauzan-reg-001'
  const storeAdminId = 'admin-test-budi-reg-001'
  const afterSalesId = 'as-test-budi-reg-001'
  const groupId = 'group-test-budi-reg-001'
  const completedOrderId = 'order-test-completed-reg-001'

  beforeEach(async () => {
    vi.clearAllMocks()

    await prisma.store.upsert({
      where: { id: storeId },
      update: { name: 'Budi Phone' },
      create: {
        id: storeId,
        name: 'Budi Phone',
        companyName: 'PT Budi Phone',
        slug: 'budi-phone-reg-test',
        city: 'Jakarta Selatan',
        province: 'DKI Jakarta',
        address: 'Jl. Fatmawati No. 10',
        phone: '081211122233',
      },
    })

    await prisma.user.upsert({
      where: { id: storeAdminId },
      update: { role: 'STORE_ADMIN', storeId, isActive: true },
      create: {
        id: storeAdminId,
        email: 'admin.budiphone.reg@test.local',
        name: 'Budi Phones',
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
        email: 'aftersales.budiphone.reg@test.local',
        name: 'Budi After Salse',
        role: 'AFTER_SALES',
        isActive: true,
      },
    })

    await prisma.storeGroup.upsert({
      where: { id: groupId },
      update: { afterSalesUserId: afterSalesId },
      create: {
        id: groupId,
        name: 'Budi Group Reg',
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
        email: 'fauzan.reg@test.local',
        name: 'Fauzan',
        role: 'CUSTOMER',
        isActive: true,
      },
    })

    await prisma.order.upsert({
      where: { id: completedOrderId },
      update: { status: 'COMPLETED', storeId, userId: customerId },
      create: {
        id: completedOrderId,
        orderNumber: 'SPR-20261129-C9D76956',
        status: 'COMPLETED',
        total: 8025999,
        subtotal: 8000000,
        storeId,
        userId: customerId,
      },
    })

    await prisma.adminChatMessage.deleteMany({
      where: { room: { customerId } },
    })
    await prisma.adminChatRoom.deleteMany({
      where: { customerId },
    })
  })

  it('1. preserves new empty store room when all-rooms runs with preserveRoomId and delivers chat to Admin Toko (not After Sales)', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: {
        id: customerId,
        role: 'CUSTOMER',
        email: 'fauzan.reg@test.local',
      },
    } as any)

    // Pre-existing After Sales room from completed order
    const asRes = await openStoreRoom(
      new NextRequest('http://localhost:3000/api/customer/chat/store-room', {
        method: 'POST',
        body: JSON.stringify({
          storeId,
          orderId: completedOrderId,
          type: 'after_sales',
        }),
      })
    )
    const asJson = await asRes.json()
    await prisma.adminChatMessage.create({
      data: {
        roomId: asJson.roomId,
        senderId: customerId,
        content: 'halo after sales',
      },
    })

    // Customer goes to /toko/budi-phone and clicks "Chat Konsultasi"
    const storeRes = await openStoreRoom(
      new NextRequest('http://localhost:3000/api/customer/chat/store-room', {
        method: 'POST',
        body: JSON.stringify({ storeId }),
      })
    )
    expect(storeRes.status).toBe(200)
    const storeJson = await storeRes.json()
    const storeRoomId = storeJson.roomId

    expect(storeRoomId).not.toBe(asJson.roomId)
    expect(storeJson.claimedBy?.role).toBe('STORE_ADMIN')
    expect(storeJson.store?.isAfterSales).toBe(false)

    // Background fetchRooms runs with preserveRoomId while customer is typing
    const pollRes = await getAllCustomerRooms(
      new NextRequest(
        `http://localhost:3000/api/customer/chat/all-rooms?preserveRoomId=${storeRoomId}`
      )
    )
    expect(pollRes.status).toBe(200)

    // Room must still exist in DB
    const roomInDb = await prisma.adminChatRoom.findUnique({
      where: { id: storeRoomId },
    })
    expect(roomInDb).not.toBeNull()

    // Customer sends "halo"
    const sendRes = await sendCustomerMessage(
      new NextRequest('http://localhost:3000/api/customer/chat/message', {
        method: 'POST',
        body: JSON.stringify({
          roomId: storeRoomId,
          content: 'halo',
          messageType: 'text',
          storeId,
          isCs: false,
        }),
      })
    )
    expect(sendRes.status).toBe(200)
    const sendJson = await sendRes.json()
    expect(sendJson.roomId).toBe(storeRoomId)

    // Customer's all-rooms list keeps BOTH Budi Phone and Budi After Salse
    const afterSendRoomsRes = await getAllCustomerRooms(
      new NextRequest('http://localhost:3000/api/customer/chat/all-rooms')
    )
    const afterSendRoomsJson = await afterSendRoomsRes.json()
    expect(afterSendRoomsJson.rooms).toHaveLength(2)

    const customerStoreRoom = afterSendRoomsJson.rooms.find(
      (r: any) => r.id === storeRoomId
    )
    expect(customerStoreRoom).toBeDefined()
    expect(customerStoreRoom.store?.isAfterSales).toBe(false)
    expect(customerStoreRoom.store?.name).toBe('Budi Phone')
    expect(customerStoreRoom.claimedBy?.role).toBe('STORE_ADMIN')

    // Fetch messages for customer confirms room stays Budi Phone
    const custMsgRes = await getCustomerMessages(
      new NextRequest(
        `http://localhost:3000/api/customer/chat/messages?roomId=${storeRoomId}`
      )
    )
    const custMsgJson = await custMsgRes.json()
    expect(custMsgJson.room.store.isAfterSales).toBe(false)
    expect(custMsgJson.room.claimedBy.role).toBe('STORE_ADMIN')
    expect(custMsgJson.messages.map((m: any) => m.content)).toContain('halo')

    // Admin Toko receives the room and message, and can reply
    vi.mocked(auth).mockResolvedValue({
      user: {
        id: storeAdminId,
        role: 'STORE_ADMIN',
        storeId,
        email: 'admin.budiphone.reg@test.local',
      },
    } as any)

    const adminRoomsRes = await getAdminRooms()
    const adminRoomsJson = await adminRoomsRes.json()
    expect(adminRoomsJson.rooms).toHaveLength(1)
    expect(adminRoomsJson.rooms[0].id).toBe(storeRoomId)
    expect(adminRoomsJson.rooms[0].messages[0].content).toBe('halo')

    const adminDetailRes = await getAdminRoomMessages(
      new NextRequest(
        `http://localhost:3000/api/admin/chat/rooms/${storeRoomId}/messages`
      ),
      { params: Promise.resolve({ roomId: storeRoomId }) }
    )
    expect(adminDetailRes.status).toBe(200)

    const adminReplyRes = await sendAdminReply(
      new NextRequest(
        `http://localhost:3000/api/admin/chat/rooms/${storeRoomId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ content: 'Halo kak, ada yang bisa dibantu?' }),
        }
      ),
      { params: Promise.resolve({ roomId: storeRoomId }) }
    )
    expect(adminReplyRes.status).toBe(201)

    // After Sales only sees the completed order room, NOT the new store consultation
    vi.mocked(auth).mockResolvedValue({
      user: {
        id: afterSalesId,
        role: 'AFTER_SALES',
        email: 'aftersales.budiphone.reg@test.local',
      },
    } as any)
    const asRoomsRes = await getAdminRooms()
    const asRoomsJson = await asRoomsRes.json()
    expect(asRoomsJson.rooms).toHaveLength(1)
    expect(asRoomsJson.rooms[0].id).toBe(asJson.roomId)
  })

  it('2. self-healing in POST /api/customer/chat/message does NOT hijack to old COMPLETED order / AFTER_SALES when empty room was cleaned up', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: {
        id: customerId,
        role: 'CUSTOMER',
        email: 'fauzan.reg@test.local',
      },
    } as any)

    // Simulate deleted empty room ID from client state
    const orphanRoomId = 'cmx-orphan-store-room-001'

    const sendRes = await sendCustomerMessage(
      new NextRequest('http://localhost:3000/api/customer/chat/message', {
        method: 'POST',
        body: JSON.stringify({
          roomId: orphanRoomId,
          content: 'halo admin toko',
          messageType: 'text',
          storeId,
          isCs: false,
        }),
      })
    )
    expect(sendRes.status).toBe(200)
    const sendJson = await sendRes.json()

    const healedRoom = await prisma.adminChatRoom.findUnique({
      where: { id: sendJson.roomId },
      include: { claimedBy: true },
    })
    expect(healedRoom).not.toBeNull()
    expect(healedRoom?.storeId).toBe(storeId)
    expect(healedRoom?.orderId).toBeNull()
    expect(healedRoom?.claimedById).toBe(storeAdminId)
    expect(healedRoom?.claimedBy?.role).toBe('STORE_ADMIN')
  })
})
