import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import { UserRole } from '@prisma/client'
import { isAdminStaffRole } from '@/lib/dashboard-utils'
import { getStoreWithdrawals } from '@/lib/store-withdrawal-store'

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

    // Role MITRA: Khusus memantau chat konsultasi pelanggan (terpisah dari Bantuan Superadmin)
    if (user.role === 'MITRA') {
      const myMitraProfile = await prisma.mitra
        .findUnique({
          where: { userId: user.id },
          select: { id: true, businessName: true },
        })
        .catch(() => null)

      const [unreadChat, unreadChatHelp] = await Promise.all([
        prisma.adminChatRoom.count({
          where: {
            messages: { some: unreadFromOthers },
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
                      messages: {
                        some: {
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
                      },
                    },
                  ]
                : []),
            ],
          },
        }),
        prisma.adminChatRoom.count({
          where: {
            customerId: user.id,
            storeId: null,
            OR: [{ claimedById: null }, { claimedById: { not: user.id } }],
            messages: { some: unreadFromOthers },
          },
        }),
      ])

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
        total: 0,
      }

      return NextResponse.json({
        success: true,
        counts,
      })
    }

    // Role AFTER_SALES: Khusus memantau percakapan purna jual cabang binaan & komplain/retur
    if (user.role === 'AFTER_SALES') {
      const group = await prisma.storeGroup.findFirst({
        where: { afterSalesUserId: user.id },
        include: { stores: { select: { id: true } } },
      })
      const storeIds = group?.stores.map((s) => s.id) || []

      const [unreadChat, unreadChatHelp, complaints, returns] =
        await Promise.all([
          // 1. Unread chat rooms purna jual (selaras 1:1 dengan /dashboard/after-sales/chat)
          storeIds.length > 0
            ? prisma.adminChatRoom.count({
                where: {
                  messages: { some: unreadFromOthers },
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
              })
            : Promise.resolve(0),
          // 2. Unread Bantuan Superadmin milik After Sales
          prisma.adminChatRoom.count({
            where: {
              customerId: user.id,
              storeId: null,
              messages: { some: unreadFromOthers },
            },
          }),
          // 3. Klaim garansi / komplain aktif cabang binaan
          prisma.complaint.count({
            where: {
              status: { in: ['OPEN', 'IN_PROGRESS'] },
              order: { storeId: { in: storeIds } },
            },
          }),
          // 4. Permohonan retur / refund pending cabang binaan
          prisma.returnRequest.count({
            where: {
              status: { in: ['PENDING', 'IN_REVIEW'] },
              OR: [
                { storeId: { in: storeIds } },
                { order: { storeId: { in: storeIds } } },
              ],
            },
          }),
        ])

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
        // Total lonceng khusus notifikasi operasional (tidak dicampur dengan chat)
        total: complaints + returns,
      }

      return NextResponse.json({
        success: true,
        counts,
      })
    }

    const isStoreAdmin =
      user.role === 'STORE_ADMIN' || user.role === 'STORE_SALES'
    let storeId = isStoreAdmin ? user.storeId : undefined
    if (isStoreAdmin && !storeId) {
      const storeByEmail = await prisma.store.findFirst({
        where: {
          OR: [
            { email: user.email || undefined },
            { users: { some: { id: user.id } } },
          ],
        },
        select: { id: true },
      })
      storeId = storeByEmail?.id || undefined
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

    // Run all count queries concurrently for maximum performance
    const [
      ordersNeedProcessing,
      ordersPendingPayment,
      unreadChat,
      unreadChatHelp,
      complaints,
      returns,
      ads,
      liveStreams,
      pendingMitras,
    ] = await Promise.all([
      // 1. Orders needing processing (status: PAID)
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
          status: 'PAID',
        },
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
          ? prisma.adminChatRoom.count({
              where: {
                messages: { some: unreadFromOthers },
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
            })
          : Promise.resolve(0)
        : // Superadmin / Admin: hitung percakapan CS & Bantuan ke Superadmin yang belum dibaca
          prisma.adminChatRoom.count({
            where: {
              messages: { some: unreadFromOthers },
              OR: [{ storeId: null }, { claimedById: user.id }],
            },
          }),

      // 3b. Unread Bantuan Superadmin rooms untuk Admin Toko
      isStoreAdmin
        ? prisma.adminChatRoom.count({
            where: {
              customerId: user.id,
              storeId: null,
              messages: { some: unreadFromOthers },
            },
          })
        : Promise.resolve(0),

      // 4. Active warranty claims / complaints
      prisma.complaint.count({
        where: {
          status: { in: ['OPEN', 'IN_PROGRESS'] },
          ...(storeId ? { order: { storeId } } : {}),
        },
      }),

      // 5. Pending return / refund requests
      prisma.returnRequest.count({
        where: {
          status: { in: ['PENDING', 'IN_REVIEW'] },
          ...(storeId
            ? {
                OR: [{ storeId }, { order: { storeId } }],
              }
            : {}),
        },
      }),

      // 6. Pending internal ads
      prisma.internalAd.count({
        where: {
          status: 'PENDING',
          ...(storeId ? { storeId } : {}),
        },
      }),

      // 7. Active live streams
      prisma.liveStream.count({
        where: {
          status: 'LIVE',
          ...(storeId ? { storeId } : {}),
        },
      }),

      // 8. Pending partner/store registrations (Superadmin only)
      !isStoreAdmin
        ? prisma.user.count({
            where: { role: 'MITRA', mitraStatus: 'PENDING' },
          })
        : Promise.resolve(0),
    ])

    // 9. Finance / Pending withdrawals from store-withdrawals store
    const allWithdrawals = await getStoreWithdrawals(storeId || undefined)
    const pendingFinance = allWithdrawals.filter(
      (w) => w.status === 'PENDING'
    ).length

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
      // Total lonceng khusus notifikasi operasional/sistem (tidak disamakan/dicampur dengan notifikasi pesan chat)
      total:
        totalOrdersActionable +
        pendingFinance +
        complaints +
        returns +
        ads +
        liveStreams +
        pendingMitras,
    }

    return NextResponse.json({
      success: true,
      counts,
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
          total: 0,
        },
      },
      { status: 500 }
    )
  }
}
