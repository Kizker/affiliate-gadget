import { NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'
import prisma from '@/lib/db'
import bcrypt from 'bcryptjs'
import { registerSchema } from '@/lib/validations/auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { sendVerificationEmail } from '@/lib/email'
import { maskEmail, normalizeToLocalPhone } from '@/lib/utils'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))

    // 1. Honeypot check: If bot filled the hidden honeypot field, return fake success quietly
    if (
      body.honeypotField &&
      typeof body.honeypotField === 'string' &&
      body.honeypotField.trim().length > 0
    ) {
      return NextResponse.json(
        {
          message:
            'Registrasi berhasil. Silakan periksa kotak masuk email Anda untuk verifikasi akun.',
        },
        { status: 201 }
      )
    }

    // 2. Client IP Extraction (prefer trusted Nginx X-Real-IP, fallback rightmost X-Forwarded-For)
    const realIp = req.headers.get('x-real-ip')?.trim()
    const forwardedFor = req.headers.get('x-forwarded-for')
    const forwardedParts = forwardedFor
      ? forwardedFor
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean)
      : []
    const clientIp =
      realIp || forwardedParts[forwardedParts.length - 1] || '127.0.0.1'

    // 3. Rate Limit per IP: Max 5 registration attempts per 1 hour (3600 seconds)
    const ipRateLimit = await checkRateLimit(`register:ip:${clientIp}`, 5, 3600)
    if (!ipRateLimit.success) {
      return NextResponse.json(
        {
          error:
            'Terlalu banyak percobaan pendaftaran dari perangkat/jaringan ini. Silakan coba lagi nanti.',
          retryAfter: ipRateLimit.resetInSeconds,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(ipRateLimit.resetInSeconds) },
        }
      )
    }

    // 4. Normalize phone to local 08xxxx format before validation
    if (body && typeof body.phone === 'string' && body.phone.trim()) {
      body.phone = normalizeToLocalPhone(body.phone)
    }

    // 4b. Server-Side Input Validation via Zod
    const validatedFields = registerSchema.safeParse(body)
    if (!validatedFields.success) {
      const firstErrorMessage =
        validatedFields.error.errors[0]?.message ||
        'Data pendaftaran tidak valid.'
      return NextResponse.json({ error: firstErrorMessage }, { status: 400 })
    }

    const { name, email, password, phone, role } = validatedFields.data

    // 5. Data Normalization & Sanitization
    const normalizedEmail = email.trim().toLowerCase()
    const sanitizedName = name.trim()
    const formattedPhone =
      phone && phone.trim().length > 0 ? normalizeToLocalPhone(phone) : null

    // 6. Rate Limit per Email: Max 3 registration attempts per email per 1 hour
    const emailRateLimit = await checkRateLimit(
      `register:email:${normalizedEmail}`,
      3,
      3600
    )
    if (!emailRateLimit.success) {
      return NextResponse.json(
        {
          error:
            'Terlalu banyak permintaan pendaftaran untuk alamat email ini. Silakan coba lagi nanti.',
          retryAfter: emailRateLimit.resetInSeconds,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(emailRateLimit.resetInSeconds) },
        }
      )
    }

    // 7. Strict Role Whitelist Hardening (Defense-in-depth)
    const allowedPublicRoles = ['CUSTOMER', 'STORE_ADMIN', 'MITRA']
    if (!allowedPublicRoles.includes(role)) {
      return NextResponse.json(
        { error: 'Jenis akun yang dipilih tidak diizinkan.' },
        { status: 400 }
      )
    }

    // 8. Duplicate Email Check
    const existingUserByEmail = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, emailVerified: true },
    })

    if (existingUserByEmail) {
      return NextResponse.json(
        {
          error:
            'Email ini sudah terdaftar. Silakan gunakan email lain atau masuk ke akun Anda.',
        },
        { status: 400 }
      )
    }

    // 9. Duplicate Phone Check (if provided)
    if (formattedPhone) {
      const existingUserByPhone = await prisma.user.findFirst({
        where: { phone: formattedPhone },
        select: { id: true },
      })

      if (existingUserByPhone) {
        return NextResponse.json(
          {
            error:
              'Nomor telepon ini sudah terdaftar. Silakan gunakan nomor lain.',
          },
          { status: 400 }
        )
      }
    }

    // 10. Password Hashing with Bcrypt (Cost Factor 12)
    const hashedPassword = await bcrypt.hash(password, 12)

    // 11. Create User (isActive: role === 'MITRA' ? false : true; STORE_ADMIN & MITRA baru nonaktif hingga diaktifkan Superadmin)
    const isApplicantNonActive = role === 'MITRA' || role === 'STORE_ADMIN'
    const newUser = await prisma.user.create({
      data: {
        name: sanitizedName,
        email: normalizedEmail,
        password: hashedPassword,
        phone: formattedPhone,
        role: role as 'CUSTOMER' | 'STORE_ADMIN' | 'MITRA',
        isActive: isApplicantNonActive ? false : true,
        // Security: Never pre-verify email before OTP verification (prevents OAuth pre-hijacking)
        emailVerified: null,
        mitraStatus:
          role === 'STORE_ADMIN'
            ? 'PENDING'
            : role === 'MITRA'
              ? 'PENDING'
              : null,
        mitra:
          role === 'MITRA'
            ? {
                create: {
                  businessName: sanitizedName || 'Bengkel Mitra Servis',
                  address: 'Alamat workshop belum diatur',
                  city: 'Jakarta',
                  province: 'DKI Jakarta',
                  phone: formattedPhone || '-',
                  whatsapp: formattedPhone || null,
                  email: normalizedEmail,
                  rating: 5.0,
                  totalReview: 0,
                  isApproved: false,
                  isActive: false,
                },
              }
            : undefined,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        mitraStatus: true,
      },
    })

    // 12. Dispatch Email OTP for Registration (Default Channel)
    const { dispatchOtp } = await import('@/lib/notifications')
    const otpResult = await dispatchOtp({
      identifier: newUser.email,
      purpose: 'REGISTER',
      channel: 'EMAIL',
      userId: newUser.id,
    }).catch((err) => {
      console.error('[REGISTER OTP EMAIL DISPATCH FAILED]:', err)
      return { success: false, errorMessage: String(err) }
    })

    if (!otpResult?.success) {
      console.warn('[REGISTER OTP DISPATCH WARNING]:', otpResult?.errorMessage)
    }

    return NextResponse.json(
      {
        message:
          role === 'MITRA'
            ? 'Akun dasar mitra berhasil dibuat. Silakan lengkapi data toko Anda.'
            : 'Registrasi berhasil! Silakan periksa email Anda untuk verifikasi kode OTP.',
        userId: newUser.id,
        email: newUser.email,
        maskedEmail: maskEmail(newUser.email),
        phone: formattedPhone,
        hasPhone: !!formattedPhone,
        role: newUser.role,
        needsStoreData: role === 'MITRA',
        requiresOtp: true,
      },
      { status: 201 }
    )
  } catch (error) {
    // Shield internal details in production, log full error on server
    console.error('[Registration Error]', error)
    const errorMessage =
      process.env.NODE_ENV === 'development' && error instanceof Error
        ? `Terjadi kendala pada sistem: ${error.message}`
        : 'Terjadi kendala pada sistem. Silakan coba beberapa saat lagi.'

    return NextResponse.json({ error: errorMessage }, { status: 500 })
  }
}
