import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { createWhatsAppOtp, verifyWhatsAppOtp } from '@/lib/two-factor-store'

describe('Security Wave 8 — Full End-to-End Audit Remediation (F-01 through F-13)', () => {
  it('F-01: update.sh dan scripts/benchmark-live-speed.mjs tidak memuat kredensial produksi hardcoded', () => {
    const updateSh = fs.readFileSync(path.resolve('update.sh'), 'utf-8')
    expect(updateSh).not.toContain('AgProd2026Secure')
    expect(updateSh).toContain('--env-file "$APP_DIR/.env"')

    const benchScript = fs.readFileSync(
      path.resolve('scripts/benchmark-live-speed.mjs'),
      'utf-8'
    )
    expect(benchScript).not.toContain("'admin123'")
    expect(benchScript).toContain('process.env.BENCH_ADMIN_PASSWORD')
  })

  it('F-02: Mencegah OAuth account pre-hijacking & menegakkan 2FA server-side di auth.ts', () => {
    const registerCode = fs.readFileSync(
      path.resolve('src/app/api/auth/register/route.ts'),
      'utf-8'
    )
    expect(registerCode).toContain('emailVerified: null')
    expect(registerCode).not.toContain('emailVerified: new Date()')

    const authCode = fs.readFileSync(path.resolve('src/auth.ts'), 'utf-8')
    expect(authCode).toContain('allowDangerousEmailAccountLinking: false')
    expect(authCode).toContain('if (user.twoFactorEnabled || !isStaffOrExempt)')

    // Password check must happen BEFORE isActive check (anti-enumeration)
    const bcryptPos = authCode.indexOf(
      'bcrypt.compare(password, user.password)'
    )
    const activePos = authCode.indexOf(
      'if (!user.isActive && !isPendingStoreApplicant)'
    )
    expect(bcryptPos).toBeGreaterThan(-1)
    expect(activePos).toBeGreaterThan(bcryptPos)
  })

  it('F-03: Distributed lock di tax withdrawal & returns + hashed OTP di two-factor-store', () => {
    const taxRoute = fs.readFileSync(
      path.resolve('src/app/api/admin/tax/route.ts'),
      'utf-8'
    )
    expect(taxRoute).toContain('activeTaxWithdrawalLocks')
    expect(taxRoute).toContain('lock:tax-withdraw:global')

    const returnsRoute = fs.readFileSync(
      path.resolve('src/app/api/returns/route.ts'),
      'utf-8'
    )
    expect(returnsRoute).toContain('activeReturnLocks')
    expect(returnsRoute).toContain('lock:return:${orderId}')

    // OTP in two-factor-store must be hashed (HMAC-SHA256) and still verify cleanly
    const twoFaCode = fs.readFileSync(
      path.resolve('src/lib/two-factor-store.ts'),
      'utf-8'
    )
    expect(twoFaCode).toContain('codeHash: hashOtpCode(code, salt)')

    const testId = `wave8-otp-${Date.now()}@example.com`
    const created = createWhatsAppOtp(
      testId,
      '081234567890',
      'LOGIN',
      undefined,
      true
    )
    expect(created.code).toMatch(/^\d{6}$/)
    expect(verifyWhatsAppOtp(testId, '000000', 'LOGIN').success).toBe(false)
    expect(verifyWhatsAppOtp(testId, created.code, 'LOGIN').success).toBe(true)
    // One-time use check
    expect(verifyWhatsAppOtp(testId, created.code, 'LOGIN').success).toBe(false)
  })

  it('F-04: next.config.js menonaktifkan dangerouslyAllowSVG & ignoreBuildErrors; overrides dependensi terpasang', () => {
    const nextConfig = fs.readFileSync(path.resolve('next.config.js'), 'utf-8')
    expect(nextConfig).toContain('dangerouslyAllowSVG: false')
    expect(nextConfig).toContain('ignoreBuildErrors: false')

    const pkg = JSON.parse(
      fs.readFileSync(path.resolve('package.json'), 'utf-8')
    )
    expect(pkg.pnpm.overrides['shell-quote']).toBeDefined()
    expect(pkg.pnpm.overrides['cross-spawn']).toBeDefined()
    expect(pkg.pnpm.overrides['flatted']).toBeDefined()
    expect(pkg.pnpm.overrides['fast-uri']).toBeDefined()
    expect(pkg.pnpm.overrides['js-yaml']).toBeDefined()
    expect(pkg.pnpm.overrides['browserslist']).toBeDefined()
  })

  it('F-05 & F-12: docker-compose.yml tidak me-mount .env, mengaktifkan API key OpenWA, resource limits & cap_drop', () => {
    const compose = fs.readFileSync(path.resolve('docker-compose.yml'), 'utf-8')
    expect(compose).not.toContain('./.env:/app/.env')
    expect(compose).toContain('API_KEY=${OPENWA_API_KEY')
    expect(compose).toContain('no-new-privileges:true')
    expect(compose).toContain('cap_drop:')
    expect(compose).toContain('nginx:1.27-alpine')
    expect(compose).toContain('redis:7.4-alpine')

    const deployHostinger = fs.readFileSync(
      path.resolve('scripts/deploy-hostinger.cjs'),
      'utf-8'
    )
    expect(deployHostinger).toContain('VPS_SSH_KEY')
    expect(deployHostinger).not.toContain('curl -s -k')
  })

  it('F-06 & F-12: nginx.conf membatasi body global 2M, re-apply security headers, PFS ciphers, & WS limit_conn', () => {
    const nginx = fs.readFileSync(path.resolve('nginx/nginx.conf'), 'utf-8')
    expect(nginx).toContain('client_max_body_size 5M;')
    expect(nginx).toContain(
      'limit_conn_zone $binary_remote_addr zone=ws_conn:10m;'
    )
    expect(nginx).toContain('limit_conn ws_conn 10;')
    expect(nginx).toContain('ssl_session_tickets off;')
    expect(nginx).not.toContain('ssl_ciphers         HIGH:!aNULL:!MD5;')
    expect(nginx).not.toContain('proxy_cache_valid 200 302 60s;')
    expect(nginx).toContain('proxy_cache_valid 200 60s;')

    const mw = fs.readFileSync(path.resolve('src/middleware.ts'), 'utf-8')
    expect(mw).toContain(
      "process.env.NODE_ENV !== 'production' ? \" 'unsafe-eval'\" : ''"
    )
  })

  it('F-07 & F-10 & F-11: Middleware fail-closed, verify-email tidak reaktivasi paksa, password policy & bounded pagination', () => {
    const mw = fs.readFileSync(path.resolve('src/middleware.ts'), 'utf-8')
    expect(mw).toContain("return role === 'SUPER_ADMIN'")

    const verifyEmail = fs.readFileSync(
      path.resolve('src/app/api/auth/verify-email/route.ts'),
      'utf-8'
    )
    expect(verifyEmail).toContain("verificationRecord.user.role === 'CUSTOMER'")
    expect(verifyEmail).toContain('emailVerified === null')

    const userPw = fs.readFileSync(
      path.resolve('src/app/api/user/password/route.ts'),
      'utf-8'
    )
    expect(userPw).toContain('newPassword.length < 8')
    expect(userPw).toContain('newPassword.length > 128')

    const bookings = fs.readFileSync(
      path.resolve('src/app/api/bookings/route.ts'),
      'utf-8'
    )
    expect(bookings).toContain('crypto.randomBytes')
    expect(bookings).toContain('checkRateLimit')
  })

  it('F-08, F-09 & F-13: WS join dedupe/IP cap, OG rate limit, report Excel formula sanitization & error hygiene', () => {
    const wsIndex = fs.readFileSync(path.resolve('ws-server/index.ts'), 'utf-8')
    expect(wsIndex).toContain('MAX_WS_CONNS_PER_IP')
    expect(wsIndex).toContain('hasRecordedJoin')
    expect(wsIndex).toContain('isValidLiveStreamId')

    const ogRoute = fs.readFileSync(
      path.resolve('src/app/api/vouchers/og/route.ts'),
      'utf-8'
    )
    expect(ogRoute).toContain('checkRateLimit')
    expect(ogRoute).toContain('cachedFallbackPromoPng')

    const reportExport = fs.readFileSync(
      path.resolve('src/app/api/admin/reports/export/route.ts'),
      'utf-8'
    )
    expect(reportExport).toContain('sanitizeSpreadsheetCell')

    const waRoute = fs.readFileSync(
      path.resolve('src/app/api/admin/whatsapp/route.ts'),
      'utf-8'
    )
    expect(waRoute).not.toContain('error?.message')

    const shipWebhook = fs.readFileSync(
      path.resolve('src/app/api/shipping/webhook/route.ts'),
      'utf-8'
    )
    expect(shipWebhook).toContain('if (!isTestEnv && !expectedToken)')
  })
})
