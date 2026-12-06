'use client'

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { AdminLayoutClient } from '@/components/dashboard/admin-layout-client'
import { BrandLottieLoader } from '@/components/ui/brand-lottie-loader'

export default function MitraLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const router = useRouter()
  const { data: session, status } = useSession()

  // Redirect STORE_ADMIN to Store Admin Onboarding / Dashboard, or pending MITRA to pending page
  useEffect(() => {
    if (status === 'authenticated') {
      if (session?.user?.role === 'STORE_ADMIN') {
        const hasStore = Boolean((session.user as any)?.storeId)
        window.location.href = hasStore
          ? '/dashboard/admin'
          : '/dashboard/admin/onboarding'
        return
      }

      if (session?.user?.role === 'MITRA') {
        const mitraStatus = (session.user as { mitraStatus?: string })
          .mitraStatus
        if (
          mitraStatus === 'PENDING' &&
          pathname !== '/dashboard/mitra/pending'
        ) {
          router.push('/dashboard/mitra/pending')
        }
      }

      // Verifikasi langsung ke DB jika role di DB adalah STORE_ADMIN (mencegah sesi lama nyangkut di halaman Mitra Servis)
      fetch('/api/admin/onboarding?_t=' + Date.now(), { cache: 'no-store' })
        .then((res) => res.json())
        .then((data) => {
          if (data?.user?.role === 'STORE_ADMIN') {
            window.location.href = data.hasStore
              ? '/dashboard/admin'
              : '/dashboard/admin/onboarding'
          }
        })
        .catch(() => {})
    }
  }, [status, session, pathname, router])

  // Show loading while checking auth
  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <BrandLottieLoader size={84} variant="ag" label="Memuat dashboard..." />
      </div>
    )
  }

  // Don't render if pending mitra (will redirect)
  if (
    session?.user?.role === 'MITRA' &&
    pathname !== '/dashboard/mitra/pending'
  ) {
    const mitraStatus = (session.user as { mitraStatus?: string }).mitraStatus
    if (mitraStatus === 'PENDING') {
      return (
        <div className="flex min-h-screen items-center justify-center">
          <BrandLottieLoader size={84} variant="ag" label="Mengalihkan..." />
        </div>
      )
    }
  }

  // Don't use any layout for pending page
  if (pathname === '/dashboard/mitra/pending') {
    return <>{children}</>
  }

  return (
    <AdminLayoutClient userRole="MITRA" isUserActive={true} hasStore={true}>
      <div className="mx-auto max-w-7xl px-2 sm:px-4">{children}</div>
    </AdminLayoutClient>
  )
}
