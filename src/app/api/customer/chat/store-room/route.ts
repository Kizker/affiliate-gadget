import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'

// POST - Create or get direct chat room with a store
export async function POST(req: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const {
      orderId,
      orderNumber,
      orderItemId,
      variantId,
      returnId,
      returnReason,
      returnStatus,
      returnType,
      storeId: reqStoreId,
      productId,
      productName,
      productPrice,
      variantName,
      productImage,
      isCs: reqIsCs,
      type: reqType,
    } = body
    let storeId = reqStoreId
    const isCs =
      reqIsCs === true ||
      reqType === 'cs' ||
      reqStoreId === 'superadmin' ||
      reqStoreId === 'cs'

    // If orderId or orderNumber is provided, look up the order and its store
    let resolvedOrder: any = null
    if (
      (orderId && typeof orderId === 'string') ||
      (orderNumber && typeof orderNumber === 'string')
    ) {
      resolvedOrder = await prisma.order.findFirst({
        where: {
          userId: session.user.id,
          OR: [
            ...(orderId ? [{ id: orderId }] : []),
            ...(orderNumber ? [{ orderNumber: orderNumber }] : []),
          ],
        },
        include: {
          store: {
            select: {
              id: true,
              name: true,
              companyName: true,
              email: true,
              phone: true,
              city: true,
              logo: true,
              isActive: true,
              groupId: true,
              group: {
                select: {
                  afterSalesUserId: true,
                  afterSalesUser: {
                    select: {
                      id: true,
                      name: true,
                      email: true,
                      image: true,
                      role: true,
                    },
                  },
                },
              },
            },
          },
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  price: true,
                  brand: true,
                  images: true,
                },
              },
            },
          },
          returnRequests: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      })

      if (resolvedOrder?.storeId && !storeId) {
        storeId = resolvedOrder.storeId
      }
    }

    // Direct CS Chat to Superadmin (Platform Level Support — SATU-SATUNYA SUPER_ADMIN, tidak boleh pernah teralih ke Mitra/Toko/AfterSales)
    if (isCs) {
      const superAdmin = await prisma.user.findFirst({
        where: {
          role: 'SUPER_ADMIN',
          isActive: true,
        },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          email: true,
          image: true,
          role: true,
        },
      })

      // Security & Routing Integrity:
      // Cari HANYA room CS Superadmin murni (storeId: null AND claimedBy adalah SUPER_ADMIN atau null).
      // WAJIB kecualikan room Mitra Servis / Store Admin / After Sales / Teknisi agar chat CS
      // dari Customer, Admin Toko, After Sales, maupun Mitra TIDAK PERNAH nyasar ke Mitra Servis!
      let room = await prisma.adminChatRoom.findFirst({
        where: {
          customerId: session.user.id,
          storeId: null,
          OR: [
            { claimedById: null },
            ...(superAdmin ? [{ claimedById: superAdmin.id }] : []),
            { claimedBy: { role: 'SUPER_ADMIN' } },
          ],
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

      const isNew = !room

      if (!room) {
        room = await prisma.adminChatRoom.create({
          data: {
            customerId: session.user.id,
            storeId: null,
            orderId: orderId || null,
            claimedById: superAdmin?.id || null,
            claimedAt: superAdmin ? new Date() : null,
            lastMessageAt: new Date(),
          } as any,
        })
      } else {
        const updatePayload: Record<string, any> = {}
        if (!room.claimedById && superAdmin?.id) {
          updatePayload.claimedById = superAdmin.id
          updatePayload.claimedAt = new Date()
        }
        if (orderId && room.orderId !== orderId) {
          updatePayload.orderId = orderId
          updatePayload.lastMessageAt = new Date()
        }
        if (Object.keys(updatePayload).length > 0) {
          try {
            room = await prisma.adminChatRoom.update({
              where: { id: room.id },
              data: updatePayload,
            })
          } catch (updateErr) {
            console.warn('Non-fatal error updating CS room context:', updateErr)
          }
        }
      }

      const messages = await prisma.adminChatMessage.findMany({
        where: { roomId: room.id },
        select: {
          id: true,
          content: true,
          messageType: true,
          mediaUrl: true,
          mediaType: true,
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
        orderBy: { createdAt: 'asc' },
      })

      const csStore = {
        id: 'superadmin',
        name: 'Customer Service (Superadmin)',
        companyName: 'Pusat Bantuan CS Platform',
        phone: '0812-3456-7890',
        city: 'Kantor Pusat',
        logo: null,
        isActive: true,
        isCs: true,
        schedules: [
          {
            day: 'Senin - Minggu',
            openTime: '08:00',
            closeTime: '22:00',
            isClosed: false,
          },
        ],
      }

      return NextResponse.json({
        roomId: room.id,
        store: csStore,
        claimedBy: superAdmin
          ? {
              id: superAdmin.id,
              name: superAdmin.name,
              email: superAdmin.email,
              image: superAdmin.image,
              role: 'SUPER_ADMIN',
            }
          : null,
        orderId: room.orderId || (resolvedOrder ? resolvedOrder.id : null),
        order: resolvedOrder
          ? {
              id: resolvedOrder.id,
              orderNumber: resolvedOrder.orderNumber,
              status: resolvedOrder.status,
              total: resolvedOrder.total,
              items: resolvedOrder.items,
              returnRequests: resolvedOrder.returnRequests || [],
            }
          : null,
        isNew,
        messages,
      })
    }

    if (!storeId || typeof storeId !== 'string') {
      return NextResponse.json(
        { error: 'Store ID or valid Order ID required' },
        { status: 400 }
      )
    }

    // Verify store exists (support ID or Slug) & load product in parallel
    const [fetchedStore, dbProduct] = await Promise.all([
      resolvedOrder?.storeId === storeId && resolvedOrder?.store
        ? Promise.resolve(resolvedOrder.store)
        : prisma.store.findFirst({
            where: {
              OR: [{ id: storeId }, { slug: storeId }],
            },
            select: {
              id: true,
              name: true,
              companyName: true,
              email: true,
              phone: true,
              city: true,
              logo: true,
              isActive: true,
              groupId: true,
              group: {
                select: {
                  afterSalesUserId: true,
                  afterSalesUser: {
                    select: {
                      id: true,
                      name: true,
                      email: true,
                      image: true,
                      role: true,
                    },
                  },
                },
              },
              schedules: {
                select: {
                  day: true,
                  openTime: true,
                  closeTime: true,
                  isClosed: true,
                },
              },
            },
          }),
      productId &&
      typeof productId === 'string' &&
      !resolvedOrder?.items?.some((it: any) => it.product?.id === productId)
        ? prisma.product.findUnique({
            where: { id: productId },
            select: {
              id: true,
              name: true,
              price: true,
              brand: true,
              images: true,
            },
          })
        : Promise.resolve(null),
    ])
    const store = fetchedStore

    if (!store) {
      return NextResponse.json({ error: 'Store not found' }, { status: 404 })
    }
    storeId = store.id

    const resolvedProductName = productName || dbProduct?.name || ''
    const resolvedProductPrice = Number(productPrice) || dbProduct?.price || 0
    const resolvedProductImage =
      (typeof productImage === 'string' && productImage.trim() !== ''
        ? productImage
        : null) ||
      (Array.isArray(dbProduct?.images) && dbProduct.images.length > 0
        ? dbProduct.images[0]
        : null)
    const resolvedBrand = dbProduct?.brand || null

    // Prepare order / return reference payload if order context is active
    const effectiveOrderNumber =
      resolvedOrder?.orderNumber || orderNumber || null
    const latestReturn = resolvedOrder?.returnRequests?.[0] || null
    const effectiveReturnReason =
      latestReturn?.reasonLabel || latestReturn?.reason || returnReason || null
    const effectiveReturnStatus =
      latestReturn?.status || returnStatus || 'PENDING'
    const effectiveReturnType = latestReturn?.type || returnType || 'REFUND'
    const effectiveReturnId = latestReturn?.id || returnId || null

    // Pemisahan tegas alur:
    // Chat masuk ke After Sales jika pesanan COMPLETED/RETURNED atau ada klaim retur/komplain.
    // Tapi BUBBLE 'return_reference' HANYA BOLEH TERBUAT JIKA CUSTOMER BENAR-BENAR MENGAJUKAN RETUR (ada returnId/latestReturn nyata)!
    // Jika customer hanya chat biasa setelah pesanan selesai, JANGAN kirim bubble kartu retur!
    // Security: NEVER trust client-supplied returnId to forge a return_reference when no DB ReturnRequest exists!
    const isOrderCompletedOrReturned =
      resolvedOrder?.status === 'COMPLETED' ||
      resolvedOrder?.status === 'RETURNED'
    const hasActiveReturnClaim = Boolean(latestReturn?.id)

    const isAfterSalesRoute = resolvedOrder
      ? Boolean(isOrderCompletedOrReturned || hasActiveReturnClaim)
      : Boolean(reqType === 'after_sales')
    const isReturnInquiry = hasActiveReturnClaim
    const isOrderInquiry = Boolean(resolvedOrder?.id)

    // Cari item yang sesuai dengan orderItemId, variantId, variantName, atau productName
    const targetItem =
      resolvedOrder?.items?.find(
        (it: any) =>
          (orderItemId && it.id === orderItemId) ||
          (variantId && it.variantId === variantId) ||
          (variantName &&
            (it.variantName === variantName ||
              it.variantName
                ?.toLowerCase()
                .includes(variantName.toLowerCase()))) ||
          (productName &&
            (it.variantName
              ?.toLowerCase()
              .includes(productName.toLowerCase()) ||
              productName
                .toLowerCase()
                .includes((it.variantName || '').toLowerCase()) ||
              it.product?.name === productName))
      ) || resolvedOrder?.items?.[0]

    const targetProduct = targetItem?.product

    // Prioritas nama varian spesifik sesuai arahan user ("agar konteks sesuai dengan variannya. Bukan produk atau etalasenya")
    const effectiveVariantName = variantName || targetItem?.variantName || null
    const refProductName =
      effectiveVariantName ||
      resolvedProductName ||
      targetProduct?.name ||
      'Unit Smartphone Original'
    const refProductPrice =
      targetItem?.price || resolvedProductPrice || resolvedOrder?.total || 0
    const refProductImage =
      resolvedProductImage ||
      (Array.isArray(targetProduct?.images) && targetProduct.images[0]) ||
      null
    const refBrand = targetProduct?.brand || resolvedBrand || null
    const refMessageType = isReturnInquiry
      ? 'return_reference'
      : 'order_reference'

    const orderReferencePayload = isOrderInquiry
      ? {
          type: refMessageType,
          orderId: resolvedOrder?.id || orderId,
          orderNumber: effectiveOrderNumber,
          productId: targetProduct?.id || productId || dbProduct?.id || null,
          productName: refProductName,
          productPrice: refProductPrice,
          productImage: refProductImage,
          brand: refBrand,
          variantName: effectiveVariantName,
          orderTotal: resolvedOrder?.total || null,
          ...(isReturnInquiry
            ? {
                returnId: effectiveReturnId,
                returnReason: effectiveReturnReason,
                returnStatus: effectiveReturnStatus,
                returnType: effectiveReturnType,
              }
            : {
                orderStatus: resolvedOrder?.status || null,
              }),
        }
      : null

    // Find active store admin for regular store chat (single combined query)
    const storeStaffList = await prisma.user.findMany({
      where: {
        OR: [
          { storeId: store.id, role: { in: ['STORE_ADMIN', 'STORE_SALES'] } },
          ...(store.email
            ? [{ email: store.email, role: 'STORE_ADMIN' as const }]
            : []),
        ],
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        role: true,
      },
      take: 5,
    })
    const storeAdmin =
      storeStaffList.find((u) => u.role === 'STORE_ADMIN') ||
      storeStaffList.find((u) => u.role === 'STORE_SALES') ||
      null

    // Untuk percakapan retur / klaim garansi / pesanan selesai: Alihkan ke Admin After Sales jika ada group
    let assignedAdmin = storeAdmin

    if (isAfterSalesRoute) {
      const groupAfterSales =
        store.group?.afterSalesUser ||
        (store.groupId
          ? (
              await prisma.store.findUnique({
                where: { id: store.id },
                select: {
                  group: {
                    select: {
                      afterSalesUser: {
                        select: {
                          id: true,
                          name: true,
                          email: true,
                          image: true,
                          role: true,
                        },
                      },
                    },
                  },
                },
              })
            )?.group?.afterSalesUser
          : null)

      // Jika toko tidak didaftarkan ke salah satu group, otomatis Admin Toko sendiri yang menjadi After Sales-nya
      const fallbackAfterSales = !storeAdmin
        ? await prisma.user.findFirst({
            where: { role: 'AFTER_SALES', isActive: true },
            select: {
              id: true,
              name: true,
              email: true,
              image: true,
              role: true,
            },
          })
        : null

      assignedAdmin = groupAfterSales || storeAdmin || fallbackAfterSales
    }

    // Pemisahan tegas Jalur Room:
    // 1. After Sales: 1 room terpisah per pesanan selesai (5 pesanan selesai = 5 room After Sales)
    // 2. Admin Toko: 1 room chat tunggal per customer + store (semua konsultasi/produk/order berlangsung masuk ke sini)
    let room: any = null

    if (isAfterSalesRoute && assignedAdmin?.role === 'AFTER_SALES') {
      const targetOrderId = resolvedOrder?.id || orderId || null
      if (targetOrderId) {
        room = await prisma.adminChatRoom.findFirst({
          where: {
            customerId: session.user.id,
            orderId: targetOrderId,
            claimedBy: { role: 'AFTER_SALES' },
          },
          include: {
            claimedBy: {
              select: {
                id: true,
                name: true,
                email: true,
                image: true,
                role: true,
              },
            },
            order: {
              select: {
                id: true,
                orderNumber: true,
                status: true,
                total: true,
                returnRequests: {
                  orderBy: { createdAt: 'desc' },
                  take: 1,
                },
              },
            },
          },
          orderBy: { lastMessageAt: 'desc' },
        })
      }
    } else {
      // Jalur Admin Toko: Cari 1 room chat tunggal toko (bukan room after sales)
      const hasExternalAfterSales = Boolean(
        store.groupId && store.group?.afterSalesUserId
      )
      room = await prisma.adminChatRoom.findFirst({
        where: {
          customerId: session.user.id,
          storeId: store.id,
          NOT: {
            claimedBy: { role: 'AFTER_SALES' },
          },
          ...(hasExternalAfterSales
            ? {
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
              }
            : {}),
        },
        include: {
          claimedBy: {
            select: {
              id: true,
              name: true,
              email: true,
              image: true,
              role: true,
            },
          },
          order: {
            select: {
              id: true,
              orderNumber: true,
              status: true,
              total: true,
              returnRequests: {
                orderBy: { createdAt: 'desc' },
                take: 1,
              },
            },
          },
        },
        orderBy: { lastMessageAt: 'desc' },
      })
    }

    const effectiveIsReturnInquiry = isReturnInquiry
    const isNew = !room
    let effectiveClaimedBy = assignedAdmin

    if (!room) {
      // Security: ONLY attach verified order owned by this customer (resolvedOrder?.id), never raw unverified orderId!
      const targetOrderId = resolvedOrder?.id || null

      room = await prisma.adminChatRoom.create({
        data: {
          customerId: session.user.id,
          storeId: store.id,
          orderId: targetOrderId,
          claimedById: assignedAdmin?.id || null,
          claimedAt: assignedAdmin ? new Date() : null,
          lastMessageAt: new Date(),
        } as any,
      })
    } else {
      // Room sudah ada
      const updates: any = {}
      if (
        !isReturnInquiry &&
        resolvedOrder?.id &&
        room.orderId !== resolvedOrder.id
      ) {
        updates.orderId = resolvedOrder.id
        updates.lastMessageAt = new Date()
      }

      if (
        !isReturnInquiry &&
        storeAdmin &&
        room.claimedById !== storeAdmin.id
      ) {
        updates.claimedById = storeAdmin.id
        updates.claimedAt = new Date()
        effectiveClaimedBy = storeAdmin
      } else if (!room.claimedById && assignedAdmin) {
        updates.claimedById = assignedAdmin.id
        updates.claimedAt = new Date()
        effectiveClaimedBy = assignedAdmin
      } else if (room.claimedBy) {
        effectiveClaimedBy = room.claimedBy
      }

      if (Object.keys(updates).length > 0) {
        try {
          room = await prisma.adminChatRoom.update({
            where: { id: room.id },
            data: updates,
          })
        } catch (updateErr) {
          console.warn(
            'Non-fatal error updating store room context:',
            updateErr
          )
        }
      }
    }

    // Pastikan bubble kartu retur (return_reference) terbuat di room jika belum ada
    if (isReturnInquiry && orderReferencePayload && room) {
      const hasReturnMsg = await prisma.adminChatMessage.findFirst({
        where: {
          roomId: room.id,
          messageType: 'return_reference',
          OR: [
            ...(effectiveOrderNumber
              ? [{ content: { contains: effectiveOrderNumber } }]
              : []),
            ...(effectiveReturnId
              ? [{ content: { contains: effectiveReturnId } }]
              : []),
            ...(orderId ? [{ content: { contains: orderId } }] : []),
          ],
        },
      })

      if (!hasReturnMsg) {
        await prisma.adminChatMessage.create({
          data: {
            roomId: room.id,
            senderId: session.user.id,
            content: JSON.stringify(orderReferencePayload),
            messageType: 'return_reference',
            isRead: false,
          },
        })

        await prisma.adminChatRoom.update({
          where: { id: room.id },
          data: {
            lastMessageAt: new Date(),
            orderId: resolvedOrder?.id || orderId || undefined,
            claimedById: assignedAdmin?.id || undefined,
            claimedAt: assignedAdmin ? new Date() : undefined,
          },
        })
      }
    }

    // Fetch all messages for this room to return directly (skip redundant query when brand-new non-return room)
    const messages =
      isNew && !isReturnInquiry
        ? []
        : await prisma.adminChatMessage.findMany({
            where: { roomId: room.id },
            select: {
              id: true,
              content: true,
              messageType: true,
              mediaUrl: true,
              mediaType: true,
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
            orderBy: { createdAt: 'asc' },
          })

    const isGroupAfterSalesActive = Boolean(
      isAfterSalesRoute && assignedAdmin?.role === 'AFTER_SALES'
    )

    return NextResponse.json({
      roomId: room.id,
      store: {
        id: store.id,
        name: isGroupAfterSalesActive
          ? `Layanan Purna Jual (${store.name})`
          : store.name,
        companyName: isGroupAfterSalesActive
          ? 'Admin After Sales & Garansi Terpusat'
          : store.companyName,
        phone: store.phone,
        city: store.city,
        logo: store.logo,
        isAfterSales: isGroupAfterSalesActive,
      },
      claimedBy: effectiveClaimedBy
        ? {
            id: effectiveClaimedBy.id,
            name: effectiveClaimedBy.name,
            email: effectiveClaimedBy.email,
            image: effectiveClaimedBy.image,
            role: effectiveClaimedBy.role,
          }
        : null,
      orderId: room.orderId || (resolvedOrder ? resolvedOrder.id : null),
      order: resolvedOrder
        ? {
            id: resolvedOrder.id,
            orderNumber: resolvedOrder.orderNumber,
            status: resolvedOrder.status,
            total: resolvedOrder.total,
            items: resolvedOrder.items,
            returnRequests: resolvedOrder.returnRequests || [],
          }
        : null,
      isNew,
      messages,
    })
  } catch (error) {
    console.error('Error opening store chat room:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
