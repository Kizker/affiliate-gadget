import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import {
  handoverStoresToAfterSales,
  releaseStoresFromAfterSales,
} from '@/lib/after-sales-handover'

export const dynamic = 'force-dynamic'

// PUT - Update existing store group
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    if (session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { id } = await params
    const body = await request.json()
    const { name, description, afterSalesUserId, storeIds } = body

    if (!name || typeof name !== 'string' || !name.trim()) {
      return NextResponse.json(
        { error: 'Nama grup wajib diisi' },
        { status: 400 }
      )
    }

    // Disconnect previously connected stores and connect new stores in transaction
    const targetStoreIds = Array.isArray(storeIds) ? storeIds : []
    const effectiveAfterSalesId = afterSalesUserId || null

    const updatedGroup = await prisma.$transaction(async (tx) => {
      const previousStores = await tx.store.findMany({
        where: { groupId: id },
        select: { id: true },
      })
      const previousStoreIds = previousStores.map((s) => s.id)

      // First disconnect all current stores belonging to this group
      await tx.store.updateMany({
        where: { groupId: id },
        data: { groupId: null },
      })

      // Update group details
      const group = await tx.storeGroup.update({
        where: { id },
        data: {
          name: name.trim(),
          description: description?.trim() || null,
          afterSalesUserId: effectiveAfterSalesId,
        },
      })

      // Connect new store IDs
      if (targetStoreIds.length > 0) {
        await tx.store.updateMany({
          where: { id: { in: targetStoreIds } },
          data: { groupId: id },
        })
      }

      if (effectiveAfterSalesId) {
        if (targetStoreIds.length > 0) {
          await handoverStoresToAfterSales(
            tx,
            targetStoreIds,
            effectiveAfterSalesId
          )
        }
        const removedStoreIds = previousStoreIds.filter(
          (sid) => !targetStoreIds.includes(sid)
        )
        if (removedStoreIds.length > 0) {
          await releaseStoresFromAfterSales(tx, removedStoreIds)
        }
      } else {
        const allAffectedIds = Array.from(
          new Set([...previousStoreIds, ...targetStoreIds])
        )
        if (allAffectedIds.length > 0) {
          await releaseStoresFromAfterSales(tx, allAffectedIds)
        }
      }

      return group
    })

    // Return updated group with relations
    const result = await prisma.storeGroup.findUnique({
      where: { id: updatedGroup.id },
      include: {
        afterSalesUser: {
          select: { id: true, name: true, email: true },
        },
        stores: {
          select: { id: true, name: true, city: true },
        },
      },
    })

    return NextResponse.json({
      success: true,
      message: 'Grup cabang berhasil diperbarui',
      data: result,
    })
  } catch (error: any) {
    console.error('Error updating store group:', error)
    return NextResponse.json(
      { error: error.message || 'Gagal memperbarui grup cabang' },
      { status: 500 }
    )
  }
}

// DELETE - Remove store group
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    if (session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { id } = await params

    await prisma.$transaction(async (tx) => {
      const previousStores = await tx.store.findMany({
        where: { groupId: id },
        select: { id: true },
      })
      const previousStoreIds = previousStores.map((s) => s.id)

      // Unlink all stores
      await tx.store.updateMany({
        where: { groupId: id },
        data: { groupId: null },
      })

      if (previousStoreIds.length > 0) {
        await releaseStoresFromAfterSales(tx, previousStoreIds)
      }

      // Delete group
      await tx.storeGroup.delete({
        where: { id },
      })
    })

    return NextResponse.json({
      success: true,
      message: 'Grup cabang berhasil dihapus',
    })
  } catch (error: any) {
    console.error('Error deleting store group:', error)
    return NextResponse.json(
      { error: error.message || 'Gagal menghapus grup cabang' },
      { status: 500 }
    )
  }
}
