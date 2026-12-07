import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import { UserRole } from '@prisma/client'
import { isAdminStaffRole } from '@/lib/dashboard-utils'
import { getStoreWithdrawals } from '@/lib/store-withdrawal-store'

type RoomForDedupe = {
  id: string
  customerId: string
  storeId: string | null
  claimedById: string | null
  claimedBy?: { role: UserRole | string } | null
  messages: { id: string }[]
}

function getUnreadRoomIds(rooms: RoomForDedupe[]): string[] {
  const seenKeys = new Set<string>()
  const unreadIds: string[] = []
  for (const room of rooms) {
    const isMitraRoom = !room.storeId && room.claimedBy?.role === 'MITRA'
    const key = isMitraRoom
      ? `${room.customerId}_MITRA_${room.claimedById || 'MITRA'}`
      : `${room.customerId}_${room.storeId || 'CS'}`
    if (!seenKeys.has(key)) {
      seenKeys.add(key)
      if (room.messages.length > 0) {
        unreadIds.push(room.id)
      }
    }
  }
  return unreadIds
}

export async function GET() {
  try {
    const session = await auth()

    if (
      !session?.user?.id ||
      (!isAdminStaffRole(session.user.role) && session.user.role !== 'MITRA')
    ) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, email: true, role: true, storeId: true },
    })

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const unreadFromOthers = {
      isRead: false,
      senderId: { not: user.id },
    }

    const roomSelect = {
      id: true,
      customerId: true,
      storeId: true,
      claimedById: true,
      claimedBy: { select: { role: true } },
      messages: {
        where: unreadFromOthers,
        take: 1,
        select: { id: true },
      },
    }

    // Role MITRA: Khusus memantau chat konsultasi pelanggan (terpisah dari Bantuan Superadmin)
    if (user.role === 'MITRA') {
      const myMitraProfile = await prisma.mitra
        .findUnique({
          where: { userId: user.id },
          select: { id: true, businessName: true },
        })
        .catch(() => null)

      const [chatRooms, helpRooms] = await Promise.all([
        prisma.adminChatRoom.findMany({
          where: {
            NOT: {
              customerId: user.id,
              storeId: null,
              OR: [{ claimedById: null }, { claimedById: { not: user.id } }],
            },
            OR: [
              { claimedById: user.id },
              ...(myMitraProfile
                ? [
                    {
                      claimedById: null,
                      messages: {
                        some: {
                          content: {
                            contains: `"mitraId":"${myMitraProfile.id}"`,
                          },
                        },
                      },
                    },
                  ]
                : []),
            ],
          },
          orderBy: { lastMessageAt: 'desc' },
          take: 200,
          select: roomSelect,
        }),
        prisma.adminChatRoom.findMany({
          where: {
            customerId: user.id,
            storeId: null,
            OR: [{ claimedById: null }, { claimedById: { not: user.id } }],
          },
          orderBy: { lastMessageAt: 'desc' },
          take: 200,
          select: roomSelect,
        }),
      ])

      const unreadChatIds = getUnreadRoomIds(chatRooms)
      const unreadChatHelpIds = getUnreadRoomIds(helpRooms)
      const unreadChat = unreadChatIds.length
      const unreadChatHelp = unreadChatHelpIds.length

      const counts = {
        orders: 0,
        ordersNeedProcessing: 0,
        ordersPendingPayment: 0,
        chat: unreadChat,
        chatHelp: unreadChatHelp,
        finance: 0,
        complaints: 0,
        returns: 0,
        ads: 0,
        live: 0,
        mitras: 0,
        users: 0,
        total: unreadChat + unreadChatHelp,
      }

      return NextResponse.json({
        success: true,
        counts,
        activeIds: {
          orders: [],
          complaints: [],
          returns: [],
          ads: [],
          live: [],
          mitras: [],
          users: [],
          finance: [],
          chat: unreadChatIds,
          chatHelp: unreadChatHelpIds,
        },
      })
    }

    // Role AFTER_SALES: Khusus memantau percakapan purna jual cabang binaan & komplain/retur
    if (user.role === 'AFTER_SALES') {
      const groups = await prisma.storeGroup.findMany({
        where: { afterSalesUserId: user.id },
        include: { stores: { select: { id: true } } },
      })
      const storeIds = Array.from(
        new Set(groups.flatMap((g) => g.stores.map((s) => s.id)))
      )

      const [chatRooms, helpRooms, complaintRecords, returnRecords] =
        await Promise.all([
          // 1. Unread chat rooms purna jual (selaras 1:1 dengan /dashboard/after-sales/chat)
          storeIds.length > 0
            ? prisma.adminChatRoom.findMany({
                where: {
                  NOT: { customerId: user.id, storeId: null },
                  AND: [
                    {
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
                    },
                    {
                      OR: [
                        { order: { returnRequests: { some: {} } } },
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
                        { order: { complaints: { some: {} } } },
                        { order: { status: 'COMPLETED' } },
                        { claimedById: user.id },
                      ],
                    },
                  ],
                },
                orderBy: { lastMessageAt: 'desc' },
                take: 200,
                select: roomSelect,
              })
            : Promise.resolve([]),
          // 2. Unread Bantuan Superadmin milik After Sales
          prisma.adminChatRoom.findMany({
            where: {
              customerId: user.id,
              storeId: null,
            },
            orderBy: { lastMessageAt: 'desc' },
            take: 200,
            select: roomSelect,
          }),
          // 3. Klaim garansi / komplain aktif cabang binaan
          prisma.complaint.findMany({
            where: {
              status: { in: ['OPEN', 'IN_PROGRESS'] },
              order: { storeId: { in: storeIds } },
            },
            select: { id: true },
          }),
          // 4. Permohonan retur / refund pending cabang binaan
          prisma.returnRequest.findMany({
            where: {
              status: { in: ['PENDING', 'IN_REVIEW'] },
              OR: [
                { storeId: { in: storeIds } },
                { order: { storeId: { in: storeIds } } },
              ],
            },
            select: { id: true },
          }),
        ])

      const unreadChatIds = getUnreadRoomIds(chatRooms)
      const unreadChatHelpIds = getUnreadRoomIds(helpRooms)
      const unreadChat = unreadChatIds.length
      const unreadChatHelp = unreadChatHelpIds.length
      const complaints = complaintRecords.length
      const returns = returnRecords.length

      const counts = {
        orders: 0,
        ordersNeedProcessing: 0,
        ordersPendingPayment: 0,
        chat: unreadChat,
        chatHelp: unreadChatHelp,
        finance: 0,
        complaints,
        returns,
        ads: 0,
        live: 0,
        mitras: 0,
        users: 0,
        total: complaints + returns + unreadChat + unreadChatHelp,
      }

      return NextResponse.json({
        success: true,
        counts,
        activeIds: {
          orders: [],
          complaints: complaintRecords.map((c) => c.id),
          returns: returnRecords.map((r) => r.id),
          ads: [],
          live: [],
          mitras: [],
          users: [],
          finance: [],
          chat: unreadChatIds,
          chatHelp: unreadChatHelpIds,
        },
      })
    }

    const isStoreAdmin =
      user.role === 'STORE_ADMIN' || user.role === 'STORE_SALES'
    let storeId = isStoreAdmin ? user.storeId : undefined
    if (isStoreAdmin && !storeId) {
      const orConds: any[] = [{ users: { some: { id: user.id } } }]
      if (user.email) orConds.push({ email: user.email })
      const storeByEmail = await prisma.store.findFirst({
        where: { OR: orConds },
        select: { id: true },
      })
      storeId = storeByEmail?.id || undefined
    }

    // Security: Unassigned STORE_ADMIN / STORE_SALES or non-ops roles (CONTENT_EDITOR) must NEVER fall through to global platform counts!
    if ((isStoreAdmin && !storeId) || user.role === 'CONTENT_EDITOR') {
      return NextResponse.json({
        success: true,
        counts: {
          orders: 0,
          ordersPendingPayment: 0,
          chat: 0,
          finance: 0,
          complaints: 0,
          returns: 0,
          ads: 0,
          live: 0,
          mitras: 0,
          users: 0,
          total: 0,
        },
        activeIds: {},
      })
    }

    let hasExternalAfterSales = false
    if (isStoreAdmin && storeId) {
      const storeWithGroup = await prisma.store
        .findUnique({
          where: { id: storeId },
          select: {
            groupId: true,
            group: { select: { afterSalesUserId: true } },
          },
        })
        .catch(() => null)
      hasExternalAfterSales = Boolean(
        storeWithGroup?.groupId && storeWithGroup?.group?.afterSalesUserId
      )
    }

    // Run all queries concurrently for maximum performance
    const [
      paidOrderRecords,
      ordersPendingPayment,
      chatRooms,
      helpRooms,
      complaintRecords,
      returnRecords,
      adRecords,
      liveStreamRecords,
      pendingMitraRecords,
      pendingUserRecords,
    ] = await Promise.all([
      // 1. Orders needing processing (status: PAID)
      prisma.order.findMany({
        where: {
          ...(storeId
            ? {
                OR: [
                  { storeId },
                  { items: { some: { product: { storeId } } } },
                ],
              }
            : {}),
          status: 'PAID',
        },
        select: { id: true },
      }),

      // 2. Orders awaiting payment (status: PENDING_PAYMENT)
      prisma.order.count({
        where: {
          ...(storeId
            ? {
                OR: [
                  { storeId },
                  { items: { some: { product: { storeId } } } },
                ],
              }
            : {}),
          status: 'PENDING_PAYMENT',
        },
      }),

      // 3. Unread chat rooms (selaras 1:1 dengan tab Unread (N) di /dashboard/admin/chat)
      isStoreAdmin
        ? storeId
          ? prisma.adminChatRoom.findMany({
              where: {
                OR: [
                  { storeId },
                  { order: { storeId } },
                  {
                    order: {
                      items: { some: { product: { storeId } } },
                    },
                  },
                  { claimedById: user.id, storeId },
                ],
                NOT: [
                  // Pisahkan Bantuan Superadmin ke counter chatHelp tersendiri
                  { customerId: user.id, storeId: null },
                  ...(hasExternalAfterSales
                    ? [
                        {
                          messages: {
                            some: { messageType: 'return_reference' },
                          },
                        },
                        {
                          messages: {
                            some: { content: { contains: 'return_reference' } },
                          },
                        },
                        {
                          AND: [
                            { claimedById: { not: null } },
                            { claimedBy: { role: UserRole.AFTER_SALES } },
                          ],
                        },
                        {
                          AND: [
                            {
                              OR: [
                                { claimedById: null },
                                { claimedById: { not: user.id } },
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
                      ]
                    : []),
                ],
              },
              orderBy: { lastMessageAt: 'desc' },
              take: 200,
              select: roomSelect,
            })
          : Promise.resolve([])
        : // Superadmin / Admin: hanya hitung percakapan CS & Bantuan ke Superadmin (kecualikan chat Mitra Servis)
          prisma.adminChatRoom.findMany({
            where: {
              OR: [
                {
                  AND: [
                    { storeId: null },
                    {
                      OR: [
                        { claimedById: null },
                        { claimedBy: { role: { not: UserRole.MITRA } } },
                      ],
                    },
                  ],
                },
                { claimedById: user.id },
              ],
            },
            orderBy: { lastMessageAt: 'desc' },
            take: 200,
            select: roomSelect,
          }),

      // 3b. Unread Bantuan Superadmin rooms untuk Admin Toko
      isStoreAdmin
        ? prisma.adminChatRoom.findMany({
            where: {
              customerId: user.id,
              storeId: null,
            },
            orderBy: { lastMessageAt: 'desc' },
            take: 200,
            select: roomSelect,
          })
        : Promise.resolve([]),

      // 4. Active warranty claims / complaints
      prisma.complaint.findMany({
        where: {
          status: { in: ['OPEN', 'IN_PROGRESS'] },
          ...(storeId ? { order: { storeId } } : {}),
        },
        select: { id: true },
      }),

      // 5. Pending return / refund requests
      prisma.returnRequest.findMany({
        where: {
          status: { in: ['PENDING', 'IN_REVIEW'] },
          ...(storeId
            ? {
                OR: [{ storeId }, { order: { storeId } }],
              }
            : {}),
        },
        select: { id: true },
      }),

      // 6. Pending internal ads
      prisma.internalAd.findMany({
        where: {
          status: 'PENDING',
          ...(storeId ? { storeId } : {}),
        },
        select: { id: true },
      }),

      // 7. Active live streams
      prisma.liveStream.findMany({
        where: {
          status: 'LIVE',
          ...(storeId ? { storeId } : {}),
        },
        select: { id: true },
      }),

      // 8. Pending partner/store registrations (Superadmin only)
      !isStoreAdmin
        ? prisma.user.findMany({
            where: {
              OR: [
                {
                  role: 'STORE_ADMIN',
                  OR: [
                    { mitraStatus: 'PENDING' },
                    { isActive: false },
                    { storeId: null },
                  ],
                },
                {
                  role: 'MITRA',
                  OR: [{ mitraStatus: 'PENDING' }, { isActive: false }],
                },
              ],
            },
            select: { id: true },
          })
        : Promise.resolve([]),

      // 8b. Pending user accounts awaiting approval/activation (Superadmin only: STORE_ADMIN & MITRA nonaktif / pending)
      !isStoreAdmin
        ? prisma.user.findMany({
            where: {
              role: { in: ['STORE_ADMIN', 'MITRA'] },
              OR: [{ mitraStatus: 'PENDING' }, { isActive: false }],
            },
            select: { id: true },
          })
        : Promise.resolve([]),
    ])

    // 9. Finance / Pending withdrawals from store-withdrawals store
    const allWithdrawals = await getStoreWithdrawals(storeId || undefined)
    const pendingWithdrawalRecords = allWithdrawals.filter(
      (w) => w.status === 'PENDING'
    )
    const pendingFinance = pendingWithdrawalRecords.length

    const ordersNeedProcessing = paidOrderRecords.length
    const unreadChatIds = getUnreadRoomIds(chatRooms)
    const unreadChatHelpIds = getUnreadRoomIds(helpRooms)
    const unreadChat = unreadChatIds.length
    const unreadChatHelp = unreadChatHelpIds.length
    const complaints = complaintRecords.length
    const returns = returnRecords.length
    const ads = adRecords.length
    const liveStreams = liveStreamRecords.length
    const pendingMitras = pendingMitraRecords.length
    const pendingUsers = pendingUserRecords.length

    // Actionable orders count: murni hanya pesanan berstatus PAID (perlu diproses / packing / serah kurir)
    const totalOrdersActionable = ordersNeedProcessing

    const counts = {
      orders: totalOrdersActionable,
      ordersNeedProcessing,
      ordersPendingPayment,
      chat: unreadChat,
      chatHelp: unreadChatHelp,
      finance: pendingFinance,
      complaints,
      returns,
      ads,
      live: liveStreams,
      mitras: pendingMitras,
      users: pendingUsers,
      // Total lonceng terpadu mencakup seluruh notifikasi termasuk akun baru yang menunggu ACC
      total:
        totalOrdersActionable +
        unreadChat +
        unreadChatHelp +
        pendingFinance +
        complaints +
        returns +
        ads +
        liveStreams +
        pendingMitras +
        pendingUsers,
    }

    return NextResponse.json({
      success: true,
      counts,
      activeIds: {
        orders: paidOrderRecords.map((o) => o.id),
        complaints: complaintRecords.map((c) => c.id),
        returns: returnRecords.map((r) => r.id),
        ads: adRecords.map((a) => a.id),
        live: liveStreamRecords.map((l) => l.id),
        mitras: pendingMitraRecords.map((m) => m.id),
        users: pendingUserRecords.map((u) => u.id),
        finance: pendingWithdrawalRecords.map((w) => w.id),
        chat: unreadChatIds,
        chatHelp: unreadChatHelpIds,
      },
    })
  } catch (error) {
    console.error('[Admin Nav Notifications API] Error fetching counts:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to fetch notification counts',
        counts: {
          orders: 0,
          ordersNeedProcessing: 0,
          ordersPendingPayment: 0,
          chat: 0,
          chatHelp: 0,
          finance: 0,
          complaints: 0,
          returns: 0,
          ads: 0,
          live: 0,
          mitras: 0,
          users: 0,
          total: 0,
        },
        activeIds: {
          orders: [],
          complaints: [],
          returns: [],
          ads: [],
          live: [],
          mitras: [],
          users: [],
          finance: [],
          chat: [],
          chatHelp: [],
        },
      },
      { status: 500 }
    )
  }
}
