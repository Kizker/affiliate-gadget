import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'

// POST - Create sparepart order
export async function POST(req: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const { productId, quantity, notes } = body

    // Validation
    if (!productId || !quantity) {
      return NextResponse.json(
        { error: 'Product ID and quantity are required' },
        { status: 400 }
      )
    }

    const parsedQty = Number(quantity)
    if (!Number.isInteger(parsedQty) || parsedQty < 1 || parsedQty > 100) {
      return NextResponse.json(
        { error: 'Quantity must be an integer between 1 and 100' },
        { status: 400 }
      )
    }

    // Get user
    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
    })

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    // Get product
    const product = await prisma.product.findUnique({
      where: { id: productId, isActive: true },
    })

    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 })
    }

    // Check stock
    if (product.stock < parsedQty) {
      return NextResponse.json(
        { error: `Insufficient stock. Available: ${product.stock}` },
        { status: 400 }
      )
    }

    // Calculate total
    const totalPrice = product.price * parsedQty

    // Generate high-entropy order number (SP-YYYYMMDD-XXXXXXXX)
    const now = new Date()
    const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '')
    const cryptoMod = await import('crypto')
    const randomHex = cryptoMod.randomBytes(4).toString('hex').toUpperCase()
    const orderNumber = `SP-${dateStr}-${randomHex}`

    // Create order with atomic stock guard
    const order = await prisma.$transaction(async (tx) => {
      const stockUpdate = await tx.product.updateMany({
        where: { id: productId, isActive: true, stock: { gte: parsedQty } },
        data: { stock: { decrement: parsedQty } },
      })
      if (stockUpdate.count === 0) {
        throw new Error('INSUFFICIENT_STOCK')
      }

      // Create order
      const newOrder = await tx.order.create({
        data: {
          orderNumber,
          userId: user.id,
          storeId: product.storeId || null,
          subtotal: totalPrice,
          tax: 0,
          total: totalPrice,
          status: 'PENDING_PAYMENT',
          notes: notes || null,
          items: {
            create: {
              type: 'PRODUCT',
              productId: product.id,
              quantity: parsedQty,
              price: product.price,
              subtotal: product.price * parsedQty,
            },
          },
          payment: {
            create: {
              method: 'MIDTRANS',
              amount: totalPrice,
              status: 'PENDING',
            },
          },
        },
        include: {
          items: {
            include: {
              product: true,
            },
          },
        },
      })

      // Create admin chat room for this order
      await tx.adminChatRoom.create({
        data: {
          customerId: user.id,
          storeId: product.storeId || null,
          orderId: newOrder.id,
        },
      })

      return newOrder
    })

    return NextResponse.json({
      message: 'Order created successfully',
      orderId: order.id,
      orderNumber: order.orderNumber,
    })
  } catch (error) {
    console.error('Error creating sparepart order:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
