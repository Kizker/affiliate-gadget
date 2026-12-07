import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'

// POST - Send message to admin chat
export async function POST(req: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const {
      roomId,
      content,
      messageType = 'text',
      mediaUrl,
      orderId: reqOrderId,
      storeId: reqStoreId,
    } = body

    if (!roomId || (!content?.trim() && !mediaUrl)) {
      return NextResponse.json(
        { error: 'Room ID and content/media required' },
        { status: 400 }
      )
    }

    const isCs =
      reqStoreId === 'superadmin' ||
      reqStoreId === 'cs' ||
      body.isCs === true ||
      body.type === 'cs'

    // Verify room belongs to this customer (include claimedBy role to prevent CS messages ever leaking into Mitra rooms)
    const foundById = await prisma.adminChatRoom.findFirst({
      where: {
        id: roomId,
        customerId: session.user.id,
      },
      include: {
        claimedBy: { select: { role: true } },
      },
    })

    let room: any = foundById
    if (
      room &&
      isCs &&
      (room.storeId !== null ||
        (room.claimedBy?.role && room.claimedBy.role !== 'SUPER_ADMIN'))
    ) {
      // Jangan pernah kirim pesan CS Superadmin ke room milik Mitra Servis / Toko / After Sales
      room = null
    }

    // Jika belum ketemu dan ini adalah CS inquiry, cari HANYA room CS Superadmin murni (bukan room Mitra Servis)
    if (!room && isCs) {
      room = await prisma.adminChatRoom.findFirst({
        where: {
          customerId: session.user.id,
          storeId: null,
          OR: [{ claimedById: null }, { claimedBy: { role: 'SUPER_ADMIN' } }],
          NOT: [
            {
              claimedBy: {
                role: {
                  in: [
                    'MITRA',
                    'STORE_ADMIN',
                    'STORE_SALES',
                    'AFTER_SALES',
                    'TECHNICIAN',
                    'ADMIN',
                  ],
                },
              },
            },
            { messages: { some: { messageType: 'service_reference' } } },
            {
              messages: {
                some: { content: { contains: '"service_reference"' } },
              },
            },
            {
              messages: {
                some: { content: { contains: '"mitraName"' } },
              },
            },
          ],
        },
        orderBy: { lastMessageAt: 'desc' },
      })
    }

    // Self-healing fallback: jika room tidak ditemukan (misal terhapus oleh cleanup lama)
    if (!room) {
      // Self-healing: jika pesan yang dikirim adalah konsultasi Mitra Servis (service_reference),
      // pastikan room ditautkan ke akun Mitra Servis terkait (bukan Admin Toko pesanan lama!)
      let serviceMitraId: string | null = null
      let serviceMitraName: string | null = null
      if (
        messageType === 'service_reference' ||
        content?.includes('"service_reference"')
      ) {
        try {
          const parsed = JSON.parse(content?.trim() || '{}')
          serviceMitraId = parsed.mitraId || null
          serviceMitraName = parsed.mitraName || null
        } catch {}
      }

      if (serviceMitraId || serviceMitraName) {
        const mitraRecord = await prisma.mitra.findFirst({
          where: {
            OR: [
              ...(serviceMitraId
                ? [{ id: serviceMitraId }, { userId: serviceMitraId }]
                : []),
              ...(serviceMitraName
                ? [
                    {
                      businessName: {
                        equals: serviceMitraName,
                        mode: 'insensitive' as const,
                      },
                    },
                  ]
                : []),
            ],
          },
          select: { userId: true },
        })
        // Security: Only assign claimedById when a real Mitra record exists in DB (never trust raw client serviceMitraId!)
        const partnerUserId = mitraRecord?.userId || null
        if (partnerUserId) {
          room = await prisma.adminChatRoom.findFirst({
            where: {
              customerId: session.user.id,
              claimedById: partnerUserId,
              storeId: null,
            },
            orderBy: { lastMessageAt: 'desc' },
          })
          if (!room) {
            room = await prisma.adminChatRoom.create({
              data: {
                customerId: session.user.id,
                claimedById: partnerUserId,
                storeId: null,
                claimedAt: new Date(),
                lastMessageAt: new Date(),
              },
            })
          }
        }
      }

      if (!room && isCs) {
        // Direct room ke Superadmin CS platform
        const superAdmin = await prisma.user.findFirst({
          where: { role: 'SUPER_ADMIN', isActive: true },
          select: { id: true },
        })

        try {
          room = await prisma.adminChatRoom.create({
            data: {
              id: roomId,
              customerId: session.user.id,
              storeId: null,
              orderId: reqOrderId || null,
              claimedById: superAdmin?.id || null,
              claimedAt: superAdmin ? new Date() : null,
              lastMessageAt: new Date(),
            },
          })
        } catch {
          room = await prisma.adminChatRoom.create({
            data: {
              customerId: session.user.id,
              storeId: null,
              orderId: reqOrderId || null,
              claimedById: superAdmin?.id || null,
              claimedAt: superAdmin ? new Date() : null,
              lastMessageAt: new Date(),
            },
          })
        }
      } else if (!room) {
        let targetStoreId: string | null = null
        if (reqStoreId && reqStoreId !== 'superadmin' && reqStoreId !== 'cs') {
          const storeExists = await prisma.store.findFirst({
            where: { OR: [{ id: reqStoreId }, { slug: reqStoreId }] },
            select: { id: true },
          })
          if (storeExists) targetStoreId = storeExists.id
        }

        // Hanya tautkan pesanan jika reqOrderId eksplisit dikirim dari client!
        // Jangan pernah menarik pesanan lama secara acak ketika customer sedang chat langsung dari halaman toko/produk.
        const targetOrder = reqOrderId
          ? await prisma.order.findFirst({
              where: { id: reqOrderId, userId: session.user.id },
              include: {
                store: {
                  include: {
                    group: {
                      include: {
                        afterSalesUser: true,
                      },
                    },
                  },
                },
                returnRequests: {
                  select: { id: true },
                  take: 1,
                },
              },
            })
          : null

        if (!targetStoreId && targetOrder?.storeId) {
          targetStoreId = targetOrder.storeId
        }

        const isAfterSalesExplicit = Boolean(
          body.type === 'after_sales' ||
          messageType === 'return_reference' ||
          (targetOrder &&
            (targetOrder.status === 'COMPLETED' ||
              targetOrder.status === 'RETURNED' ||
              (targetOrder.returnRequests &&
                targetOrder.returnRequests.length > 0)))
        )

        // Jika chat langsung ke toko (bukan After Sales), cek dulu apakah room aktif toko sudah ada
        if (targetStoreId && !isAfterSalesExplicit) {
          room = await prisma.adminChatRoom.findFirst({
            where: {
              customerId: session.user.id,
              storeId: targetStoreId,
              NOT: {
                claimedBy: { role: 'AFTER_SALES' },
              },
              OR: [
                { orderId: null },
                {
                  order: {
                    status: { notIn: ['COMPLETED', 'RETURNED'] },
                    returnRequests: { none: {} },
                    complaints: { none: {} },
                  },
                },
              ],
            },
            orderBy: { lastMessageAt: 'desc' },
          })
        }

        if (!room) {
          const storeRecord = targetStoreId
            ? await prisma.store.findUnique({
                where: { id: targetStoreId },
                select: {
                  id: true,
                  email: true,
                  groupId: true,
                  group: {
                    select: {
                      afterSalesUser: {
                        select: { id: true, role: true },
                      },
                    },
                  },
                },
              })
            : null

          const afterSalesUser =
            targetOrder?.store?.group?.afterSalesUser ||
            storeRecord?.group?.afterSalesUser ||
            null
          const hasExternalAfterSales = Boolean(
            (targetOrder?.store?.groupId || storeRecord?.groupId) &&
            afterSalesUser
          )

          const storeAdmin = targetStoreId
            ? (await prisma.user.findFirst({
                where: {
                  OR: [
                    { storeId: targetStoreId },
                    ...(storeRecord?.email
                      ? [{ email: storeRecord.email }]
                      : []),
                  ],
                  role: 'STORE_ADMIN',
                  isActive: true,
                },
                select: { id: true, role: true },
              })) ||
              (await prisma.user.findFirst({
                where: {
                  storeId: targetStoreId,
                  role: 'STORE_SALES',
                  isActive: true,
                },
                select: { id: true, role: true },
              }))
            : null

          let assignedAdmin: { id: string } | null = null
          if (isAfterSalesExplicit && hasExternalAfterSales && afterSalesUser) {
            assignedAdmin = afterSalesUser
          } else if (storeAdmin) {
            assignedAdmin = storeAdmin
          } else if (!targetStoreId) {
            const superAdmin = await prisma.user.findFirst({
              where: { role: 'SUPER_ADMIN', isActive: true },
              select: { id: true },
            })
            if (superAdmin) assignedAdmin = superAdmin
          }

          try {
            room = await prisma.adminChatRoom.create({
              data: {
                id: roomId,
                customerId: session.user.id,
                storeId: targetStoreId,
                orderId: targetOrder?.id || null,
                claimedById: assignedAdmin?.id || null,
                claimedAt: assignedAdmin ? new Date() : null,
                lastMessageAt: new Date(),
              },
            })
          } catch (createErr) {
            console.warn(
              'Failed to auto-heal room with specific ID, creating with new ID:',
              createErr
            )
            room = await prisma.adminChatRoom.create({
              data: {
                customerId: session.user.id,
                storeId: targetStoreId,
                orderId: targetOrder?.id || null,
                claimedById: assignedAdmin?.id || null,
                claimedAt: assignedAdmin ? new Date() : null,
                lastMessageAt: new Date(),
              },
            })
          }
        }
      }
    }

    // Security: Validate mediaUrl protocol (allow only local /uploads/ or https://)
    const safeMediaUrl =
      typeof mediaUrl === 'string' &&
      (mediaUrl.startsWith('/uploads/') || mediaUrl.startsWith('https://'))
        ? mediaUrl.trim()
        : null

    // Create message
    const message = await prisma.adminChatMessage.create({
      data: {
        roomId: room.id,
        senderId: session.user.id,
        content: content?.trim() || '',
        messageType,
        mediaUrl: safeMediaUrl,
      },
      select: {
        id: true,
        content: true,
        messageType: true,
        mediaUrl: true,
        isRead: true,
        createdAt: true,
        sender: {
          select: {
            id: true,
            name: true,
            image: true,
            role: true,
          },
        },
      },
    })

    // Update room's lastMessageAt and optionally orderId if order_reference sent (STRICTLY verify order belongs to caller!)
    let orderIdToLink: string | null = null
    if (messageType === 'order_reference' && !room.orderId) {
      try {
        const parsed = JSON.parse(content?.trim() || '{}')
        if (parsed.orderId) {
          const ownedOrder = await prisma.order.findFirst({
            where: { id: String(parsed.orderId), userId: session.user.id },
            select: { id: true },
          })
          if (ownedOrder) {
            const existingClaim = await prisma.adminChatRoom.findFirst({
              where: { orderId: ownedOrder.id },
            })
            if (!existingClaim) {
              orderIdToLink = ownedOrder.id
            }
          }
        }
      } catch {}
    }

    await prisma.adminChatRoom.update({
      where: { id: room.id },
      data: {
        lastMessageAt: new Date(),
        ...(orderIdToLink ? { orderId: orderIdToLink } : {}),
      },
    })

    return NextResponse.json({ message, roomId: room.id })
  } catch (error) {
    console.error('Error sending customer message:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
