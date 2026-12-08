import fs from 'fs'
import path from 'path'
import os from 'os'
import crypto from 'crypto'

export type OtpPurpose =
  | 'LOGIN'
  | 'CHANGE_PASSWORD'
  | 'CHANGE_EMAIL'
  | 'CHANGE_PHONE'

interface StoredLoginOtp {
  code?: string // Legacy only; never persisted on new writes
  codeHash?: string // HMAC-SHA256 hex digest of salted OTP
  salt?: string
  phone: string
  expiresAt: number
  attempts: number
  purpose?: OtpPurpose
}

function getOtpHashSecret(): string {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'FATAL: AUTH_SECRET atau NEXTAUTH_SECRET wajib dikonfigurasi di production untuk hashing OTP'
      )
    }
    return 'affiliate-gadget-otp-hmac-dev-key'
  }
  return secret
}

function hashOtpCode(code: string, salt: string): string {
  return crypto
    .createHmac('sha256', getOtpHashSecret())
    .update(`${salt}:${code}`)
    .digest('hex')
}

interface TwoFactorData {
  enabledUsers: Record<string, boolean> // userId or email -> boolean
  otps: Record<string, StoredLoginOtp> // key -> StoredLoginOtp
}

// Ensure .data folder exists for persistence
const DEFAULT_DATA_DIR = path.join(process.cwd(), '.data')
let activeDataDir = DEFAULT_DATA_DIR

function getDataDir(): string {
  try {
    if (!fs.existsSync(activeDataDir)) {
      fs.mkdirSync(activeDataDir, { recursive: true })
    }
    const testFile = path.join(activeDataDir, `.test-write-${process.pid}`)
    fs.writeFileSync(testFile, 'ok', 'utf-8')
    fs.unlinkSync(testFile)
    return activeDataDir
  } catch {
    const fallbackDir = path.join(os.tmpdir(), 'affiliate-gadget-data')
    try {
      if (!fs.existsSync(fallbackDir)) {
        fs.mkdirSync(fallbackDir, { recursive: true })
      }
    } catch {}
    activeDataDir = fallbackDir
    return activeDataDir
  }
}

function getStorageFile(): string {
  const workerId = process.env.VITEST_POOL_ID || process.env.VITEST_WORKER_ID
  const dir = getDataDir()
  if (workerId !== undefined) {
    return path.join(dir, `two-factor-store-test-${workerId}.json`)
  }
  return path.join(dir, 'two-factor-store.json')
}

// In-memory cache synced with disk
let cachedData: TwoFactorData = { enabledUsers: {}, otps: {} }

function loadData(): TwoFactorData {
  const dataFile = getStorageFile()
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (fs.existsSync(dataFile)) {
        const content = fs.readFileSync(dataFile, 'utf-8')
        if (content.trim()) {
          const parsed = JSON.parse(content)
          if (!parsed || typeof parsed !== 'object') {
            cachedData = { enabledUsers: {}, otps: {} }
          } else {
            if (
              !parsed.enabledUsers ||
              typeof parsed.enabledUsers !== 'object'
            ) {
              parsed.enabledUsers = {}
            }
            if (!parsed.otps || typeof parsed.otps !== 'object') {
              parsed.otps = {}
            }
            cachedData = parsed
          }
          return cachedData
        }
      }
      if (!cachedData || typeof cachedData !== 'object') {
        cachedData = { enabledUsers: {}, otps: {} }
      }
      if (!cachedData.enabledUsers) cachedData.enabledUsers = {}
      if (!cachedData.otps) cachedData.otps = {}
      return cachedData
    } catch {
      if (attempt === 2) {
        if (!cachedData || typeof cachedData !== 'object') {
          cachedData = { enabledUsers: {}, otps: {} }
        }
        if (!cachedData.enabledUsers) cachedData.enabledUsers = {}
        if (!cachedData.otps) cachedData.otps = {}
        return cachedData
      }
    }
  }
  if (!cachedData || typeof cachedData !== 'object') {
    cachedData = { enabledUsers: {}, otps: {} }
  }
  if (!cachedData.enabledUsers) cachedData.enabledUsers = {}
  if (!cachedData.otps) cachedData.otps = {}
  return cachedData
}

function saveData(data: TwoFactorData) {
  cachedData = data
  const dataFile = getStorageFile()
  try {
    const tempFile = `${dataFile}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`
    fs.writeFileSync(tempFile, JSON.stringify(data, null, 2), 'utf-8')
    fs.renameSync(tempFile, dataFile)
  } catch {
    try {
      fs.writeFileSync(dataFile, JSON.stringify(data, null, 2), 'utf-8')
    } catch (writeErr) {
      console.warn('Notice saving two-factor-store, kept in-memory:', writeErr)
    }
  }
}

cachedData = loadData()

/**
 * Checks if 2FA is enabled for a given user ID or email.
 */
export function is2FaEnabled(userIdOrEmail: string): boolean {
  if (!userIdOrEmail) return false
  const data = loadData()
  return !!data.enabledUsers[userIdOrEmail.toLowerCase()]
}

/**
 * Sets the 2FA enabled status for a given user ID and/or email.
 */
export function set2FaEnabled(
  userId: string,
  email: string | null | undefined,
  enabled: boolean
) {
  const data = loadData()
  if (userId) {
    data.enabledUsers[userId.toLowerCase()] = enabled
  }
  if (email) {
    data.enabledUsers[email.toLowerCase()] = enabled
  }
  cachedData = data
  saveData(data)
}

/**
 * Normalizes phone number to international / WhatsApp format (62...)
 */
export function normalizePhoneForWhatsApp(rawPhone: string): string {
  let cleaned = rawPhone.replace(/[^0-9]/g, '')
  if (cleaned.startsWith('0')) {
    cleaned = '62' + cleaned.slice(1)
  }
  return cleaned
}

function getOtpMessage(code: string, purpose: OtpPurpose): string {
  let label = 'Login'
  if (purpose === 'CHANGE_PASSWORD') label = 'Ganti Kata Sandi'
  if (purpose === 'CHANGE_EMAIL') label = 'Ganti Alamat Email'
  if (purpose === 'CHANGE_PHONE') label = 'Ganti Nomor Telepon'

  const refCode = crypto.randomBytes(2).toString('hex').toUpperCase()
  const greetings = ['Halo Kak,', 'Hai Kak,', 'Halo,']
  const closings = [
    'Jangan bagikan kode ini kepada siapa pun demi keamanan akun Anda.',
    'Kode ini bersifat rahasia, mohon tidak dibagikan ke pihak mana pun.',
    'Demi keamanan akun, jangan berikan kode ini kepada siapa pun.',
  ]
  const pickIdx = parseInt(code.slice(-1), 10) || 0
  const greeting = greetings[pickIdx % greetings.length]
  const closing = closings[pickIdx % closings.length]

  return `*AFFILIATE GADGET* - Verifikasi ${label}

${greeting}
Kode OTP WhatsApp Anda untuk ${label}:

Kode OTP: *${code}*

Berlaku 5 menit. ${closing}
(Ref: ${refCode})`
}

/**
 * Generates a fresh 6-digit WhatsApp OTP for a specific purpose (LOGIN, CHANGE_PASSWORD, CHANGE_EMAIL, CHANGE_PHONE).
 */
export function createWhatsAppOtp(
  identifier: string,
  phone: string,
  purpose: OtpPurpose = 'LOGIN',
  customCode?: string,
  skipAutoDispatch = false
): {
  code: string
  whatsappUrl: string
  expiresInSeconds: number
  message: string
} {
  const code = customCode || crypto.randomInt(100000, 1000000).toString()
  const data = loadData()
  if (!data.otps) data.otps = {}
  const cleanId = identifier.toLowerCase()
  const scopedKey = `${cleanId}:${purpose}`

  const salt = crypto.randomBytes(16).toString('hex')
  const otpRecord: StoredLoginOtp = {
    codeHash: hashOtpCode(code, salt),
    salt,
    phone,
    expiresAt: Date.now() + 5 * 60 * 1000, // 5 mins
    attempts: 0,
    purpose,
  }

  data.otps[scopedKey] = otpRecord
  // Maintain backward-compatibility for login
  if (purpose === 'LOGIN') {
    data.otps[cleanId] = otpRecord
  }

  saveData(data)
  cachedData = data

  const normalizedPhone = normalizePhoneForWhatsApp(phone)
  const message = getOtpMessage(code, purpose)
  const whatsappUrl = `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`

  // Dispatch automated WhatsApp message via Zenziva/OpenWA provider (if not handled by awaited caller)
  if (phone && !skipAutoDispatch) {
    import('@/lib/notifications/whatsapp-provider')
      .then(({ sendWhatsApp }) => {
        sendWhatsApp(normalizedPhone, message).catch((err) =>
          console.error('[TWO-FACTOR-STORE WHATSAPP DISPATCH ERROR]:', err)
        )
      })
      .catch(() => {})
  }

  return {
    code,
    whatsappUrl,
    expiresInSeconds: 300,
    message,
  }
}

/**
 * Generates a 6-digit OTP and awaits actual WhatsApp gateway delivery.
 * Returns `sent: false` with `errorMessage` if WhatsApp dispatch fails so callers
 * never falsely claim the OTP was delivered.
 */
export async function createAndSendWhatsAppOtp(
  identifier: string,
  phone: string,
  purpose: OtpPurpose = 'LOGIN',
  customCode?: string
): Promise<{
  code: string
  whatsappUrl: string
  expiresInSeconds: number
  message: string
  sent: boolean
  provider?: string
  errorMessage?: string
}> {
  const otpData = createWhatsAppOtp(
    identifier,
    phone,
    purpose,
    customCode,
    true
  )
  const normalizedPhone = normalizePhoneForWhatsApp(phone)

  try {
    const { sendWhatsApp } =
      await import('@/lib/notifications/whatsapp-provider')
    const waResult = await sendWhatsApp(normalizedPhone, otpData.message)

    if (!waResult.success) {
      // Hapus OTP yang gagal dikirim agar tidak menyisakan token usang
      const data = loadData()
      if (data.otps) {
        delete data.otps[`${identifier.toLowerCase()}:${purpose}`]
        saveData(data)
      }
      return {
        ...otpData,
        sent: false,
        provider: waResult.provider,
        errorMessage:
          waResult.errorMessage || 'Layanan WhatsApp gagal mengirim kode OTP',
      }
    }

    return {
      ...otpData,
      sent: true,
      provider: waResult.provider,
    }
  } catch (err: any) {
    console.error('[CREATE_AND_SEND_WHATSAPP_OTP ERROR]:', err)
    return {
      ...otpData,
      sent: false,
      errorMessage:
        err?.message || 'Terjadi kendala saat menghubungi WhatsApp gateway',
    }
  }
}

/**
 * Backward compatible alias for login OTP creation.
 */
export function createLoginOtp(
  email: string,
  phone: string,
  customCode?: string
): {
  code: string
  whatsappUrl: string
  expiresInSeconds: number
} {
  const result = createWhatsAppOtp(email, phone, 'LOGIN', customCode)
  return {
    code: result.code,
    whatsappUrl: result.whatsappUrl,
    expiresInSeconds: result.expiresInSeconds,
  }
}

/**
 * Verifies a WhatsApp OTP code for a specific purpose.
 */
export function verifyWhatsAppOtp(
  identifier: string,
  inputOtp: string,
  purpose: OtpPurpose = 'LOGIN'
): { success: boolean; error?: string } {
  const data = loadData()
  const cleanId = identifier.toLowerCase()
  const scopedKey = `${cleanId}:${purpose}`
  const stored =
    data.otps[scopedKey] ||
    (purpose === 'LOGIN' ? data.otps[cleanId] : undefined)

  if (!stored) {
    return {
      success: false,
      error:
        'Kode OTP belum diminta atau sudah kadaluarsa. Silakan minta kode baru.',
    }
  }

  if (Date.now() > stored.expiresAt) {
    delete data.otps[scopedKey]
    if (purpose === 'LOGIN') delete data.otps[cleanId]
    saveData(data)
    return {
      success: false,
      error: 'Kode OTP telah kadaluarsa. Silakan minta kode baru.',
    }
  }

  if (stored.attempts >= 3) {
    delete data.otps[scopedKey]
    if (purpose === 'LOGIN') delete data.otps[cleanId]
    saveData(data)
    return {
      success: false,
      error:
        'Terlalu banyak percobaan salah. Silakan kirim ulang kode OTP baru.',
    }
  }

  const inputStr = inputOtp ? String(inputOtp).trim() : ''
  let isCodeMatch = false
  if (inputStr.length > 0) {
    if (stored.codeHash && stored.salt) {
      const candidateHash = hashOtpCode(inputStr, stored.salt)
      const aBuf = Buffer.from(candidateHash, 'utf-8')
      const bBuf = Buffer.from(stored.codeHash, 'utf-8')
      isCodeMatch =
        aBuf.length === bBuf.length && crypto.timingSafeEqual(aBuf, bBuf)
    } else if (stored.code) {
      const aBuf = Buffer.from(inputStr, 'utf-8')
      const bBuf = Buffer.from(stored.code, 'utf-8')
      isCodeMatch =
        aBuf.length === bBuf.length && crypto.timingSafeEqual(aBuf, bBuf)
    }
  }

  if (!isCodeMatch) {
    stored.attempts += 1
    saveData(data)
    const isEmail =
      cleanId.includes('@') || (stored.phone && stored.phone.includes('@'))
    const channelLabel = isEmail
      ? 'email'
      : purpose === 'CHANGE_PASSWORD' || purpose === 'CHANGE_PHONE'
        ? 'pesan WhatsApp'
        : 'pesan masuk'
    return {
      success: false,
      error: `Kode OTP tidak cocok. Periksa kembali ${channelLabel} Anda.`,
    }
  }

  // Verification successful: consume OTP
  delete data.otps[scopedKey]
  if (purpose === 'LOGIN') delete data.otps[cleanId]
  saveData(data)
  cachedData = data

  return { success: true }
}

/**
 * Clears OTPs for a given identifier, optionally scoped by purpose.
 */
export function clearOtp(identifier: string, purpose?: OtpPurpose) {
  const data = loadData()
  const cleanId = identifier.toLowerCase()
  if (purpose) {
    delete data.otps[`${cleanId}:${purpose}`]
    if (purpose === 'LOGIN') delete data.otps[cleanId]
  } else {
    delete data.otps[cleanId]
    delete data.otps[`${cleanId}:LOGIN`]
    delete data.otps[`${cleanId}:CHANGE_PASSWORD`]
    delete data.otps[`${cleanId}:CHANGE_EMAIL`]
  }
  saveData(data)
  cachedData = data
}

/**
 * Backward compatible alias for login OTP verification.
 */
export function verifyLoginOtp(
  email: string,
  inputOtp: string
): { success: boolean; error?: string } {
  return verifyWhatsAppOtp(email, inputOtp, 'LOGIN')
}

// In-memory 2FA clearance tickets (120s TTL) for server-side NextAuth authorization enforcement
const login2FaClearance = new Map<string, number>()

export function record2FaLoginClearance(email: string): void {
  login2FaClearance.set(email.toLowerCase().trim(), Date.now() + 120 * 1000)
}

export function consume2FaLoginClearance(email: string): boolean {
  const key = email.toLowerCase().trim()
  const exp = login2FaClearance.get(key)
  if (!exp) return false
  login2FaClearance.delete(key)
  return Date.now() <= exp
}
