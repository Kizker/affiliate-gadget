'use client'

import React from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { confirmDialog } from '@/components/ui/brand-confirm-dialog'
import {
  Heart,
  Trash2,
  ExternalLink,
  ShoppingBag,
  Star,
  MapPin,
  CheckCircle2,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react'
import { useWishlistSafe, WishlistItem } from '@/lib/store/wishlist-store'
import { toast } from 'sonner'

interface CustomerWishlistViewProps {
  onBackToOverview?: () => void
  isStandalonePage?: boolean
}

export function CustomerWishlistView({
  onBackToOverview,
  isStandalonePage = false,
}: CustomerWishlistViewProps) {
  const { items, removeItem, clearWishlist, mounted } = useWishlistSafe()
  const [currentPage, setCurrentPage] = React.useState(1)
  const ITEMS_PER_PAGE = 10
  const totalPages = Math.max(1, Math.ceil(items.length / ITEMS_PER_PAGE))

  React.useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(1)
    }
  }, [currentPage, totalPages])

  const paginatedItems = React.useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE
    return items.slice(startIndex, startIndex + ITEMS_PER_PAGE)
  }, [items, currentPage])

  if (!mounted) {
    return (
      <div className="flex h-64 w-full items-center justify-center p-6 text-slate-400">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-orange-500 border-t-transparent" />
      </div>
    )
  }

  const handleRemove = (id: string, name: string, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    removeItem(id)
    toast.info(`Dihapus dari Wishlist: ${name}`)
  }

  const handleClearAll = async () => {
    const confirmed = await confirmDialog({
      title: 'Kosongkan Wishlist?',
      description: 'Semua gadget yang tersimpan di wishlist akan dihapus.',
      confirmText: 'Kosongkan',
      cancelText: 'Batal',
      variant: 'danger',
    })
    if (confirmed) {
      clearWishlist()
      toast.success('Semua item Wishlist berhasil dikosongkan')
    }
  }

  return (
    <div className="w-full max-w-full space-y-3.5 overflow-hidden pb-20">
      {/* Top Header Card (hanya tampil saat ada item; saat kosong langsung tampilkan empty state bersih) */}
      {items.length > 0 && (
        <div
          className={`shadow-xs flex w-full items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 sm:p-4 ${
            isStandalonePage ? 'md:hidden' : ''
          }`}
        >
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
              {items.length} Gadget Tersimpan
            </h3>
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              Daftar produk incaran Anda
            </p>
          </div>

          <button
            type="button"
            onClick={handleClearAll}
            className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-rose-100 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-500 transition hover:bg-rose-100 active:scale-95 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Kosongkan</span>
          </button>
        </div>
      )}

      {/* Empty State: Custom Cute Affiliate Gadget Camera Mascot */}
      {items.length === 0 ? (
        <div className="relative flex flex-col items-center justify-center overflow-hidden rounded-[28px] border border-slate-200/75 bg-white px-6 py-11 text-center shadow-[0_12px_32px_-16px_rgba(15,23,42,0.1)] dark:border-slate-800 dark:bg-slate-900">
          {/* Soft warm brand glow behind mascot */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-6 h-32 w-32 rounded-full bg-orange-400/15 blur-2xl dark:bg-orange-500/15"
          />

          {/* Cute Animated Affiliate Gadget Retro Camera Mascot */}
          <div
            aria-hidden="true"
            className="relative mb-2 flex h-32 w-36 items-center justify-center"
          >
            <svg
              viewBox="0 0 160 144"
              className="h-32 w-36 overflow-visible"
              fill="none"
            >
              {/* Floating soft shadow beneath camera */}
              <ellipse
                cx="80"
                cy="128"
                rx="30"
                ry="5.5"
                fill="#0F172A"
                fillOpacity="0.09"
                className="ag-wish-shadow dark:fill-white/10"
              />

              {/* Twinkling brand sparkles */}
              <path
                d="M28 54L30 48L32 54L38 56L32 58L30 64L28 58L22 56L28 54Z"
                fill="#EA580C"
                className="ag-wish-twinkle-1"
              />
              <circle
                cx="132"
                cy="84"
                r="2.8"
                fill="#FB923C"
                className="ag-wish-twinkle-2"
              />

              {/* Floating cute hearts popping out from camera flash */}
              <path
                d="M113 38C113 34.8 117 33.4 119 36C121 33.4 125 34.8 125 38C125 42 119 46 119 46C119 46 113 42 113 38Z"
                fill="#F43F5E"
                className="ag-wish-heart-1"
              />
              <path
                d="M126 24C126 21.8 128.8 20.8 130.2 22.6C131.6 20.8 134.4 21.8 134.4 24C134.4 26.8 130.2 29.6 130.2 29.6C130.2 29.6 126 26.8 126 24Z"
                fill="#EA580C"
                className="ag-wish-heart-2"
              />
              <path
                d="M102 22C102 20.3 104.2 19.6 105.3 21C106.4 19.6 108.6 20.3 108.6 22C108.6 24.2 105.3 26.4 105.3 26.4C105.3 26.4 102 24.2 102 22Z"
                fill="#FB7185"
                className="ag-wish-heart-3"
              />

              {/* Floating Retro Camera Mascot Group */}
              <g className="ag-wish-float">
                {/* Outer camera squircle (#111111 signature brand) */}
                <rect
                  x="38"
                  y="36"
                  width="84"
                  height="80"
                  rx="22"
                  fill="#111111"
                />
                {/* Top Action Orange band */}
                <path
                  d="M60 41H100A17 17 0 0 1 117 58V67H43V58A17 17 0 0 1 60 41Z"
                  fill="#EA580C"
                />
                {/* Bottom clean white body */}
                <path
                  d="M43 71H117V94A17 17 0 0 1 100 111H60A17 17 0 0 1 43 94V71Z"
                  fill="#FFFFFF"
                />
                {/* Signature retro stripes */}
                <rect x="57" y="41" width="3.5" height="26" fill="#FFFFFF" />
                <rect x="60.5" y="41" width="3.5" height="26" fill="#111111" />
                <rect x="64" y="41" width="3.5" height="26" fill="#FFFFFF" />

                {/* Viewfinder & glowing flash */}
                <rect
                  x="98"
                  y="47"
                  width="13"
                  height="13"
                  rx="3.8"
                  fill="#111111"
                />
                <circle
                  cx="107"
                  cy="51"
                  r="2.3"
                  fill="#FFFFFF"
                  className="ag-toast-flash"
                />

                {/* Cute rosy cheeks on white body */}
                <ellipse
                  cx="54"
                  cy="93"
                  rx="4.2"
                  ry="2.4"
                  fill="#FDA4AF"
                  fillOpacity="0.65"
                />
                <ellipse
                  cx="106"
                  cy="93"
                  rx="4.2"
                  ry="2.4"
                  fill="#FDA4AF"
                  fillOpacity="0.65"
                />

                {/* Camera lens housing */}
                <circle cx="80" cy="84" r="23" fill="#FFFFFF" />
                <circle cx="80" cy="84" r="19" fill="#111111" />
                <circle
                  cx="80"
                  cy="84"
                  r="12.5"
                  stroke="#EA580C"
                  strokeWidth="3.2"
                />

                {/* Cute blinking eyes inside lens */}
                <g className="ag-wish-blink">
                  <circle cx="75.5" cy="83.5" r="2.2" fill="#FFFFFF" />
                  <circle cx="84.5" cy="83.5" r="2.2" fill="#FFFFFF" />
                  {/* Tiny happy smile */}
                  <path
                    d="M77.5 88.2C78.8 89.7 81.2 89.7 82.5 88.2"
                    stroke="#FB923C"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                  />
                </g>
              </g>
            </svg>
          </div>

          <h3 className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-white">
            Belum Ada Gadget Incaran
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Ketuk ikon{' '}
            <span className="font-semibold text-rose-500">&hearts;</span> di
            katalog untuk menyimpan
          </p>

          <div className="mt-5 flex flex-col items-center gap-2">
            <Link
              href="/gadget"
              className="inline-flex items-center gap-1.5 rounded-full bg-orange-500 px-6 py-2.5 text-xs font-bold text-white shadow-sm shadow-orange-500/25 transition hover:bg-orange-600 active:scale-95"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span>Jelajahi Gadget</span>
            </Link>
            {onBackToOverview && (
              <button
                type="button"
                onClick={onBackToOverview}
                className="cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold text-slate-400 transition hover:text-slate-700 active:scale-95 dark:text-slate-500 dark:hover:text-slate-300"
              >
                Kembali ke Profil
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Items List matching Screenshot 2 */
        <div className="flex flex-col space-y-3.5">
          {paginatedItems.map((item: WishlistItem) => {
            const productHref = item.href || `/gadget/${item.id}`
            const displayPrice =
              typeof item.price === 'number'
                ? `Rp ${item.price.toLocaleString('id-ID')}`
                : String(item.price)

            const displayOriginalPrice =
              item.originalPrice != null
                ? typeof item.originalPrice === 'number'
                  ? `Rp ${item.originalPrice.toLocaleString('id-ID')}`
                  : String(item.originalPrice)
                : null

            const imgSrc =
              item.image ||
              (item.images && item.images[0]) ||
              'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=600&q=80'

            return (
              <div
                key={item.id}
                className="shadow-2xs hover:shadow-xs group relative flex w-full max-w-full items-center justify-between gap-2.5 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-3 transition-all hover:border-orange-300 dark:border-slate-800 dark:bg-slate-900 sm:gap-3.5 sm:p-4"
              >
                {/* Clickable Area: Redirects directly to product page */}
                <Link
                  href={productHref}
                  className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4"
                >
                  {/* Clean Thumbnail Image Box (Fixed explicit dimensions 64x64px on mobile, 80x80px on desktop) */}
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-100 bg-slate-50 dark:border-slate-800 dark:bg-slate-800 sm:h-20 sm:w-20">
                    <img
                      src={imgSrc}
                      alt={item.name}
                      width={80}
                      height={80}
                      loading="lazy"
                      onError={(e) => {
                        ;(e.currentTarget as HTMLImageElement).src =
                          'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=600&q=80'
                      }}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  </div>

                  {/* Product Details */}
                  <div className="min-w-0 flex-1 overflow-hidden">
                    <h4 className="line-clamp-2 text-xs font-bold leading-snug text-slate-900 transition-colors group-hover:text-orange-600 dark:text-white dark:group-hover:text-orange-400 sm:text-sm">
                      {item.name}
                    </h4>

                    {/* Price Row */}
                    <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-mono">
                      <span className="whitespace-nowrap text-xs font-bold text-orange-600 dark:text-orange-400 sm:text-sm">
                        {displayPrice}
                      </span>
                      {displayOriginalPrice && (
                        <span className="whitespace-nowrap text-[10.5px] text-slate-400 line-through sm:text-[11px]">
                          {displayOriginalPrice}
                        </span>
                      )}
                    </div>
                  </div>
                </Link>

                {/* Simple Trash Icon Button */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    handleRemove(item.id, item.name, e)
                  }}
                  className="shrink-0 cursor-pointer rounded-xl p-2 text-slate-400 transition-all hover:bg-rose-50 hover:text-rose-600 active:scale-90 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 sm:p-2.5"
                  title="Hapus dari Wishlist"
                  aria-label={`Hapus ${item.name} dari Wishlist`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            )
          })}
        </div>
      )}

      {/* Minimalist Pagination */}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between border-t border-slate-200/80 pt-3.5 dark:border-slate-800">
          <span className="shrink-0 whitespace-nowrap font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
            {paginatedItems.length}/{items.length}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setCurrentPage((p) => Math.max(1, p - 1))
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
              disabled={currentPage === 1}
              className="shrink-0 cursor-pointer whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
            >
              Sebelumnya
            </button>
            <span className="shrink-0 whitespace-nowrap px-1 text-xs font-bold text-slate-800 dark:text-slate-200">
              {currentPage}/{totalPages}
            </span>
            <button
              type="button"
              onClick={() => {
                setCurrentPage((p) => Math.min(totalPages, p + 1))
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
              disabled={currentPage === totalPages}
              className="shrink-0 cursor-pointer whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
            >
              Selanjutnya
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
