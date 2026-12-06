'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import {
  BrandLottieLoader,
  preloadBrandLottie,
} from '@/components/ui/brand-lottie-loader'

// Hanya muncul jika jaringan/server benar-benar lambat (> 320ms).
// Transisi cepat (< 320ms) langsung pindah instan 0ms tanpa overlay apapun!
const SHOW_DELAY_MS = 320
const SAFETY_TIMEOUT_MS = 1800

function isEquivalentMobileHome(a: string, b: string): boolean {
  if (typeof window === 'undefined' || window.innerWidth >= 768) return false
  const cleanA = a.split('?')[0]
  const cleanB = b.split('?')[0]
  const hasQueryA = a.includes('?') && a.split('?')[1].length > 0
  const hasQueryB = b.includes('?') && b.split('?')[1].length > 0
  if (hasQueryA || hasQueryB) return false
  return (
    (cleanA === '/' && cleanB === '/gadget') ||
    (cleanA === '/gadget' && cleanB === '/')
  )
}

function RouteTransitionController() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [visible, setVisible] = useState(false)
  const delayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const startHrefRef = useRef<string>('')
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
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current)
      pollTimerRef.current = null
    }
  }

  const stopLoading = () => {
    clearTimers()
    setVisible(false)
  }

  const startLoading = () => {
    clearTimers()
    startHrefRef.current =
      typeof window !== 'undefined' ? window.location.href : ''

    delayTimerRef.current = setTimeout(() => {
      // Jika URL sudah berubah sebelum threshold tercapai, batalkan overlay
      if (
        typeof window !== 'undefined' &&
        window.location.href !== startHrefRef.current
      ) {
        stopLoading()
        return
      }
      setVisible(true)
      pollTimerRef.current = setInterval(() => {
        if (
          typeof window !== 'undefined' &&
          window.location.href !== startHrefRef.current
        ) {
          stopLoading()
        }
      }, 100)
    }, SHOW_DELAY_MS)

    safetyTimerRef.current = setTimeout(() => {
      stopLoading()
    }, SAFETY_TIMEOUT_MS)
  }

  // Selesaikan overlay seketika begitu rute berubah
  useEffect(() => {
    stopLoading()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentRouteKey])

  // Idle prefetch lottie_light & 4KB JSON setelah interaksi pertama (0 dampak ke LCP/TBT)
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

  // Tangkap klik link internal pada BUBBLE phase (setelah React onClick selesai sehingga e.defaultPrevented akurat!)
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
      // Abaikan klik pada button interaktif di dalam/dekat kartu (wishlist, share, back custom, dll)
      if (target?.closest?.('button')) return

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
        if (isEquivalentMobileHome(currentFull, destFull)) return

        // Tunggu microtask agar handler onClick React yang memanggil preventDefault() terdeteksi sempurna
        queueMicrotask(() => {
          if (!event.defaultPrevented) {
            startLoading()
          }
        })
      } catch {
        // Ignore malformed URLs
      }
    }

    const handleCustomStart = () => startLoading()
    const handleCustomEnd = () => stopLoading()

    // Bubble phase (false) — bukan capture phase!
    document.addEventListener('click', handleClick, false)
    window.addEventListener('app-route-loading-start', handleCustomStart)
    window.addEventListener('app-route-loading-end', handleCustomEnd)

    return () => {
      clearTimers()
      document.removeEventListener('click', handleClick, false)
      window.removeEventListener('app-route-loading-start', handleCustomStart)
      window.removeEventListener('app-route-loading-end', handleCustomEnd)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!visible) return null

  return (
    <div
      aria-busy="true"
      className="pointer-events-none fixed inset-0 z-[99990] flex items-center justify-center duration-100 animate-in fade-in"
    >
      <div className="flex flex-col items-center justify-center rounded-3xl border border-slate-200/80 bg-white/95 px-5 py-4 shadow-[0_16px_40px_-10px_rgba(15,23,42,0.2)] backdrop-blur-md dark:border-white/10 dark:bg-slate-900/95">
        <BrandLottieLoader size={64} variant="camera" label="Memuat..." />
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
