'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { useSonner, toast as sonnerToast } from 'sonner'
import { useToast } from '@/hooks/use-toast'

export type NavbarToastType =
  | 'success'
  | 'error'
  | 'warning'
  | 'info'
  | 'loading'
  | 'default'

export type NavbarToastPhase = 'idle' | 'typing' | 'holding' | 'backspacing'

interface ActiveToastPayload {
  key: string
  text: string
  type: NavbarToastType
  source: 'sonner' | 'radix'
  rawId: string | number
}

// Reference counter global agar class body tidak terhapus prematur saat perpindahan halaman SPA
let mountedNavCount = 0

function registerMobileNavMount() {
  if (typeof document === 'undefined') return () => {}
  mountedNavCount += 1
  document.body.classList.add('mobile-top-nav-mounted')
  return () => {
    mountedNavCount = Math.max(0, mountedNavCount - 1)
    if (mountedNavCount === 0) {
      document.body.classList.remove('mobile-top-nav-mounted')
    }
  }
}

function extractNodeText(node: unknown): string {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node)
  }
  if (typeof node === 'function') {
    try {
      return extractNodeText((node as () => unknown)())
    } catch {
      return ''
    }
  }
  if (Array.isArray(node)) {
    return node.map(extractNodeText).filter(Boolean).join(' ')
  }
  if (
    typeof node === 'object' &&
    'props' in (node as Record<string, unknown>)
  ) {
    const props = (node as { props?: { children?: unknown } }).props
    return extractNodeText(props?.children)
  }
  return ''
}

function normalizeSonnerType(type?: string): NavbarToastType {
  switch (type) {
    case 'success':
      return 'success'
    case 'error':
      return 'error'
    case 'warning':
      return 'warning'
    case 'info':
      return 'info'
    case 'loading':
      return 'loading'
    default:
      return 'default'
  }
}

export interface UseNavbarToastIslandResult {
  isActive: boolean
  phase: NavbarToastPhase
  displayedText: string
  fullText: string
  toastType: NavbarToastType
  flashKey: number
  iconsHidden: boolean
  dismissNow: () => void
}

/**
 * Mengubah Floating MobileTopNav menjadi Dynamic Camera Island Toast saat ada notifikasi:
 * 1. Flash kamera memancar dari ikon kamera kiri
 * 2. Tiga ikon kanan (Search, Chat, Keranjang) bergeser keluar ke kanan & bersembunyi
 * 3. Teks notifikasi muncul dengan efek ketik (typewriter) kiri -> kanan
 * 4. Setelah jeda baca, teks terhapus dengan efek backspace kanan -> kiri
 *    sembari ketiga ikon kanan bergeser kembali dari kanan ke kiri
 */
export function useNavbarToastIsland(): UseNavbarToastIslandResult {
  const { toasts: sonnerToasts } = useSonner()
  const { toasts: radixToasts, dismiss: dismissRadix } = useToast()

  const [phase, setPhase] = useState<NavbarToastPhase>('idle')
  const [displayedText, setDisplayedText] = useState('')
  const [fullText, setFullText] = useState('')
  const [toastType, setToastType] = useState<NavbarToastType>('default')
  const [flashKey, setFlashKey] = useState(0)
  const [iconsHidden, setIconsHidden] = useState(false)

  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([])
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const lastHandledKeyRef = useRef<string | null>(null)
  const activePayloadRef = useRef<ActiveToastPayload | null>(null)

  const clearAnimationTimers = useCallback(() => {
    timersRef.current.forEach((t) => clearTimeout(t))
    timersRef.current = []
    if (intervalRef.current) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
  }, [])

  // Daftarkan keberadaan MobileTopNav agar toast mengambang disembunyikan di layar mobile (< 768px)
  useEffect(() => {
    return registerMobileNavMount()
  }, [])

  const finishAndReset = useCallback(() => {
    clearAnimationTimers()
    setPhase('idle')
    setDisplayedText('')
    setFullText('')
    setIconsHidden(false)
    lastHandledKeyRef.current = null
    const active = activePayloadRef.current
    activePayloadRef.current = null
    if (active) {
      if (active.source === 'sonner') {
        try {
          sonnerToast.dismiss(active.rawId)
        } catch {}
      } else {
        try {
          dismissRadix(String(active.rawId))
        } catch {}
      }
    }
  }, [clearAnimationTimers, dismissRadix])

  const startBackspaceExit = useCallback(
    (textToErase: string) => {
      clearAnimationTimers()
      if (!textToErase) {
        finishAndReset()
        return
      }

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches

      if (prefersReducedMotion) {
        finishAndReset()
        return
      }

      setPhase('backspacing')
      // Mulai geser 3 ikon kembali dari kanan ke kiri seiring efek backspace berlangsung
      let remaining = textToErase.length
      const stepMs = Math.max(
        8,
        Math.min(18, Math.floor(320 / Math.max(remaining, 1)))
      )
      const revealIconsAt = Math.ceil(remaining * 0.65)

      intervalRef.current = setInterval(() => {
        remaining -= 1
        if (remaining <= revealIconsAt) {
          setIconsHidden(false)
        }
        if (remaining <= 0) {
          setDisplayedText('')
          setIconsHidden(false)
          finishAndReset()
        } else {
          setDisplayedText(textToErase.slice(0, remaining))
        }
      }, stepMs)
    },
    [clearAnimationTimers, finishAndReset]
  )

  const dismissNow = useCallback(() => {
    if (phase === 'idle' || phase === 'backspacing') return
    startBackspaceExit(displayedText || fullText)
  }, [phase, displayedText, fullText, startBackspaceExit])

  // Pilih toast aktif terbaru (Sonner atau Radix)
  const latestPayload: ActiveToastPayload | null = (() => {
    const activeSonner = sonnerToasts[sonnerToasts.length - 1]
    if (activeSonner) {
      const titleText = extractNodeText(activeSonner.title).trim()
      const descText = extractNodeText(activeSonner.description).trim()
      const combined =
        titleText && descText
          ? `${titleText} · ${descText}`
          : titleText || descText
      if (combined) {
        return {
          key: `sonner:${activeSonner.id}:${activeSonner.type || 'default'}:${combined}`,
          text: combined,
          type: normalizeSonnerType(activeSonner.type),
          source: 'sonner',
          rawId: activeSonner.id,
        }
      }
    }

    const activeRadix = radixToasts.find((t) => t.open !== false)
    if (activeRadix) {
      const titleText = extractNodeText(activeRadix.title).trim()
      const descText = extractNodeText(activeRadix.description).trim()
      const combined =
        titleText && descText
          ? `${titleText} · ${descText}`
          : titleText || descText
      if (combined) {
        const mappedType: NavbarToastType =
          activeRadix.variant === 'destructive'
            ? 'error'
            : activeRadix.variant === 'success'
              ? 'success'
              : 'success'
        return {
          key: `radix:${activeRadix.id}:${mappedType}:${combined}`,
          text: combined,
          type: mappedType,
          source: 'radix',
          rawId: activeRadix.id,
        }
      }
    }

    return null
  })()

  useEffect(() => {
    // Hanya jalankan di layar mobile (< 768px) tempat MobileTopNav tampil
    if (typeof window === 'undefined') return
    const isMobileViewport = window.innerWidth < 768
    if (!isMobileViewport) return

    if (!latestPayload) {
      // Jika sebelumnya sedang loading toast dan sekarang sudah di-dismiss eksternal
      if (
        activePayloadRef.current?.type === 'loading' &&
        phase !== 'idle' &&
        phase !== 'backspacing'
      ) {
        startBackspaceExit(fullText)
      }
      return
    }

    if (latestPayload.key === lastHandledKeyRef.current) {
      return
    }

    lastHandledKeyRef.current = latestPayload.key
    activePayloadRef.current = latestPayload
    clearAnimationTimers()

    const text = latestPayload.text
    setFullText(text)
    setToastType(latestPayload.type)
    setIconsHidden(true)
    setFlashKey((k) => k + 1)

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (prefersReducedMotion) {
      setPhase('holding')
      setDisplayedText(text)
      if (latestPayload.type !== 'loading') {
        const holdTimer = setTimeout(() => {
          finishAndReset()
        }, 2400)
        timersRef.current.push(holdTimer)
      }
      return
    }

    // Fase 1 & 2: Flash kamera + geser ikon ke kanan -> mulai mengetik dari kiri ke kanan
    setPhase('typing')
    setDisplayedText('')

    const startTypingDelay = setTimeout(() => {
      let index = 0
      const charMs = Math.max(
        11,
        Math.min(24, Math.floor(520 / Math.max(text.length, 1)))
      )

      intervalRef.current = setInterval(() => {
        index += 1
        setDisplayedText(text.slice(0, index))
        if (index >= text.length) {
          if (intervalRef.current) {
            clearInterval(intervalRef.current)
            intervalRef.current = null
          }
          setPhase('holding')

          // Jika loading, tahan sampai toast diganti/dismissed; selain itu tahan ~1.85s lalu backspace
          if (latestPayload.type !== 'loading') {
            const holdTimer = setTimeout(() => {
              startBackspaceExit(text)
            }, 1850)
            timersRef.current.push(holdTimer)
          }
        }
      }, charMs)
    }, 130)

    timersRef.current.push(startTypingDelay)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestPayload?.key])

  // Cleanup saat komponen unmount
  useEffect(() => {
    return () => {
      clearAnimationTimers()
    }
  }, [clearAnimationTimers])

  return {
    isActive: phase !== 'idle',
    phase,
    displayedText,
    fullText,
    toastType,
    flashKey,
    iconsHidden,
    dismissNow,
  }
}
