'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import {
  BrandLottieLoader,
  preloadBrandLottie,
} from '@/components/ui/brand-lottie-loader'

const SHOW_DELAY_MS = 80
const SAFETY_TIMEOUT_MS = 8000

function RouteTransitionController() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [visible, setVisible] = useState(false)
  const delayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const currentRouteKey = `${pathname || ''}?${searchParams?.toString() || ''}`

  const clearTimers = () => {
    if (delayTimerRef.current) {
      clearTimeout(delayTimerRef.current)
      delayTimerRef.current = null
    }
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current)
      safetyTimerRef.current = null
    }
  }

  const stopLoading = () => {
    clearTimers()
    setVisible(false)
  }

  const startLoading = () => {
    clearTimers()
    delayTimerRef.current = setTimeout(() => {
      setVisible(true)
    }, SHOW_DELAY_MS)
    safetyTimerRef.current = setTimeout(() => {
      setVisible(false)
    }, SAFETY_TIMEOUT_MS)
  }

  // Selesaikan overlay segera begitu rute selesai berubah
  useEffect(() => {
    stopLoading()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentRouteKey])

  // Idle prefetch lottie_light & 4KB JSON setelah halaman selesai paint pertama (0 beban ke LCP/TBT)
  useEffect(() => {
    let idleId: number | null = null
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null

    const warmUp = () => {
      preloadBrandLottie('camera')
    }

    const scheduleWarmUp = () => {
      if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
        idleId = (
          window as unknown as {
            requestIdleCallback: (
              cb: () => void,
              opts?: { timeout: number }
            ) => number
          }
        ).requestIdleCallback(warmUp, { timeout: 4000 })
      } else {
        fallbackTimer = setTimeout(warmUp, 2500)
      }
    }

    const onFirstInteraction = () => {
      scheduleWarmUp()
      window.removeEventListener('pointerdown', onFirstInteraction)
      window.removeEventListener('touchstart', onFirstInteraction)
      window.removeEventListener('keydown', onFirstInteraction)
    }

    window.addEventListener('pointerdown', onFirstInteraction, {
      passive: true,
      once: true,
    })
    window.addEventListener('touchstart', onFirstInteraction, {
      passive: true,
      once: true,
    })
    window.addEventListener('keydown', onFirstInteraction, {
      passive: true,
      once: true,
    })

    return () => {
      window.removeEventListener('pointerdown', onFirstInteraction)
      window.removeEventListener('touchstart', onFirstInteraction)
      window.removeEventListener('keydown', onFirstInteraction)
      if (
        idleId !== null &&
        typeof window !== 'undefined' &&
        'cancelIdleCallback' in window
      ) {
        ;(
          window as unknown as { cancelIdleCallback: (id: number) => void }
        ).cancelIdleCallback(idleId)
      }
      if (fallbackTimer) clearTimeout(fallbackTimer)
    }
  }, [])

  // Tangkap semua klik link internal & navigasi popstate
  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return
      }

      const target = event.target as HTMLElement | null
      const anchor = target?.closest?.('a') as HTMLAnchorElement | null
      if (!anchor) return
      if (anchor.target && anchor.target !== '_self') return
      if (anchor.hasAttribute('download')) return

      const rawHref = anchor.getAttribute('href')
      if (
        !rawHref ||
        rawHref.startsWith('#') ||
        rawHref.startsWith('mailto:') ||
        rawHref.startsWith('tel:') ||
        rawHref.startsWith('javascript:')
      ) {
        return
      }

      try {
        const dest = new URL(anchor.href, window.location.href)
        if (dest.origin !== window.location.origin) return

        const currentFull = `${window.location.pathname}${window.location.search}`
        const destFull = `${dest.pathname}${dest.search}`
        if (destFull === currentFull) return

        startLoading()
      } catch {
        // Ignore malformed URLs
      }
    }

    const handleCustomStart = () => startLoading()
    const handleCustomEnd = () => stopLoading()
    const handlePopState = () => startLoading()

    document.addEventListener('click', handleClick, true)
    window.addEventListener('popstate', handlePopState)
    window.addEventListener('app-route-loading-start', handleCustomStart)
    window.addEventListener('app-route-loading-end', handleCustomEnd)

    return () => {
      clearTimers()
      document.removeEventListener('click', handleClick, true)
      window.removeEventListener('popstate', handlePopState)
      window.removeEventListener('app-route-loading-start', handleCustomStart)
      window.removeEventListener('app-route-loading-end', handleCustomEnd)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!visible) return null

  return (
    <div
      aria-busy="true"
      className="pointer-events-none fixed inset-0 z-[99990] flex items-center justify-center bg-white/40 backdrop-blur-[2px] duration-150 animate-in fade-in dark:bg-slate-950/45"
    >
      <div className="flex flex-col items-center justify-center rounded-3xl border border-white/80 bg-white/90 px-6 py-5 shadow-[0_18px_45px_-12px_rgba(15,23,42,0.22)] ring-1 ring-slate-900/[0.06] backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/90 dark:ring-white/10">
        <BrandLottieLoader size={76} variant="camera" label="Memuat..." />
      </div>
    </div>
  )
}

export function RouteTransitionLoader() {
  return (
    <Suspense fallback={null}>
      <RouteTransitionController />
    </Suspense>
  )
}
