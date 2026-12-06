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

    // Abaikan initial mount & hard reload (pull-to-refresh) agar contentInset iOS tetap presisi
    if (prevPathname === null || prevPathname === pathname) {
      return
    }

    // Hanya reset ke atas saat perpindahan rute SPA dan memang sedang ter-scroll ke bawah
    if (window.location.hash) return
    if (window.scrollY > 0) {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    }
  }, [pathname])

  return null
}
