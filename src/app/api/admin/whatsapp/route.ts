import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { getOpenWaQueueMetrics } from '@/lib/notifications/whatsapp-provider'

const OPENWA_URL = process.env.OPENWA_URL || 'http://openwa:2785'
const OPENWA_API_KEY = process.env.OPENWA_API_KEY || ''
const OPENWA_SESSION_ID = process.env.OPENWA_SESSION_ID || ''

// Track when a session has been stuck in starting/authenticating so we can auto-recover
let stuckTransitionalSince: number | null = null
const STUCK_TRANSITIONAL_LIMIT_MS = 25_000

async function fetchOpenWa(
  path: string,
  init: RequestInit = {},
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(`${OPENWA_URL}${path}`, {
      ...init,
      headers: {
        'X-API-Key': OPENWA_API_KEY,
        ...(init.headers || {}),
      },
      cache: 'no-store',
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timeoutId)
  }
}

async function resolveActiveSession(): Promise<any | null> {
  const res = await fetchOpenWa('/api/sessions')
  if (!res.ok) return null
  const sessions = await res.json()
  if (!Array.isArray(sessions) || sessions.length === 0) return null
  return (
    sessions.find(
      (s: any) => s.status === 'connected' || s.status === 'ready'
    ) ||
    (OPENWA_SESSION_ID
      ? sessions.find((s: any) => s.id === OPENWA_SESSION_ID)
      : null) ||
    sessions[0]
  )
}

export async function GET() {
  try {
    const session = await auth()
    if (session?.user?.role !== 'SUPER_ADMIN') {
      return NextResponse.json(
        { error: 'Hanya Superadmin yang dapat mengatur WhatsApp Gateway' },
        { status: 403 }
      )
    }

    // 1. Ambil daftar sesi dari OpenWA dengan timeout aman
    let activeSession: any = null
    try {
      activeSession = await resolveActiveSession()
    } catch (err) {
      console.error('[OpenWA Connect Error]:', err)
      return NextResponse.json({
        success: false,
        error: 'Tidak dapat terhubung ke service OpenWA gateway di port 2785',
        status: 'offline',
        queueMetrics: getOpenWaQueueMetrics(),
      })
    }

    // Jika belum ada sesi sama sekali, buatkan otomatis
    if (!activeSession) {
      try {
        const createRes = await fetchOpenWa('/api/sessions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'affiliate-gadget' }),
        })
        if (createRes.ok) {
          activeSession = await createRes.json()
        }
      } catch {}
    }

    if (!activeSession) {
      return NextResponse.json({
        success: false,
        error: 'Sesi OpenWA belum dapat dibuat',
        status: 'error',
        queueMetrics: getOpenWaQueueMetrics(),
      })
    }

    const deadStatuses = ['created', 'stopped', 'disconnected', 'failed']
    const transitionalStatuses = ['starting', 'authenticating', 'reconnecting']
    const isConnectedInitial =
      activeSession.status === 'connected' || activeSession.status === 'ready'

    if (isConnectedInitial) {
      stuckTransitionalSince = null
    } else if (deadStatuses.includes(activeSession.status)) {
      stuckTransitionalSince = Date.now()
      try {
        const startRes = await fetchOpenWa(
          `/api/sessions/${activeSession.id}/start`,
          { method: 'POST' }
        )
        if (startRes.ok) {
          activeSession = await startRes.json()
        }
      } catch (startErr) {
        console.warn('[OpenWA Start Error]:', startErr)
      }
    } else if (transitionalStatuses.includes(activeSession.status)) {
      const now = Date.now()
      if (!stuckTransitionalSince) {
        stuckTransitionalSince = now
      } else if (now - stuckTransitionalSince >= STUCK_TRANSITIONAL_LIMIT_MS) {
        // Auto-recover stuck starting/authenticating session so UI doesn't spin forever
        console.warn(
          `[OpenWA Watchdog] Sesi ${activeSession.id} terjebak di status "${activeSession.status}" > 25 detik. Menjalankan auto-restart...`
        )
        stuckTransitionalSince = now
        try {
          await fetchOpenWa(`/api/sessions/${activeSession.id}/stop`, {
            method: 'POST',
          }).catch(() => {})
          await new Promise((r) => setTimeout(r, 600))
          const restartRes = await fetchOpenWa(
            `/api/sessions/${activeSession.id}/start`,
            { method: 'POST' }
          )
          if (restartRes.ok) {
            activeSession = await restartRes.json()
          }
        } catch (watchdogErr) {
          console.warn('[OpenWA Watchdog Restart Error]:', watchdogErr)
        }
      }
    }

    const isConnected =
      activeSession.status === 'connected' || activeSession.status === 'ready'

    // Ambil QR Code hanya jika sesi belum terhubung dan tidak sedang sinkronisasi login
    let qrCode = null
    if (!isConnected && activeSession.status !== 'authenticating') {
      try {
        const qrRes = await fetchOpenWa(`/api/sessions/${activeSession.id}/qr`)
        if (qrRes.ok) {
          const qrData = await qrRes.json()
          qrCode = qrData.qrCode || null
          if (qrCode) {
            activeSession.status = 'qr_ready'
            stuckTransitionalSince = null
          }
        }
      } catch {}
    }

    return NextResponse.json({
      success: true,
      gateway: 'OPENWA',
      status: isConnected ? 'connected' : activeSession.status,
      phone: activeSession.phone || null,
      pushName: activeSession.pushName || null,
      sessionId: activeSession.id,
      qrCode,
      queueMetrics: getOpenWaQueueMetrics(),
    })
  } catch (error: any) {
    console.error('Error WhatsApp status:', error)
    return NextResponse.json(
      { error: 'Terjadi kesalahan internal pada layanan WhatsApp Gateway' },
      { status: 500 }
    )
  }
}

// POST - Tes Kirim WhatsApp atau Restart Sesi QR Code
export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    if (session?.user?.role !== 'SUPER_ADMIN') {
      return NextResponse.json(
        { error: 'Hanya Superadmin yang dapat mengatur WhatsApp Gateway' },
        { status: 403 }
      )
    }

    const body = await request.json()

    // Aksi 1: Restart sesi untuk memulihkan koneksi atau mendapatkan QR Code baru
    if (body.action === 'restart') {
      try {
        const resolved = await resolveActiveSession().catch(() => null)
        const targetId = resolved?.id || OPENWA_SESSION_ID

        if (!targetId) {
          const createRes = await fetchOpenWa('/api/sessions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'affiliate-gadget' }),
          })
          const created = await createRes.json().catch(() => null)
          return NextResponse.json({
            success: true,
            message: 'Sesi WhatsApp baru berhasil dibuat',
            data: created,
          })
        }

        await fetchOpenWa(`/api/sessions/${targetId}/stop`, {
          method: 'POST',
        }).catch(() => {})

        await new Promise((r) => setTimeout(r, 600))

        const startRes = await fetchOpenWa(`/api/sessions/${targetId}/start`, {
          method: 'POST',
        })
        const startData = await startRes.json().catch(() => null)
        stuckTransitionalSince = null

        return NextResponse.json({
          success: true,
          message: 'Sesi WhatsApp berhasil dimuat ulang',
          data: startData,
        })
      } catch (err: any) {
        console.error('[OpenWA Restart Error]:', err)
        return NextResponse.json(
          { error: 'Gagal memuat ulang sesi WhatsApp Gateway' },
          { status: 500 }
        )
      }
    }

    // Aksi 2: Tes Kirim WhatsApp
    const { targetPhone, message } = body
    if (!targetPhone || !message) {
      return NextResponse.json(
        { error: 'Nomor telepon tujuan dan pesan wajib diisi' },
        { status: 400 }
      )
    }

    const { sendWhatsApp } =
      await import('@/lib/notifications/whatsapp-provider')
    const result = await sendWhatsApp(targetPhone, message, { priority: 'otp' })

    return NextResponse.json({
      success: result.success,
      provider: result.provider,
      messageId: result.messageId,
      error: result.errorMessage || null,
    })
  } catch (error: any) {
    console.error('Error send test WhatsApp:', error)
    return NextResponse.json(
      { error: 'Terjadi kesalahan internal saat mengirim pesan uji WhatsApp' },
      { status: 500 }
    )
  }
}
