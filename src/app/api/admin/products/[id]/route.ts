import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import { checkSuperadminStepUp } from '@/lib/superadmin-stepup'
import { isAdminStaffRole } from '@/lib/dashboard-utils'

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth()

    // Only staff and admin roles can access
    if (!session?.user || !isAdminStaffRole(session.user.role)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id } = await context.params
    const isStoreStaff =
      session.user.role === 'STORE_ADMIN' || session.user.role === 'STORE_SALES'

    let userStoreId = session.user.storeId
    if (isStoreStaff && !userStoreId && session.user.id) {
      const dbUser = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { storeId: true },
      })
      userStoreId = dbUser?.storeId || null
    }

    if (isStoreStaff && !userStoreId) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 })
    }

    // IDOR Protection: Store Admin can only view products belonging to their store
    const product = await prisma.product.findFirst({
      where: isStoreStaff ? { id, storeId: userStoreId } : { id },
      include: {
        variants: {
          orderBy: { price: 'asc' },
        },
        store: {
          select: {
            id: true,
            name: true,
            city: true,
          },
        },
      },
    })

    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 })
    }

    const enrichedProduct = {
      ...product,
      store: product.store
        ? {
            ...product.store,
            isPkp: (product.store as any).isPkp ?? true,
            vatRate: (product.store as any).vatRate ?? 11.0,
            taxType: (product.store as any).taxType ?? 'INCLUSIVE',
          }
        : null,
    }

    return NextResponse.json({ product: enrichedProduct })
  } catch (error) {
    console.error('Error fetching product:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth()

    // Only staff and admin roles can update products
    if (!session?.user || !isAdminStaffRole(session.user.role)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const stepUp = await checkSuperadminStepUp(
      request,
      session.user.role,
      session.user.id
    )
    if (!stepUp.allowed) {
      return NextResponse.json(
        {
          error: stepUp.message,
          code: stepUp.code,
          maskedPhone: stepUp.maskedPhone,
        },
        { status: stepUp.status }
      )
    }

    const { id } = await context.params
    const body = await request.json()
    const isStoreStaff =
      session.user.role === 'STORE_ADMIN' || session.user.role === 'STORE_SALES'

    let userStoreId = session.user.storeId
    if (isStoreStaff && !userStoreId && session.user.id) {
      const dbUser = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { storeId: true },
      })
      userStoreId = dbUser?.storeId || null
    }

    if (isStoreStaff && !userStoreId) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 })
    }

    // IDOR Protection: Check if product exists and belongs to the store
    const existingProduct = await prisma.product.findFirst({
      where: isStoreStaff ? { id, storeId: userStoreId } : { id },
    })

    if (!existingProduct) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 })
    }

    // Validate numbers
    if (body.price !== undefined && body.price < 0) {
      return NextResponse.json(
        { error: 'Price must be a positive number' },
        { status: 400 }
      )
    }

    if (
      body.costPrice !== undefined &&
      body.costPrice !== null &&
      body.costPrice !== ''
    ) {
      if (Number(body.costPrice) < 0) {
        return NextResponse.json(
          { error: 'Harga modal (costPrice) tidak boleh negatif' },
          { status: 400 }
        )
      }
    }

    if (body.stock !== undefined && body.stock < 0) {
      return NextResponse.json(
        { error: 'Stock must be a positive number' },
        { status: 400 }
      )
    }

    // Update variants if provided (locked to this product)
    if (Array.isArray(body.variants)) {
      for (const v of body.variants) {
        if (v.id) {
          await prisma.productVariant.updateMany({
            where: { id: v.id, productId: id },
            data: {
              ...(v.price !== undefined && { price: parseFloat(v.price) }),
              ...(v.stock !== undefined && { stock: parseInt(v.stock) }),
              ...(v.costPrice !== undefined && {
                costPrice:
                  v.costPrice !== null && v.costPrice !== ''
                    ? parseFloat(v.costPrice)
                    : null,
              }),
              ...(v.originalPrice !== undefined && {
                originalPrice:
                  v.originalPrice !== null && v.originalPrice !== ''
                    ? parseFloat(String(v.originalPrice).replace(/\./g, ''))
                    : null,
              }),
            },
          })
        }
      }
    }

    // Update product
    const updatedProduct = await prisma.product.update({
      where: { id },
      data: {
        ...(body.name && { name: body.name }),
        ...(body.description !== undefined && {
          description: body.description,
        }),
        ...(body.category && { category: body.category }),
        ...(body.brand !== undefined && { brand: body.brand }),
        ...(body.model !== undefined && { model: body.model }),
        ...(body.price !== undefined && { price: parseFloat(body.price) }),
        ...(body.costPrice !== undefined && {
          costPrice:
            body.costPrice !== null && body.costPrice !== ''
              ? parseFloat(body.costPrice)
              : 0,
        }),
        ...(body.stock !== undefined && { stock: parseInt(body.stock) }),
        ...(body.images && { images: body.images }),
        ...(body.isActive !== undefined && { isActive: body.isActive }),
        ...(body.isTaxable !== undefined && {
          isTaxable: Boolean(body.isTaxable),
        }),
      },
      include: {
        variants: {
          orderBy: { price: 'asc' },
        },
      },
    })

    return NextResponse.json({ product: updatedProduct })
  } catch (error) {
    console.error('Error updating product:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth()

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Only SUPER_ADMIN, ADMIN, or STORE_ADMIN can delete products
    if (
      session.user.role !== 'SUPER_ADMIN' &&
      session.user.role !== 'ADMIN' &&
      session.user.role !== 'STORE_ADMIN'
    ) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const stepUp = await checkSuperadminStepUp(
      request,
      session.user.role,
      session.user.id
    )
    if (!stepUp.allowed) {
      return NextResponse.json(
        {
          error: stepUp.message,
          code: stepUp.code,
          maskedPhone: stepUp.maskedPhone,
        },
        { status: stepUp.status }
      )
    }

    const { id } = await context.params
    const isStoreStaff = session.user.role === 'STORE_ADMIN'

    let userStoreId = session.user.storeId
    if (isStoreStaff && !userStoreId && session.user.id) {
      const dbUser = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { storeId: true },
      })
      userStoreId = dbUser?.storeId || null
    }

    // IDOR Protection: Check if product exists and belongs to the store
    const existingProduct = await prisma.product.findFirst({
      where: isStoreStaff ? { id, storeId: userStoreId || '' } : { id },
    })

    if (!existingProduct) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 })
    }

    // Delete product and variants
    await prisma.$transaction(async (tx) => {
      await tx.productVariant.deleteMany({
        where: { productId: id },
      })
      await tx.product.delete({
        where: { id },
      })
    })

    return NextResponse.json({ message: 'Product deleted successfully' })
  } catch (error) {
    console.error('Error deleting product:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
