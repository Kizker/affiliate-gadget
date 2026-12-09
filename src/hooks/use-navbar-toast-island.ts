'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { usePathname } from 'next/navigation'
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

// Reference counter + subscriber global agar semua floating header & fallback tahu apakah ada header aktif
let mountedNavCount = 0
const mountListeners = new Set<(count: number) => void>()
// ID toast yang sedang berjalan saat user berpindah halaman -> langsung diblokir 0ms (cegah 1-frame flash di halaman tujuan)
const dismissedOnNavigationIds = new Set<string>()

export function markToastsDismissedOnRouteChange(
  sonnerIds: Array<string | number>,
  radixIds: Array<string>
) {
  sonnerIds.forEach((id) => dismissedOnNavigationIds.add(`sonner:${id}`))
  radixIds.forEach((id) => dismissedOnNavigationIds.add(`radix:${id}`))
  // Batasi ukuran set agar tidak menumpuk di sesi panjang
  if (dismissedOnNavigationIds.size > 50) {
    const entries = Array.from(dismissedOnNavigationIds)
    entries.slice(0, entries.length - 25).forEach((k) => {
      dismissedOnNavigationIds.delete(k)
    })
  }
}

function notifyMountListeners() {
  mountListeners.forEach((fn) => fn(mountedNavCount))
}

function registerMobileNavMount() {
  if (typeof document === 'undefined') return () => {}
  mountedNavCount += 1
  document.body.classList.add('mobile-top-nav-mounted')
  notifyMountListeners()
  return () => {
    mountedNavCount = Math.max(0, mountedNavCount - 1)
    if (mountedNavCount === 0) {
      document.body.classList.remove('mobile-top-nav-mounted')
    }
    notifyMountListeners()
  }
}

export function useHasMountedMobileHeader(): boolean {
  const [hasHeader, setHasHeader] = useState(() => mountedNavCount > 0)

  useEffect(() => {
    setHasHeader(mountedNavCount > 0)
    const listener = (count: number) => setHasHeader(count > 0)
    mountListeners.add(listener)
    return () => {
      mountListeners.delete(listener)
    }
  }, [])

  return hasHeader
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

export interface UseNavbarToastIslandOptions {
  /** Daftarkan komponen ini sebagai floating mobile header aktif (default: true). Set false untuk fallback global. */
  registerMount?: boolean
  /** Nonaktifkan penangkapan toast (misal pada fallback ketika halaman sudah memiliki floating header aktif). */
  enabled?: boolean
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
 * Mengubah Floating Mobile Navbar menjadi Dynamic Camera Island Toast saat ada notifikasi:
 * 1. Flash kamera memancar dari ikon kamera kiri
 * 2. Ikon/aksi kanan bergeser keluar ke kanan & bersembunyi
 * 3. Teks notifikasi muncul dengan efek ketik (typewriter) kiri -> kanan
 * 4. Setelah jeda baca, teks terhapus dengan efek backspace kanan -> kiri
 *    sembari ikon kanan bergeser kembali dari kanan ke kiri
 */
export function useNavbarToastIsland(
  options: UseNavbarToastIslandOptions = {}
): UseNavbarToastIslandResult {
  const { registerMount = true, enabled = true } = options
  const pathname = usePathname()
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
  const lastSonnerKeyRef = useRef<string | null>(null)
  const lastRadixKeyRef = useRef<string | null>(null)
  const activePayloadRef = useRef<ActiveToastPayload | null>(null)
  const prevPathnameRef = useRef<string | null>(pathname)

  const clearAnimationTimers = useCallback(() => {
    timersRef.current.forEach((t) => clearTimeout(t))
    timersRef.current = []
    if (intervalRef.current) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
  }, [])

  // Daftarkan keberadaan Floating Mobile Header agar toast mengambang disembunyikan di layar mobile (< 768px)
  useEffect(() => {
    if (!registerMount) return
    return registerMobileNavMount()
  }, [registerMount])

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
      // Mulai geser ikon kembali dari kanan ke kiri seiring efek backspace berlangsung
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

  // Otomatis hilangkan semua notifikasi yang sedang berjalan saat user berpindah halaman (route change)
  const isRouteChanging = prevPathnameRef.current !== pathname
  if (isRouteChanging) {
    markToastsDismissedOnRouteChange(
      sonnerToasts.map((t) => t.id),
      radixToasts.map((t) => String(t.id))
    )
  }

  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname
      clearAnimationTimers()
      setPhase('idle')
      setDisplayedText('')
      setFullText('')
      setIconsHidden(false)
      lastHandledKeyRef.current = null
      activePayloadRef.current = null
      try {
        sonnerToast.dismiss()
      } catch {}
      try {
        dismissRadix()
      } catch {}
    }
  }, [pathname, clearAnimationTimers, dismissRadix])

  // Jika komponen dinonaktifkan (misal fallback berhenti karena header ter-mount), reset bersih
  useEffect(() => {
    if (!enabled && phase !== 'idle') {
      clearAnimationTimers()
      setPhase('idle')
      setDisplayedText('')
      setFullText('')
      setIconsHidden(false)
      lastHandledKeyRef.current = null
      activePayloadRef.current = null
    }
  }, [enabled, phase, clearAnimationTimers])

  // Pilih toast TERBARU (Sonner v2 me-prepend toast terbaru di index 0: [newest, ...older])
  const latestSonnerPayload: ActiveToastPayload | null = (() => {
    if (!enabled || isRouteChanging) return null
    const newestSonner = sonnerToasts.find(
      (t) => !dismissedOnNavigationIds.has(`sonner:${t.id}`)
    )
    if (!newestSonner) return null
    const titleText = extractNodeText(newestSonner.title).trim()
    const descText = extractNodeText(newestSonner.description).trim()
    const combined =
      titleText && descText
        ? `${titleText} · ${descText}`
        : titleText || descText
    if (!combined) return null
    return {
      key: `sonner:${newestSonner.id}:${newestSonner.type || 'default'}:${combined}`,
      text: combined,
      type: normalizeSonnerType(newestSonner.type),
      source: 'sonner',
      rawId: newestSonner.id,
    }
  })()

  const latestRadixPayload: ActiveToastPayload | null = (() => {
    if (!enabled || isRouteChanging) return null
    const newestRadix = radixToasts.find(
      (t) => t.open !== false && !dismissedOnNavigationIds.has(`radix:${t.id}`)
    )
    if (!newestRadix) return null
    const titleText = extractNodeText(newestRadix.title).trim()
    const descText = extractNodeText(newestRadix.description).trim()
    const combined =
      titleText && descText
        ? `${titleText} · ${descText}`
        : titleText || descText
    if (!combined) return null
    const mappedType: NavbarToastType =
      newestRadix.variant === 'destructive'
        ? 'error'
        : newestRadix.variant === 'success'
          ? 'success'
          : 'success'
    return {
      key: `radix:${newestRadix.id}:${mappedType}:${combined}`,
      text: combined,
      type: mappedType,
      source: 'radix',
      rawId: newestRadix.id,
    }
  })()

  // Prioritaskan sumber mana pun yang baru saja berubah (instant interrupt saat spam)
  const latestPayload: ActiveToastPayload | null = (() => {
    const hasNewSonner =
      latestSonnerPayload &&
      latestSonnerPayload.key !== lastSonnerKeyRef.current
    const hasNewRadix =
      latestRadixPayload && latestRadixPayload.key !== lastRadixKeyRef.current

    if (hasNewSonner) return latestSonnerPayload
    if (hasNewRadix) return latestRadixPayload
    return latestSonnerPayload || latestRadixPayload
  })()

  useEffect(() => {
    if (!enabled) return
    if (typeof window === 'undefined') return
    const isMobileViewport = window.innerWidth < 768
    if (!isMobileViewport) return

    if (!latestPayload) {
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

    // Jika ada notifikasi baru saat spam, segera hapus seluruh toast lama dari antrean Sonner/Radix
    // agar notifikasi lama tidak muncul balik setelah notifikasi terbaru selesai
    if (latestPayload.source === 'sonner') {
      lastSonnerKeyRef.current = latestPayload.key
      sonnerToasts.forEach((t) => {
        if (t.id !== latestPayload.rawId) {
          try {
            sonnerToast.dismiss(t.id)
          } catch {}
        }
      })
    } else {
      lastRadixKeyRef.current = latestPayload.key
      sonnerToasts.forEach((t) => {
        try {
          sonnerToast.dismiss(t.id)
        } catch {}
      })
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
  }, [latestPayload?.key, enabled])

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
