'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'

/**
 * Client-Side SPA Route Scroll-to-Top Guard (Aman untuk iOS Chrome & Safari Pull-to-Refresh).
 *
 * PENTING (Bug WKWebView / iOS Chrome Pull-to-Refresh):
 * - JANGAN memanggil `window.scrollTo(0, 0)`, mengubah `scrollTop`, menimpa
 *   `history.scrollRestoration = 'manual'`, atau memasang listener `visualViewport.resize`
 *   pada initial mount / hard reload / pull-to-refresh.
 * - Pada iOS Chrome (WKWebView), memanggil `scrollTo(0, 0)` saat animasi pull-to-refresh
 *   dan `UIScrollView.contentInset.top` sedang settle menyebabkan offset konten terkunci
 *   ~56px di bawah address bar Chrome (bagian atas halaman terpotong dan memantul balik
 *   ke bawah saat pengguna mencoba menarik ke atas).
 * - Guard ini HANYA berjalan saat perpindahan rute SPA antar halaman (`prevPathname !== pathname`)
 *   ketika posisi scroll aktual positif (`window.scrollY > 0`).
 */
export function IosScrollGuard() {
  const pathname = usePathname()
  const prevPathnameRef = useRef<string | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return

    const prevPathname = prevPathnameRef.current
    prevPathnameRef.current = pathname

    // Abaikan initial mount & hard reload (pull-to-refresh) pada jalur SPA agar contentInset iOS tetap presisi
    if (prevPathname === null || prevPathname === pathname) {
      return
    }

    // Hanya reset ke atas saat perpindahan rute SPA dan memang sedang ter-scroll ke bawah
    if (window.location.hash) return
    if (window.scrollY > 0) {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    }
  }, [pathname])

  // Post-reload / pull-to-refresh settle guard (iOS Safari, Chrome iOS, Google App WKWebView):
  // Pada WKWebView iOS, pull-to-refresh sering memicu positive scroll drift (+40px..+90px, setinggi
  // UIRefreshControl / top bar inset) beberapa ratus milidetik setelah dokumen termuat, dan di
  // in-app browser iOS (seperti Google App) pull-to-refresh sering terlaporkan sebagai 'navigate'
  // (bukan 'reload'). Guard ini mencegat positive drift selama 1.8s awal HANYA sebelum user menyentuh
  // layar, tanpa pernah melawan negative scrollY (pull-to-refresh) atau back_forward restoration.
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (window.location.hash) return

    let isReload = false
    let isBackForward = false
    try {
      const navEntry = performance.getEntriesByType('navigation')[0] as
        | PerformanceNavigationTiming
        | undefined
      isReload = navEntry?.type === 'reload'
      isBackForward = navEntry?.type === 'back_forward'
    } catch {}

    // Jangan ganggu posisi scroll saat tombol Back/Forward browser
    if (isBackForward) return

    let userTouched = false
    let cleanedUp = false

    const correctDrift = () => {
      if (!userTouched && window.scrollY > 4) {
        if (isReload || window.scrollY < 260) {
          window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
        }
      }
    }

    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) {
        correctDrift()
      }
    }

    const timers: number[] = []
    let rafId = 0

    const cleanup = () => {
      if (cleanedUp) return
      cleanedUp = true
      if (rafId) window.cancelAnimationFrame(rafId)
      timers.forEach((id) => window.clearTimeout(id))
      window.removeEventListener('touchstart', markTouched)
      window.removeEventListener('wheel', markTouched)
      window.removeEventListener('keydown', markTouched)
      window.removeEventListener('scroll', correctDrift)
      window.removeEventListener('load', correctDrift)
      window.removeEventListener('pageshow', handlePageShow)
    }

    const markTouched = () => {
      userTouched = true
      cleanup()
    }

    window.addEventListener('touchstart', markTouched, {
      once: true,
      passive: true,
    })
    window.addEventListener('wheel', markTouched, {
      once: true,
      passive: true,
    })
    window.addEventListener('keydown', markTouched, {
      once: true,
      passive: true,
    })
    window.addEventListener('scroll', correctDrift, { passive: true })
    window.addEventListener('load', correctDrift, { once: true })
    window.addEventListener('pageshow', handlePageShow)

    // Jalankan koreksi seketika di frame pertama + checkpoint settle WKWebView iOS
    rafId = window.requestAnimationFrame(correctDrift)
    timers.push(window.setTimeout(correctDrift, 120))
    timers.push(window.setTimeout(correctDrift, 450))
    timers.push(window.setTimeout(correctDrift, 950))
    timers.push(window.setTimeout(cleanup, 1800))

    return cleanup
  }, [])

  return null
}
