import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'

import { isAdminStaffRole } from '@/lib/dashboard-utils'

// GET - Get messages in a room
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ roomId: string }> }
) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { roomId } = await params

    // Check if user is admin or staff
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, storeId: true },
    })

    if (!user || (!isAdminStaffRole(user.role) && user.role !== 'MITRA')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { searchParams } = new URL(request.url)
    const limit = parseInt(searchParams.get('limit') || '50')
    const before = searchParams.get('before')

    // Check room exists
    const room = await prisma.adminChatRoom.findUnique({
      where: { id: roomId },
      include: {
        claimedBy: {
          select: {
            id: true,
            name: true,
            role: true,
          },
        },
        customer: {
          select: {
            id: true,
            name: true,
            email: true,
            image: true,
            phone: true,
          },
        },
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            total: true,
            storeId: true,
            createdAt: true,
            returnRequests: {
              select: {
                id: true,
                status: true,
                type: true,
              },
            },
            items: {
              include: {
                product: {
                  select: {
                    id: true,
                    name: true,
                    images: true,
                    price: true,
                    storeId: true,
                  },
                },
                rentalItem: {
                  select: {
                    id: true,
                    name: true,
                    images: true,
                    pricePerDay: true,
                  },
                },
                service: {
                  select: { id: true, name: true, price: true },
                },
              },
            },
          },
        },
      },
    })

    if (!room) {
      return NextResponse.json({ error: 'Room not found' }, { status: 404 })
    }

    if (user.role === 'AFTER_SALES') {
      const isSuperAdminHelp =
        room.customerId === session.user.id && room.storeId === null

      if (!isSuperAdminHelp) {
        const groups = await prisma.storeGroup.findMany({
          where: { afterSalesUserId: session.user.id },
          include: { stores: { select: { id: true } } },
        })
        const storeIds = Array.from(
          new Set(groups.flatMap((g) => g.stores.map((s) => s.id)))
        )

        // Jika belum ditugaskan ke grup cabang manapun, tolak akses
        if (storeIds.length === 0) {
          return NextResponse.json(
            { error: 'Anda belum ditugaskan ke grup cabang toko manapun' },
            { status: 403 }
          )
        }

        const isGroupRoom =
          storeIds.includes(room.storeId || '') ||
          (room.order &&
            (storeIds.includes((room.order as any).storeId || '') ||
              (room.order as any).items?.some((i: any) =>
                storeIds.includes(i.product?.storeId || '')
              ))) ||
          room.claimedById === session.user.id

        if (!isGroupRoom) {
          return NextResponse.json(
            { error: 'Akses percakapan grup cabang lain ditolak' },
            { status: 403 }
          )
        }
      }
    }

    if (user.role === 'MITRA') {
      const isSuperAdminHelp =
        room.customerId === session.user.id && room.storeId === null

      let isMyMitraConsultation = room.claimedById === session.user.id
      if (!isSuperAdminHelp && !isMyMitraConsultation) {
        const myMitraProfile = await prisma.mitra
          .findUnique({
            where: { userId: session.user.id },
            select: { id: true, businessName: true },
          })
          .catch(() => null)
        if (myMitraProfile) {
          const matchingMsg = await prisma.adminChatMessage.findFirst({
            where: {
              roomId,
              OR: [
                { content: { contains: myMitraProfile.id } },
                ...(myMitraProfile.businessName
                  ? [
                      {
                        content: {
                          contains: `"mitraName":"${myMitraProfile.businessName}"`,
                        },
                      },
                    ]
                  : []),
              ],
            },
            select: { id: true },
          })
          if (matchingMsg) {
            isMyMitraConsultation = true
            // Self-heal: klaim room ini ke Mitra Servis agar Mitra dapat membalas pesan
            if (room.claimedById !== session.user.id) {
              await prisma.adminChatRoom
                .update({
                  where: { id: roomId },
                  data: {
                    claimedById: session.user.id,
                    claimedAt: new Date(),
                  },
                })
                .catch(() => {})
              room.claimedById = session.user.id
            }
          }
        }
      }

      if (!isSuperAdminHelp && !isMyMitraConsultation) {
        return NextResponse.json(
          { error: 'Akses percakapan ditolak' },
          { status: 403 }
        )
      }
    }

    if (user.role === 'STORE_ADMIN' || user.role === 'STORE_SALES') {
      let userStoreId = user.storeId
      if (!userStoreId) {
        const s = await prisma.store.findFirst({
          where: { email: session.user.email || undefined },
          select: { id: true },
        })
        userStoreId = s?.id || null
      }

      const storeWithGroup = userStoreId
        ? await prisma.store
            .findUnique({
              where: { id: userStoreId },
              select: {
                groupId: true,
                group: { select: { afterSalesUserId: true } },
              },
            })
            .catch(() => null)
        : null
      const hasExternalAfterSales = Boolean(
        storeWithGroup?.groupId && storeWithGroup?.group?.afterSalesUserId
      )

      // Isolasi Purna Jual: Percakapan retur / penukaran barang TIDAK masuk ke Admin Toko HANYA jika toko sudah memiliki Group After Sales
      // dan room tidak sedang di-claim langsung oleh Admin Toko ini (untuk pesanan berlangsung seperti SHIPPED/PAID)
      const isDirectStoreAdminRoom =
        room.claimedById === session.user.id &&
        room.order?.status !== 'COMPLETED' &&
        room.order?.status !== 'RETURNED'

      const isReturnRelated =
        !isDirectStoreAdminRoom &&
        (Boolean(
          room.order?.returnRequests && room.order.returnRequests.length > 0
        ) ||
          room.claimedBy?.role === 'AFTER_SALES')

      if (hasExternalAfterSales && isReturnRelated) {
        return NextResponse.json(
          {
            error:
              'Percakapan retur dan penukaran barang telah dialihkan secara eksklusif ke Admin After Sales Terpusat.',
          },
          { status: 403 }
        )
      }

      const isStoreRoom =
        (userStoreId && room.storeId === userStoreId) ||
        (userStoreId && (room as any).order?.storeId === userStoreId) ||
        (userStoreId &&
          (room as any).order?.items?.some(
            (i: any) => i.product?.storeId === userStoreId
          )) ||
        (userStoreId && room.claimedById === session.user.id) ||
        room.customerId === session.user.id
      if (!isStoreRoom) {
        return NextResponse.json({ error: 'Room not found' }, { status: 404 })
      }

      // Self-heal: lepaskan klaim lama ke akun After Sales yang keliru/acak
      // (bug lama auto-assign) jika pada titik ini Admin Toko memang berwenang
      // mengelola room ini sendiri (toko mandiri atau room bukan retur).
      if (room.claimedBy?.role === 'AFTER_SALES') {
        await prisma.adminChatRoom
          .update({
            where: { id: roomId },
            data: { claimedById: null, claimedAt: null },
          })
          .catch(() => {})
        room.claimedById = null
        room.claimedBy = null
      }
    }

    // Get messages
    const messages = await prisma.adminChatMessage.findMany({
      where: {
        roomId,
        ...(before && {
          createdAt: { lt: new Date(before) },
        }),
      },
      include: {
        sender: {
          select: {
            id: true,
            name: true,
            image: true,
            role: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    })

    // Mark unread messages from customer as read
    await prisma.adminChatMessage.updateMany({
      where: {
        roomId,
        senderId: { not: session.user.id },
        isRead: false,
      },
      data: { isRead: true },
    })

    return NextResponse.json({
      room,
      messages: messages.reverse(),
    })
  } catch (error) {
    console.error('Error fetching messages:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// POST - Send message
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ roomId: string }> }
) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { roomId } = await params

    // Check if user is admin or staff
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, storeId: true },
    })

    if (!user || (!isAdminStaffRole(user.role) && user.role !== 'MITRA')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { content, messageType, attachmentId, mediaUrl, mediaType } =
      await request.json()

    // Validate: must have content or attachment
    if ((!content || content.trim() === '') && !attachmentId && !mediaUrl) {
      return NextResponse.json(
        { error: 'Message content, attachment, or media required' },
        { status: 400 }
      )
    }

    // Check room exists
    const room = await prisma.adminChatRoom.findUnique({
      where: { id: roomId },
      include: {
        claimedBy: {
          select: {
            id: true,
            name: true,
            role: true,
          },
        },
        order: {
          select: {
            id: true,
            status: true,
            storeId: true,
            returnRequests: {
              select: {
                id: true,
                status: true,
                type: true,
              },
            },
            items: {
              include: {
                product: {
                  select: { storeId: true },
                },
              },
            },
          },
        },
        messages: {
          select: { messageType: true, content: true },
          take: 15,
          orderBy: { createdAt: 'desc' },
        },
      },
    })

    if (!room) {
      return NextResponse.json({ error: 'Room not found' }, { status: 404 })
    }

    // Hak Akses Superadmin: Superadmin hanya dapat membalas chat CS Platform resmi atau Bantuan Toko ke Superadmin.
    // Percakapan antara Pelanggan dengan Mitra Servis, Toko Cabang, atau After Sales TERKUNCI (Mode Pantau) bagi Superadmin!
    if (user.role === 'SUPER_ADMIN') {
      const isStoreHelp = Boolean((room as any).isStoreHelpToSuperAdmin)
      const isMitraRoom =
        room.claimedBy?.role === 'MITRA' ||
        (room as any).type === 'mitra' ||
        room.messages?.some(
          (m: any) =>
            m.messageType === 'service_reference' ||
            m.messageType === 'service' ||
            m.content?.includes('"service_reference"') ||
            m.content?.includes('"mitraName"')
        )
      const isStoreRoom =
        room.storeId !== null || room.claimedBy?.role === 'AFTER_SALES'

      const isCsPlatformRoom =
        !isMitraRoom &&
        !isStoreRoom &&
        room.storeId === null &&
        (room.claimedById === null ||
          room.claimedById === session.user.id ||
          room.claimedBy?.role === 'SUPER_ADMIN')

      if (!isStoreHelp && !isCsPlatformRoom) {
        return NextResponse.json(
          {
            error:
              'Superadmin hanya memiliki hak pantau (read-only) pada percakapan Mitra Servis, Toko Cabang, atau After Sales.',
          },
          { status: 403 }
        )
      }
    }

    // Cek Handover & Isolasi: Jika pesanan COMPLETED atau dalam proses retur/klaim garansi, Admin Toko tidak bisa membalas chat HANYA jika toko sudah memiliki Group After Sales
    if (user.role === 'STORE_ADMIN' || user.role === 'STORE_SALES') {
      const targetStoreId = user.storeId || room.storeId || room.order?.storeId
      const storeWithGroup = targetStoreId
        ? await prisma.store
            .findUnique({
              where: { id: targetStoreId },
              select: {
                groupId: true,
                group: { select: { afterSalesUserId: true } },
              },
            })
            .catch(() => null)
        : null
      const hasExternalAfterSales = Boolean(
        storeWithGroup?.groupId && storeWithGroup?.group?.afterSalesUserId
      )

      if (hasExternalAfterSales && room.order?.status === 'COMPLETED') {
        return NextResponse.json(
          {
            error:
              'Pesanan telah berstatus selesai. Jalur percakapan telah dialihkan ke Admin After Sales.',
          },
          { status: 403 }
        )
      }

      const isDirectStoreAdminRoom =
        room.claimedById === session.user.id &&
        room.order?.status !== 'COMPLETED' &&
        room.order?.status !== 'RETURNED'

      const isReturnRelated =
        !isDirectStoreAdminRoom &&
        (Boolean(
          room.order?.returnRequests && room.order.returnRequests.length > 0
        ) ||
          room.claimedBy?.role === 'AFTER_SALES')

      if (hasExternalAfterSales && isReturnRelated) {
        return NextResponse.json(
          {
            error:
              'Percakapan retur dan penukaran barang telah dialihkan secara eksklusif ke Admin After Sales Terpusat.',
          },
          { status: 403 }
        )
      }
      // Self-heal: toko ini TIDAK memiliki Group After Sales (self-managed),
      // namun room sempat ter-claim ke akun After Sales acak akibat bug lama.
      // Lepas klaim keliru tersebut agar Admin Toko dapat membalas & auto-claim
      // kembali sebagai pemilik sah percakapan.
      if (!hasExternalAfterSales && room.claimedBy?.role === 'AFTER_SALES') {
        await prisma.adminChatRoom
          .update({
            where: { id: roomId },
            data: { claimedById: null, claimedAt: null },
          })
          .catch(() => {})
        room.claimedById = null
        room.claimedBy = null
      }
    }

    if (user.role === 'AFTER_SALES') {
      const isSuperAdminHelp =
        room.customerId === session.user.id && room.storeId === null

      if (!isSuperAdminHelp) {
        const groups = await prisma.storeGroup.findMany({
          where: { afterSalesUserId: session.user.id },
          include: { stores: { select: { id: true } } },
        })
        const storeIds = Array.from(
          new Set(groups.flatMap((g) => g.stores.map((s) => s.id)))
        )

        // Jika belum ditugaskan ke grup cabang manapun, tolak kirim pesan
        if (storeIds.length === 0) {
          return NextResponse.json(
            { error: 'Anda belum ditugaskan ke grup cabang toko manapun' },
            { status: 403 }
          )
        }

        const isGroupStore =
          storeIds.includes(room.storeId || '') ||
          (room.order &&
            (storeIds.includes(room.order.storeId || '') ||
              room.order.items?.some((i) =>
                storeIds.includes(i.product?.storeId || '')
              ))) ||
          room.claimedById === session.user.id

        if (!isGroupStore) {
          return NextResponse.json(
            { error: 'Akses percakapan grup cabang lain ditolak' },
            { status: 403 }
          )
        }

        // Handover: After Sales sah mengambil alih percakapan grup toko binaan dari Admin Toko lama
        if (room.claimedById !== session.user.id) {
          await prisma.adminChatRoom
            .update({
              where: { id: roomId },
              data: {
                claimedById: session.user.id,
                claimedAt: new Date(),
              },
            })
            .catch(() => {})
          room.claimedById = session.user.id
        }
      }
    }

    if (user.role === 'MITRA') {
      const isSuperAdminHelp =
        room.customerId === session.user.id && room.storeId === null

      let isMyMitraConsultation = room.claimedById === session.user.id
      if (!isSuperAdminHelp && !isMyMitraConsultation) {
        const myMitraProfile = await prisma.mitra
          .findUnique({
            where: { userId: session.user.id },
            select: { id: true, businessName: true },
          })
          .catch(() => null)
        if (myMitraProfile) {
          const matchingMsg = await prisma.adminChatMessage.findFirst({
            where: {
              roomId,
              OR: [
                { content: { contains: myMitraProfile.id } },
                ...(myMitraProfile.businessName
                  ? [
                      {
                        content: {
                          contains: `"mitraName":"${myMitraProfile.businessName}"`,
                        },
                      },
                    ]
                  : []),
              ],
            },
            select: { id: true },
          })
          if (matchingMsg) {
            isMyMitraConsultation = true
            // Self-heal: klaim room ini ke Mitra Servis agar Mitra dapat membalas pesan
            if (room.claimedById !== session.user.id) {
              await prisma.adminChatRoom
                .update({
                  where: { id: roomId },
                  data: {
                    claimedById: session.user.id,
                    claimedAt: new Date(),
                  },
                })
                .catch(() => {})
              room.claimedById = session.user.id
            }
          }
        }
      }

      if (!isSuperAdminHelp && !isMyMitraConsultation) {
        return NextResponse.json(
          { error: 'Akses percakapan ditolak' },
          { status: 403 }
        )
      }
    }

    let userStoreId = user.storeId
    if (user.role === 'STORE_ADMIN' || user.role === 'STORE_SALES') {
      if (!userStoreId) {
        const s = await prisma.store.findFirst({
          where: { email: session.user.email || undefined },
          select: { id: true },
        })
        userStoreId = s?.id || null
      }
      const isStoreRoom =
        (userStoreId && room.storeId === userStoreId) ||
        (userStoreId && room.order?.storeId === userStoreId) ||
        (userStoreId &&
          room.order?.items?.some((i) => i.product?.storeId === userStoreId)) ||
        (userStoreId && room.claimedById === session.user.id) ||
        room.customerId === session.user.id
      if (!isStoreRoom) {
        return NextResponse.json({ error: 'Room not found' }, { status: 404 })
      }
    }

    // Auto-claim room if not claimed yet
    const isRoomCustomer = room.customerId === session.user.id
    const isSuperAdmin = user.role === 'SUPER_ADMIN'

    if (!room.claimedById) {
      // Hanya auto-claim jika pengirim BUKAN pemohon/customer (misal Superadmin/staff yang membalas)
      if (!isRoomCustomer) {
        await prisma.adminChatRoom.update({
          where: { id: roomId },
          data: {
            claimedById: session.user.id,
            claimedAt: new Date(),
            ...(userStoreId && !room.storeId ? { storeId: userStoreId } : {}),
          },
        })
      }
    } else if (room.claimedById !== session.user.id) {
      // Cegah pengiriman KECUALI pengirim adalah SUPER_ADMIN, pemilik inquiry (admin toko yang meminta bantuan), MITRA, atau AFTER_SALES yang sah
      if (
        !isSuperAdmin &&
        !isRoomCustomer &&
        user.role !== 'MITRA' &&
        user.role !== 'AFTER_SALES'
      ) {
        return NextResponse.json(
          { error: 'This chat is already claimed by another admin' },
          { status: 403 }
        )
      }
    }

    // Create message and update room lastMessageAt
    const [message] = await prisma.$transaction([
      prisma.adminChatMessage.create({
        data: {
          roomId,
          senderId: session.user.id,
          content: content?.trim() || '',
          messageType: messageType || 'text',
          attachmentId: attachmentId || null,
          mediaUrl: mediaUrl || null,
          mediaType: mediaType || null,
        },
        include: {
          sender: {
            select: {
              id: true,
              name: true,
              image: true,
              role: true,
            },
          },
        },
      }),
      prisma.adminChatRoom.update({
        where: { id: roomId },
        data: { lastMessageAt: new Date() },
      }),
    ])

    return NextResponse.json({ message }, { status: 201 })
  } catch (error) {
    console.error('Error sending message:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// PATCH - Mark messages as read
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ roomId: string }> }
) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { roomId } = await params
    const room = await prisma.adminChatRoom.findUnique({
      where: { id: roomId },
      select: { id: true, customerId: true, storeId: true, claimedById: true },
    })
    if (!room) {
      return NextResponse.json({ error: 'Room not found' }, { status: 404 })
    }

    const role = session.user.role
    const isCustomerOwner = room.customerId === session.user.id
    const isClaimedOwner = room.claimedById === session.user.id
    const isPlatformAdmin = role === 'SUPER_ADMIN' || role === 'ADMIN'
    let isAuthorizedStaff = isPlatformAdmin || isClaimedOwner

    if (
      !isAuthorizedStaff &&
      (role === 'STORE_ADMIN' || role === 'STORE_SALES')
    ) {
      const userStoreId = (session.user as any).storeId
      isAuthorizedStaff = Boolean(userStoreId && room.storeId === userStoreId)
    } else if (!isAuthorizedStaff && role === 'AFTER_SALES') {
      const groups = await prisma.storeGroup.findMany({
        where: { afterSalesUserId: session.user.id },
        include: { stores: { select: { id: true } } },
      })
      const storeIds = groups.flatMap((g) => g.stores.map((s) => s.id))
      isAuthorizedStaff = Boolean(
        room.storeId && storeIds.includes(room.storeId)
      )
    }

    if (!isCustomerOwner && !isAuthorizedStaff) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    // Mark all unread messages in this room (not sent by current user) as read
    await prisma.adminChatMessage.updateMany({
      where: {
        roomId,
        senderId: { not: session.user.id },
        isRead: false,
      },
      data: { isRead: true },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error marking messages as read:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
