import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import prisma from '@/lib/db'

function isAllowedPublicHost(host: string): boolean {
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

function resolvePublicOrigin(req: NextRequest): string {
  // 1. Check X-Forwarded-Host and Host headers against strict allowlist (prevents Open Redirect / Host Header Injection)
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
    if (isAllowedPublicHost(cleanHost)) {
      return `${forwardedProto}://${cleanHost}`
    }
  }

  // 2. Check environment variables
  const configured = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL
  if (configured && !configured.includes('0.0.0.0')) {
    return configured.replace(/\/$/, '')
  }

  return 'https://affiliategadget.id'
}

export async function GET(req: NextRequest) {
  const origin = resolvePublicOrigin(req)

  try {
    const session = await auth()

    if (!session?.user?.email) {
      return NextResponse.redirect(new URL('/login', origin))
    }

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      select: { role: true, isActive: true, storeId: true, mitraStatus: true },
    })

    const adminStaffRoles = [
      'SUPER_ADMIN',
      'ADMIN',
      'STORE_ADMIN',
      'STORE_SALES',
      'FINANCE_ADMIN',
      'CONTENT_EDITOR',
    ]

    if (user?.role === 'AFTER_SALES') {
      return NextResponse.redirect(new URL('/dashboard/after-sales', origin))
    } else if (user?.role === 'STORE_ADMIN') {
      if (!user.isActive || !user.storeId) {
        return NextResponse.redirect(
          new URL('/dashboard/admin/onboarding', origin)
        )
      }
      return NextResponse.redirect(new URL('/dashboard/admin', origin))
    } else if (user?.role && adminStaffRoles.includes(user.role)) {
      return NextResponse.redirect(new URL('/dashboard/admin', origin))
    } else if (user?.role === 'TECHNICIAN') {
      return NextResponse.redirect(new URL('/dashboard/teknisi', origin))
    } else if (user?.role === 'MITRA') {
      return NextResponse.redirect(new URL('/dashboard/mitra', origin))
    } else {
      return NextResponse.redirect(new URL('/', origin))
    }
  } catch (error) {
    console.error('Error in redirect:', error)
    return NextResponse.redirect(new URL('/', origin))
  }
}
