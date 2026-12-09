'use client'

import React, { useEffect, useState, useCallback, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Trash2, AlertTriangle, ShieldCheck } from 'lucide-react'

export type ConfirmDialogVariant = 'danger' | 'warning' | 'primary'

export interface ConfirmDialogOptions {
  title: string
  description?: string
  confirmText?: string
  cancelText?: string
  variant?: ConfirmDialogVariant
}

interface ActiveConfirmRequest extends ConfirmDialogOptions {
  resolve: (confirmed: boolean) => void
}

type ConfirmListener = (req: ActiveConfirmRequest | null) => void

let activeListener: ConfirmListener | null = null
let pendingRequest: ActiveConfirmRequest | null = null

/**
 * Global custom themed confirmation dialog pengganti window.confirm() native browser.
 * Menggunakan gaya Floating Glass Squircle + animasi spring custom Affiliate Gadget.
 */
export function confirmDialog(
  options: string | ConfirmDialogOptions
): Promise<boolean> {
  const normalized: ConfirmDialogOptions =
    typeof options === 'string'
      ? {
          title: options,
          variant: 'danger',
        }
      : options

  return new Promise<boolean>((resolve) => {
    if (typeof window === 'undefined') {
      resolve(false)
      return
    }

    // Jika sebelumnya ada dialog yang belum terjawab, batalkan secara aman
    if (pendingRequest) {
      pendingRequest.resolve(false)
    }

    const request: ActiveConfirmRequest = {
      title: normalized.title,
      description: normalized.description,
      confirmText:
        normalized.confirmText ||
        (normalized.variant === 'primary' ? 'Ya, Lanjutkan' : 'Ya, Hapus'),
      cancelText: normalized.cancelText || 'Batal',
      variant: normalized.variant || 'danger',
      resolve,
    }

    pendingRequest = request

    if (activeListener) {
      activeListener(request)
    } else {
      // Fallback aman hanya jika host belum ter-mount (misal environment test terisolasi)
      const fallback = window.confirm(
        normalized.description
          ? `${normalized.title}\n${normalized.description}`
          : normalized.title
      )
      pendingRequest = null
      resolve(fallback)
    }
  })
}

export function BrandConfirmDialogHost() {
  const [request, setRequest] = useState<ActiveConfirmRequest | null>(null)
  const [isClosing, setIsClosing] = useState(false)
  const [mounted, setMounted] = useState(false)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    setMounted(true)
    const listener: ConfirmListener = (req) => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
      setIsClosing(false)
      setRequest(req)
    }
    activeListener = listener
    if (pendingRequest) {
      setRequest(pendingRequest)
    }
    return () => {
      if (activeListener === listener) {
        activeListener = null
      }
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current)
      }
    }
  }, [])

  const settle = useCallback(
    (confirmed: boolean) => {
      if (!request || isClosing) return
      setIsClosing(true)
      const current = request
      if (pendingRequest === current) {
        pendingRequest = null
      }
      // Biarkan animasi exit singkat (160ms) berjalan mulus sebelum unmount
      closeTimerRef.current = setTimeout(() => {
        setRequest(null)
        setIsClosing(false)
        current.resolve(confirmed)
      }, 160)
    },
    [request, isClosing]
  )

  useEffect(() => {
    if (!request) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        settle(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [request, settle])

  if (!mounted || !request) return null

  const variant = request.variant || 'danger'

  const confirmBtnClass =
    variant === 'danger'
      ? 'bg-rose-600 text-white shadow-sm shadow-rose-600/25 hover:bg-rose-700'
      : 'bg-orange-500 text-white shadow-sm shadow-orange-500/25 hover:bg-orange-600'

  const ringAuraClass =
    variant === 'danger'
      ? 'bg-rose-500/15 dark:bg-rose-400/20'
      : variant === 'warning'
        ? 'bg-amber-500/20 dark:bg-amber-400/20'
        : 'bg-orange-500/15 dark:bg-orange-400/20'

  const iconBgClass =
    variant === 'danger'
      ? 'bg-rose-50 text-rose-600 ring-1 ring-rose-200/80 dark:bg-rose-950/60 dark:text-rose-400 dark:ring-rose-500/30'
      : variant === 'warning'
        ? 'bg-amber-50 text-amber-600 ring-1 ring-amber-200/80 dark:bg-amber-950/60 dark:text-amber-400 dark:ring-amber-500/30'
        : 'bg-orange-50 text-orange-600 ring-1 ring-orange-200/80 dark:bg-orange-950/60 dark:text-orange-400 dark:ring-orange-500/30'

  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="ag-confirm-title"
      aria-describedby={request.description ? 'ag-confirm-desc' : undefined}
      onClick={() => settle(false)}
      className={`fixed inset-0 z-[999999] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm ${
        isClosing ? 'ag-confirm-backdrop-out' : 'ag-confirm-backdrop-in'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-[330px] overflow-hidden rounded-[28px] border border-white/85 bg-white/95 p-5 text-center shadow-[0_24px_60px_-14px_rgba(15,23,42,0.32),0_4px_14px_rgba(15,23,42,0.08)] ring-1 ring-slate-900/[0.06] backdrop-blur-xl backdrop-saturate-150 dark:border-white/10 dark:bg-slate-900/95 dark:ring-white/10 ${
          isClosing ? 'ag-confirm-card-out' : 'ag-confirm-card-in'
        }`}
      >
        {/* Top subtle accent shimmer */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-10 top-0 h-[2.5px] rounded-full ${
            variant === 'danger'
              ? 'bg-gradient-to-r from-rose-400 via-rose-500 to-orange-500'
              : variant === 'warning'
                ? 'bg-gradient-to-r from-amber-400 via-orange-500 to-amber-400'
                : 'bg-gradient-to-r from-orange-400 via-orange-500 to-amber-400'
          }`}
        />

        {/* Animated Brand Icon */}
        <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center">
          <span className="relative flex h-12 w-12 items-center justify-center">
            <span
              className={`ag-toast-ring-pop absolute inset-0 rounded-2xl ${ringAuraClass}`}
            />
            <span
              className={`relative flex h-12 w-12 items-center justify-center rounded-2xl ${iconBgClass} ${
                variant === 'danger' ? 'ag-toast-shake' : 'ag-toast-badge-pop'
              }`}
            >
              {variant === 'danger' ? (
                <Trash2 className="h-5 w-5 stroke-[2.2]" />
              ) : variant === 'warning' ? (
                <AlertTriangle className="h-5 w-5 stroke-[2.2]" />
              ) : (
                <ShieldCheck className="h-5 w-5 stroke-[2.2]" />
              )}
            </span>
          </span>
        </div>

        {/* Title & Optional Description */}
        <h3
          id="ag-confirm-title"
          className="text-[15px] font-bold leading-snug tracking-tight text-slate-900 dark:text-white"
        >
          {request.title}
        </h3>
        {request.description && (
          <p
            id="ag-confirm-desc"
            className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400"
          >
            {request.description}
          </p>
        )}

        {/* Action Pill Buttons */}
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => settle(false)}
            className="cursor-pointer rounded-full border border-slate-200/90 bg-slate-100/90 px-4 py-2.5 text-xs font-bold text-slate-700 transition-all hover:bg-slate-200/80 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {request.cancelText}
          </button>
          <button
            type="button"
            onClick={() => settle(true)}
            className={`cursor-pointer rounded-full px-4 py-2.5 text-xs font-bold transition-all active:scale-95 ${confirmBtnClass}`}
          >
            {request.confirmText}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
