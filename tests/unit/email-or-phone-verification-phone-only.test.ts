import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { PATCH as adminProfilePatch } from '@/app/api/admin/profile/route'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import { createWhatsAppOtp, verifyWhatsAppOtp } from '@/lib/two-factor-store'

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  default: {
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn((cb) =>
      cb({
        user: {
          update: vi.fn().mockImplementation(({ data }) => ({
            id: 'admin-001',
            name: data.name || 'Super Admin',
            email: data.email || 'superadmin@affiliategadget.com',
            phone: data.phone || '081288997701',
            role: 'SUPER_ADMIN',
            image: data.image || null,
            storeId: null,
          })),
        },
      })
    ),
  },
}))

describe('Verifikasi Perubahan Email atau Nomor Telepon Hanya ke Nomor Telepon', () => {
  const currentUserId = 'admin-001'
  const currentEmail = 'superadmin@affiliategadget.com'
  const currentPhone = '081288997701'

  beforeEach(() => {
    vi.clearAllMocks()

    vi.mocked(auth).mockResolvedValue({
      user: {
        id: currentUserId,
        role: 'SUPER_ADMIN',
        email: currentEmail,
      },
    } as any)

    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: currentUserId,
      role: 'SUPER_ADMIN',
      email: currentEmail,
      phone: currentPhone,
      storeId: null,
    } as any)

    vi.mocked(prisma.user.findFirst).mockResolvedValue(null)
  })

  it('1. Perubahan email memicu requiresOtp dan OTP dikirim ke nomor telepon pengguna', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Super Admin Updated',
        email: 'superadmin.new@affiliategadget.com',
        phone: currentPhone,
      }),
    })

    const res = await adminProfilePatch(req)
    expect(res.status).toBe(200)

    const json = await res.json()
    expect(json.requiresOtp).toBe(true)
    expect(json.otpPurpose).toBe('CHANGE_EMAIL')
    expect(json.phone).toBe(currentPhone)
    expect(json.maskedPhone).toContain('****')
    expect(json.message).toContain('nomor telepon')
  })

  it('2. Perubahan nomor telepon memicu requiresOtp dan OTP dikirim ke nomor telepon baru', async () => {
    const newPhone = '089911223344'
    const req = new NextRequest('http://localhost:3000/api/admin/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Super Admin',
        email: currentEmail,
        phone: newPhone,
      }),
    })

    const res = await adminProfilePatch(req)
    expect(res.status).toBe(200)

    const json = await res.json()
    expect(json.requiresOtp).toBe(true)
    expect(json.otpPurpose).toBe('CHANGE_PHONE')
    expect(json.phone).toBe(newPhone)
    expect(json.maskedPhone).toContain('****')
  })

  it('3. Perubahan email dengan kode OTP salah ditolak dengan error 400', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Super Admin',
        email: 'superadmin.baru@affiliategadget.com',
        phone: currentPhone,
        otp: '000000',
      }),
    })

    const res = await adminProfilePatch(req)
    expect(res.status).toBe(400)

    const json = await res.json()
    expect(json.error).toContain('tidak cocok')
  })

  it('4. Perubahan email dengan kode OTP yang valid berhasil memperbarui profil', async () => {
    const newEmail = 'superadmin.verified@affiliategadget.com'
    // Generate valid WhatsApp OTP for CHANGE_EMAIL
    const otpData = createWhatsAppOtp(
      currentUserId,
      currentPhone,
      'CHANGE_EMAIL'
    )

    const req = new NextRequest('http://localhost:3000/api/admin/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Super Admin Verified',
        email: newEmail,
        phone: currentPhone,
        otp: otpData.code,
      }),
    })

    const res = await adminProfilePatch(req)
    expect(res.status).toBe(200)

    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.message).toContain('berhasil')
    expect(json.user.email).toBe(newEmail)
  })

  it('5. Pembaruan nama atau foto tanpa ganti email/telepon tidak memerlukan OTP', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Nama Baru Pengelola Saja',
        email: currentEmail,
        phone: currentPhone,
        image: '/uploads/avatars/new-avatar.jpg',
      }),
    })

    const res = await adminProfilePatch(req)
    expect(res.status).toBe(200)

    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.requiresOtp).toBeFalsy()
    expect(json.user.name).toBe('Nama Baru Pengelola Saja')
  })

  it('6. api/user/profile tidak lagi mengimpor atau mengirimkan salinan OTP ke email saat ganti email/telepon', async () => {
    const fs = await import('fs')
    const path = await import('path')
    const userProfileFile = fs.readFileSync(
      path.resolve('src/app/api/user/profile/route.ts'),
      'utf-8'
    )

    // Pastikan tidak ada pengiriman email-provider pada rute profil
    expect(userProfileFile).not.toContain('email-provider')
  })
})
