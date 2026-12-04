import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import prisma from '@/lib/db'
import { auth } from '@/auth'
import { GET as getNavNotifications } from '@/app/api/admin/nav-notifications/route'
import { PATCH as updateUser } from '@/app/api/admin/users/[id]/route'

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

describe('Superadmin User Activation & Notification Badges Suite', () => {
  const superadminId = 'usr_superadmin_test'
  const storeAdminPendingId = 'usr_store_pending_test'

  beforeEach(async () => {
    vi.clearAllMocks()

    // Mock session superadmin
    vi.mocked(auth).mockResolvedValue({
      user: {
        id: superadminId,
        email: 'superadmin@affiliategadget.com',
        role: 'SUPER_ADMIN',
      },
    } as any)

    // Bersihkan user testing jika ada
    await prisma.user
      .deleteMany({
        where: {
          email: {
            in: [
              'superadmin.test@example.com',
              'store.pending.test@example.com',
            ],
          },
        },
      })
      .catch(() => {})

    // Buat akun superadmin dan akun store admin pending
    await prisma.user.upsert({
      where: { id: superadminId },
      update: { role: 'SUPER_ADMIN', isActive: true },
      create: {
        id: superadminId,
        email: 'superadmin.test@example.com',
        name: 'Super Admin Test',
        role: 'SUPER_ADMIN',
        isActive: true,
      },
    })

    await prisma.user.upsert({
      where: { id: storeAdminPendingId },
      update: {
        role: 'STORE_ADMIN',
        isActive: false,
        mitraStatus: 'PENDING',
      },
      create: {
        id: storeAdminPendingId,
        email: 'store.pending.test@example.com',
        name: 'Toko Baru Test',
        role: 'STORE_ADMIN',
        isActive: false,
        mitraStatus: 'PENDING',
      },
    })
  })

  it('1. should include pending store admin / mitra users in nav notifications (counts.users and total)', async () => {
    const res = await getNavNotifications()
    expect(res.status).toBe(200)

    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.counts).toBeDefined()
    expect(json.counts.users).toBeGreaterThanOrEqual(1)
    expect(json.activeIds.users).toContain(storeAdminPendingId)
    expect(json.counts.total).toBeGreaterThanOrEqual(1)
  })

  it('2. should activate user account directly WITHOUT step-up OTP requirement', async () => {
    // Request patch untuk mengaktifkan akun toko
    const req = new NextRequest(
      `http://localhost:3000/api/admin/users/${storeAdminPendingId}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          isActive: true,
          mitraStatus: 'APPROVED',
        }),
      }
    )

    const res = await updateUser(req, {
      params: Promise.resolve({ id: storeAdminPendingId }),
    })

    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.user).toBeDefined()
    expect(json.user.isActive).toBe(true)
    expect(json.user.mitraStatus).toBe('APPROVED')

    // Verifikasi di database
    const updatedUser = await prisma.user.findUnique({
      where: { id: storeAdminPendingId },
    })
    expect(updatedUser?.isActive).toBe(true)
    expect(updatedUser?.mitraStatus).toBe('APPROVED')
  })

  it('3. should decrease pending users notification count after user is activated', async () => {
    // Pastikan user aktif
    await prisma.user.update({
      where: { id: storeAdminPendingId },
      data: { isActive: true, mitraStatus: 'APPROVED' },
    })

    const res = await getNavNotifications()
    expect(res.status).toBe(200)

    const json = await res.json()
    expect(json.activeIds.users).not.toContain(storeAdminPendingId)
  })
})
