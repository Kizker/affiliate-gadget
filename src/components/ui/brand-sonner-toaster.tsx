'use client'

import React, { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import {
  Toaster as SonnerToaster,
  toast as sonnerToast,
  useSonner,
  type ToasterProps,
} from 'sonner'
import { useToast } from '@/hooks/use-toast'
import { markToastsDismissedOnRouteChange } from '@/hooks/use-navbar-toast-island'
import {
  BrandToastSuccessIcon,
  BrandToastErrorIcon,
  BrandToastWarningIcon,
  BrandToastInfoIcon,
  BrandToastLoadingIcon,
} from '@/components/ui/brand-toast-icons'
import { GlobalMobileCameraToastFallback } from '@/components/ui/mobile-toast-island-capsule'

/**
 * Custom Brand Sonner Toaster — Affiliate Gadget Floating Glass Pill
 * Selaras 100% dengan estetika Floating Glass Top Nav & Bottom Dock website,
 * dilengkapi ikon animasi custom Retro Lens & progress bar tipis otomatis.
 * Di mobile (< 768px), semua toast dialihkan ke Dynamic Camera Island
 * (langsung di dalam floating top header halaman, atau fallback kapsul kamera).
 */
export function BrandSonnerToaster({
  position = 'top-right',
  visibleToasts = 1,
  expand = false,
  ...props
}: ToasterProps) {
  const pathname = usePathname()
  const prevPathnameRef = useRef<string | null>(pathname)
  const { toasts: sonnerToasts } = useSonner()
  const { toasts: radixToasts, dismiss: dismissRadix } = useToast()

  // Tandai toast lama secara sinkron sebelum efek render halaman baru agar 0ms flash
  if (prevPathnameRef.current !== pathname) {
    markToastsDismissedOnRouteChange(
      sonnerToasts.map((t) => t.id),
      radixToasts.map((t) => String(t.id))
    )
  }

  // Otomatis bersihkan semua toast aktif (Sonner & Radix) setiap kali berpindah halaman
  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname
      try {
        sonnerToast.dismiss()
      } catch {}
      try {
        dismissRadix()
      } catch {}
    }
  }, [pathname, dismissRadix])

  return (
    <>
      <GlobalMobileCameraToastFallback />
      <SonnerToaster
        position={position}
        visibleToasts={visibleToasts}
        expand={expand}
        duration={3000}
        gap={8}
        style={{ zIndex: 2147483647 }}
        offset={{ top: '16px', right: '16px' }}
        mobileOffset={{
          top: 'max(14px, env(safe-area-inset-top, 14px))',
          left: '12px',
          right: '12px',
        }}
        icons={{
          success: <BrandToastSuccessIcon />,
          error: <BrandToastErrorIcon />,
          warning: <BrandToastWarningIcon />,
          info: <BrandToastInfoIcon />,
          loading: <BrandToastLoadingIcon />,
        }}
        toastOptions={{
          unstyled: true,
          classNames: {
            toast:
              'ag-brand-toast group pointer-events-auto relative flex w-full max-w-[calc(100vw-24px)] sm:w-auto sm:min-w-[260px] sm:max-w-[400px] items-center gap-2.5 overflow-hidden rounded-[22px] border border-slate-200/95 bg-white/[0.98] px-3.5 py-2.5 text-slate-900 shadow-[0_20px_44px_-10px_rgba(15,23,42,0.35),0_4px_14px_rgba(15,23,42,0.12)] ring-1 ring-slate-900/[0.08] backdrop-blur-xl backdrop-saturate-150 dark:border-white/25 dark:bg-slate-800/[0.98] dark:text-white dark:ring-white/15',
            icon: 'm-0 flex h-7 w-7 shrink-0 items-center justify-center',
            content: 'flex min-w-0 flex-1 flex-col gap-0.5',
            title:
              'text-[12.5px] font-semibold leading-snug tracking-tight text-slate-900 dark:text-white',
            description:
              'text-[11px] font-normal leading-snug text-slate-500 dark:text-slate-400',
            actionButton:
              'ml-auto shrink-0 rounded-full bg-orange-600 px-3 py-1 text-[11px] font-bold text-white transition hover:bg-orange-700 active:scale-95',
            cancelButton:
              'shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300',
            closeButton:
              'flex h-6 w-6 items-center justify-center rounded-full border border-slate-200/80 bg-white/90 text-slate-400 transition hover:text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
            success: 'ag-brand-toast-success',
            error: 'ag-brand-toast-error',
            warning: 'ag-brand-toast-warning',
            info: 'ag-brand-toast-info',
            loading: 'ag-brand-toast-loading',
            default: 'ag-brand-toast-default',
          },
        }}
        {...props}
      />
    </>
  )
}
