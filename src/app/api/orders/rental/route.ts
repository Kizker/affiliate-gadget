import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'

// POST - Create rental order
export async function POST(req: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const { rentalItemId, duration, durationType, notes } = body

    // Validation
    if (!rentalItemId || !duration) {
      return NextResponse.json(
        { error: 'Rental item ID and duration are required' },
        { status: 400 }
      )
    }

    const actualDays = Number(duration)
    if (!Number.isInteger(actualDays) || actualDays < 1 || actualDays > 365) {
      return NextResponse.json(
        { error: 'Duration must be an integer between 1 and 365 days' },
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

    // Get rental item
    const rentalItem = await prisma.rentalItem.findUnique({
      where: { id: rentalItemId, isActive: true },
    })

    if (!rentalItem) {
      return NextResponse.json(
        { error: 'Rental item not found' },
        { status: 404 }
      )
    }

    // Check stock
    if (rentalItem.stock < 1) {
      return NextResponse.json(
        { error: 'Rental item out of stock' },
        { status: 400 }
      )
    }

    // Security: Compute tier discount strictly from verified actualDays (never trust client durationType!)
    let discount = 0
    const basePrice = rentalItem.pricePerDay * actualDays
    if (actualDays >= 30) {
      discount = Math.round(basePrice * 0.2) // 20% discount for >= 30 days
    } else if (actualDays >= 7) {
      discount = Math.round(basePrice * 0.1) // 10% discount for >= 7 days
    }

    const subtotal = basePrice - discount
    const deposit = rentalItem.pricePerDay * 10
    const totalPrice = subtotal + deposit

    // Generate high-entropy order number (RNT-YYYYMMDD-XXXXXXXX)
    const now = new Date()
    const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '')
    const cryptoMod = await import('crypto')
    const randomHex = cryptoMod.randomBytes(4).toString('hex').toUpperCase()
    const orderNumber = `RNT-${dateStr}-${randomHex}`

    // Create order with atomic stock guard
    const order = await prisma.$transaction(async (tx) => {
      const stockUpdate = await tx.rentalItem.updateMany({
        where: { id: rentalItemId, isActive: true, stock: { gte: 1 } },
        data: { stock: { decrement: 1 } },
      })
      if (stockUpdate.count === 0) {
        throw new Error('OUT_OF_STOCK')
      }

      // Create order
      const newOrder = await tx.order.create({
        data: {
          orderNumber,
          userId: user.id,
          subtotal: subtotal,
          tax: 0,
          total: totalPrice,
          status: 'PENDING_PAYMENT',
          notes: notes || null,
          items: {
            create: {
              type: 'RENTAL',
              rentalItemId: rentalItem.id,
              quantity: 1,
              rentalDays: actualDays,
              price: rentalItem.pricePerDay,
              subtotal: subtotal,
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
              rentalItem: true,
            },
          },
        },
      })

      // Create admin chat room for this order
      await tx.adminChatRoom.create({
        data: {
          customerId: user.id,
          orderId: newOrder.id,
        },
      })

      return newOrder
    })

    return NextResponse.json({
      message: 'Rental order created successfully',
      orderId: order.id,
      orderNumber: order.orderNumber,
    })
  } catch (error) {
    console.error('Error creating rental order:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
