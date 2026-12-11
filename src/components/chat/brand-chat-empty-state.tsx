'use client'

import React from 'react'
import type { ChatPresenceStatus } from '@/lib/chat-status'

/**
 * Indikator titik cahaya kehadiran 3-status di pojok kanan atas foto profil:
 * - online  -> hijau bercahaya
 * - idle    -> kuning bercahaya (tidak aktif)
 * - offline -> abu-abu
 */
export function ChatPresenceDot({
  status,
  className = '',
}: {
  status: ChatPresenceStatus
  className?: string
}) {
  const label =
    status === 'online'
      ? 'Online'
      : status === 'idle'
        ? 'Tidak Aktif'
        : 'Offline'

  const dotClass =
    status === 'online'
      ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]'
      : status === 'idle'
        ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]'
        : 'bg-slate-400 dark:bg-slate-500'

  return (
    <span
      role="status"
      aria-label={label}
      title={label}
      className={`absolute -right-0.5 -top-0.5 z-10 flex h-3 w-3 items-center justify-center rounded-full border-2 border-white dark:border-slate-900 ${dotClass} ${className}`}
    >
      {status === 'online' && (
        <span
          aria-hidden="true"
          className="absolute inset-0 animate-ping rounded-full bg-emerald-400 opacity-60"
        />
      )}
    </span>
  )
}

/**
 * Animasi Empty State Chat Theme Affiliate Gadget — Simple, Lucu, Tanpa Deskripsi Panjang.
 * Maskot Kamera Retro Affiliate Gadget melayang lembut bersama bubble chat kosong beranimasi "...".
 */
export function BrandChatEmptyState() {
  return (
    <div
      role="status"
      aria-label="Belum ada pesan"
      className="flex h-full select-none flex-col items-center justify-center p-6 text-center"
    >
      <div className="relative flex h-32 w-40 items-center justify-center">
        {/* Soft ambient orange glow */}
        <div
          aria-hidden="true"
          className="bg-orange-400/12 pointer-events-none absolute h-24 w-24 rounded-full blur-2xl dark:bg-orange-500/15"
        />

        <svg
          viewBox="0 0 176 144"
          className="relative h-32 w-40 overflow-visible"
          fill="none"
          aria-hidden="true"
        >
          {/* Floating ground shadow */}
          <ellipse
            cx="76"
            cy="126"
            rx="28"
            ry="5"
            fill="#0F172A"
            fillOpacity="0.08"
            className="ag-wish-shadow dark:fill-white/10"
          />

          {/* Tiny brand sparkle */}
          <path
            d="M24 58L26 53L28 58L33 60L28 62L26 67L24 62L19 60L24 58Z"
            fill="#EA580C"
            className="ag-wish-twinkle-1"
          />

          {/* Floating Empty Chat Bubble with Animated Typing Dots */}
          <g className="ag-chat-bubble-float">
            <rect
              x="104"
              y="22"
              width="52"
              height="32"
              rx="14"
              fill="#FFFFFF"
              stroke="#FED7AA"
              strokeWidth="2"
              className="dark:fill-slate-800 dark:stroke-orange-500/40"
            />
            <path
              d="M114 52L108 60L121 54"
              fill="#FFFFFF"
              stroke="#FED7AA"
              strokeWidth="2"
              strokeLinejoin="round"
              className="dark:fill-slate-800 dark:stroke-orange-500/40"
            />
            <path
              d="M113 51.5H122"
              stroke="#FFFFFF"
              strokeWidth="3"
              className="dark:stroke-slate-800"
            />
            {/* Three bouncing brand dots */}
            <circle
              cx="119"
              cy="38"
              r="3"
              fill="#EA580C"
              className="ag-chat-dot-1"
            />
            <circle
              cx="130"
              cy="38"
              r="3"
              fill="#FB923C"
              className="ag-chat-dot-2"
            />
            <circle
              cx="141"
              cy="38"
              r="3"
              fill="#FDBA74"
              className="ag-chat-dot-3"
            />
          </g>

          {/* Cute Floating Affiliate Gadget Retro Camera Mascot */}
          <g className="ag-wish-float">
            <rect x="36" y="38" width="80" height="76" rx="21" fill="#111111" />
            <path
              d="M57 43H95A16 16 0 0 1 111 59V68H41V59A16 16 0 0 1 57 43Z"
              fill="#EA580C"
            />
            <path
              d="M41 72H111V93A16 16 0 0 1 95 109H57A16 16 0 0 1 41 93V72Z"
              fill="#FFFFFF"
            />
            {/* Signature stripes */}
            <rect x="54" y="43" width="3.2" height="25" fill="#FFFFFF" />
            <rect x="57.2" y="43" width="3.2" height="25" fill="#111111" />
            <rect x="60.4" y="43" width="3.2" height="25" fill="#FFFFFF" />
            {/* Viewfinder & flash */}
            <rect
              x="93"
              y="49"
              width="12"
              height="12"
              rx="3.5"
              fill="#111111"
            />
            <circle
              cx="101.5"
              cy="53"
              r="2"
              fill="#FFFFFF"
              className="ag-toast-flash"
            />
            {/* Soft rosy cheeks */}
            <ellipse
              cx="52"
              cy="92"
              rx="3.8"
              ry="2.2"
              fill="#FDA4AF"
              fillOpacity="0.6"
            />
            <ellipse
              cx="100"
              cy="92"
              rx="3.8"
              ry="2.2"
              fill="#FDA4AF"
              fillOpacity="0.6"
            />
            {/* Lens */}
            <circle cx="76" cy="84" r="21.5" fill="#FFFFFF" />
            <circle cx="76" cy="84" r="18" fill="#111111" />
            <circle cx="76" cy="84" r="11.8" stroke="#EA580C" strokeWidth="3" />
            {/* Blinking friendly eyes */}
            <g className="ag-wish-blink">
              <circle cx="71.8" cy="83.5" r="2.1" fill="#FFFFFF" />
              <circle cx="80.2" cy="83.5" r="2.1" fill="#FFFFFF" />
              <path
                d="M73.8 88C75 89.4 77 89.4 78.2 88"
                stroke="#FB923C"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </g>
          </g>
        </svg>
      </div>
      <p className="mt-2 text-xs font-semibold text-slate-400 dark:text-slate-500">
        Belum ada pesan
      </p>
    </div>
  )
}
