import { describe, it, expect, vi, beforeEach } from 'vitest'
import prisma from '@/lib/db'
import { auth } from '@/auth'
import { GET as getAfterSalesDashboard } from '@/app/api/after-sales/dashboard/route'

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

describe('After Sales Group Assignment Scoping Test Suite', () => {
  const unassignedAfterSalesId = 'usr_aftersales_unassigned_test'
  const assignedAfterSalesId = 'usr_aftersales_assigned_test'
  const storeAId = 'store_test_group_a'
  const storeBId = 'store_test_group_b'
  const group1Id = 'grp_test_1'
  const group2Id = 'grp_test_2'

  beforeEach(async () => {
    vi.clearAllMocks()

    // 1. Bersihkan data test jika ada
    await prisma.storeGroup
      .deleteMany({
        where: { id: { in: [group1Id, group2Id] } },
      })
      .catch(() => {})

    await prisma.store
      .deleteMany({
        where: { id: { in: [storeAId, storeBId] } },
      })
      .catch(() => {})

    await prisma.user
      .deleteMany({
        where: { id: { in: [unassignedAfterSalesId, assignedAfterSalesId] } },
      })
      .catch(() => {})

    // 2. Buat akun aftersales yang belum ditugaskan ke grup manapun
    await prisma.user.create({
      data: {
        id: unassignedAfterSalesId,
        email: 'unassigned.aftersales@example.com',
        name: 'Andri Unassigned',
        role: 'AFTER_SALES',
        isActive: true,
      },
    })

    // 3. Buat akun aftersales yang ditugaskan ke 2 grup
    await prisma.user.create({
      data: {
        id: assignedAfterSalesId,
        email: 'assigned.aftersales@example.com',
        name: 'Andri Two Groups',
        role: 'AFTER_SALES',
        isActive: true,
      },
    })

    // 4. Buat 2 toko dan 2 grup
    await prisma.store.create({
      data: {
        id: storeAId,
        name: 'Toko Cabang A',
        companyName: 'PT Toko Cabang A',
        slug: 'toko-cabang-a-test',
        address: 'Jl. A No. 1',
        city: 'Jakarta',
        province: 'DKI Jakarta',
        phone: '08123456001',
      },
    })

    await prisma.store.create({
      data: {
        id: storeBId,
        name: 'Toko Cabang B',
        companyName: 'PT Toko Cabang B',
        slug: 'toko-cabang-b-test',
        address: 'Jl. B No. 2',
        city: 'Bandung',
        province: 'Jawa Barat',
        phone: '08123456002',
      },
    })

    await prisma.storeGroup.create({
      data: {
        id: group1Id,
        name: 'Grup Jakarta',
        afterSalesUserId: assignedAfterSalesId,
        stores: { connect: [{ id: storeAId }] },
      },
    })

    await prisma.storeGroup.create({
      data: {
        id: group2Id,
        name: 'Grup Bandung',
        afterSalesUserId: assignedAfterSalesId,
        stores: { connect: [{ id: storeBId }] },
      },
    })
  })

  it('1. should return 0 activeChats and empty list for unassigned After Sales account', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: {
        id: unassignedAfterSalesId,
        role: 'AFTER_SALES',
        email: 'unassigned.aftersales@example.com',
      },
    } as any)

    const res = await getAfterSalesDashboard()
    expect(res.status).toBe(200)

    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.group).toBeNull()
    expect(json.stats.activeChats).toBe(0)
    expect(json.stats.pendingReturns).toBe(0)
    expect(json.stats.totalStoresInGroup).toBe(0)
    expect(json.recentChats).toEqual([])
    expect(json.recentReturns).toEqual([])
  })

  it('2. should combine stores from multiple assigned groups for multi-group After Sales account', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: {
        id: assignedAfterSalesId,
        role: 'AFTER_SALES',
        email: 'assigned.aftersales@example.com',
      },
    } as any)

    const res = await getAfterSalesDashboard()
    expect(res.status).toBe(200)

    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.group).toBeDefined()
    expect(json.group.name).toContain('Grup Jakarta')
    expect(json.group.name).toContain('Grup Bandung')
    expect(json.stats.totalStoresInGroup).toBe(2)
  })
})
