import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'

import { isAdminStaffRole } from '@/lib/dashboard-utils'

// GET - Get all admin chat rooms
export async function GET() {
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

    if (!user || (!isAdminStaffRole(user.role) && user.role !== 'MITRA')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    // Clean up abandoned empty rooms in background without blocking response (only if older than 24 hours)
    prisma.adminChatRoom
      .deleteMany({
        where: {
          messages: { none: {} },
          createdAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      })
      .catch(() => {})

    // Strict filter untuk room bantuan CS Superadmin milik user yang sedang login.
    // WAJIB mengecualikan room Mitra Servis (storeId: null & claimedBy.role === 'MITRA')
    // agar chat bantuan CS dari Store Admin / After Sales / Mitra tidak pernah tercampur dengan Mitra Servis.
    const superAdminCsHelpWhere = {
      customerId: session.user.id,
      storeId: null,
      OR: [
        { claimedById: null },
        { claimedBy: { role: 'SUPER_ADMIN' as const } },
      ],
      NOT: [
        {
          claimedBy: {
            role: {
              in: [
                'MITRA' as const,
                'STORE_ADMIN' as const,
                'STORE_SALES' as const,
                'AFTER_SALES' as const,
                'TECHNICIAN' as const,
                'ADMIN' as const,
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
    }

    // Build where clause
    // Only return rooms that actually have messages (non-empty rooms)
    let whereClause: Record<string, unknown>

    if (user.role === 'STORE_ADMIN' || user.role === 'STORE_SALES') {
      let effectiveStoreId = user.storeId
      if (!effectiveStoreId) {
        const storeByEmail = await prisma.store.findFirst({
          where: {
            OR: [
              { email: session.user.email || undefined },
              { users: { some: { id: session.user.id } } },
            ],
          },
          select: { id: true },
        })
        if (storeByEmail) {
          effectiveStoreId = storeByEmail.id
          await prisma.user
            .update({
              where: { id: session.user.id },
              data: { storeId: storeByEmail.id },
            })
            .catch(() => {})
        }
      }

      if (effectiveStoreId) {
        const storeWithGroup = await prisma.store
          .findUnique({
            where: { id: effectiveStoreId },
            select: {
              groupId: true,
              group: { select: { afterSalesUserId: true } },
            },
          })
          .catch(() => null)
        const hasExternalAfterSales = Boolean(
          storeWithGroup?.groupId && storeWithGroup?.group?.afterSalesUserId
        )

        whereClause = {
          messages: { some: {} },
          OR: [
            // Rooms direct chat dengan toko cabang ini
            { storeId: effectiveStoreId },
            // Rooms terkait order di toko ini
            { order: { storeId: effectiveStoreId } },
            // Rooms terkait order dengan item produk dari toko ini
            {
              order: {
                items: { some: { product: { storeId: effectiveStoreId } } },
              },
            },
            // Rooms yang di-claim admin ini untuk tokonya
            { claimedById: session.user.id, storeId: effectiveStoreId },
            // Rooms bantuan admin toko ini langsung ke Superadmin (strictly SUPER_ADMIN CS, bukan Mitra)
            superAdminCsHelpWhere,
          ],
          ...(hasExternalAfterSales
            ? {
                NOT: [
                  // Isolasi Purna Jual: Percakapan yang eksplisit untuk retur/komplain atau sudah di-claim After Sales TIDAK masuk ke Admin Toko
                  // (Namun room konsultasi toko langsung yang kebetulan terikat ke order berstatus SHIPPED/PAID tetap muncul jika di-claim oleh Admin Toko sendiri)
                  { messages: { some: { messageType: 'return_reference' } } },
                  {
                    messages: {
                      some: { content: { contains: 'return_reference' } },
                    },
                  },
                  {
                    AND: [
                      { claimedById: { not: null } },
                      { claimedBy: { role: 'AFTER_SALES' } },
                    ],
                  },
                  {
                    AND: [
                      {
                        OR: [
                          { claimedById: null },
                          { claimedById: { not: session.user.id } },
                        ],
                      },
                      {
                        OR: [
                          { order: { returnRequests: { some: {} } } },
                          { order: { complaints: { some: {} } } },
                        ],
                      },
                    ],
                  },
                ],
              }
            : {}),
        }
      } else {
        // Toko admin belum terhubung ke cabang fisik: HANYA lihat bantuan langsung ke Superadmin
        whereClause = {
          messages: { some: {} },
          ...superAdminCsHelpWhere,
        }
      }
    } else if (user.role === 'AFTER_SALES') {
      // Find all groups managed by this After Sales user
      const groups = await prisma.storeGroup.findMany({
        where: { afterSalesUserId: session.user.id },
        include: { stores: { select: { id: true } } },
      })
      const storeIds = Array.from(
        new Set(groups.flatMap((g) => g.stores.map((s) => s.id)))
      )

      // Bantuan langsung After Sales ke Superadmin (strictly SUPER_ADMIN CS, bukan Mitra)
      const helpClause = superAdminCsHelpWhere

      if (storeIds.length === 0) {
        whereClause = {
          messages: { some: {} },
          ...helpClause,
        }
      } else {
        const storeScope = {
          OR: [
            { storeId: { in: storeIds } },
            { order: { storeId: { in: storeIds } } },
            {
              order: {
                items: {
                  some: { product: { storeId: { in: storeIds } } },
                },
              },
            },
          ],
        }

        whereClause = {
          messages: { some: {} },
          OR: [
            helpClause,
            {
              AND: [
                storeScope,
                {
                  OR: [
                    // 1. Seluruh percakapan yang memiliki permohonan retur / penukaran barang di grup toko
                    {
                      order: {
                        returnRequests: { some: {} },
                      },
                    },
                    // 2. Percakapan dengan pesan kartu referensi retur
                    {
                      messages: {
                        some: {
                          OR: [
                            { messageType: 'return_reference' },
                            { content: { contains: 'return_reference' } },
                          ],
                        },
                      },
                    },
                    // 3. Percakapan dengan aduan komplain purna jual
                    {
                      order: {
                        complaints: { some: {} },
                      },
                    },
                    // 4. Percakapan pesanan selesai (COMPLETED) untuk toko dalam grup
                    {
                      order: {
                        status: 'COMPLETED',
                      },
                    },
                    // 5. Percakapan yang di-claim oleh user After Sales ini
                    { claimedById: session.user.id },
                  ],
                },
              ],
            },
          ],
        }
      }
    } else if (user.role === 'SUPER_ADMIN') {
      // HANYA Superadmin yang menjadi CS Platform resmi dan dapat memantau seluruh chat platform termasuk CS { storeId: null }
      whereClause = {
        messages: { some: {} },
      }
    } else if (user.role === 'ADMIN') {
      // Admin non-Superadmin TIDAK menangani CS Platform (CS eksklusif milik satu-satunya SUPER_ADMIN)
      whereClause = {
        messages: { some: {} },
        OR: [
          superAdminCsHelpWhere,
          { storeId: { not: null } },
          { claimedById: session.user.id },
        ],
      }
    } else if (user.role === 'MITRA') {
      const myMitraProfile = await prisma.mitra
        .findUnique({
          where: { userId: session.user.id },
          select: { id: true, businessName: true },
        })
        .catch(() => null)

      whereClause = {
        OR: [
          // Bantuan langsung Mitra ke Superadmin (strictly SUPER_ADMIN CS, bukan Mitra lain)
          superAdminCsHelpWhere,
          // Percakapan konsultasi servis yang diklaim oleh mitra ini
          { claimedById: session.user.id },
          // Fallback aman: HANYA cocokkan mitraId unik (TIDAK PERNAH cocokkan businessName yang bisa diganti!)
          ...(myMitraProfile
            ? [
                {
                  claimedById: null,
                  messages: {
                    some: {
                      content: { contains: `"mitraId":"${myMitraProfile.id}"` },
                    },
                  },
                },
              ]
            : []),
        ],
      }
    } else {
      whereClause = {
        messages: { some: {} },
        claimedById: session.user.id,
      }
    }

    // Fetch admin chat rooms with customer info, order info, and store info
    const rooms = await prisma.adminChatRoom.findMany({
      where: whereClause,
      include: {
        store: {
          select: {
            id: true,
            name: true,
            companyName: true,
            phone: true,
            city: true,
            logo: true,
          },
        },
        customer: {
          select: {
            id: true,
            name: true,
            email: true,
            image: true,
            phone: true,
            role: true,
            store: {
              select: {
                id: true,
                name: true,
                city: true,
              },
            },
          },
        },
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            total: true,
            createdAt: true,
            store: {
              select: {
                id: true,
                name: true,
                companyName: true,
                city: true,
                phone: true,
              },
            },
            items: {
              include: {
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
            returnRequests: {
              select: {
                id: true,
                status: true,
                reason: true,
                reasonLabel: true,
                type: true,
              },
            },
          },
        },
        claimedBy: {
          select: {
            id: true,
            name: true,
            image: true,
            role: true,
          },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            content: true,
            createdAt: true,
            senderId: true,
            messageType: true,
          },
        },
        _count: {
          select: {
            messages: {
              where: {
                isRead: false,
                senderId: { not: session.user.id },
              },
            },
          },
        },
      },
      orderBy: { lastMessageAt: 'desc' },
    })

    const enrichedRooms = rooms.map((room) => {
      const hasMitraMarker =
        room.claimedBy?.role === 'MITRA' ||
        room.messages?.some(
          (m) =>
            m.messageType === 'service_reference' ||
            m.content?.includes('"service_reference"') ||
            m.content?.includes('"mitraName"')
        )
      const isStoreHelpToSuperAdmin =
        room.customerId === session.user.id &&
        room.storeId === null &&
        room.claimedById !== session.user.id &&
        !hasMitraMarker &&
        (room.claimedById === null || room.claimedBy?.role === 'SUPER_ADMIN')

      const isCompletedHandover = room.order?.status === 'COMPLETED'
      const isStoreAdminUser =
        room.customer.role === 'STORE_ADMIN' ||
        room.customer.role === 'STORE_SALES'

      return {
        ...room,
        isStoreHelpToSuperAdmin,
        isStoreAdminUser,
      }
    })

    // Deduplikasi defensif:
    // 1. After Sales: 1 Room per pesanan selesai (5 pesanan selesai = 5 room After Sales) + 1 CS Help room
    // 2. Admin Toko / CS: 1 Pelanggan + 1 Toko/CS = 1 Unified Chat Room
    const seenRoomKeys = new Set<string>()
    const deduplicatedRooms: typeof enrichedRooms = []

    for (const room of enrichedRooms) {
      const isAfterSalesRole = user.role === 'AFTER_SALES'
      const isMitraRole = user.role === 'MITRA'
      const isMitraRoomForAdmin =
        !isAfterSalesRole &&
        !isMitraRole &&
        !room.storeId &&
        room.claimedBy?.role === 'MITRA'
      const key = isAfterSalesRole
        ? room.isStoreHelpToSuperAdmin
          ? `${room.customerId}_CS_HELP`
          : `${room.customerId}_aftersales_order_${room.orderId || room.id}`
        : isMitraRole
          ? `${room.customerId}_${room.isStoreHelpToSuperAdmin ? 'CS_HELP' : room.claimedById || 'MITRA'}`
          : isMitraRoomForAdmin
            ? `${room.customerId}_MITRA_${room.claimedById || 'MITRA'}`
            : `${room.customerId}_${room.storeId || 'CS'}`

      if (!seenRoomKeys.has(key)) {
        seenRoomKeys.add(key)
        deduplicatedRooms.push(room)
      }
    }

    // Get stats
    const totalRooms = deduplicatedRooms.length
    const unreadRooms = deduplicatedRooms.filter(
      (r) => r._count.messages > 0
    ).length

    return NextResponse.json({
      rooms: deduplicatedRooms,
      stats: { totalRooms, unreadRooms },
    })
  } catch (error) {
    console.error('Error fetching admin chat rooms:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// POST - Create new admin chat room
export async function POST(request: Request) {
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

    const allowedChatPostRoles = [
      'SUPER_ADMIN',
      'ADMIN',
      'STORE_ADMIN',
      'STORE_SALES',
      'AFTER_SALES',
      'MITRA',
    ]
    if (!user || !allowedChatPostRoles.includes(user.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const {
      customerId,
      orderId,
      returnId,
      returnReason,
      returnStatus,
      returnType,
    } = await request.json()

    let effectiveCustomerId = customerId
    let orderStoreId: string | null = null
    let fullOrder: any = null

    let userStoreId = user.storeId
    if (
      !userStoreId &&
      (user.role === 'STORE_ADMIN' || user.role === 'STORE_SALES') &&
      session.user.email
    ) {
      const storeByUser = await prisma.store.findFirst({
        where: {
          OR: [
            { email: session.user.email },
            { users: { some: { id: session.user.id } } },
          ],
        },
        select: { id: true },
      })
      if (storeByUser) {
        userStoreId = storeByUser.id
      }
    }

    if (orderId) {
      fullOrder = await prisma.order.findUnique({
        where: { id: orderId },
        include: {
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  brand: true,
                  images: true,
                  storeId: true,
                },
              },
            },
          },
          returnRequests: {
            orderBy: { createdAt: 'desc' },
          },
          store: {
            select: {
              id: true,
              name: true,
              companyName: true,
              phone: true,
              city: true,
              logo: true,
            },
          },
        },
      })

      if (fullOrder) {
        if (!effectiveCustomerId) {
          effectiveCustomerId = fullOrder.userId
        }
        orderStoreId =
          fullOrder.storeId ||
          fullOrder.items.find((i: any) => i.product?.storeId)?.product
            ?.storeId ||
          null

        // Strict tenant ownership check for STORE_ADMIN, STORE_SALES, AFTER_SALES, and MITRA
        if (user.role === 'STORE_ADMIN' || user.role === 'STORE_SALES') {
          const belongsToThisStore =
            Boolean(userStoreId) &&
            (fullOrder.storeId === userStoreId ||
              fullOrder.items.some(
                (i: any) => i.product?.storeId === userStoreId
              ))
          if (!belongsToThisStore) {
            return NextResponse.json(
              { error: 'Pesanan ini bukan milik toko Anda' },
              { status: 403 }
            )
          }
        } else if (user.role === 'AFTER_SALES') {
          const groups = await prisma.storeGroup.findMany({
            where: { afterSalesUserId: session.user.id },
            include: { stores: { select: { id: true } } },
          })
          const allowedStoreIds = groups.flatMap((g) =>
            g.stores.map((s) => s.id)
          )
          if (!orderStoreId || !allowedStoreIds.includes(orderStoreId)) {
            return NextResponse.json(
              { error: 'Pesanan ini tidak termasuk grup cabang binaan Anda' },
              { status: 403 }
            )
          }
        } else if (user.role === 'MITRA') {
          return NextResponse.json(
            { error: 'Mitra servis tidak berwenang membuka room pesanan toko' },
            { status: 403 }
          )
        }
      }
    }

    if (!effectiveCustomerId) {
      return NextResponse.json(
        { error: 'Customer ID required' },
        { status: 400 }
      )
    }

    const targetStoreId = userStoreId || orderStoreId || null

    // Security (CRIT-03): Prevent non-Superadmin roles from hijacking { storeId: null } CS Superadmin rooms
    // when orderId is omitted or user has no assigned storeId.
    if (user.role === 'STORE_ADMIN' || user.role === 'STORE_SALES') {
      if (!userStoreId) {
        return NextResponse.json(
          { error: 'Akun toko belum terikat dengan cabang toko aktif' },
          { status: 403 }
        )
      }
    } else if (user.role === 'AFTER_SALES') {
      if (!targetStoreId) {
        return NextResponse.json(
          {
            error:
              'After Sales wajib menyertakan orderId dari toko grup binaan',
          },
          { status: 403 }
        )
      }
    } else if (user.role === 'MITRA') {
      return NextResponse.json(
        {
          error:
            'Mitra servis tidak berwenang membuka room baru melalui endpoint toko/CS',
        },
        { status: 403 }
      )
    } else if (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    // 1. Unified Room: Cek apakah room sudah pernah dibuat untuk customer ini di toko terkait
    const standardRoomInclude = {
      customer: {
        select: {
          id: true,
          name: true,
          email: true,
          image: true,
          phone: true,
          role: true,
          store: {
            select: {
              id: true,
              name: true,
              city: true,
            },
          },
        },
      },
      store: {
        select: {
          id: true,
          name: true,
          companyName: true,
          phone: true,
          city: true,
          logo: true,
        },
      },
      order: {
        select: {
          id: true,
          orderNumber: true,
          status: true,
          total: true,
          createdAt: true,
          store: {
            select: {
              id: true,
              name: true,
              companyName: true,
              city: true,
              phone: true,
            },
          },
          items: {
            include: {
              product: {
                select: { name: true, images: true, brand: true },
              },
            },
          },
        },
      },
      messages: {
        orderBy: { createdAt: 'desc' as const },
        take: 1,
        select: {
          id: true,
          content: true,
          createdAt: true,
          senderId: true,
          isRead: true,
          messageType: true,
          mediaUrl: true,
          mediaType: true,
        },
      },
      _count: {
        select: {
          messages: true,
        },
      },
    }

    let room = await prisma.adminChatRoom.findFirst({
      where: {
        customerId: effectiveCustomerId,
        ...(targetStoreId
          ? {
              OR: [
                { storeId: targetStoreId },
                { order: { storeId: targetStoreId } },
                ...(orderId ? [{ orderId: orderId }] : []),
              ],
            }
          : orderId
            ? { orderId: orderId }
            : { storeId: null }),
      },
      include: standardRoomInclude,
      orderBy: { lastMessageAt: 'desc' },
    })

    // Fallback khusus role AFTER_SALES: jika belum menemukan room, cari di toko-toko dalam grup After Sales
    if (!room && user.role === 'AFTER_SALES') {
      const group = await prisma.storeGroup.findFirst({
        where: { afterSalesUserId: session.user.id },
        include: { stores: { select: { id: true } } },
      })
      const groupStoreIds = group?.stores.map((s) => s.id) || []
      if (groupStoreIds.length > 0) {
        room = await prisma.adminChatRoom.findFirst({
          where: {
            customerId: effectiveCustomerId,
            OR: [
              { storeId: { in: groupStoreIds } },
              { order: { storeId: { in: groupStoreIds } } },
              { claimedById: session.user.id },
            ],
          },
          include: standardRoomInclude,
          orderBy: { lastMessageAt: 'desc' },
        })
      }
    }

    if (room) {
      // Update context if changing order or claiming room
      const updates: any = {}
      if (orderId && room.orderId !== orderId) {
        updates.orderId = orderId
      }
      if (targetStoreId && !room.storeId) {
        updates.storeId = targetStoreId
      }
      const isOrderFinished =
        room.order?.status === 'COMPLETED' ||
        room.order?.status === 'RETURNED' ||
        (Array.isArray((room.order as any)?.returnRequests) &&
          (room.order as any).returnRequests.length > 0)

      if (user.role === 'AFTER_SALES') {
        if (isOrderFinished) {
          updates.claimedById = session.user.id
          updates.claimedAt = new Date()
        }
      } else if (user.role === 'STORE_ADMIN') {
        updates.claimedById = session.user.id
        updates.claimedAt = new Date()
      } else if (!room.claimedById) {
        updates.claimedById = session.user.id
        updates.claimedAt = new Date()
      }

      if (Object.keys(updates).length > 0) {
        try {
          room = await prisma.adminChatRoom.update({
            where: { id: room.id },
            data: updates,
            include: standardRoomInclude,
          })
        } catch (updateErr) {
          console.warn(
            'Non-fatal error updating admin chat room context:',
            updateErr
          )
        }
      }
    } else {
      // 2. No room exists -> create new room
      room = await prisma.adminChatRoom.create({
        data: {
          customerId: effectiveCustomerId,
          storeId: targetStoreId,
          orderId: orderId || null,
          claimedById: session.user.id,
          claimedAt: new Date(),
          lastMessageAt: new Date(),
        },
        include: standardRoomInclude,
      })
    }

    // 3. Bidirectional Return Inquiry: Bubble kartu retur (return_reference) HANYA dibuat jika ADA retur/klaim nyata (bukan sekedar chat biasa)
    const isReturnInquiry = Boolean(
      returnId ||
      (fullOrder?.returnRequests && fullOrder.returnRequests.length > 0)
    )

    if (isReturnInquiry && fullOrder && room) {
      const retReq = returnId
        ? await prisma.returnRequest.findUnique({ where: { id: returnId } })
        : fullOrder.returnRequests?.[0]

      const hasReturnMsg = await prisma.adminChatMessage.findFirst({
        where: {
          roomId: room.id,
          messageType: 'return_reference',
          OR: [
            { content: { contains: fullOrder.orderNumber } },
            ...(retReq?.id ? [{ content: { contains: retReq.id } }] : []),
            ...(returnId ? [{ content: { contains: returnId } }] : []),
          ],
        },
      })

      if (!hasReturnMsg) {
        const firstItem = fullOrder.items?.[0]
        const prod = firstItem?.product
        const refProductName = prod?.name || 'Produk Pesanan'
        const refProductPrice = firstItem?.price || fullOrder.total
        const refProductImage =
          (Array.isArray(prod?.images) && prod.images[0]) || null
        const refBrand = prod?.brand || null
        const effectiveReason =
          returnReason ||
          retReq?.reasonLabel ||
          retReq?.reason ||
          'Klaim Garansi / Retur'
        const effectiveStatus = returnStatus || retReq?.status || 'PENDING'
        const effectiveType = returnType || retReq?.type || 'REFUND'

        const payload = {
          type: 'return_reference',
          orderId: fullOrder.id,
          orderNumber: fullOrder.orderNumber,
          productId: prod?.id || null,
          productName: refProductName,
          productPrice: refProductPrice,
          productImage: refProductImage,
          brand: refBrand,
          orderTotal: fullOrder.total,
          returnId: retReq?.id || returnId || null,
          returnReason: effectiveReason,
          returnStatus: effectiveStatus,
          returnType: effectiveType,
          note:
            (retReq?.description
              ? retReq.description
                  .replace(/\[Unit yang Diretur:[^\]]+\]\s*/gi, '')
                  .trim()
              : '') || 'Pengajuan komplain / retur barang dari pembeli.',
        }

        await prisma.adminChatMessage.create({
          data: {
            roomId: room.id,
            senderId: effectiveCustomerId, // Dikirim atas nama inkuiri retur pembeli (bubble kiri di admin)
            content: JSON.stringify(payload),
            messageType: 'return_reference',
            isRead: false,
          },
        })

        await prisma.adminChatRoom.update({
          where: { id: room.id },
          data: {
            lastMessageAt: new Date(),
            claimedById: session.user.id,
            claimedAt: new Date(),
          },
        })
      }
    } else if (fullOrder && room) {
      // Pastikan ada pesan referensi order di room jika dihubungi dari modal pesanan
      const hasOrderMsg = await prisma.adminChatMessage.findFirst({
        where: {
          roomId: room.id,
          OR: [
            { messageType: 'order_reference' },
            { messageType: 'order' },
            { content: { contains: fullOrder.orderNumber } },
          ],
        },
      })

      if (!hasOrderMsg) {
        const firstItem = fullOrder.items?.[0]
        const prod = firstItem?.product
        const refProductName = prod?.name || 'Produk Pesanan'
        const refProductPrice = firstItem?.price || fullOrder.total
        const refProductImage =
          (Array.isArray(prod?.images) && prod.images[0]) || null
        const refBrand = prod?.brand || null

        const payload = {
          type: 'order_reference',
          orderId: fullOrder.id,
          orderNumber: fullOrder.orderNumber,
          productId: prod?.id || null,
          productName: refProductName,
          productPrice: refProductPrice,
          productImage: refProductImage,
          brand: refBrand,
          orderTotal: fullOrder.total,
          status: fullOrder.status,
          note: `Halo kak, kami dari admin toko mengenai pesanan #${fullOrder.orderNumber}. Ada yang bisa kami bantu?`,
        }

        await prisma.adminChatMessage.create({
          data: {
            roomId: room.id,
            senderId: session.user.id,
            content: JSON.stringify(payload),
            messageType: 'order_reference',
            isRead: true,
          },
        })

        await prisma.adminChatRoom.update({
          where: { id: room.id },
          data: {
            lastMessageAt: new Date(),
            claimedById: session.user.id,
            claimedAt: new Date(),
          },
        })
      }
    }

    const fullRoom = await prisma.adminChatRoom.findUnique({
      where: { id: room.id },
      include: standardRoomInclude,
    })

    return NextResponse.json(
      { room: fullRoom || room, roomId: room.id },
      { status: 200 }
    )
  } catch (error) {
    console.error('Error creating admin chat room:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
