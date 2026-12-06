'use client'

import { useEffect, useRef, useState } from 'react'
import type { AnimationItem } from 'lottie-web'

export type BrandLottieVariant = 'camera' | 'ag' | 'success'

const LOTTIE_PATHS: Record<BrandLottieVariant, string> = {
  camera: '/brand/lottie/v4-camera-loading-3d.json',
  ag: '/brand/lottie/v4-camera-ag-loading-3d.json',
  success: '/brand/lottie/v4-success-check-3d.json',
}

// Module-level singleton caches: fetch JSON & import lottie_light at most ONCE per session
const jsonCache = new Map<string, Promise<Record<string, unknown>>>()
let lottieModulePromise: Promise<
  typeof import('lottie-web/build/player/lottie_light')
> | null = null

function getLottiePlayer() {
  if (!lottieModulePromise) {
    lottieModulePromise = import('lottie-web/build/player/lottie_light')
  }
  return lottieModulePromise
}

function getAnimationJson(variant: BrandLottieVariant) {
  const path = LOTTIE_PATHS[variant]
  let cached = jsonCache.get(path)
  if (!cached) {
    cached = fetch(path, { cache: 'force-cache' }).then((res) => {
      if (!res.ok) {
        throw new Error(`Failed to load Lottie asset: ${path}`)
      }
      return res.json() as Promise<Record<string, unknown>>
    })
    // Evict failed promises so retry is possible
    cached.catch(() => {
      jsonCache.delete(path)
    })
    jsonCache.set(path, cached)
  }
  return cached
}

function cloneAnimationData(
  data: Record<string, unknown>
): Record<string, unknown> {
  if (typeof structuredClone === 'function') {
    return structuredClone(data)
  }
  return JSON.parse(JSON.stringify(data)) as Record<string, unknown>
}

/**
 * Prefetch lottie_light chunk & 4KB gzipped JSON saat browser idle (zero impact FCP/LCP/TBT)
 */
export function preloadBrandLottie(variant: BrandLottieVariant = 'camera') {
  if (typeof window === 'undefined') return
  void getLottiePlayer().catch(() => {})
  void getAnimationJson(variant).catch(() => {})
}

export interface BrandLottieLoaderProps {
  size?: number
  variant?: BrandLottieVariant
  label?: string
  speed?: number
  loop?: boolean
  className?: string
  labelClassName?: string
}

export function BrandLottieLoader({
  size = 80,
  variant = 'camera',
  label,
  speed = 1,
  loop,
  className = '',
  labelClassName = '',
}: BrandLottieLoaderProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [ready, setReady] = useState(false)
  const shouldLoop = loop ?? variant !== 'success'

  useEffect(() => {
    let cancelled = false
    let anim: AnimationItem | null = null

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const handleVisibilityChange = () => {
      if (!anim) return
      if (document.hidden) {
        anim.pause()
      } else if (!prefersReducedMotion && shouldLoop) {
        anim.play()
      }
    }

    async function init() {
      try {
        const [lottieMod, rawData] = await Promise.all([
          getLottiePlayer(),
          getAnimationJson(variant),
        ])
        if (cancelled || !containerRef.current) return

        const lottie = lottieMod.default ?? lottieMod
        containerRef.current.innerHTML = ''
        anim = lottie.loadAnimation({
          container: containerRef.current,
          renderer: 'svg',
          loop: shouldLoop && !prefersReducedMotion,
          autoplay: !prefersReducedMotion,
          animationData: cloneAnimationData(rawData),
          rendererSettings: {
            preserveAspectRatio: 'xMidYMid meet',
            progressiveLoad: false,
            hideOnTransparent: true,
          },
        })

        if (speed !== 1) {
          anim.setSpeed(speed)
        }
        setReady(true)
        document.addEventListener('visibilitychange', handleVisibilityChange)
      } catch {
        // Fallback SVG tetap tampil mulus tanpa crash
      }
    }

    void init()

    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      if (anim) {
        anim.destroy()
        anim = null
      }
    }
  }, [variant, speed, shouldLoop])

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label || 'Memuat'}
      className={`inline-flex flex-col items-center justify-center gap-2 ${className}`}
    >
      <div
        className="relative flex shrink-0 items-center justify-center"
        style={{ width: size, height: size }}
      >
        {/* Zero-flash static brand mark fallback while lottie_light loads (~20ms first time) */}
        {!ready && (
          <img
            src="/brand/logo-mark-light.svg"
            alt=""
            width={Math.round(size * 0.72)}
            height={Math.round(size * 0.72)}
            className="animate-pulse object-contain opacity-90"
            style={{
              width: Math.round(size * 0.72),
              height: Math.round(size * 0.72),
            }}
          />
        )}
        <div
          ref={containerRef}
          className={`absolute inset-0 h-full w-full transition-opacity duration-150 ${
            ready ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </div>
      {label && (
        <span
          className={`text-xs font-semibold tracking-tight text-slate-600 dark:text-slate-300 ${labelClassName}`}
        >
          {label}
        </span>
      )}
    </div>
  )
}

export interface PageLoadingScreenProps {
  label?: string
  variant?: BrandLottieVariant
  size?: number
  fullScreen?: boolean
  className?: string
}

export function PageLoadingScreen({
  label = 'Memuat halaman...',
  variant = 'camera',
  size = 88,
  fullScreen = false,
  className = '',
}: PageLoadingScreenProps) {
  return (
    <div
      className={`flex w-full items-center justify-center ${
        fullScreen
          ? 'min-h-screen bg-slate-50/90 dark:bg-slate-950'
          : 'min-h-[55vh] py-16'
      } ${className}`}
    >
      <BrandLottieLoader size={size} variant={variant} label={label} />
    </div>
  )
}

export function BrandSuccess({
  size = 96,
  label,
  className = '',
}: {
  size?: number
  label?: string
  className?: string
}) {
  return (
    <BrandLottieLoader
      size={size}
      variant="success"
      loop={false}
      label={label}
      className={className}
    />
  )
}
