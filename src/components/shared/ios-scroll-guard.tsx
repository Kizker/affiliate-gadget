'use client'

import { useEffect, useLayoutEffect } from 'react'
import { usePathname } from 'next/navigation'

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect

/**
 * Global iOS Safari / Chrome WKWebView Scroll-to-Top & Pull-to-Refresh Guard.
 *
 * 1. Menjamin setiap navigasi rute baru (misal dari katalog posisi bawah ke detail
 *    produk `/gadget/[id]`) SELALU dimulai dari puncak halaman (`y = 0`), mengatasi bug
 *    Next.js App Router + sticky header yang kadang mewarisi offset scroll halaman sebelumnya.
 * 2. Mencegah bug iOS pasca pull-to-refresh yang menggeser halaman turun ~48-64px.
 */
export function IosScrollGuard() {
  const pathname = usePathname()

  useIsomorphicLayoutEffect(() => {
    if (typeof window === 'undefined') return

    // Pastikan browser tidak memulihkan offset scroll liar saat navigasi / reload
    try {
      if ('scrollRestoration' in window.history) {
        window.history.scrollRestoration = 'manual'
      }
    } catch {}

    let userInteracted = false
    const markInteracted = () => {
      userInteracted = true
    }

    const forceTop = () => {
      if (userInteracted || window.location.hash) return
      const y =
        window.scrollY ||
        document.documentElement.scrollTop ||
        document.body?.scrollTop ||
        0
      if (y === 0) return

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

    // Reset instan secara sinkron sebelum browser melukis frame rute baru
    forceTop()
    const raf1 = window.requestAnimationFrame(() => {
      forceTop()
      window.requestAnimationFrame(forceTop)
    })

    // Guard lanjutan pasca animasi toolbar iOS / hidrasi Next.js App Router
    const t1 = window.setTimeout(forceTop, 60)
    const t2 = window.setTimeout(forceTop, 180)
    const t3 = window.setTimeout(forceTop, 360)

    const handlePageShow = () => {
      if (!userInteracted) {
        forceTop()
      }
    }
    const handleViewportResize = () => {
      if (!userInteracted) {
        forceTop()
      }
    }

    window.addEventListener('touchstart', markInteracted, { passive: true })
    window.addEventListener('wheel', markInteracted, { passive: true })
    window.addEventListener('pageshow', handlePageShow, { passive: true })
    window.visualViewport?.addEventListener('resize', handleViewportResize)

    return () => {
      window.cancelAnimationFrame(raf1)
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
