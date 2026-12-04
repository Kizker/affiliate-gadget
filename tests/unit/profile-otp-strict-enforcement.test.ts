import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { PATCH as userProfilePatch } from '@/app/api/user/profile/route'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import { createWhatsAppOtp } from '@/lib/two-factor-store'
import * as whatsappProvider from '@/lib/notifications/whatsapp-provider'

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  default: {
    user: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    technician: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}))

describe('Strict Profile OTP Enforcement: Only Email/Phone Changes Require Verified WhatsApp OTP', () => {
  const userId = 'cust-profile-001'
  const existingEmail = 'fauzan223360@gmail.com'
  const existingPhone = '083122223031'

  beforeEach(() => {
    vi.clearAllMocks()

    vi.mocked(auth).mockResolvedValue({
      user: {
        id: userId,
        email: existingEmail,
        role: 'CUSTOMER',
      },
    } as any)

    vi.mocked(prisma.user.findFirst)
      .mockReset()
      .mockResolvedValueOnce({
        id: userId,
        name: 'Fauzan',
        username: 'fauzan',
        email: existingEmail,
        phone: existingPhone,
        gender: 'MALE',
        birthDate: null,
        bio: null,
      } as any)
      .mockResolvedValue(null)

    vi.mocked(prisma.technician.findUnique).mockResolvedValue(null)

    vi.mocked(prisma.user.update).mockImplementation((async ({
      data,
    }: any) => ({
      id: userId,
      ...data,
    })) as any)
  })

  it('1. Saves non-sensitive profile edits (name, bio, gender, birthDate) IMMEDIATELY without triggering OTP', async () => {
    const req = new NextRequest('http://localhost:3000/api/user/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Fauzan Updated',
        username: 'fauzan_new',
        email: existingEmail,
        phone: '+62 831-2222-3031', // Format beda tapi nomor sama
        gender: 'MALE',
        birthDate: '1999-05-12',
        bio: 'Titipkan di satpam',
      }),
    })

    const res = await userProfilePatch(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.requiresOtp).toBeUndefined()
    expect(json.success).toBe(true)
    expect(prisma.user.update).toHaveBeenCalledTimes(1)
  })

  it('2. Changing phone number triggers WhatsApp OTP and DOES NOT save to DB before OTP verification', async () => {
    const sendSpy = vi
      .spyOn(whatsappProvider, 'sendWhatsApp')
      .mockResolvedValueOnce({
        success: true,
        provider: 'OPENWA',
        messageId: 'wa-123',
      })

    const req = new NextRequest('http://localhost:3000/api/user/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Fauzan Updated',
        email: existingEmail,
        phone: '081299887766',
      }),
    })

    const res = await userProfilePatch(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.requiresOtp).toBe(true)
    expect(json.otpPurpose).toBe('CHANGE_PHONE')
    expect(sendSpy).toHaveBeenCalledTimes(1)
    expect(prisma.user.update).not.toHaveBeenCalled()

    sendSpy.mockRestore()
  })

  it('3. If WhatsApp gateway fails to send OTP, returns 502 error and DOES NOT save to DB', async () => {
    const sendSpy = vi
      .spyOn(whatsappProvider, 'sendWhatsApp')
      .mockResolvedValueOnce({
        success: false,
        provider: 'OPENWA',
        errorMessage: 'Session disconnected',
      })

    const req = new NextRequest('http://localhost:3000/api/user/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Fauzan',
        email: 'fauzan.baru@gmail.com',
        phone: existingPhone,
      }),
    })

    const res = await userProfilePatch(req)
    expect(res.status).toBe(502)
    const json = await res.json()
    expect(json.whatsappFailed).toBe(true)
    expect(json.error).toContain('Gagal mengirim kode OTP ke WhatsApp')
    expect(prisma.user.update).not.toHaveBeenCalled()

    sendSpy.mockRestore()
  })

  it('4. Rejects wrong OTP and DOES NOT update database', async () => {
    createWhatsAppOtp(userId, '081299887766', 'CHANGE_PHONE', '654321', true)

    const req = new NextRequest('http://localhost:3000/api/user/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Fauzan',
        email: existingEmail,
        phone: '081299887766',
        otp: '000000',
      }),
    })

    const res = await userProfilePatch(req)
    expect(res.status).toBe(400)
    expect(prisma.user.update).not.toHaveBeenCalled()
  })

  it('5. Saves profile change ONLY AFTER valid WhatsApp OTP is confirmed', async () => {
    createWhatsAppOtp(userId, '081299887766', 'CHANGE_PHONE', '654321', true)

    const req = new NextRequest('http://localhost:3000/api/user/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        name: 'Fauzan Verified',
        email: existingEmail,
        phone: '081299887766',
        otp: '654321',
      }),
    })

    const res = await userProfilePatch(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.success).toBe(true)
    expect(prisma.user.update).toHaveBeenCalledTimes(1)
  })

  it('6. Customer settings renders real emailVerified/phoneVerified status instead of hardcoded Terverifikasi', async () => {
    const fs = await import('fs')
    const path = await import('path')
    const pageContent = fs.readFileSync(
      path.join(process.cwd(), 'src/app/dashboard/customer/settings/page.tsx'),
      'utf-8'
    )
    const profileRouteContent = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/user/profile/route.ts'),
      'utf-8'
    )

    expect(profileRouteContent).toContain('emailVerified: true')
    expect(profileRouteContent).toContain('phoneVerified: true')
    expect(pageContent).toContain('setEmailVerified')
    expect(pageContent).toContain('setPhoneVerified')
    expect(pageContent).toContain('Belum Diisi')
    expect(pageContent).toContain('Belum Terverifikasi')
    expect(pageContent).not.toContain('WhatsApp Aktif')
  })
})
