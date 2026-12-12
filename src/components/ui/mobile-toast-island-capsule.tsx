'use client'

import React from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import {
  useNavbarToastIsland,
  useHasMountedMobileHeader,
  type NavbarToastType,
} from '@/hooks/use-navbar-toast-island'

export function getNavbarToastStyles(
  isToastMode: boolean,
  toastType: NavbarToastType
) {
  const ringClass = !isToastMode
    ? 'border-white/75 ring-slate-900/[0.07] dark:border-white/10 dark:ring-white/10'
    : toastType === 'error'
      ? 'border-rose-300/90 ring-rose-500/20 dark:border-rose-400/50 dark:ring-rose-500/30'
      : toastType === 'warning'
        ? 'border-amber-300/90 ring-amber-500/20 dark:border-amber-400/50 dark:ring-amber-500/30'
        : toastType === 'success'
          ? 'border-emerald-300/90 ring-emerald-500/20 dark:border-emerald-400/50 dark:ring-emerald-500/30'
          : 'border-orange-300/90 ring-orange-500/20 dark:border-orange-400/50 dark:ring-orange-500/30'

  const caretClass =
    toastType === 'error'
      ? 'bg-rose-500'
      : toastType === 'warning'
        ? 'bg-amber-500'
        : toastType === 'success'
          ? 'bg-emerald-500'
          : 'bg-orange-500'

  const textClass =
    toastType === 'error'
      ? 'text-rose-700 dark:text-rose-300'
      : 'text-slate-900 dark:text-white'

  const progressClass =
    toastType === 'loading'
      ? 'ag-nav-toast-progress-loading w-2/5 right-auto bg-gradient-to-r from-orange-500 to-amber-400'
      : toastType === 'error'
        ? 'ag-nav-toast-progress bg-gradient-to-r from-rose-500 to-rose-400'
        : toastType === 'warning'
          ? 'ag-nav-toast-progress bg-gradient-to-r from-amber-500 to-orange-500'
          : toastType === 'success'
            ? 'ag-nav-toast-progress bg-gradient-to-r from-emerald-500 to-orange-500'
            : 'ag-nav-toast-progress bg-gradient-to-r from-orange-600 to-orange-400'

  return { ringClass, caretClass, textClass, progressClass }
}

interface MobileToastIslandCapsuleProps {
  /** Konten sisi kiri saat idle (misal tombol Back) */
  left: React.ReactNode
  /** Konten tengah saat idle (misal judul halaman) */
  center?: React.ReactNode
  /** Konten sisi kanan saat idle (ikon/badge/tombol aksi yang ikut slide keluar ke kanan & balik ke kiri) */
  right?: React.ReactNode
  /** Gunakan latar transparan saat idle (contoh: Detail Produk sebelum di-scroll) */
  transparentWhenIdle?: boolean
  /** Tambahan class untuk kapsul */
  className?: string
}

/**
 * Kapsul Floating Glass Top Header Mobile universal yang otomatis bertransformasi menjadi
 * Dynamic Camera Island Toast (Kamera Flash + Typewriter Kiri->Kanan + Slide Ikon + Backspace)
 * pada setiap halaman mobile (Wishlist, Checkout, Profil/Alamat/Keamanan, Detail Produk, dll).
 */
export function MobileToastIslandCapsule({
  left,
  center,
  right,
  transparentWhenIdle = false,
  className = '',
}: MobileToastIslandCapsuleProps) {
  const navToast = useNavbarToastIsland()
  const isToastMode = navToast.isActive
  const { ringClass, caretClass, textClass, progressClass } =
    getNavbarToastStyles(isToastMode, navToast.toastType)

  const glassBgClass = isToastMode
    ? `border bg-white/[0.98] shadow-[0_18px_40px_-8px_rgba(15,23,42,0.34),0_4px_14px_rgba(15,23,42,0.12)] ring-1 backdrop-blur-xl backdrop-saturate-150 dark:bg-slate-800/[0.98] dark:shadow-[0_18px_44px_-8px_rgba(0,0,0,0.85)] ${ringClass}`
    : transparentWhenIdle
      ? 'bg-transparent border-transparent ring-transparent shadow-none'
      : `border bg-white/75 shadow-[0_10px_28px_-6px_rgba(15,23,42,0.16),0_2px_8px_rgba(15,23,42,0.05)] ring-1 backdrop-blur-xl backdrop-saturate-150 dark:bg-slate-900/75 ${ringClass}`

  const capsuleNode = (
    <div
      className={`pointer-events-auto relative mx-auto flex h-12 w-full max-w-md items-center justify-between gap-2 overflow-hidden rounded-full px-2.5 transition-all duration-300 ${glassBgClass} ${className}`}
    >
      {/* Camera Flash Light Sweep */}
      {isToastMode && (
        <span
          key={`sweep-${navToast.flashKey}`}
          aria-hidden="true"
          className="ag-nav-flash-sweep pointer-events-none absolute inset-y-0 left-0 z-30 w-28"
        />
      )}

      {/* Bottom Hairline Progress Bar */}
      {isToastMode && (
        <span
          key={`prog-${navToast.flashKey}`}
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-0 left-5 right-5 z-30 h-[2px] origin-left rounded-full ${progressClass}`}
        />
      )}

      {isToastMode ? (
        <>
          {/* Kamera Retro kiri + kilatan flash */}
          <button
            type="button"
            onClick={navToast.dismissNow}
            aria-label="Tutup notifikasi"
            className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full p-0.5 active:scale-90"
          >
            <span
              key={`cam-${navToast.flashKey}`}
              className="ag-nav-camera-recoil inline-flex items-center justify-center"
            >
              <Image
                src="/brand/logo-mark-light.svg"
                alt=""
                width={32}
                height={32}
                unoptimized
                className="h-8 w-8 object-contain dark:hidden"
                priority
              />
              <Image
                src="/brand/logo-mark-dark.svg"
                alt=""
                width={32}
                height={32}
                unoptimized
                className="hidden h-8 w-8 object-contain dark:block"
                priority
              />
            </span>
            <span
              key={`burst-${navToast.flashKey}`}
              aria-hidden="true"
              className="ag-nav-flash-burst pointer-events-none absolute -right-1 -top-1 z-20 h-6 w-6 rounded-full"
            />
          </button>

          {/* Teks notifikasi efek Typewriter -> Backspace */}
          <div
            role="status"
            aria-live="polite"
            onClick={navToast.dismissNow}
            className="flex min-w-0 flex-1 cursor-pointer items-center overflow-hidden pr-1"
          >
            <span
              className={`truncate whitespace-nowrap text-[12px] font-semibold leading-tight tracking-tight ${textClass}`}
            >
              {navToast.displayedText}
            </span>
            <span
              aria-hidden="true"
              className={`ag-typewriter-caret ml-0.5 inline-block h-3.5 w-[1.5px] shrink-0 rounded-full ${caretClass}`}
            />
          </div>
        </>
      ) : (
        <>
          {left}
          {center}
        </>
      )}

      {/* Konten kanan ikut meluncur keluar ke kanan & balik masuk dari kanan ke kiri saat backspace */}
      {right !== undefined && (
        <div
          className={`ag-nav-icons-group flex shrink-0 items-center overflow-hidden ${
            navToast.iconsHidden
              ? 'ag-nav-icons-hidden'
              : 'ag-nav-icons-visible'
          }`}
        >
          {right}
        </div>
      )}
    </div>
  )

  if (isToastMode && typeof document !== 'undefined') {
    return (
      <>
        <div
          aria-hidden="true"
          className="pointer-events-none mx-auto h-12 w-full max-w-md opacity-0"
        />
        {createPortal(
          <div className="pointer-events-none fixed left-0 right-0 top-0 z-[2147483647] px-3 pb-2 pt-[max(0.75rem,env(safe-area-inset-top,0.75rem))] md:hidden">
            {capsuleNode}
          </div>,
          document.body
        )}
      </>
    )
  }

  return capsuleNode
}

/**
 * Fallback Dynamic Camera Island untuk halaman mobile (< 768px) yang TIDAK memiliki
 * floating top header (misal Overview Profil, Chat Fullscreen, Login, Dashboard Admin Mobile).
 * Memastikan 100% semua toast mobile di seluruh website memakai animasi kamera flash + typewriter + backspace!
 */
export function GlobalMobileCameraToastFallback() {
  const hasMountedHeader = useHasMountedMobileHeader()
  const navToast = useNavbarToastIsland({
    registerMount: false,
    enabled: !hasMountedHeader,
  })

  if (hasMountedHeader || !navToast.isActive) return null

  const { ringClass, caretClass, textClass, progressClass } =
    getNavbarToastStyles(true, navToast.toastType)

  return (
    <div className="pointer-events-none fixed left-0 right-0 top-0 z-[2147483647] px-3 pb-2 pt-[max(0.75rem,env(safe-area-inset-top,0.75rem))] md:hidden">
      <div
        onClick={navToast.dismissNow}
        className={`ag-fallback-island-enter pointer-events-auto relative mx-auto flex h-12 w-full max-w-md cursor-pointer items-center gap-2 overflow-hidden rounded-full border bg-white/[0.98] px-2.5 shadow-[0_18px_40px_-8px_rgba(15,23,42,0.34),0_4px_14px_rgba(15,23,42,0.12)] ring-1 backdrop-blur-xl backdrop-saturate-150 dark:bg-slate-800/[0.98] dark:shadow-[0_18px_44px_-8px_rgba(0,0,0,0.85)] ${ringClass}`}
      >
        <span
          key={`fb-sweep-${navToast.flashKey}`}
          aria-hidden="true"
          className="ag-nav-flash-sweep pointer-events-none absolute inset-y-0 left-0 z-30 w-28"
        />
        <span
          key={`fb-prog-${navToast.flashKey}`}
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-0 left-5 right-5 z-30 h-[2px] origin-left rounded-full ${progressClass}`}
        />

        <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full p-0.5">
          <span
            key={`fb-cam-${navToast.flashKey}`}
            className="ag-nav-camera-recoil inline-flex items-center justify-center"
          >
            <Image
              src="/brand/logo-mark-light.svg"
              alt=""
              width={32}
              height={32}
              unoptimized
              className="h-8 w-8 object-contain dark:hidden"
              priority
            />
            <Image
              src="/brand/logo-mark-dark.svg"
              alt=""
              width={32}
              height={32}
              unoptimized
              className="hidden h-8 w-8 object-contain dark:block"
              priority
            />
          </span>
          <span
            key={`fb-burst-${navToast.flashKey}`}
            aria-hidden="true"
            className="ag-nav-flash-burst pointer-events-none absolute -right-1 -top-1 z-20 h-6 w-6 rounded-full"
          />
        </span>

        <div
          role="status"
          aria-live="polite"
          className="flex min-w-0 flex-1 items-center overflow-hidden pr-2"
        >
          <span
            className={`truncate whitespace-nowrap text-[12px] font-semibold leading-tight tracking-tight ${textClass}`}
          >
            {navToast.displayedText}
          </span>
          <span
            aria-hidden="true"
            className={`ag-typewriter-caret ml-0.5 inline-block h-3.5 w-[1.5px] shrink-0 rounded-full ${caretClass}`}
          />
        </div>
      </div>
    </div>
  )
}
