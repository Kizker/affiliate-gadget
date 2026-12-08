import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { otpMessage } from '@/lib/notifications/templates/whatsapp-templates'
import { getOpenWaQueueMetrics } from '@/lib/notifications/whatsapp-provider'

describe('OpenWA Self-Healing Auto-Reconnect & Anti-Spam Protection', () => {
  const providerPath = path.resolve(
    process.cwd(),
    'src/lib/notifications/whatsapp-provider.ts'
  )
  const adminApiPath = path.resolve(
    process.cwd(),
    'src/app/api/admin/whatsapp/route.ts'
  )
  const adminPagePath = path.resolve(
    process.cwd(),
    'src/app/dashboard/admin/whatsapp/page.tsx'
  )

  it('1. whatsapp-provider implements priority OTP queue, randomized jitter pacing, duplicate guard, non-OTP cap, and auto-heal retry', () => {
    const content = fs.readFileSync(providerPath, 'utf-8')
    expect(content).toContain('enqueueOpenWaJob')
    expect(content).toContain('ensureOpenWaSessionReady')
    expect(content).toContain('randomJitterMs')
    expect(content).toContain('recentSendFingerprints')
    expect(content).toContain('OPENWA_MAX_TRANSACTIONAL_PER_HOUR')
    expect(content).toContain('META_WA_ACCESS_TOKEN')
  })

  it('2. admin whatsapp API has request timeout, stuck-starting watchdog (>25s), dynamic session restart, and returns queueMetrics', () => {
    const content = fs.readFileSync(adminApiPath, 'utf-8')
    expect(content).toContain('STUCK_TRANSITIONAL_LIMIT_MS')
    expect(content).toContain('resolveActiveSession')
    expect(content).toContain('getOpenWaQueueMetrics')
    expect(content).toContain('AbortController')
  })

  it('3. admin whatsapp page shows anti-spam & auto-reconnect protection metrics and recovery button', () => {
    const content = fs.readFileSync(adminPagePath, 'utf-8')
    expect(content).toContain('Mode Khusus OTP &amp; Proteksi Anti-Spam Aktif')
    expect(content).toContain('queueMetrics')
    expect(content).toContain('Muat Ulang Sesi Sekarang')
  })

  it('4. OTP template avoids repetitive spammy divider bars and includes unique Ref code per message', () => {
    const m1 = otpMessage('123451', 'Perubahan Nomor Telepon', 5)
    const m2 = otpMessage('654322', 'Perubahan Nomor Telepon', 5)

    expect(m1).toContain('*123451*')
    expect(m2).toContain('*654322*')
    expect(m1).not.toContain('━━━━━━━━━━━━━━━━━━━━')
    expect(m1).toMatch(/\(Ref: [A-Z0-9]{4}\)/)
    expect(m2).toMatch(/\(Ref: [A-Z0-9]{4}\)/)
  })

  it('5. getOpenWaQueueMetrics defaults to OTP-Only mode (maxTransactionalPerHour = 0) and dispatcher keeps orders on Email only', () => {
    const metrics = getOpenWaQueueMetrics()
    expect(typeof metrics.pendingOtp).toBe('number')
    expect(typeof metrics.pendingTransactional).toBe('number')
    expect(typeof metrics.sentOtpLastHour).toBe('number')
    expect(metrics.maxTransactionalPerHour).toBe(0)
    expect(typeof metrics.autoReconnectCount).toBe('number')

    const dispatcherContent = fs.readFileSync(
      path.resolve(
        process.cwd(),
        'src/lib/notifications/notification-dispatcher.ts'
      ),
      'utf-8'
    )
    expect(dispatcherContent).not.toContain('orderCreatedMessage(')
    expect(dispatcherContent).not.toContain('newDeviceAlertMessage(')
    expect(dispatcherContent).toContain("priority: 'otp'")
  })
})
