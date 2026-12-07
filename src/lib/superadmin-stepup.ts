import crypto from 'crypto'
import { NextRequest } from 'next/server'
import prisma from '@/lib/db'
import {
  dispatchOtp,
  validateOtpRecord,
  consumeOtpRecord,
  normalizePhone,
  isValidIndonesianPhone,
} from '@/lib/notifications'
import { OtpPurpose, OtpChannel } from '@prisma/client'
import { checkRateLimit } from '@/lib/rate-limit'

function getStepUpSecret(): string {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
  if (secret) return secret
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'CRITICAL: AUTH_SECRET atau NEXTAUTH_SECRET wajib dikonfigurasi di production untuk Step-Up token.'
    )
  }
  return 'affiliate-gadget-stepup-dev-only-secret'
}

// Durasi izin setelah verifikasi OTP berhasil: 10 menit (600 detik)
const STEPUP_GRANT_TTL_SECONDS = 600

export interface StepUpTokenPayload {
  userId: string
  issuedAt: number
  expiresAt: number
}

/**
 * Buat Step-Up Grant Token bertanda tangan HMAC.
 * Format: base64(payload).signature
 */
export function issueStepUpToken(userId: string): string {
  const now = Math.floor(Date.now() / 1000)
  const payload: StepUpTokenPayload = {
    userId,
    issuedAt: now,
    expiresAt: now + STEPUP_GRANT_TTL_SECONDS,
  }
  const payloadStr = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const hmac = crypto
    .createHmac('sha256', getStepUpSecret())
    .update(payloadStr)
    .digest('base64url')
  return `${payloadStr}.${hmac}`
}

/**
 * Validasi Step-Up Grant Token dari header x-admin-stepup-token atau cookie.
 */
export function verifyStepUpToken(
  token: string | null | undefined,
  expectedUserId: string
): boolean {
  if (!token || typeof token !== 'string') return false
  const parts = token.split('.')
  if (parts.length !== 2) return false
  const [payloadStr, signature] = parts

  let expectedHmac: string
  try {
    expectedHmac = crypto
      .createHmac('sha256', getStepUpSecret())
      .update(payloadStr)
      .digest('base64url')
  } catch {
    return false
  }

  // Timing safe compare using UTF-8 byte lengths (prevents RangeError on multi-byte UTF-8 input)
  try {
    const sigBuf = Buffer.from(signature, 'utf-8')
    const expBuf = Buffer.from(expectedHmac, 'utf-8')
    if (
      sigBuf.length !== expBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expBuf)
    ) {
      return false
    }
  } catch {
    return false
  }

  try {
    const payload: StepUpTokenPayload = JSON.parse(
      Buffer.from(payloadStr, 'base64url').toString('utf-8')
    )
    if (payload.userId !== expectedUserId) return false
    const now = Math.floor(Date.now() / 1000)
    if (now > payload.expiresAt) return false
    return true
  } catch {
    return false
  }
}

/**
 * Cari nomor WhatsApp Superadmin (dari DB atau fallback ENV).
 */
export async function getSuperadminPhone(
  userId: string
): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { phone: true },
  })
  let phone = user?.phone?.trim() || ''
  if (!phone && process.env.SUPERADMIN_PHONE) {
    phone = process.env.SUPERADMIN_PHONE.trim()
  }
  if (!phone) return null

  const normalized = normalizePhone(phone)
  return isValidIndonesianPhone(normalized) ? normalized : null
}

export function maskPhoneNumber(phone: string): string {
  if (phone.length <= 6) return phone
  const start = phone.slice(0, 4)
  const end = phone.slice(-3)
  const masked = '*'.repeat(Math.max(3, phone.length - 7))
  return `${start}${masked}${end}`
}

/**
 * Minta pengiriman OTP WhatsApp untuk otorisasi Superadmin.
 */
export async function requestSuperadminStepUpOtp(userId: string): Promise<{
  success: boolean
  maskedPhone?: string
  expiresIn?: number
  cooldown?: number
  error?: string
  devCode?: string
}> {
  // Rate limit: maksimal 5 permintaan per 15 menit per user
  const rl = await checkRateLimit(`stepup:req:${userId}`, 5, 900)
  if (!rl.success) {
    return {
      success: false,
      error: `Terlalu banyak permintaan OTP. Silakan tunggu ${rl.resetInSeconds} detik.`,
    }
  }

  const phone = await getSuperadminPhone(userId)
  if (!phone) {
    return {
      success: false,
      error:
        'Nomor WhatsApp Superadmin belum didaftarkan di profil akun. Silakan lengkapi nomor telepon terlebih dahulu.',
    }
  }

  const result = await dispatchOtp({
    identifier: phone,
    purpose: 'ADMIN_ACTION' as OtpPurpose,
    channel: 'WHATSAPP' as OtpChannel,
    userId,
  })

  if (!result.success) {
    return {
      success: false,
      error: result.errorMessage || 'Gagal mengirim OTP ke WhatsApp Superadmin',
    }
  }

  return {
    success: true,
    maskedPhone: maskPhoneNumber(phone),
    expiresIn: parseInt(process.env.OTP_EXPIRE_SECONDS || '300', 10),
    cooldown: parseInt(process.env.OTP_RESEND_COOLDOWN || '60', 10),
    devCode: process.env.NODE_ENV !== 'production' ? result.code : undefined,
  }
}

/**
 * Validasi kode OTP yang dimasukkan Superadmin, lalu terbitkan step-up token.
 */
export async function confirmSuperadminStepUpOtp(
  userId: string,
  code: string
): Promise<{
  success: boolean
  token?: string
  expiresIn?: number
  error?: string
}> {
  if (!code || typeof code !== 'string') {
    return { success: false, error: 'Kode OTP wajib diisi' }
  }

  const phone = await getSuperadminPhone(userId)
  if (!phone) {
    return {
      success: false,
      error: 'Nomor WhatsApp Superadmin tidak ditemukan',
    }
  }

  const validation = await validateOtpRecord({
    identifier: phone,
    code: code.trim(),
    purpose: 'ADMIN_ACTION' as OtpPurpose,
  })

  if (!validation.valid || !validation.otpToken) {
    let error = 'Kode OTP tidak valid'
    if (validation.error === 'NOT_FOUND') {
      error = 'Kode OTP belum diminta atau sudah tidak berlaku'
    } else if (validation.error === 'EXPIRED') {
      error = 'Kode OTP telah kadaluarsa. Silakan minta kode baru.'
    } else if (validation.error === 'MAX_ATTEMPTS_EXCEEDED') {
      error = 'Terlalu banyak percobaan salah. Silakan minta kode baru.'
    } else if (validation.error === 'INVALID_CODE') {
      error = `Kode OTP salah. Sisa kesempatan: ${validation.attemptsLeft ?? 0} kali.`
    }
    return { success: false, error }
  }

  await consumeOtpRecord(validation.otpToken.id)
  const token = issueStepUpToken(userId)

  return {
    success: true,
    token,
    expiresIn: STEPUP_GRANT_TTL_SECONDS,
  }
}

/**
 * Penjaga gerbang untuk route handler:
 * Jika aktor adalah SUPER_ADMIN dan sedang menjalankan mutasi data,
 * periksa apakah sudah memiliki step-up token yang valid.
 */
export async function checkSuperadminStepUp(
  req: NextRequest,
  actorRole: string | undefined,
  actorUserId: string | undefined
): Promise<
  | { allowed: true }
  | {
      allowed: false
      status: 403
      code: 'STEP_UP_REQUIRED'
      message: string
      maskedPhone: string | null
    }
> {
  // Hanya Superadmin yang wajib step-up verification via WhatsApp
  if (actorRole !== 'SUPER_ADMIN') {
    return { allowed: true }
  }

  if (!actorUserId) {
    return {
      allowed: false,
      status: 403,
      code: 'STEP_UP_REQUIRED',
      message: 'Sesi Superadmin tidak valid',
      maskedPhone: null,
    }
  }

  // Ambil token dari header atau cookie
  const headerToken = req.headers.get('x-admin-stepup-token')
  const cookieToken = req.cookies.get('ag_admin_stepup')?.value
  const token = headerToken || cookieToken

  const isValid = verifyStepUpToken(token, actorUserId)
  if (isValid) {
    return { allowed: true }
  }

  const phone = await getSuperadminPhone(actorUserId)
  return {
    allowed: false,
    status: 403,
    code: 'STEP_UP_REQUIRED',
    message:
      'Aksi Superadmin memerlukan otorisasi kode OTP WhatsApp melalui OpenWA',
    maskedPhone: phone ? maskPhoneNumber(phone) : null,
  }
}
