'use client'

import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { signOut } from 'next-auth/react'
import { LogOut, X, Loader2 } from 'lucide-react'
import { useCartStore } from '@/lib/store/cart-store'
import { useWishlistStore } from '@/lib/store/wishlist-store'

export async function performHardSignOut(targetUrl = '/') {
  try {
    useCartStore.getState().setUserId(null)
    useWishlistStore.getState().setUserId(null)
  } catch {}

  try {
    await Promise.allSettled([
      fetch('/api/auth/logout', {
        method: 'POST',
        cache: 'no-store',
        credentials: 'include',
      }),
      signOut({ redirect: false }),
    ])
  } catch {}

  if (typeof window !== 'undefined') {
    window.location.replace(targetUrl)
  }
}

export interface LogoutConfirmModalProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void | Promise<void>
  title?: string
  description?: string
  confirmText?: string
  cancelText?: string
  isLoading?: boolean
}

export function LogoutConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title = 'Konfirmasi Keluar',
  description,
  confirmText = 'Ya, Keluar',
  cancelText = 'Batal',
  isLoading = false,
}: LogoutConfirmModalProps) {
  const [mounted, setMounted] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  // Keyboard accessibility: ESC key to close
  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting && !isLoading) {
        onClose()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose, isSubmitting, isLoading])

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [isOpen])

  if (!isOpen || !mounted) return null

  const handleConfirmAction = async () => {
    try {
      setIsSubmitting(true)
      try {
        useCartStore.getState().setUserId(null)
        useWishlistStore.getState().setUserId(null)
      } catch {}
      await fetch('/api/auth/logout', {
        method: 'POST',
        cache: 'no-store',
        credentials: 'include',
      }).catch(() => {})
      await onConfirm()
      if (typeof window !== 'undefined') {
        window.location.replace('/')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="logout-modal-title"
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 sm:p-6"
    >
      {/* Backdrop overlay */}
      <div
        className="ag-confirm-backdrop-in fixed inset-0 bg-slate-950/45 backdrop-blur-sm"
        onClick={() => {
          if (!isSubmitting && !isLoading) onClose()
        }}
      />

      {/* Modal Dialog Card */}
      <div className="ag-confirm-card-in relative w-full max-w-[330px] overflow-hidden rounded-[28px] border border-white/85 bg-white/95 p-5 shadow-[0_24px_60px_-14px_rgba(15,23,42,0.32),0_4px_14px_rgba(15,23,42,0.08)] ring-1 ring-slate-900/[0.06] backdrop-blur-xl backdrop-saturate-150 dark:border-white/10 dark:bg-slate-900/95 dark:ring-white/10">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-10 top-0 h-[2.5px] rounded-full bg-gradient-to-r from-rose-400 via-rose-500 to-orange-500"
        />
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting || isLoading}
          className="absolute right-3.5 top-3.5 rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-300"
          aria-label="Tutup dialog"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-col items-center text-center">
          {/* Badge Icon */}
          <div className="relative mb-3.5 flex h-12 w-12 items-center justify-center">
            <span className="ag-toast-ring-pop absolute inset-0 rounded-2xl bg-rose-500/15 dark:bg-rose-400/20" />
            <span className="ag-toast-badge-pop relative flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 ring-1 ring-rose-200/80 dark:bg-rose-950/60 dark:text-rose-400 dark:ring-rose-500/30">
              <LogOut className="h-5 w-5 stroke-[2.2]" />
            </span>
          </div>

          {/* Title & Description */}
          <h3
            id="logout-modal-title"
            className="text-[15px] font-bold tracking-tight text-slate-950 dark:text-white sm:text-base"
          >
            {title}
          </h3>
          {description && (
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {description}
            </p>
          )}

          {/* Action Buttons: Validasi Setuju / Batal */}
          <div className="mt-5 grid w-full grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting || isLoading}
              className="cursor-pointer rounded-full border border-slate-200/90 bg-slate-100/90 py-2.5 text-xs font-bold text-slate-700 transition-all hover:bg-slate-200/80 active:scale-95 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {cancelText}
            </button>
            <button
              type="button"
              onClick={handleConfirmAction}
              disabled={isSubmitting || isLoading}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-rose-600 py-2.5 text-xs font-bold text-white shadow-sm shadow-rose-600/25 transition-all hover:bg-rose-700 active:scale-95 disabled:opacity-70"
            >
              {isSubmitting || isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memproses...</span>
                </>
              ) : (
                <>
                  <LogOut className="h-4 w-4" />
                  <span>{confirmText}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )

  return createPortal(modalContent, document.body)
}
