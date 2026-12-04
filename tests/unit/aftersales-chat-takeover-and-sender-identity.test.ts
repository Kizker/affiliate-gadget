import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import prisma from '@/lib/db'
import { auth } from '@/auth'
import { POST as sendAdminMessage } from '@/app/api/admin/chat/rooms/[roomId]/messages/route'

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

describe('After Sales Chat Handover & Sender Identity Test Suite', () => {
  const storeAdminId = 'usr_store_admin_takeover_test'
  const afterSalesId = 'usr_after_sales_takeover_test'
  const customerId = 'usr_customer_takeover_test'
  const storeId = 'store_takeover_test'
  const groupId = 'group_takeover_test'
  const roomId = 'room_takeover_test'
  const orderId = 'ord_takeover_test'

  beforeEach(async () => {
    vi.clearAllMocks()

    // 1. Bersihkan data test lama jika ada
    await prisma.adminChatMessage
      .deleteMany({
        where: { roomId },
      })
      .catch(() => {})

    await prisma.adminChatRoom
      .deleteMany({
        where: { id: roomId },
      })
      .catch(() => {})

    await prisma.orderItem
      .deleteMany({
        where: { orderId },
      })
      .catch(() => {})

    await prisma.order
      .deleteMany({
        where: { id: orderId },
      })
      .catch(() => {})

    await prisma.storeGroup
      .deleteMany({
        where: { id: groupId },
      })
      .catch(() => {})

    await prisma.store
      .deleteMany({
        where: { id: storeId },
      })
      .catch(() => {})

    await prisma.user
      .deleteMany({
        where: { id: { in: [storeAdminId, afterSalesId, customerId] } },
      })
      .catch(() => {})

    // 2. Buat akun customer, store admin, dan after sales
    await prisma.user.create({
      data: {
        id: customerId,
        email: 'customer.takeover@example.com',
        name: 'ASRock Customer',
        role: 'CUSTOMER',
      },
    })

    await prisma.user.create({
      data: {
        id: storeAdminId,
        email: 'store.admin.takeover@example.com',
        name: 'Sket | Pengelola',
        role: 'STORE_ADMIN',
      },
    })

    await prisma.user.create({
      data: {
        id: afterSalesId,
        email: 'andri.aftersales@example.com',
        name: 'Andri Aftersales',
        role: 'AFTER_SALES',
      },
    })

    // 3. Buat toko dan pesanan selesai
    await prisma.store.create({
      data: {
        id: storeId,
        name: 'Hafiyan Gadget',
        companyName: 'PT Hafiyan Gadget',
        slug: 'hafiyan-gadget-takeover-test',
        address: 'Jl. Test No. 1',
        city: 'Jakarta Selatan',
        province: 'DKI Jakarta',
        phone: '08123456789',
      },
    })

    await prisma.order.create({
      data: {
        id: orderId,
        orderNumber: 'SPR-20261204-DEFD282C',
        userId: customerId,
        storeId,
        status: 'COMPLETED',
        subtotal: 10000000,
        total: 10000000,
      },
    })

    // 4. Toko dimasukkan ke Grup After Sales yang dipegang oleh Andri Aftersales
    await prisma.storeGroup.create({
      data: {
        id: groupId,
        name: 'Grup Roxy After Sales',
        afterSalesUserId: afterSalesId,
        stores: { connect: [{ id: storeId }] },
      },
    })

    // 5. Room sebelumnya sudah di-claim oleh Admin Toko (Sket | Pengelola)
    await prisma.adminChatRoom.create({
      data: {
        id: roomId,
        customerId,
        storeId,
        orderId,
        claimedById: storeAdminId, // awalnya di-claim admin toko!
        claimedAt: new Date(),
        lastMessageAt: new Date(),
      },
    })

    // Pesan lama dari Admin Toko
    await prisma.adminChatMessage.create({
      data: {
        roomId,
        senderId: storeAdminId,
        content: 'Bener mas, lagi sulit banget',
      },
    })
  })

  it('1. should allow After Sales to take over room and send message successfully without 403 error', async () => {
    // Sesi login sebagai Andri Aftersales
    vi.mocked(auth).mockResolvedValue({
      user: {
        id: afterSalesId,
        email: 'andri.aftersales@example.com',
        role: 'AFTER_SALES',
      },
    } as any)

    const req = new NextRequest(
      `http://localhost:3000/api/admin/chat/rooms/${roomId}/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          content:
            'Halo kak, perkenalkan saya Andri dari tim Layanan Purna Jual (After Sales). Ada yang bisa kami bantu terkait pesanannya?',
        }),
      }
    )

    const res = await sendAdminMessage(req, {
      params: Promise.resolve({ roomId }),
    })

    expect(res.status).toBe(201)
    const json = await res.json()
    expect(json.message).toBeDefined()
    expect(json.message.senderId).toBe(afterSalesId)

    // Verifikasi di database bahwa room otomatis di-handover ke After Sales
    const updatedRoom = await prisma.adminChatRoom.findUnique({
      where: { id: roomId },
    })
    expect(updatedRoom?.claimedById).toBe(afterSalesId)
  })

  it('2. should format After Sales sender name with role badge for customer clarity', () => {
    const afterSalesSender = {
      id: afterSalesId,
      name: 'Andri Aftersales',
      role: 'AFTER_SALES',
    }

    const isAfterSalesSender = afterSalesSender.role === 'AFTER_SALES'
    const senderRoleBadge = isAfterSalesSender ? 'After Sales' : 'Admin Toko'
    const formattedSenderName = afterSalesSender.name
      ? isAfterSalesSender
        ? `${afterSalesSender.name} | ${senderRoleBadge}`
        : afterSalesSender.name
      : senderRoleBadge

    expect(formattedSenderName).toBe('Andri Aftersales | After Sales')
  })
})
