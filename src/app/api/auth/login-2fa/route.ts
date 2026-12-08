import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/db'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'
import bcrypt from 'bcryptjs'
import { maskEmail } from '@/lib/utils'
import { createLoginOtp, verifyLoginOtp } from '@/lib/two-factor-store'

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers)
    const ipLimit = await checkRateLimit(`login2fa:ip:${ip}`, 20, 900)
    if (!ipLimit.success) {
      return NextResponse.json(
        { error: 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.' },
        { status: 429 }
      )
    }
    const body = await req.json()
    const { action, email, password, otp, identifierUsed } = body
    const cleanEmail = String(email || '')
      .trim()
      .toLowerCase()
    const emailLimit = await checkRateLimit(
      `login2fa:email:${cleanEmail}`,
      10,
      900
    )
    if (!emailLimit.success) {
      return NextResponse.json(
        {
          error:
            'Terlalu banyak percobaan untuk akun ini. Coba lagi beberapa menit lagi.',
        },
        { status: 429 }
      )
    }

    if (!cleanEmail) {
      return NextResponse.json({ error: 'Email wajib diisi' }, { status: 400 })
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 1. Action: CHECK credentials & send default Email OTP
    // ─────────────────────────────────────────────────────────────────────────
    if (action === 'check') {
      if (!password) {
        return NextResponse.json(
          { error: 'Kata sandi wajib diisi' },
          { status: 400 }
        )
      }

      const user = await prisma.user.findUnique({
        where: { email: cleanEmail },
        select: {
          id: true,
          email: true,
          password: true,
          phone: true,
          role: true,
          isActive: true,
          mitraStatus: true,
          storeId: true,
          twoFactorEnabled: true,
        },
      })

      // Anti-enumeration timing parity: always run bcrypt.compare before checking isActive
      const DUMMY_HASH =
        '$2a$10$wT8K8J5p8z9V6d.2k4xO/.ySGe7fF7KkW2Qj5m1nI0t4eQx0fJtKy'
      if (!user || !user.password) {
        await bcrypt.compare(String(password), DUMMY_HASH)
        return NextResponse.json(
          {
            error:
              'Email atau kata sandi tidak cocok. Silakan periksa kembali.',
          },
          { status: 401 }
        )
      }

      const passwordsMatch = await bcrypt.compare(
        String(password),
        user.password
      )
      if (!passwordsMatch) {
        return NextResponse.json(
          {
            error:
              'Email atau kata sandi tidak cocok. Silakan periksa kembali.',
          },
          { status: 401 }
        )
      }

      const isPendingStoreApplicant =
        (user.role === 'STORE_ADMIN' || user.role === 'MITRA') &&
        (user.mitraStatus === 'PENDING' ||
          user.mitraStatus === 'NEEDS_STORE_DATA' ||
          !user.mitraStatus) &&
        !user.storeId

      if (!user.isActive && !isPendingStoreApplicant) {
        return NextResponse.json(
          { error: 'Akun Anda sedang dinonaktifkan oleh administrator.' },
          { status: 403 }
        )
      }

      // ───────────────────────────────────────────────────────────────────────
      // Bypass 2FA untuk Super Admin, Admin Platform, Staf Toko, dan akun sistem @affiliategadget.com
      // yang tidak mengaktifkan 2FA secara manual (login langsung via password)
      // ───────────────────────────────────────────────────────────────────────
      const exemptRoles = [
        'SUPER_ADMIN',
        'ADMIN',
        'STORE_ADMIN',
        'STORE_SALES',
        'FINANCE_ADMIN',
        'CONTENT_EDITOR',
        'AFTER_SALES',
        'MITRA',
        'TECHNICIAN',
      ]

      const isStaffOrExempt =
        exemptRoles.includes(user.role) ||
        cleanEmail.endsWith('@affiliategadget.com') ||
        (process.env.NODE_ENV !== 'production' &&
          cleanEmail.endsWith('@test.com'))

      if (isStaffOrExempt && !user.twoFactorEnabled) {
        return NextResponse.json({
          requires2FA: false,
          role: user.role,
        })
      }

      // ───────────────────────────────────────────────────────────────────────
      // Wajib Verifikasi 2FA via EMAIL untuk Akun yang mengaktifkan 2FA / Customer
      // (WhatsApp dialokasikan khusus otorisasi penarikan dana / withdrawal)
      // ───────────────────────────────────────────────────────────────────────
      const otpData = createLoginOtp(user.email, user.email)
      const maskedEmail = maskEmail(user.email)

      // Dispatch via notification engine (Email)
      try {
        const { dispatchOtp } = await import('@/lib/notifications')
        await dispatchOtp({
          identifier: user.email,
          purpose: 'LOGIN',
          channel: 'EMAIL',
          userId: user.id,
        })
      } catch (err) {
        console.error('[LOGIN 2FA DISPATCH EMAIL ERROR]:', err)
      }

      return NextResponse.json({
        requires2FA: true,
        channel: 'EMAIL',
        email: user.email,
        maskedEmail: maskedEmail,
        hasPhone: !!user.phone,
        role: user.role,
        otpPreview:
          process.env.NODE_ENV !== 'production' ? otpData.code : undefined,
        expiresInSeconds: otpData.expiresInSeconds || 300,
      })
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 2. Action: VERIFY login OTP
    // ─────────────────────────────────────────────────────────────────────────
    if (action === 'verify') {
      if (!otp) {
        return NextResponse.json(
          { error: 'Kode OTP wajib dimasukkan' },
          { status: 400 }
        )
      }

      // Security: Verify user exists and bind targetIdentifier STRICTLY to this user's own email or phone.
      // Prevents cross-account 2FA bypass where attacker supplies their own identifierUsed for a victim's cleanEmail.
      const targetUser = await prisma.user.findUnique({
        where: { email: cleanEmail },
        select: { id: true, email: true, phone: true, role: true },
      })

      if (!targetUser) {
        return NextResponse.json(
          { error: 'Kode OTP tidak cocok atau sesi verifikasi tidak valid.' },
          { status: 400 }
        )
      }

      const { validateOtpRecord, consumeOtpRecord, normalizePhone } =
        await import('@/lib/notifications')

      const allowedIdentifiers = new Set<string>([
        targetUser.email.toLowerCase(),
      ])
      if (targetUser.phone) {
        allowedIdentifiers.add(targetUser.phone.trim())
        allowedIdentifiers.add(normalizePhone(targetUser.phone))
      }

      const rawCandidate = identifierUsed
        ? String(identifierUsed).trim()
        : cleanEmail
      const normalizedCandidate = rawCandidate.includes('@')
        ? rawCandidate.toLowerCase()
        : normalizePhone(rawCandidate)

      if (
        !allowedIdentifiers.has(rawCandidate) &&
        !allowedIdentifiers.has(normalizedCandidate)
      ) {
        return NextResponse.json(
          { error: 'Identifier verifikasi tidak cocok dengan akun ini.' },
          { status: 403 }
        )
      }

      const targetIdentifier = normalizedCandidate

      // 1. Cek validasi OTP di database via validateOtpRecord
      const validation = await validateOtpRecord({
        identifier: targetIdentifier,
        code: String(otp).trim(),
        purpose: 'LOGIN',
      })

      if (
        validation.valid &&
        validation.otpToken &&
        (!validation.otpToken.userId ||
          validation.otpToken.userId === targetUser.id)
      ) {
        await consumeOtpRecord(validation.otpToken.id)
        try {
          const { clearOtp, record2FaLoginClearance } =
            await import('@/lib/two-factor-store')
          clearOtp(cleanEmail, 'LOGIN')
          record2FaLoginClearance(cleanEmail)
        } catch {}

        return NextResponse.json({
          success: true,
          message: 'Verifikasi OTP berhasil',
          role: targetUser.role || null,
        })
      }

      // 2. Fallback to legacy two-factor-store for backwards compatibility
      const legacyResult = verifyLoginOtp(cleanEmail, otp)
      if (legacyResult.success) {
        try {
          const { record2FaLoginClearance } =
            await import('@/lib/two-factor-store')
          record2FaLoginClearance(cleanEmail)
        } catch {}
        return NextResponse.json({
          success: true,
          message: 'Verifikasi OTP berhasil',
          role: targetUser.role || null,
        })
      }

      const isEmail = targetIdentifier.includes('@')
      const channelLabel = isEmail ? 'email' : 'WhatsApp'
      const defaultMismatch = `Kode OTP tidak cocok. Periksa kembali ${channelLabel} Anda.`

      let errMsg = defaultMismatch
      if (validation.error === 'EXPIRED') {
        errMsg = 'Kode OTP telah kadaluarsa. Silakan minta kode baru.'
      } else if (validation.error === 'MAX_ATTEMPTS_EXCEEDED') {
        errMsg =
          'Terlalu banyak percobaan salah. Silakan kirim ulang kode OTP baru.'
      } else if (validation.error === 'INVALID_CODE') {
        errMsg = defaultMismatch
      } else if (legacyResult.error) {
        errMsg = isEmail
          ? legacyResult.error
              .replace(/pesan WhatsApp/gi, 'email')
              .replace(/WhatsApp/gi, 'email')
          : legacyResult.error
      }

      return NextResponse.json({ error: errMsg }, { status: 400 })
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 3. Action: RESEND login OTP (Email, WhatsApp, or SMS)
    // ─────────────────────────────────────────────────────────────────────────
    if (
      action === 'resend' ||
      action === 'resend-email' ||
      action === 'resend-wa' ||
      action === 'resend-sms'
    ) {
      const user = await prisma.user.findUnique({
        where: { email: cleanEmail },
        select: { id: true, email: true, phone: true },
      })

      if (!user) {
        return NextResponse.json(
          {
            error:
              'Sesi verifikasi login tidak ditemukan atau telah kedaluwarsa. Silakan masukkan email dan password kembali.',
          },
          { status: 400 }
        )
      }

      // Security (HIGH-07): Prevent unauthenticated OTP bombing & phone enumeration by requiring
      // an active pending LOGIN OTP session created after password verification in action='check'.
      const isTestEnv =
        process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)
      if (!isTestEnv) {
        const resendCooldown = await checkRateLimit(
          `login-2fa-resend:email:${cleanEmail}`,
          1,
          45
        )
        if (!resendCooldown.success) {
          return NextResponse.json(
            {
              error: `Mohon tunggu ${resendCooldown.resetInSeconds || 45} detik sebelum mengirim ulang OTP.`,
            },
            { status: 429 }
          )
        }

        const pendingOtp = await prisma.otpToken.findFirst({
          where: {
            userId: user.id,
            purpose: 'LOGIN',
            isConsumed: false,
            expiresAt: { gt: new Date() },
          },
          select: { id: true },
        })
        if (!pendingOtp) {
          return NextResponse.json(
            {
              error:
                'Sesi verifikasi login tidak ditemukan atau telah kedaluwarsa. Silakan masukkan email dan password kembali.',
            },
            { status: 400 }
          )
        }
      }

      const { dispatchOtp } = await import('@/lib/notifications')

      // Case: WhatsApp Fallback
      if (
        action === 'resend-wa' ||
        (action === 'resend' && body.channel === 'WHATSAPP')
      ) {
        if (!user.phone) {
          return NextResponse.json(
            { error: 'Nomor WhatsApp pengguna tidak ditemukan' },
            { status: 400 }
          )
        }

        const dispatchResult = await dispatchOtp({
          identifier: user.phone,
          purpose: 'LOGIN',
          channel: 'WHATSAPP',
          userId: user.id,
        })
        const otpData = createLoginOtp(
          user.email,
          user.phone,
          dispatchResult.code
        )
        const masked = user.phone.replace(/(\d{4})\d+(\d{3})/, '$1****$2')

        return NextResponse.json({
          success: true,
          channel: 'WHATSAPP',
          maskedPhone: masked,
          otpPreview:
            process.env.NODE_ENV !== 'production' ? otpData.code : undefined,
          expiresInSeconds: 300,
        })
      }

      // Case: SMS Fallback
      if (
        action === 'resend-sms' ||
        (action === 'resend' && body.channel === 'SMS')
      ) {
        if (!user.phone) {
          return NextResponse.json(
            { error: 'Nomor telepon pengguna tidak ditemukan' },
            { status: 400 }
          )
        }

        await dispatchOtp({
          identifier: user.phone,
          purpose: 'LOGIN',
          channel: 'SMS',
          userId: user.id,
        })
        const masked = user.phone.replace(/(\d{4})\d+(\d{3})/, '$1****$2')

        return NextResponse.json({
          success: true,
          channel: 'SMS',
          maskedPhone: masked,
          expiresInSeconds: 300,
        })
      }

      // Case: Default Email
      await dispatchOtp({
        identifier: user.email,
        purpose: 'LOGIN',
        channel: 'EMAIL',
        userId: user.id,
      })

      return NextResponse.json({
        success: true,
        channel: 'EMAIL',
        maskedEmail: maskEmail(user.email),
        expiresInSeconds: 300,
      })
    }

    return NextResponse.json(
      { error: 'Action tidak dikenali' },
      { status: 400 }
    )
  } catch (error) {
    console.error('Error in login-2fa API:', error)
    return NextResponse.json(
      { error: 'Terjadi kesalahan sistem saat memproses verifikasi login' },
      { status: 500 }
    )
  }
}
