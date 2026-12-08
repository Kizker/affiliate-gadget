import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

const read = (rel: string) =>
  fs.readFileSync(path.resolve(process.cwd(), rel), 'utf-8')

describe('Strix Security Audit Hardening Suite (CRIT-01..05 & HIGH-01..10)', () => {
  it('CRIT-01: Blocks pending/inactive STORE_ADMIN from creating active stores or auto-approved mitra profiles', () => {
    const adminProfile = read('src/app/api/admin/profile/route.ts')
    const mitraProfile = read('src/app/api/mitra/profile/route.ts')

    expect(adminProfile).toContain('if (!user.isActive)')
    expect(adminProfile).toContain('Akun Anda belum diaktifkan oleh Superadmin')
    expect(mitraProfile).toContain("user.role === 'STORE_ADMIN' &&")
    expect(mitraProfile).toContain('user.isActive === true')
    expect(mitraProfile).toContain('sanitizeSafeUrlPatch')
  })

  it('CRIT-02: Blocks unassigned/pending STORE_ADMIN (storeId=null) from leaking global tax records', () => {
    const taxApi = read('src/app/api/admin/tax/route.ts')
    expect(taxApi).toContain('if (isStoreAdmin && !user.storeId)')
  })

  it('CRIT-03: Prevents cross-tenant CS Superadmin chat room hijacking on rooms, claim, and messages APIs', () => {
    const roomsApi = read('src/app/api/admin/chat/rooms/route.ts')
    const claimApi = read(
      'src/app/api/admin/chat/rooms/[roomId]/claim/route.ts'
    )
    const msgApi = read(
      'src/app/api/admin/chat/rooms/[roomId]/messages/route.ts'
    )

    expect(roomsApi).toContain(
      'Akun toko belum terikat dengan cabang toko aktif'
    )
    expect(roomsApi).toContain(
      'After Sales wajib menyertakan orderId dari toko grup binaan'
    )
    expect(claimApi).toContain('allowedClaimRoles')
    expect(claimApi).toContain(
      'Room chat ini bukan milik grup cabang binaan Anda'
    )
    expect(msgApi).toContain('allowedSendRoles')
  })

  it('CRIT-04: Restricts destructive user/store deletion and user_ role activation strictly to SUPER_ADMIN', () => {
    const usersIdApi = read('src/app/api/admin/users/[id]/route.ts')
    const mitrasIdApi = read('src/app/api/admin/mitras/[id]/route.ts')

    expect(usersIdApi).toContain(
      "if (!session?.user || session.user.role !== 'SUPER_ADMIN')"
    )
    expect(mitrasIdApi).toContain(
      'Hanya Superadmin yang dapat menghapus toko atau akun'
    )
    expect(mitrasIdApi).toContain(
      'Hanya Superadmin yang dapat mengelola aktivasi/role akun pengguna'
    )
  })

  it('CRIT-05 & HIGH-05: Hardens ws-server against malformed cookie DoS, cross-stream hijack, and room leaks', () => {
    const wsAuth = read('ws-server/auth.ts')
    const wsIndex = read('ws-server/index.ts')
    const wsRoom = read('ws-server/room-manager.ts')
    const wsTypes = read('ws-server/types.ts')

    expect(wsAuth).toContain('decodeURIComponent(val)')
    expect(wsAuth).toContain('catch {')
    expect(wsTypes).toContain('authorizedStreamId?: string')
    expect(wsIndex).toContain('session.authorizedStreamId !== targetStreamId')
    expect(wsIndex).toContain('if (session.streamId !== targetStreamId) return')
    expect(wsIndex).toContain("if (isProd && parsed.protocol !== 'https:')")
    expect(wsRoom).toContain(
      'if (session.streamId && session.streamId !== streamId)'
    )
    expect(wsRoom).toContain('this.mirrorStates.delete(streamId)')
  })

  it('HIGH-01: Enforces store scoping, HPP costPrice isolation, and private no-store caching on /api/gadgets', () => {
    const gadgetsApi = read('src/app/api/gadgets/route.ts')
    expect(gadgetsApi).toContain('const canSeeCostPrice =')
    expect(gadgetsApi).toContain('scoped || isStaffCaller')
    expect(gadgetsApi).toContain(
      "'Cache-Control': 'private, no-store, no-cache, must-revalidate'"
    )
  })

  it('HIGH-02: Eliminates ADMIN fallthrough, Stored XSS, and // Open Redirect in /api/admin/ads', () => {
    const adsApi = read('src/app/api/admin/ads/route.ts')
    const adsIdApi = read('src/app/api/admin/ads/[id]/route.ts')

    expect(adsApi).toContain("!val.startsWith('//')")
    expect(adsIdApi).toContain(
      "if (!['SUPER_ADMIN', 'STORE_ADMIN'].includes(role))"
    )
    expect(adsIdApi).toContain("} else if (role === 'SUPER_ADMIN') {")
    expect(adsIdApi).toContain('if (!storeId || existing.storeId !== storeId)')
  })

  it('HIGH-03 & HIGH-04: Selects tokenVersion in authorize() and preserves safe redirect callback in src/auth.ts', () => {
    const authFile = read('src/auth.ts')
    expect(authFile).toContain('tokenVersion: true,')
    expect(authFile).toContain('redirect: authConfig.callbacks?.redirect,')
  })

  it('HIGH-06, HIGH-07, HIGH-08, HIGH-09, HIGH-10 & MED fixes: Bulk color null guard, login-2fa resend gate, dashboard/claim RBAC, HMAC secret, Nginx header strip, Midtrans key & review PII', () => {
    const bulkColor = read(
      'src/app/api/admin/products/variants/bulk-color-update/route.ts'
    )
    const login2fa = read('src/app/api/auth/login-2fa/route.ts')
    const dashboardApi = read('src/app/api/admin/dashboard/route.ts')
    const orderClaimApi = read('src/app/api/admin/orders/claim/route.ts')
    const twoFactorStore = read('src/lib/two-factor-store.ts')
    const nginxConf = read('nginx/nginx.conf')
    const checkoutPage = read('src/app/checkout/page.tsx')
    const gadgetReviews = read('src/app/api/gadgets/[id]/reviews/route.ts')
    const seedSuper = read('scripts/seed-only-superadmin.ts')

    expect(bulkColor).toContain('if (!userStoreId)')
    expect(login2fa).toContain('login-2fa-resend:email:')
    expect(dashboardApi).toContain(
      "const isPlatformAdminOnly = session.user.role === 'ADMIN'"
    )
    expect(orderClaimApi).toContain("session.user.role !== 'SUPER_ADMIN'")
    expect(twoFactorStore).toContain("process.env.NODE_ENV === 'production'")
    expect(nginxConf).toContain('proxy_set_header x-middleware-subrequest "";')
    expect(nginxConf).toContain('limit_req zone=general_api burst=30 nodelay;')
    expect(checkoutPage).not.toContain('Mid-client-WIrTyc_9rhskvlK5')
    expect(gadgetReviews).not.toContain('orderNumber: true,')
    expect(seedSuper).toContain('INITIAL_SUPERADMIN_PASSWORD')
    expect(seedSuper).not.toContain("'admin123'")
  })
})
