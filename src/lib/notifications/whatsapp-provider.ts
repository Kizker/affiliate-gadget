import crypto from 'crypto'
import { normalizePhone, isValidIndonesianPhone } from './phone-normalizer'
import { NotificationResult } from './types'

export interface SendWhatsAppOptions {
  priority?: 'otp' | 'transactional'
}

interface QueuedWhatsAppJob {
  id: string
  priority: 'otp' | 'transactional'
  execute: () => Promise<NotificationResult>
  resolve: (result: NotificationResult) => void
}

// ── Process-wide Anti-Spam Queue & Self-Healing State ──────────────────────
const openWaQueue: QueuedWhatsAppJob[] = []
let isProcessingQueue = false
let lastOpenWaSendAt = 0
let autoReconnectCount = 0
let lastOpenWaError: string | null = null
let lastOpenWaSuccessAt: string | null = null
let staleConnectingSince: number | null = null

// Track outbound timestamps (rolling 1-hour window) to protect sender reputation
const otpSentTimestamps: number[] = []
const transactionalSentTimestamps: number[] = []

// Short-window duplicate guard (15s) & per-recipient burst cap (max 4 msgs / 10 mins)
const recentSendFingerprints = new Map<string, number>()
const perRecipientWindow = new Map<string, number[]>()

const ONE_HOUR_MS = 60 * 60 * 1000
const TEN_MIN_MS = 10 * 60 * 1000
const DUPLICATE_GUARD_MS = 15_000
const MAX_PER_RECIPIENT_10MIN = 4
const STUCK_SESSION_THRESHOLD_MS = 15_000

function pruneRollingWindows(now: number) {
  while (
    otpSentTimestamps.length > 0 &&
    now - otpSentTimestamps[0] > ONE_HOUR_MS
  ) {
    otpSentTimestamps.shift()
  }
  while (
    transactionalSentTimestamps.length > 0 &&
    now - transactionalSentTimestamps[0] > ONE_HOUR_MS
  ) {
    transactionalSentTimestamps.shift()
  }
  for (const [key, ts] of recentSendFingerprints.entries()) {
    if (now - ts > DUPLICATE_GUARD_MS) {
      recentSendFingerprints.delete(key)
    }
  }
  for (const [phone, list] of perRecipientWindow.entries()) {
    const fresh = list.filter((ts) => now - ts <= TEN_MIN_MS)
    if (fresh.length === 0) {
      perRecipientWindow.delete(phone)
    } else {
      perRecipientWindow.set(phone, fresh)
    }
  }
}

function getMaxTransactionalPerHour(): number {
  // Default 0 = Mode Eksklusif OTP (notifikasi order/non-OTP dialihkan ke Email saja agar nomor WA aman dari spam review)
  const parsed = parseInt(
    process.env.OPENWA_MAX_TRANSACTIONAL_PER_HOUR || '0',
    10
  )
  return Number.isNaN(parsed) ? 0 : Math.max(0, parsed)
}

function randomJitterMs(minMs: number, maxMs: number): number {
  return Math.floor(minMs + Math.random() * (maxMs - minMs))
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function detectMessagePriority(
  message: string,
  explicit?: 'otp' | 'transactional'
): 'otp' | 'transactional' {
  if (explicit) return explicit
  const lower = message.toLowerCase()
  if (
    lower.includes('otp') ||
    lower.includes('kode verifikasi') ||
    lower.includes('kode keamanan')
  ) {
    return 'otp'
  }
  return 'transactional'
}

export function getOpenWaQueueMetrics() {
  const now = Date.now()
  pruneRollingWindows(now)
  return {
    pendingOtp: openWaQueue.filter((j) => j.priority === 'otp').length,
    pendingTransactional: openWaQueue.filter(
      (j) => j.priority === 'transactional'
    ).length,
    sentOtpLastHour: otpSentTimestamps.length,
    sentTransactionalLastHour: transactionalSentTimestamps.length,
    maxTransactionalPerHour: getMaxTransactionalPerHour(),
    autoReconnectCount,
    lastError: lastOpenWaError,
    lastSuccessAt: lastOpenWaSuccessAt,
  }
}

function enqueueOpenWaJob(
  priority: 'otp' | 'transactional',
  execute: () => Promise<NotificationResult>
): Promise<NotificationResult> {
  return new Promise((resolve) => {
    const job: QueuedWhatsAppJob = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      priority,
      execute,
      resolve,
    }

    if (priority === 'otp') {
      // Priority lane: insert OTP ahead of any waiting transactional notifications
      const firstTransactionalIdx = openWaQueue.findIndex(
        (j) => j.priority === 'transactional'
      )
      if (firstTransactionalIdx === -1) {
        openWaQueue.push(job)
      } else {
        openWaQueue.splice(firstTransactionalIdx, 0, job)
      }
    } else {
      openWaQueue.push(job)
    }

    void processOpenWaQueue()
  })
}

async function processOpenWaQueue(): Promise<void> {
  if (isProcessingQueue) return
  isProcessingQueue = true

  try {
    while (openWaQueue.length > 0) {
      const job = openWaQueue.shift()!

      // Enforce human-like randomized pacing between consecutive outbound messages (1.8-3.5s for OTP)
      if (lastOpenWaSendAt > 0) {
        const minGap =
          job.priority === 'otp'
            ? randomJitterMs(1800, 3500)
            : randomJitterMs(4000, 7000)
        const elapsed = Date.now() - lastOpenWaSendAt
        if (elapsed < minGap) {
          await sleep(minGap - elapsed)
        }
      }

      try {
        const result = await job.execute()
        lastOpenWaSendAt = Date.now()
        if (result.success) {
          lastOpenWaSuccessAt = new Date().toISOString()
          lastOpenWaError = null
          if (job.priority === 'otp') {
            otpSentTimestamps.push(lastOpenWaSendAt)
          } else {
            transactionalSentTimestamps.push(lastOpenWaSendAt)
          }
        } else if (result.errorMessage) {
          lastOpenWaError = result.errorMessage
        }
        job.resolve(result)
      } catch (err: any) {
        const errorMessage =
          err?.message || 'Gagal memproses antrean WhatsApp OpenWA'
        lastOpenWaError = errorMessage
        job.resolve({
          success: false,
          provider: 'OPENWA',
          errorMessage,
        })
      }
    }
  } finally {
    isProcessingQueue = false
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timeoutId)
  }
}

/**
 * Resolve an active OpenWA session and self-heal (start/restart + wait) if dead or stuck.
 */
export async function ensureOpenWaSessionReady(
  openwaUrl: string,
  openwaApiKey: string,
  preferredSessionId = '',
  forceRestart = false
): Promise<{
  sessionId: string | null
  status: string
  error?: string
}> {
  const headers = { 'X-API-Key': openwaApiKey }

  const listSessions = async (): Promise<any[]> => {
    const res = await fetchWithTimeout(
      `${openwaUrl}/api/sessions`,
      { headers, cache: 'no-store' },
      7000
    )
    if (!res.ok) throw new Error(`OpenWA sessions HTTP ${res.status}`)
    const json = await res.json()
    return Array.isArray(json) ? json : []
  }

  const sessions = await listSessions()
  const target =
    sessions.find(
      (s: any) => s.status === 'connected' || s.status === 'ready'
    ) ||
    (preferredSessionId
      ? sessions.find((s: any) => s.id === preferredSessionId)
      : null) ||
    sessions[0]

  if (!target?.id) {
    return {
      sessionId: null,
      status: 'missing',
      error: 'Sesi WhatsApp Gateway (OpenWA) belum dibuat',
    }
  }

  const isHealthy = (status: string) =>
    status === 'connected' || status === 'ready'

  if (!forceRestart && isHealthy(target.status)) {
    staleConnectingSince = null
    return { sessionId: target.id, status: target.status }
  }

  // Detect stuck transitional states (starting / authenticating / reconnecting)
  const transitionalStatuses = ['starting', 'authenticating', 'reconnecting']
  const deadStatuses = ['created', 'stopped', 'disconnected', 'failed']
  const now = Date.now()

  let shouldRestart = forceRestart || deadStatuses.includes(target.status)

  if (transitionalStatuses.includes(target.status)) {
    if (!staleConnectingSince) {
      staleConnectingSince = now
    }
    if (now - staleConnectingSince >= STUCK_SESSION_THRESHOLD_MS) {
      shouldRestart = true
    }
  } else {
    staleConnectingSince = null
  }

  if (shouldRestart) {
    autoReconnectCount += 1
    console.warn(
      `[OPENWA Auto-Heal] Recovering session ${target.id} (status: ${target.status}, forceRestart: ${forceRestart})`
    )

    if (forceRestart || transitionalStatuses.includes(target.status)) {
      await fetchWithTimeout(
        `${openwaUrl}/api/sessions/${target.id}/stop`,
        { method: 'POST', headers },
        6000
      ).catch(() => {})
      await sleep(700)
    }

    await fetchWithTimeout(
      `${openwaUrl}/api/sessions/${target.id}/start`,
      { method: 'POST', headers },
      8000
    ).catch(() => {})

    staleConnectingSince = Date.now()
  }

  // Wait briefly (up to ~7.2s) for Baileys socket to finish reconnecting
  for (let attempt = 0; attempt < 6; attempt++) {
    await sleep(1200)
    try {
      const refreshed = await listSessions()
      const current =
        refreshed.find((s: any) => s.id === target.id) || refreshed[0]
      if (current && isHealthy(current.status)) {
        staleConnectingSince = null
        return { sessionId: current.id, status: current.status }
      }
      if (current?.status === 'qr_ready') {
        return {
          sessionId: current.id,
          status: 'qr_ready',
          error:
            'Sesi WhatsApp terputus dan memerlukan scan QR ulang di Dashboard Admin WhatsApp',
        }
      }
    } catch {
      // continue polling until attempts exhausted
    }
  }

  return {
    sessionId: target.id,
    status: target.status,
    error: `Sesi WhatsApp belum siap (status: ${target.status})`,
  }
}

async function sendViaOpenWaOnce(
  openwaUrl: string,
  openwaApiKey: string,
  sessionId: string,
  chatId: string,
  message: string
): Promise<NotificationResult> {
  const openwaRes = await fetchWithTimeout(
    `${openwaUrl}/api/sessions/${sessionId}/messages/send-text`,
    {
      method: 'POST',
      headers: {
        'X-API-Key': openwaApiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chatId,
        text: message,
      }),
    },
    15000
  )

  const openwaData = await openwaRes.json().catch(() => null)
  if (
    openwaRes.ok &&
    !openwaData?.error &&
    (openwaData?.id || openwaData?.messageId || !openwaData?.statusCode)
  ) {
    return {
      success: true,
      provider: 'OPENWA',
      messageId:
        openwaData?.id || openwaData?.messageId || `openwa-${Date.now()}`,
      cost: 0,
    }
  }

  const errMsg =
    openwaData?.message ||
    openwaData?.error ||
    `OpenWA HTTP ${openwaRes.status}`
  console.warn('[OPENWA Response]:', openwaData)
  return {
    success: false,
    provider: 'OPENWA',
    errorMessage: errMsg,
  }
}

export async function sendWhatsApp(
  to: string,
  message: string,
  options?: SendWhatsAppOptions
): Promise<NotificationResult> {
  const normalizedTo = normalizePhone(to)

  if (!isValidIndonesianPhone(normalizedTo)) {
    return {
      success: false,
      provider: 'ZENZIVA',
      errorMessage: `Nomor telepon tidak valid untuk Indonesia: ${to}`,
    }
  }

  const isMock =
    process.env.NOTIFICATION_MOCK_MODE === 'true' ||
    process.env.WA_MOCK_MODE === 'true' ||
    process.env.NODE_ENV === 'test' ||
    Boolean(process.env.VITEST)

  if (isMock) {
    console.log(`\n================== [MOCK WHATSAPP OTP] ==================`)
    console.log(`📱 Penerima : ${normalizedTo}`)
    console.log(`💬 Pesan    :\n${message}`)
    console.log(`=========================================================\n`)
    return {
      success: true,
      provider: 'MOCK_WA',
      messageId: `mock-wa-${Date.now()}`,
    }
  }

  const priority = detectMessagePriority(message, options?.priority)

  // 0. Optional Official Primary: Meta WhatsApp Business Cloud API (Zero Ban Risk SLA)
  const metaWaToken = process.env.META_WA_ACCESS_TOKEN
  const metaWaPhoneId = process.env.META_WA_PHONE_NUMBER_ID
  if (metaWaToken && metaWaPhoneId) {
    try {
      const metaRes = await fetchWithTimeout(
        `https://graph.facebook.com/v21.0/${metaWaPhoneId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${metaWaToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: normalizedTo,
            type: 'text',
            text: { preview_url: false, body: message },
          }),
        },
        12000
      )
      const metaData = await metaRes.json().catch(() => null)
      if (metaRes.ok && metaData?.messages?.[0]?.id) {
        return {
          success: true,
          provider: 'META_CLOUD_WA',
          messageId: metaData.messages[0].id,
          cost: 0,
        }
      }
      console.warn('[META CLOUD WA Response]:', metaData)
    } catch (metaErr) {
      console.error('[META CLOUD WA Error]:', metaErr)
    }
  }

  // 1. Primary Self-Hosted: OpenWA Gateway with Priority Queue, Anti-Spam Pacing & Auto-Heal
  const openwaUrl = process.env.OPENWA_URL || 'http://openwa:2785'
  const openwaApiKey = process.env.OPENWA_API_KEY || ''
  const openwaSessionId = process.env.OPENWA_SESSION_ID || ''
  let openwaLastError: string | null = null

  if (openwaApiKey) {
    const now = Date.now()
    pruneRollingWindows(now)

    // Guard 1: Short-window duplicate blast prevention (identical text to same recipient within 10s)
    const fingerprint = crypto
      .createHash('sha1')
      .update(`${normalizedTo}:${message}`)
      .digest('hex')
    const prevSent = recentSendFingerprints.get(fingerprint)
    if (prevSent && now - prevSent < DUPLICATE_GUARD_MS) {
      return {
        success: true,
        provider: 'OPENWA',
        messageId: `openwa-dedup-${now}`,
        cost: 0,
      }
    }

    // Guard 1b: Per-recipient anti-spam burst cap (max 4 messages per 10 mins per phone)
    const recipientHistory = perRecipientWindow.get(normalizedTo) || []
    if (recipientHistory.length >= MAX_PER_RECIPIENT_10MIN) {
      return {
        success: false,
        provider: 'OPENWA',
        errorMessage:
          'Terlalu banyak permintaan OTP ke nomor ini. Mohon tunggu beberapa menit sebelum mencoba lagi.',
      }
    }

    // Guard 2: Protect OTP sender reputation by blocking/capping non-OTP transactional messages
    const maxTransPerHour = getMaxTransactionalPerHour()
    if (
      priority === 'transactional' &&
      transactionalSentTimestamps.length >= maxTransPerHour
    ) {
      console.warn(
        `[OPENWA Anti-Spam] Notifikasi non-OTP dilewati (${transactionalSentTimestamps.length}/${maxTransPerHour}/jam) — OpenWA dikhususkan untuk OTP.`
      )
      return {
        success: false,
        provider: 'OPENWA',
        errorMessage:
          'WhatsApp Gateway dikhususkan untuk OTP. Notifikasi pesanan dikirim melalui Email.',
      }
    }

    const openWaResult = await enqueueOpenWaJob(priority, async () => {
      try {
        const chatId = `${normalizedTo}@c.us`
        const ready = await ensureOpenWaSessionReady(
          openwaUrl,
          openwaApiKey,
          openwaSessionId,
          false
        )

        if (!ready.sessionId || ready.status === 'qr_ready') {
          return {
            success: false,
            provider: 'OPENWA',
            errorMessage:
              ready.error || 'Sesi WhatsApp Gateway (OpenWA) belum aktif',
          }
        }

        const firstAttempt = await sendViaOpenWaOnce(
          openwaUrl,
          openwaApiKey,
          ready.sessionId,
          chatId,
          message
        )
        if (firstAttempt.success) {
          recentSendFingerprints.set(fingerprint, Date.now())
          perRecipientWindow.set(normalizedTo, [
            ...(perRecipientWindow.get(normalizedTo) || []),
            Date.now(),
          ])
          return firstAttempt
        }

        // Auto-Heal Retry: force session recovery once if send failed (e.g., idle stale socket)
        console.warn(
          `[OPENWA Retry] Attempt 1 gagal (${firstAttempt.errorMessage}), mencoba auto-reconnect & kirim ulang...`
        )
        const recovered = await ensureOpenWaSessionReady(
          openwaUrl,
          openwaApiKey,
          ready.sessionId,
          true
        )

        if (!recovered.sessionId || recovered.status === 'qr_ready') {
          return {
            success: false,
            provider: 'OPENWA',
            errorMessage: recovered.error || firstAttempt.errorMessage,
          }
        }

        const secondAttempt = await sendViaOpenWaOnce(
          openwaUrl,
          openwaApiKey,
          recovered.sessionId,
          chatId,
          message
        )
        if (secondAttempt.success) {
          recentSendFingerprints.set(fingerprint, Date.now())
          perRecipientWindow.set(normalizedTo, [
            ...(perRecipientWindow.get(normalizedTo) || []),
            Date.now(),
          ])
        }
        return secondAttempt
      } catch (openwaErr: any) {
        const errMsg =
          openwaErr?.message || 'Tidak dapat terhubung ke OpenWA gateway'
        console.error('[OPENWA Error]:', openwaErr)
        return {
          success: false,
          provider: 'OPENWA',
          errorMessage: errMsg,
        }
      }
    })

    if (openWaResult.success) {
      return openWaResult
    }
    openwaLastError = openWaResult.errorMessage || null
  }

  // 2. Secondary: Fonnte WhatsApp Gateway API
  const fonnteToken = process.env.FONNTE_TOKEN
  if (fonnteToken) {
    try {
      const fonnteRes = await fetchWithTimeout(
        'https://api.fonnte.com/send',
        {
          method: 'POST',
          headers: {
            Authorization: fonnteToken,
          },
          body: new URLSearchParams({
            target: normalizedTo,
            message: message,
            countryCode: '62',
          }),
        },
        10000
      )
      const fonnteData = await fonnteRes.json().catch(() => null)
      if (
        fonnteRes.ok &&
        (fonnteData?.status === true ||
          fonnteData?.status === 'true' ||
          fonnteData?.status === 1)
      ) {
        return {
          success: true,
          provider: 'FONNTE',
          messageId: fonnteData.id?.[0] || `fonnte-${Date.now()}`,
          cost: 0,
        }
      }
      console.warn('[FONNTE WA Response]:', fonnteData)
    } catch (fonnteErr) {
      console.error('[FONNTE WA Error]:', fonnteErr)
    }
  }

  // 3. Support Wablas WhatsApp Gateway API
  const wablasToken = process.env.WABLAS_TOKEN
  const wablasServer = process.env.WABLAS_SERVER || 'https://pati.wablas.com'
  if (wablasToken) {
    try {
      const wablasRes = await fetchWithTimeout(
        `${wablasServer}/api/send-message`,
        {
          method: 'POST',
          headers: {
            Authorization: wablasToken,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            phone: normalizedTo,
            message: message,
          }),
        },
        10000
      )
      const wablasData = await wablasRes.json().catch(() => null)
      if (
        wablasRes.ok &&
        (wablasData?.status === true || wablasData?.status === 'success')
      ) {
        return {
          success: true,
          provider: 'WABLAS',
          messageId:
            wablasData.data?.messages?.[0]?.id || `wablas-${Date.now()}`,
          cost: 0,
        }
      }
      console.warn('[WABLAS WA Response]:', wablasData)
    } catch (wablasErr) {
      console.error('[WABLAS WA Error]:', wablasErr)
    }
  }

  // 4. Support Zenziva WhatsApp Gateway API
  const userkey = process.env.ZENZIVA_USERKEY
  const passkey = process.env.ZENZIVA_PASSKEY
  const apiUrl =
    process.env.ZENZIVA_WA_URL ||
    'https://console.zenziva.net/wareguler/api/sendWA/'

  if (!userkey || !passkey) {
    if (openwaLastError) {
      return {
        success: false,
        provider: 'OPENWA',
        errorMessage: openwaLastError,
      }
    }
    console.error(
      '[WA GATEWAY] Kredensial gateway belum dikonfigurasi (OPENWA_API_KEY / FONNTE_TOKEN / ZENZIVA_USERKEY)'
    )
    return {
      success: false,
      provider: 'ZENZIVA',
      errorMessage: 'Kredensial WhatsApp gateway belum dikonfigurasi',
    }
  }

  try {
    const response = await fetchWithTimeout(
      apiUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userkey,
          passkey,
          to: normalizedTo,
          message,
        }),
      },
      10000
    )

    const data = await response.json().catch(() => null)

    if (
      response.ok &&
      data &&
      (data.status === '1' || data.status === 1 || data.status === true)
    ) {
      return {
        success: true,
        provider: 'ZENZIVA',
        messageId: data.messageId || data.id || `zenziva-wa-${Date.now()}`,
        cost: 0,
      }
    }

    const errorMsg =
      data?.text ||
      data?.message ||
      `Zenziva WhatsApp error (HTTP ${response.status})`
    console.error(`[ZENZIVA WA FAILED] To: ${normalizedTo} | ${errorMsg}`)
    return {
      success: false,
      provider: 'ZENZIVA',
      errorMessage: errorMsg,
    }
  } catch (error: unknown) {
    const errMsg =
      error instanceof Error
        ? error.message
        : 'Network error saat mengirim WhatsApp'
    console.error(`[ZENZIVA WA EXCEPTION] To: ${normalizedTo} | ${errMsg}`)
    return {
      success: false,
      provider: 'ZENZIVA',
      errorMessage: errMsg,
    }
  }
}
