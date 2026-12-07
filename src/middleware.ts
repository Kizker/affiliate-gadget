import { authConfig } from './auth.config'
import NextAuth from 'next-auth'
import { NextResponse } from 'next/server'

const { auth } = NextAuth(authConfig)

const ADMIN_STAFF_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'STORE_ADMIN',
  'STORE_SALES',
  'FINANCE_ADMIN',
  'CONTENT_EDITOR',
  'AFTER_SALES',
]

/**
 * Sub-route access matrix for /dashboard/admin/* routes.
 * Keys = path prefix, Values = roles allowed to access it.
 * More specific paths first.
 */
const ADMIN_SUBROUTE_ACCESS: Record<string, string[]> = {
  '/dashboard/admin/finance': ['SUPER_ADMIN', 'STORE_ADMIN', 'FINANCE_ADMIN'],
  '/dashboard/admin/tax': ['SUPER_ADMIN', 'STORE_ADMIN', 'FINANCE_ADMIN'],
  '/dashboard/admin/reports': ['SUPER_ADMIN', 'STORE_ADMIN', 'FINANCE_ADMIN'],
  '/dashboard/admin/users': ['SUPER_ADMIN'],
  '/dashboard/admin/technicians': ['SUPER_ADMIN'],
  '/dashboard/admin/vouchers': ['SUPER_ADMIN', 'STORE_ADMIN', 'STORE_SALES'],
  '/dashboard/admin/mitras': ['SUPER_ADMIN', 'ADMIN'],
  '/dashboard/admin/ads': ['SUPER_ADMIN', 'STORE_ADMIN'],
  '/dashboard/admin/live': ['SUPER_ADMIN', 'STORE_ADMIN'],
  '/dashboard/admin/blog': ['SUPER_ADMIN', 'CONTENT_EDITOR'],
  '/dashboard/admin/orders': ['SUPER_ADMIN', 'STORE_ADMIN', 'STORE_SALES'],
  '/dashboard/admin/complaints': [
    'SUPER_ADMIN',
    'ADMIN',
    'STORE_ADMIN',
    'AFTER_SALES',
  ],
  '/dashboard/admin/returns': [
    'SUPER_ADMIN',
    'ADMIN',
    'STORE_ADMIN',
    'AFTER_SALES',
  ],
  '/dashboard/admin/onboarding': ['SUPER_ADMIN', 'ADMIN', 'STORE_ADMIN'],
  '/dashboard/admin/groups': ['SUPER_ADMIN'],
  '/dashboard/admin/whatsapp': ['SUPER_ADMIN'],
  '/dashboard/after-sales': ['SUPER_ADMIN', 'AFTER_SALES'],
  '/dashboard/admin/chat': [
    'SUPER_ADMIN',
    'ADMIN',
    'STORE_ADMIN',
    'STORE_SALES',
    'AFTER_SALES',
    'MITRA',
  ],
  '/dashboard/admin/etalase': [
    'SUPER_ADMIN',
    'ADMIN',
    'STORE_ADMIN',
    'CONTENT_EDITOR',
  ],
  '/dashboard/admin/products': [
    'SUPER_ADMIN',
    'ADMIN',
    'STORE_ADMIN',
    'CONTENT_EDITOR',
  ],
  '/dashboard/admin/settings': ['SUPER_ADMIN', 'ADMIN', 'STORE_ADMIN'],
}

/**
 * Check if a role is allowed to access a given admin sub-route path.
 * Security: Fail-closed — exact /dashboard/admin root is allowed for admin staff,
 * while any unlisted /dashboard/admin/* sub-route defaults to SUPER_ADMIN only.
 */
function isSubRouteAllowed(pathname: string, role: string): boolean {
  if (pathname === '/dashboard/admin' || pathname === '/dashboard/admin/') {
    return true
  }
  for (const [routePrefix, allowedRoles] of Object.entries(
    ADMIN_SUBROUTE_ACCESS
  )) {
    if (pathname === routePrefix || pathname.startsWith(routePrefix + '/')) {
      return allowedRoles.includes(role)
    }
  }
  // Fail-closed: unlisted admin sub-routes are restricted to SUPER_ADMIN only
  return role === 'SUPER_ADMIN'
}

function getCmsDashboardUrl(
  role?: string | null,
  mitraStatus?: string | null,
  storeId?: string | null,
  isActive?: boolean
): string {
  if (role === 'AFTER_SALES') return '/dashboard/after-sales'
  if (role === 'STORE_ADMIN') {
    if (!storeId || isActive === false) {
      return '/dashboard/admin/onboarding'
    }
    return '/dashboard/admin'
  }
  if (role && ADMIN_STAFF_ROLES.includes(role)) return '/dashboard/admin'
  if (role === 'TECHNICIAN') return '/dashboard/teknisi'
  if (role === 'MITRA') {
    return mitraStatus === 'APPROVED'
      ? '/dashboard/mitra'
      : '/dashboard/mitra/pending'
  }
  return '/'
}

function isExplicitlyAllowedSubRoute(pathname: string, role: string): boolean {
  for (const [routePrefix, allowedRoles] of Object.entries(
    ADMIN_SUBROUTE_ACCESS
  )) {
    if (pathname === routePrefix || pathname.startsWith(routePrefix + '/')) {
      return allowedRoles.includes(role)
    }
  }
  return false
}

function isAllowedHost(host: string): boolean {
  const normalized = host.toLowerCase().trim()
  const staticAllowed = new Set([
    'affiliategadget.id',
    'www.affiliategadget.id',
    'affiliategadget.tech',
    'www.affiliategadget.tech',
    'localhost:3000',
    'localhost:3002',
    '127.0.0.1:3000',
    '127.0.0.1:3002',
  ])
  if (staticAllowed.has(normalized)) return true
  const envUrls = [process.env.NEXT_PUBLIC_APP_URL, process.env.NEXTAUTH_URL]
  for (const raw of envUrls) {
    if (!raw) continue
    try {
      const u = new URL(raw)
      if (u.host.toLowerCase() === normalized) return true
    } catch {}
  }
  return false
}

function getSafeRedirectUrl(targetPath: string, req: any): URL {
  const forwardedHost =
    req.headers.get('x-forwarded-host') || req.headers.get('host')
  const rawProto = req.headers.get('x-forwarded-proto') || 'https'
  const forwardedProto = rawProto === 'http' ? 'http' : 'https'

  if (
    forwardedHost &&
    !forwardedHost.includes('0.0.0.0') &&
    !forwardedHost.startsWith('app:')
  ) {
    const cleanHost = forwardedHost
      .replace(/^https?:\/\//, '')
      .replace(/\/$/, '')
    if (isAllowedHost(cleanHost)) {
      return new URL(targetPath, `${forwardedProto}://${cleanHost}`)
    }
  }

  const base =
    (process.env.NEXT_PUBLIC_APP_URL &&
      !process.env.NEXT_PUBLIC_APP_URL.includes('0.0.0.0') &&
      process.env.NEXT_PUBLIC_APP_URL) ||
    (process.env.NEXTAUTH_URL &&
      !process.env.NEXTAUTH_URL.includes('0.0.0.0') &&
      process.env.NEXTAUTH_URL) ||
    'https://affiliategadget.id'

  return new URL(targetPath, base)
}

export default auth((req) => {
  const isLoggedIn = !!req.auth
  const { pathname } = req.nextUrl

  // Route categories
  const isAdminRoute = pathname.startsWith('/dashboard/admin')
  const isMitraRoute = pathname.startsWith('/dashboard/mitra')
  const isTechnicianRoute = pathname.startsWith('/dashboard/teknisi')
  const isAfterSalesRoute = pathname.startsWith('/dashboard/after-sales')
  const isDashboardGenericRoute =
    pathname === '/dashboard' || pathname === '/dashboard/customer'
  const isAuthRoute =
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/forgot-password'
  const isCartOrCheckout =
    pathname.startsWith('/cart') || pathname.startsWith('/checkout')
  const isRootPublicRoute = pathname === '/'

  // Protected routes that require authentication
  const requiresAuth =
    isAdminRoute ||
    isMitraRoute ||
    isTechnicianRoute ||
    isAfterSalesRoute ||
    pathname.startsWith('/dashboard/customer/') ||
    pathname.startsWith('/checkout')

  // 1. Unauthenticated users accessing protected routes
  if (requiresAuth && !isLoggedIn) {
    const redirectUrl = getSafeRedirectUrl('/login', req)
    if (pathname.startsWith('/checkout')) {
      redirectUrl.searchParams.set('redirect', pathname)
    }
    return NextResponse.redirect(redirectUrl)
  }

  // 2. Unauthenticated user accessing generic dashboard
  if (isDashboardGenericRoute && !isLoggedIn) {
    return NextResponse.redirect(getSafeRedirectUrl('/login', req))
  }

  // 3. Authenticated Role-Based Access Control & Automatic Redirection
  if (isLoggedIn && req.auth?.user) {
    const userRole = req.auth.user.role
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mitraStatus = (req.auth.user as any).mitraStatus
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const userStoreId = (req.auth.user as any).storeId
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const isActive = (req.auth.user as any).isActive
    const isAdminStaff = !!(userRole && ADMIN_STAFF_ROLES.includes(userRole))
    const isTechnician = userRole === 'TECHNICIAN'
    const isMitra = userRole === 'MITRA'
    const isStaffOrPartner = isAdminStaff || isTechnician || isMitra

    // A. Staff / Admin / Sales Toko / Teknisi / Mitra -> otomatis diarahkan langsung ke panel CMS
    // Tidak diperbolehkan berada di view publik root (/), login, register, cart, atau checkout
    if (isStaffOrPartner) {
      const destinationCms = getCmsDashboardUrl(
        userRole,
        mitraStatus,
        userStoreId,
        isActive
      )

      // Exception: Calon mitra yang baru mendaftar (NEEDS_STORE_DATA) diizinkan tetap di /register untuk mengisi Step 2 (Form Data Toko)
      if (
        isMitra &&
        mitraStatus === 'NEEDS_STORE_DATA' &&
        pathname === '/register'
      ) {
        return NextResponse.next()
      }

      // Redirect dari login, register, cart, checkout, atau generic dashboard
      if (isAuthRoute || isDashboardGenericRoute || isCartOrCheckout) {
        return NextResponse.redirect(getSafeRedirectUrl(destinationCms, req))
      }

      // Default entry point ('/'): Jika Admin Toko, Superadmin, atau Mitra membuka domain utama langsung,
      // arahkan otomatis ke dashboardnya masing-masing (kecuali sengaja mengklik ?preview=1 / dari navigasi internal)
      if (isRootPublicRoute) {
        const isPreview = req.nextUrl.searchParams.get('preview') === '1'
        const referer = req.headers.get('referer') || ''
        const host =
          req.headers.get('x-forwarded-host') || req.headers.get('host') || ''
        const isFromInternalPublic =
          referer &&
          host &&
          referer.includes(host) &&
          !referer.includes('/login') &&
          !referer.includes('/register')

        if (!isPreview && !isFromInternalPublic) {
          return NextResponse.redirect(getSafeRedirectUrl(destinationCms, req))
        }
      }

      // Khusus role AFTER_SALES: default selalu menuju ke dashboardnya (/dashboard/after-sales),
      // tidak diperbolehkan berada di halaman utama customer (/), katalog, cart, checkout, atau halaman customer lainnya
      if (userRole === 'AFTER_SALES') {
        if (
          isRootPublicRoute ||
          isCartOrCheckout ||
          pathname.startsWith('/gadget') ||
          pathname.startsWith('/toko') ||
          pathname.startsWith('/servis') ||
          pathname.startsWith('/dashboard/customer')
        ) {
          return NextResponse.redirect(
            getSafeRedirectUrl('/dashboard/after-sales', req)
          )
        }
      }

      // Proteksi rute Admin CMS (/dashboard/admin)
      // Khusus role AFTER_SALES dialihkan ke panel khusus after-sales
      if (isAdminRoute && userRole === 'AFTER_SALES') {
        return NextResponse.redirect(
          getSafeRedirectUrl('/dashboard/after-sales', req)
        )
      }

      // Izinkan MITRA HANYA pada sub-route yang EKSPLISIT terdaftar untuk MITRA (seperti /dashboard/admin/chat),
      // TIDAK pernah ke /dashboard/admin root atau sub-route admin lainnya
      const isMitraAllowedSubRoute =
        isMitra && userRole && isExplicitlyAllowedSubRoute(pathname, userRole)

      if (isAdminRoute && !isAdminStaff && !isMitraAllowedSubRoute) {
        return NextResponse.redirect(getSafeRedirectUrl(destinationCms, req))
      }

      // Security: STORE_ADMIN yang belum aktif atau belum memiliki toko wajib tertahan di /dashboard/admin/onboarding
      if (
        userRole === 'STORE_ADMIN' &&
        (!userStoreId || isActive === false) &&
        isAdminRoute &&
        !pathname.startsWith('/dashboard/admin/onboarding')
      ) {
        return NextResponse.redirect(
          getSafeRedirectUrl('/dashboard/admin/onboarding', req)
        )
      }

      // Proteksi rute After Sales (/dashboard/after-sales)
      if (isAfterSalesRoute) {
        if (userRole !== 'AFTER_SALES' && userRole !== 'SUPER_ADMIN') {
          return NextResponse.redirect(getSafeRedirectUrl(destinationCms, req))
        }
      }

      // ✅ Sub-Route RBAC: Blokir akses ke sub-route yang tidak diizinkan untuk role ini
      if (isAdminRoute && isAdminStaff && userRole) {
        if (!isSubRouteAllowed(pathname, userRole)) {
          // Redirect ke halaman utama dashboard (bukan login) karena user memang staff yang valid
          return NextResponse.redirect(
            getSafeRedirectUrl('/dashboard/admin', req)
          )
        }
      }

      // Proteksi rute Teknisi (/dashboard/teknisi)
      if (isTechnicianRoute && !isTechnician) {
        return NextResponse.redirect(getSafeRedirectUrl(destinationCms, req))
      }

      // Proteksi rute Mitra (/dashboard/mitra)
      if (isMitraRoute) {
        if (!isMitra) {
          return NextResponse.redirect(getSafeRedirectUrl(destinationCms, req))
        }
        if (
          mitraStatus !== 'APPROVED' &&
          !pathname.startsWith('/dashboard/mitra/pending')
        ) {
          return NextResponse.redirect(
            getSafeRedirectUrl('/dashboard/mitra/pending', req)
          )
        }
        if (
          mitraStatus === 'APPROVED' &&
          pathname.startsWith('/dashboard/mitra/pending')
        ) {
          return NextResponse.redirect(
            getSafeRedirectUrl('/dashboard/mitra', req)
          )
        }
      }
    } else {
      // B. Customer Role
      // Jika mengakses dashboard generic (/dashboard atau /dashboard/customer) -> arahkan ke settings akun
      if (isDashboardGenericRoute) {
        return NextResponse.redirect(
          getSafeRedirectUrl('/dashboard/customer/settings', req)
        )
      }
      // Jika mengakses area dashboard internal admin/mitra/teknisi/after-sales -> kembalikan ke beranda publik
      if (
        isAdminRoute ||
        isMitraRoute ||
        isTechnicianRoute ||
        isAfterSalesRoute
      ) {
        return NextResponse.redirect(getSafeRedirectUrl('/', req))
      }
      if (isAuthRoute) {
        return NextResponse.redirect(getSafeRedirectUrl('/', req))
      }
    }
  }

  const response = NextResponse.next()

  // Add Security Headers
  response.headers.set('X-DNS-Prefetch-Control', 'on')
  response.headers.set(
    'Strict-Transport-Security',
    'max-age=63072000; includeSubDomains; preload'
  )
  response.headers.set('X-Frame-Options', 'SAMEORIGIN')
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin')
  const wsDevConnect =
    process.env.NODE_ENV !== 'production'
      ? ' ws://localhost:3001 ws://127.0.0.1:3001 wss://localhost:3001'
      : ''
  const scriptUnsafeEval =
    process.env.NODE_ENV !== 'production' ? " 'unsafe-eval'" : ''
  response.headers.set(
    'Content-Security-Policy',
    `default-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; script-src 'self'${scriptUnsafeEval} 'unsafe-inline' https://maps.googleapis.com https://maps.google.com https://widget.cloudinary.com https://upload-widget.cloudinary.com https://cdn.tiny.cloud; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://widget.cloudinary.com https://cdn.tiny.cloud; img-src 'self' blob: data: https://utfs.io https://lh3.googleusercontent.com https://images.unsplash.com https://res.cloudinary.com https://ui-avatars.com https://maps.gstatic.com https://maps.googleapis.com https://sp.tinymce.com https://i.ytimg.com https://*.openstreetmap.org https://*.tile.openstreetmap.org; media-src 'self' blob: data: https://videos.pexels.com https://commondatastorage.googleapis.com https://*.googlevideo.com https://*.livekit.cloud wss://*.livekit.cloud; font-src 'self' https://fonts.gstatic.com https://cdn.tiny.cloud; connect-src 'self' https://utfs.io https://api.cloudinary.com https://res.cloudinary.com https://maps.googleapis.com https://cdn.tiny.cloud https://sp.tinymce.com https://*.livekit.cloud wss://*.livekit.cloud wss://affiliategadget.id${wsDevConnect}; frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://player.twitch.tv https://www.openstreetmap.org https://*.openstreetmap.org; frame-ancestors 'self';`
  )
  response.headers.set(
    'Permissions-Policy',
    'camera=(self), microphone=(self), display-capture=(self), geolocation=(self), browsing-topics=()'
  )

  return response
})

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico, sitemap.xml, robots.txt, site.webmanifest
     * - Static asset files (.svg, .png, .jpg, .jpeg, .webp, .avif, .ico, .woff2, .mp4, etc.)
     */
    '/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|site.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|bmp|woff|woff2|ttf|eot|mp4|webm|pdf|json|vtt)$).*)',
  ],
}
