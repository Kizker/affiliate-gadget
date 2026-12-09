'use client'

import React from 'react'
import { BrandLottieLoader } from '@/components/ui/brand-lottie-loader'

/**
 * Custom Animated Brand Toast Icons — Affiliate Gadget v4 Signature
 * Terinspirasi dari Retro Camera Lens Mark (#111111 + #EA580C) & animasi loading 3D website.
 * Ringan (0ms instant paint), GPU-accelerated, dan mematuhi prefers-reduced-motion.
 */

export function BrandToastSuccessIcon() {
  return (
    <span
      aria-hidden="true"
      className="ag-toast-icon-wrap relative flex h-7 w-7 shrink-0 items-center justify-center"
    >
      {/* Subtle brand aura ring */}
      <span className="ag-toast-ring-pop absolute inset-0 rounded-full bg-emerald-500/15 dark:bg-emerald-400/20" />
      <svg
        viewBox="0 0 32 32"
        className="relative h-7 w-7 overflow-visible"
        fill="none"
      >
        {/* Celebration spark dots (brand orange + emerald) */}
        <circle
          cx="27.5"
          cy="5.5"
          r="1.7"
          fill="#EA580C"
          className="ag-toast-spark-1"
        />
        <circle
          cx="5"
          cy="7"
          r="1.3"
          fill="#10B981"
          className="ag-toast-spark-2"
        />
        {/* Outer lens badge */}
        <rect
          x="3"
          y="3"
          width="26"
          height="26"
          rx="9"
          fill="#111111"
          className="ag-toast-badge-pop dark:fill-slate-800"
        />
        {/* Brand orange inner lens ring */}
        <circle
          cx="16"
          cy="16"
          r="9.25"
          stroke="#EA580C"
          strokeWidth="1.75"
          strokeDasharray="60"
          className="ag-toast-lens-ring"
        />
        {/* Emerald fill core */}
        <circle
          cx="16"
          cy="16"
          r="7.4"
          fill="#10B981"
          className="ag-toast-core-pop"
        />
        {/* Animated checkmark stroke draw */}
        <path
          d="M12.3 16.2L14.9 18.7L19.9 13.5"
          stroke="#FFFFFF"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="20"
          className="ag-toast-check-draw"
        />
      </svg>
    </span>
  )
}

export function BrandToastErrorIcon() {
  return (
    <span
      aria-hidden="true"
      className="ag-toast-icon-wrap relative flex h-7 w-7 shrink-0 items-center justify-center"
    >
      <span className="ag-toast-ring-pop absolute inset-0 rounded-full bg-rose-500/15 dark:bg-rose-400/20" />
      <svg
        viewBox="0 0 32 32"
        className="ag-toast-shake relative h-7 w-7 overflow-visible"
        fill="none"
      >
        <rect
          x="3"
          y="3"
          width="26"
          height="26"
          rx="9"
          fill="#111111"
          className="dark:fill-slate-800"
        />
        <circle
          cx="16"
          cy="16"
          r="9.25"
          stroke="#F43F5E"
          strokeWidth="1.75"
          strokeOpacity="0.85"
        />
        <circle cx="16" cy="16" r="7.4" fill="#E11D48" />
        <path
          d="M13 13L19 19"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeDasharray="12"
          className="ag-toast-x-1"
        />
        <path
          d="M19 13L13 19"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeDasharray="12"
          className="ag-toast-x-2"
        />
      </svg>
    </span>
  )
}

export function BrandToastWarningIcon() {
  return (
    <span
      aria-hidden="true"
      className="ag-toast-icon-wrap relative flex h-7 w-7 shrink-0 items-center justify-center"
    >
      <span className="ag-toast-pulse-soft absolute inset-0 rounded-full bg-amber-500/20" />
      <svg
        viewBox="0 0 32 32"
        className="ag-toast-badge-pop relative h-7 w-7 overflow-visible"
        fill="none"
      >
        <rect
          x="3"
          y="3"
          width="26"
          height="26"
          rx="9"
          fill="#111111"
          className="dark:fill-slate-800"
        />
        <circle cx="16" cy="16" r="9.25" stroke="#F59E0B" strokeWidth="1.75" />
        <circle cx="16" cy="16" r="7.4" fill="#F59E0B" />
        <path
          d="M16 12V16.6"
          stroke="#FFFFFF"
          strokeWidth="2.3"
          strokeLinecap="round"
          className="ag-toast-bang"
        />
        <circle cx="16" cy="19.8" r="1.25" fill="#FFFFFF" />
      </svg>
    </span>
  )
}

export function BrandToastInfoIcon() {
  return (
    <span
      aria-hidden="true"
      className="ag-toast-icon-wrap relative flex h-7 w-7 shrink-0 items-center justify-center"
    >
      {/* Mini Affiliate Gadget Retro Camera Mark dengan animasi kilatan flash */}
      <svg
        viewBox="0 0 32 32"
        className="ag-toast-badge-pop relative h-7 w-7 overflow-visible"
        fill="none"
      >
        {/* Outer camera body */}
        <rect x="3" y="3" width="26" height="26" rx="8.5" fill="#111111" />
        {/* Top orange stripe */}
        <path
          d="M9.5 4.8H22.5A4.7 4.7 0 0 1 27.2 9.5V12.8H4.8V9.5A4.7 4.7 0 0 1 9.5 4.8Z"
          fill="#EA580C"
        />
        {/* Bottom white body */}
        <path
          d="M4.8 14H27.2V22.5A4.7 4.7 0 0 1 22.5 27.2H9.5A4.7 4.7 0 0 1 4.8 22.5V14Z"
          fill="#FFFFFF"
        />
        {/* Mini stripe detail */}
        <rect x="9" y="4.8" width="1.4" height="8" fill="#FFFFFF" />
        <rect x="10.4" y="4.8" width="1.4" height="8" fill="#111111" />
        {/* Viewfinder & animated flash glint */}
        <rect
          x="21.5"
          y="6.6"
          width="4.2"
          height="4.2"
          rx="1.2"
          fill="#111111"
        />
        <circle
          cx="24.2"
          cy="8"
          r="1.15"
          fill="#FFFFFF"
          className="ag-toast-flash"
        />
        {/* Camera lens */}
        <circle cx="16" cy="18.2" r="7.2" fill="#FFFFFF" />
        <circle cx="16" cy="18.2" r="6" fill="#111111" />
        <circle
          cx="16"
          cy="18.2"
          r="3.2"
          stroke="#EA580C"
          strokeWidth="1.9"
          className="ag-toast-lens-pulse"
        />
        <circle cx="17.3" cy="16.9" r="0.95" fill="#FFFFFF" />
      </svg>
    </span>
  )
}

export function BrandToastLoadingIcon() {
  return (
    <span
      aria-hidden="true"
      className="relative flex h-7 w-7 shrink-0 items-center justify-center"
    >
      <BrandLottieLoader
        size={28}
        variant="camera"
        speed={1.15}
        className="pointer-events-none"
      />
    </span>
  )
}
