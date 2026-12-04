'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

/**
 * Global iOS Safari / Chrome WKWebView Pull-to-Refresh Scroll Guard.
 *
 * Mencegah bug iOS di mana setelah pull-to-refresh (reload halaman), browser
 * otomatis menggeser halaman turun ~48-64px sehingga header sticky atas tertutup
 * dan memantul kembali ke bawah saat pengguna mencoba menggeser ke atas.
 */
export function IosScrollGuard() {
  const pathname = usePathname()

  useEffect(() => {
    if (typeof window === 'undefined') return

    // Pastikan browser tidak memulihkan offset scroll liar saat pull-to-refresh / reload
    try {
      if ('scrollRestoration' in window.history) {
        window.history.scrollRestoration = 'manual'
      }
    } catch {}

    let userInteracted = false
    const markInteracted = () => {
      userInteracted = true
    }

    const forceTopIfNeeded = (onlySmallOffset = false) => {
      if (userInteracted || window.location.hash) return
      const y = window.scrollY || document.documentElement.scrollTop || 0
      if (y === 0) return
      if (onlySmallOffset && y > 220) return

      window.scrollTo({
        top: 0,
        left: 0,
        behavior: 'instant' as ScrollBehavior,
      })
      document.documentElement.scrollTop = 0
      if (document.body) {
        document.body.scrollTop = 0
      }
    }

    // Deteksi apakah halaman baru saja di-reload (mis. pull-to-refresh di iPhone)
    let isReload = false
    try {
      const navEntries = performance.getEntriesByType(
        'navigation'
      ) as PerformanceNavigationTiming[]
      if (navEntries && navEntries[0]?.type === 'reload') {
        isReload = true
      }
    } catch {}

    // Reset instan saat mount / perpindahan rute / reload
    forceTopIfNeeded(!isReload)
    const rafId = window.requestAnimationFrame(() =>
      forceTopIfNeeded(!isReload)
    )

    // Guard lanjutan setelah iOS toolbar selesai animasi pasca pull-to-refresh
    const t1 = window.setTimeout(() => forceTopIfNeeded(true), 80)
    const t2 = window.setTimeout(() => forceTopIfNeeded(true), 220)
    const t3 = window.setTimeout(() => forceTopIfNeeded(true), 450)

    // Tangani bfcache / pageshow & visualViewport resize sesaat setelah reload
    const handlePageShow = () => {
      if (!userInteracted) {
        forceTopIfNeeded(true)
      }
    }
    const handleViewportResize = () => {
      if (!userInteracted) {
        forceTopIfNeeded(true)
      }
    }

    window.addEventListener('touchstart', markInteracted, { passive: true })
    window.addEventListener('wheel', markInteracted, { passive: true })
    window.addEventListener('pageshow', handlePageShow, { passive: true })
    window.visualViewport?.addEventListener('resize', handleViewportResize)

    return () => {
      window.cancelAnimationFrame(rafId)
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      window.clearTimeout(t3)
      window.removeEventListener('touchstart', markInteracted)
      window.removeEventListener('wheel', markInteracted)
      window.removeEventListener('pageshow', handlePageShow)
      window.visualViewport?.removeEventListener('resize', handleViewportResize)
    }
  }, [pathname])

  return null
}
