import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'
import bcrypt from 'bcryptjs'
import { createWhatsAppOtp, verifyWhatsAppOtp } from '@/lib/two-factor-store'
import { checkRateLimit } from '@/lib/rate-limit'

export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { action, currentPassword, newPassword, otp } = body

    // Fetch user with phone and password
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        password: true,
      },
    })

    if (!user || !user.password) {
      return NextResponse.json(
        { error: 'Pengguna tidak ditemukan' },
        { status: 404 }
      )
    }

    const targetPhone =
      user.phone && user.phone.trim().length >= 8 ? user.phone.trim() : null

    if (!targetPhone) {
      return NextResponse.json(
        {
          error:
            'Nomor WhatsApp belum terdaftar pada profil akun Anda. Silakan lengkapi nomor telepon terlebih dahulu.',
        },
        { status: 400 }
      )
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 1. Action: REQUEST OTP to WhatsApp for Change Password
    // ─────────────────────────────────────────────────────────────────────────
    if (action === 'request-otp') {
      const rl = await checkRateLimit(`user-pw-otp:${user.id}`, 5, 900)
      if (!rl.success) {
        return NextResponse.json(
          {
            error:
              'Terlalu banyak permintaan kode OTP. Silakan coba lagi beberapa menit lagi.',
          },
          { status: 429 }
        )
      }

      const otpData = createWhatsAppOtp(user.id, targetPhone, 'CHANGE_PASSWORD')
      const masked = targetPhone.replace(/(\d{4})\d+(\d{3})/, '$1****$2')

      if (user.email) {
        import('@/lib/notifications/email-provider')
          .then(({ sendEmail }) => {
            sendEmail(
              user.email,
              'Kode Verifikasi Ubah Kata Sandi Affiliate Gadget',
              `<p>Halo <strong>${user.name || 'Pengguna'}</strong>,</p><p>Kode verifikasi untuk mengubah kata sandi akun Anda adalah: <strong style="font-size: 20px; color: #ea580c;">${otpData.code}</strong></p><p>Kode ini berlaku selama 5 menit. Jangan bagikan kode ini kepada siapa pun.</p>`
            ).catch(() => {})
          })
          .catch(() => {})
      }

      return NextResponse.json({
        success: true,
        message: 'Kode OTP WhatsApp berhasil dikirim',
        maskedPhone: masked,
        otpPreview:
          process.env.NODE_ENV !== 'production' ? otpData.code : undefined,
        expiresInSeconds: otpData.expiresInSeconds,
      })
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 2. Action: VERIFY & CHANGE PASSWORD
    // ─────────────────────────────────────────────────────────────────────────
    if (!currentPassword || !newPassword) {
      return NextResponse.json(
        { error: 'Kata sandi saat ini dan kata sandi baru wajib diisi' },
        { status: 400 }
      )
    }

    if (
      typeof newPassword !== 'string' ||
      newPassword.length < 8 ||
      newPassword.length > 128
    ) {
      return NextResponse.json(
        { error: 'Kata sandi baru harus terdiri dari 8 hingga 128 karakter' },
        { status: 400 }
      )
    }

    if (
      !/[a-z]/.test(newPassword) ||
      !/[A-Z]/.test(newPassword) ||
      !/[0-9]/.test(newPassword)
    ) {
      return NextResponse.json(
        {
          error:
            'Kata sandi baru harus mengandung huruf besar, huruf kecil, dan angka',
        },
        { status: 400 }
      )
    }

    // Verify current password first
    const isValid = await bcrypt.compare(String(currentPassword), user.password)
    if (!isValid) {
      return NextResponse.json(
        { error: 'Kata sandi saat ini tidak cocok' },
        { status: 400 }
      )
    }

    // If OTP is not provided, enforce rate limit before triggering OTP dispatch
    if (!otp || String(otp).trim() === '') {
      const rl = await checkRateLimit(`user-pw-otp:${user.id}`, 5, 900)
      if (!rl.success) {
        return NextResponse.json(
          {
            error:
              'Terlalu banyak permintaan kode OTP. Silakan coba lagi beberapa menit lagi.',
          },
          { status: 429 }
        )
      }

      const otpData = createWhatsAppOtp(user.id, targetPhone, 'CHANGE_PASSWORD')
      const masked = targetPhone.replace(/(\d{4})\d+(\d{3})/, '$1****$2')

      if (user.email) {
        import('@/lib/notifications/email-provider')
          .then(({ sendEmail }) => {
            sendEmail(
              user.email,
              'Kode Verifikasi Ubah Kata Sandi Affiliate Gadget',
              `<p>Halo <strong>${user.name || 'Pengguna'}</strong>,</p><p>Kode verifikasi untuk mengubah kata sandi akun Anda adalah: <strong style="font-size: 20px; color: #ea580c;">${otpData.code}</strong></p><p>Kode ini berlaku selama 5 menit. Jangan bagikan kode ini kepada siapa pun.</p>`
            ).catch(() => {})
          })
          .catch(() => {})
      }

      return NextResponse.json({
        requiresOtp: true,
        message:
          'Verifikasi OTP WhatsApp diperlukan untuk mengganti kata sandi',
        maskedPhone: masked,
        otpPreview:
          process.env.NODE_ENV !== 'production' ? otpData.code : undefined,
        expiresInSeconds: otpData.expiresInSeconds,
      })
    }

    // Verify WhatsApp OTP
    const verifyRes = verifyWhatsAppOtp(
      user.id,
      String(otp).trim(),
      'CHANGE_PASSWORD'
    )
    if (!verifyRes.success) {
      return NextResponse.json(
        {
          error:
            verifyRes.error ||
            'Kode OTP WhatsApp tidak cocok. Periksa kembali pesan WhatsApp Anda.',
        },
        { status: 400 }
      )
    }

    // Hash new password
    const hashedPassword = await bcrypt.hash(newPassword, 12)

    // Update password in DB & increment tokenVersion to revoke all existing JWT sessions immediately
    await prisma.user.update({
      where: { id: session.user.id },
      data: {
        password: hashedPassword,
        tokenVersion: { increment: 1 },
      },
    })

    return NextResponse.json({
      success: true,
      message: 'Kata sandi berhasil diperbarui dengan verifikasi WhatsApp',
    })
  } catch (error) {
    console.error('Error changing password:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
