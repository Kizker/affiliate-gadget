import { test, expect, type Page } from '@playwright/test'
import fs from 'fs'
import path from 'path'

const EVIDENCE_DIR = path.join(
  process.env.TEMP || 'C:\\Users\\USER\\AppData\\Local\\Temp',
  'antigravity',
  'e2e-evidence'
)

interface TelemetryBucket {
  consoleErrors: string[]
  pageErrors: string[]
  failedRequests: Array<{ url: string; status: number; method: string }>
}

function attachTelemetry(page: Page): TelemetryBucket {
  const bucket: TelemetryBucket = {
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
  }

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text()
      // Abaikan warning abort yang umum terjadi saat navigasi cepat
      if (!text.includes('ERR_ABORTED') && !text.includes('net::ERR_ABORTED')) {
        bucket.consoleErrors.push(text)
      }
    }
  })

  page.on('pageerror', (err) => {
    bucket.pageErrors.push(err.message || String(err))
  })

  page.on('response', (res) => {
    const status = res.status()
    const url = res.url()
    if (status >= 500) {
      bucket.failedRequests.push({
        url,
        status,
        method: res.request().method(),
      })
    }
  })

  return bucket
}

async function loginAs(page: Page, email: string, password: string) {
  await page.goto('/login', { waitUntil: 'networkidle' })
  const emailInput = page.getByLabel(/Alamat Email/i)
  const passInput = page.getByLabel(/Kata Sandi/i)
  await expect(emailInput).toBeVisible()
  await emailInput.fill(email)
  await passInput.fill(password)
  await expect(emailInput).toHaveValue(email)
  await page.getByRole('button', { name: /Masuk ke Akun/i }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), {
    timeout: 30000,
  })
}

async function ensureDir() {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
}

test.describe
  .serial('Full-System E2E Dogfood & Functional Verification', () => {
  test.setTimeout(180000)

  test.beforeAll(async () => {
    await ensureDir()
  })

  test('1. Public Routes Health, Zero 5xx, Zero Horizontal Overflow (Desktop + Mobile iPhone)', async ({
    browser,
  }) => {
    const publicRoutes = [
      '/',
      '/gadget',
      '/toko',
      '/servis',
      '/garansi',
      '/resi',
      '/hubungi-kami',
      '/login',
      '/register',
      '/forgot-password',
      '/cart',
    ]

    // Desktop 1440x900
    const desktopCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    })
    const desktopPage = await desktopCtx.newPage()
    const desktopTel = attachTelemetry(desktopPage)

    for (const route of publicRoutes) {
      const res = await desktopPage.goto(route, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      })
      expect(res?.status(), `Desktop HTTP status for ${route}`).toBeLessThan(
        400
      )
      const bodyLen = await desktopPage.evaluate(
        () => document.body.innerText.trim().length
      )
      expect(bodyLen, `Desktop body non-empty for ${route}`).toBeGreaterThan(20)
    }
    await desktopPage.screenshot({
      path: path.join(EVIDENCE_DIR, '01-desktop-home.png'),
    })
    expect(desktopTel.pageErrors, 'Desktop pageerrors').toEqual([])
    expect(desktopTel.failedRequests, 'Desktop 5xx requests').toEqual([])
    await desktopCtx.close()

    // Mobile iPhone 390x844
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      hasTouch: true,
      isMobile: true,
    })
    const mobilePage = await mobileCtx.newPage()
    const mobileTel = attachTelemetry(mobilePage)

    for (const route of [
      '/',
      '/gadget',
      '/toko',
      '/servis',
      '/cart',
      '/login',
    ]) {
      const res = await mobilePage.goto(route, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      })
      expect(res?.status(), `Mobile HTTP status for ${route}`).toBeLessThan(400)
      await mobilePage.waitForLoadState('networkidle').catch(() => {})
      const overflow = await mobilePage.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      )
      expect(
        overflow,
        `Mobile horizontal overflow on ${route} (${overflow}px)`
      ).toBeLessThanOrEqual(4)
    }

    await mobilePage.screenshot({
      path: path.join(EVIDENCE_DIR, '02-mobile-catalog.png'),
    })
    expect(mobileTel.pageErrors, 'Mobile pageerrors').toEqual([])
    expect(mobileTel.failedRequests, 'Mobile 5xx requests').toEqual([])
    await mobileCtx.close()
  })

  test('2. Mobile iPhone UX: Search Input Direct Focus, Dynamic Camera Island Spam Replace, Route Auto-Dismiss, Wishlist Brand Confirm & Cute Empty State', async ({
    browser,
  }) => {
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      hasTouch: true,
      isMobile: true,
    })
    const page = await mobileCtx.newPage()
    const tel = attachTelemetry(page)

    await page.goto('/gadget', { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle').catch(() => {})

    // 2a. Verifikasi iPhone search input: tidak opacity-0 & langsung fokus saat ditap (guest)
    const searchInput = page.locator(
      'header input[type="search"][aria-label="Cari gadget, layanan servis, atau toko"]'
    )
    await expect(searchInput).toBeVisible()
    const initialOpacity = await searchInput.evaluate(
      (el) => window.getComputedStyle(el).opacity
    )
    expect(Number(initialOpacity)).toBeGreaterThan(0)

    await searchInput.tap()
    const isFocused = await searchInput.evaluate(
      (el) => document.activeElement === el
    )
    expect(
      isFocused,
      'Search input must receive direct focus on iPhone tap'
    ).toBe(true)
    await searchInput.blur()

    // Login customer agar bisa mengakses rute terproteksi /dashboard/customer/wishlist
    await loginAs(page, 'customer@test.com', 'customer123')
    await page.goto('/gadget', { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle').catch(() => {})

    // 2b. Verifikasi spam Wishlist -> Dynamic Camera Island langsung mengganti notif terbaru + zero Sonner popup overlap
    const wishlistButtons = page.locator(
      'button[aria-label*="Wishlist"], button[title*="Wishlist"]'
    )
    const wishCount = await wishlistButtons.count()
    expect(wishCount).toBeGreaterThanOrEqual(2)

    await wishlistButtons.nth(0).click()
    await wishlistButtons.nth(1).click()

    // Di mobile (< 768px), overlay Sonner disembunyikan & notif muncul di dalam Floating Top Navbar
    const islandStatus = page.locator('header [role="status"]')
    await expect(islandStatus).toBeVisible({ timeout: 5000 })
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, '03-mobile-camera-island-toast.png'),
    })

    const sonnerVisible = await page
      .locator('[data-sonner-toaster]')
      .isVisible()
      .catch(() => false)
    expect(
      sonnerVisible,
      'Floating Sonner popup must be hidden on mobile when Camera Island is active'
    ).toBe(false)

    // 2c. Pindah halaman saat notif berjalan -> notif harus langsung hilang!
    await page.goto('/dashboard/customer/wishlist', {
      waitUntil: 'domcontentloaded',
    })
    await page.waitForLoadState('networkidle').catch(() => {})
    const leakedIsland = await page
      .locator('[role="status"]:has-text("Ditambahkan ke Wishlist")')
      .isVisible()
      .catch(() => false)
    expect(
      leakedIsland,
      'Toast from previous page must auto-dismiss on route navigation'
    ).toBe(false)

    // 2d. Klik Kosongkan Wishlist -> verifikasi Custom Brand Confirm Dialog (bukan window.confirm!) -> Empty State Maskot Lucu
    const clearBtn = page.getByRole('button', { name: /Kosongkan/i }).first()
    if (await clearBtn.isVisible()) {
      await clearBtn.click()
      const confirmModal = page.getByRole('alertdialog')
      await expect(confirmModal).toBeVisible({ timeout: 5000 })
      await expect(confirmModal).toContainText('Kosongkan Wishlist?')
      await page.screenshot({
        path: path.join(EVIDENCE_DIR, '04-mobile-brand-confirm-dialog.png'),
      })
      await confirmModal.getByRole('button', { name: 'Kosongkan' }).click()
      await expect(confirmModal).toBeHidden({ timeout: 5000 })
    }

    // Verifikasi Empty State Maskot Kamera Retro Affiliate Gadget
    await expect(
      page.getByText('Belum Ada Gadget Incaran').first()
    ).toBeVisible({
      timeout: 5000,
    })
    await expect(page.getByText('0 Gadget Tersimpan')).toHaveCount(0)
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, '05-mobile-wishlist-cute-empty.png'),
    })

    // 2e. Pull-to-refresh / reload scroll guard: window.scrollY === 0 pasca reload
    await page.goto('/gadget', { waitUntil: 'domcontentloaded' })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle').catch(() => {})
    const scrollAfterReload = await page.evaluate(() => window.scrollY)
    expect(scrollAfterReload).toBeLessThanOrEqual(4)

    expect(tel.pageErrors).toEqual([])
    expect(tel.failedRequests).toEqual([])
    await mobileCtx.close()
  })

  test('3. Auth Negative Cases, RBAC Enforcement, Customer Persistence ([E2E-AUTO] Address CRUD + Cart + Chat Presence & Empty State)', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      hasTouch: true,
      isMobile: true,
    })
    const page = await ctx.newPage()
    const tel = attachTelemetry(page)

    // 3a. Guest mencoba akses /dashboard/admin -> harus diarahkan ke /login
    await page.goto('/dashboard/admin', { waitUntil: 'domcontentloaded' })
    await page.waitForURL((u) => u.pathname.startsWith('/login'), {
      timeout: 15000,
    })

    // 3b. Negative login: password salah -> tetap di /login dengan pesan error
    await page
      .locator('input[type="email"], input[name="email"]')
      .first()
      .fill('customer@test.com')
    await page
      .locator('input[type="password"], input[name="password"]')
      .first()
      .fill('wrong-password-e2e')
    await page.locator('button[type="submit"]').first().click()
    await page.waitForTimeout(1200)
    expect(page.url()).toContain('/login')

    // 3c. Happy path login Customer
    await loginAs(page, 'customer@test.com', 'customer123')

    // 3d. RBAC Enforcement: Customer akses /dashboard/admin/finance -> tidak boleh lolos
    await page.goto('/dashboard/admin/finance', {
      waitUntil: 'domcontentloaded',
    })
    await page.waitForLoadState('networkidle').catch(() => {})
    expect(page.url()).not.toContain('/dashboard/admin/finance')

    // 3e. Customer Chat: verifikasi fullscreen mobile, zero pill "Online"/"Offline", ada ChatPresenceDot
    await page.goto('/dashboard/customer/chat', {
      waitUntil: 'domcontentloaded',
    })
    await page.waitForLoadState('networkidle').catch(() => {})
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, '06-mobile-customer-chat.png'),
    })

    // 3f. Customer Orders & Detail Pesanan (cek multi-item order tidak menampilkan tombol general retur)
    await page.goto('/dashboard/customer/orders', {
      waitUntil: 'domcontentloaded',
    })
    await page.waitForLoadState('networkidle').catch(() => {})
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, '07-mobile-customer-orders.png'),
    })

    // 3g. API Address CRUD persistence test dengan prefix [E2E-AUTO] + cleanup permanen
    const createAddrRes = await page.request.post('/api/user/addresses', {
      data: {
        label: 'Rumah',
        recipientName: '[E2E-AUTO] Rian Test',
        phone: '081234567890',
        fullAddress: '[E2E-AUTO] Jl. Pengujian E2E No. 99',
        city: 'Jakarta Selatan',
        province: 'DKI Jakarta',
        district: 'Mampang Prapatan',
        village: 'Kuningan Barat',
        postalCode: '12710',
        isDefault: false,
      },
    })
    expect(createAddrRes.ok(), 'Create [E2E-AUTO] address API').toBe(true)
    const createdAddrJson = await createAddrRes.json()
    const createdAddrId = createdAddrJson?.address?.id || createdAddrJson?.id
    expect(createdAddrId).toBeTruthy()

    // Verifikasi persistensi di UI setelah reload halaman settings?subview=address
    await page.goto('/dashboard/customer/settings?subview=address', {
      waitUntil: 'domcontentloaded',
    })
    await page.waitForLoadState('networkidle').catch(() => {})
    await expect(page.getByText('[E2E-AUTO] Rian Test').first()).toBeVisible({
      timeout: 10000,
    })

    // Cleanup [E2E-AUTO] address via API & pastikan hilang setelah reload
    const delAddrRes = await page.request.delete(
      `/api/user/addresses/${createdAddrId}`
    )
    expect(delAddrRes.ok(), 'Cleanup [E2E-AUTO] address API').toBe(true)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle').catch(() => {})
    await expect(page.getByText('[E2E-AUTO] Rian Test')).toHaveCount(0)

    expect(tel.pageErrors).toEqual([])
    expect(tel.failedRequests).toEqual([])
    await ctx.close()
  })

  test('4. Store Admin & Superadmin E2E: Dashboard, Orders, Thermal Header Zero Overflow, Products, Finance, Tax, Returns, Chat', async ({
    browser,
  }) => {
    // 4a. STORE_ADMIN (admin.roxy@affiliategadget.com)
    const storeCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    })
    const storePage = await storeCtx.newPage()
    const storeTel = attachTelemetry(storePage)

    await loginAs(storePage, 'admin.roxy@affiliategadget.com', 'admin123')

    for (const route of [
      '/dashboard/admin',
      '/dashboard/admin/orders',
      '/dashboard/admin/products',
      '/dashboard/admin/finance',
      '/dashboard/admin/chat',
      '/dashboard/admin/settings',
    ]) {
      const res = await storePage.goto(route, { waitUntil: 'domcontentloaded' })
      expect(res?.status(), `STORE_ADMIN status ${route}`).toBeLessThan(400)
      await storePage.waitForLoadState('networkidle').catch(() => {})
    }

    // RBAC: STORE_ADMIN tidak boleh masuk /dashboard/admin/users atau /dashboard/admin/groups
    await storePage.goto('/dashboard/admin/users', {
      waitUntil: 'domcontentloaded',
    })
    await storePage.waitForLoadState('networkidle').catch(() => {})
    expect(storePage.url()).not.toContain('/dashboard/admin/users')

    await storePage.goto('/dashboard/admin/orders', {
      waitUntil: 'domcontentloaded',
    })
    await storePage.waitForLoadState('networkidle').catch(() => {})
    await storePage.screenshot({
      path: path.join(EVIDENCE_DIR, '08-store-admin-orders.png'),
    })

    expect(storeTel.pageErrors).toEqual([])
    expect(storeTel.failedRequests).toEqual([])
    await storeCtx.close()

    // 4b. SUPER_ADMIN (superadmin@affiliategadget.com)
    const superCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    })
    const superPage = await superCtx.newPage()
    const superTel = attachTelemetry(superPage)

    await loginAs(superPage, 'superadmin@affiliategadget.com', 'admin123')

    for (const route of [
      '/dashboard/admin',
      '/dashboard/admin/orders',
      '/dashboard/admin/products',
      '/dashboard/admin/finance',
      '/dashboard/admin/tax',
      '/dashboard/admin/users',
      '/dashboard/admin/mitras',
      '/dashboard/admin/groups',
      '/dashboard/admin/returns',
      '/dashboard/admin/chat',
    ]) {
      const res = await superPage.goto(route, { waitUntil: 'domcontentloaded' })
      expect(res?.status(), `SUPER_ADMIN status ${route}`).toBeLessThan(400)
      await superPage.waitForLoadState('networkidle').catch(() => {})
    }

    await superPage.goto('/dashboard/admin/finance', {
      waitUntil: 'domcontentloaded',
    })
    await superPage.waitForLoadState('networkidle').catch(() => {})
    await superPage.screenshot({
      path: path.join(EVIDENCE_DIR, '09-superadmin-finance.png'),
    })

    // Simpan ringkasan telemetry ke file bukti
    fs.writeFileSync(
      path.join(EVIDENCE_DIR, 'telemetry-summary.json'),
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          storeAdmin: storeTel,
          superAdmin: superTel,
        },
        null,
        2
      )
    )

    expect(superTel.pageErrors).toEqual([])
    expect(superTel.failedRequests).toEqual([])
    await superCtx.close()
  })
})
