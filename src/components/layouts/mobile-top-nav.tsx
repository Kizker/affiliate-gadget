'use client'

import { useState, useEffect, useRef } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { MessageSquare, ShoppingBag, ArrowLeft, Search, X } from 'lucide-react'
import { useCartStore } from '@/lib/store/cart-store'
import { toast } from 'sonner'

interface MobileTopNavProps {
  chatHref?: string
  backHref?: string
  title?: string
  showBack?: boolean
  subtitle?: string
  onBack?: () => void
  searchable?: boolean
  searchValue?: string
  onSearchChange?: (val: string) => void
  onSearchSubmit?: (e?: React.FormEvent) => void
  onClearSearch?: () => void
  searchPlaceholder?: string
  scrollThreshold?: number
}

export function MobileTopNav({
  chatHref = '/dashboard/customer/chat',
  backHref,
  title,
  showBack = false,
  onBack,
  searchable = true,
  searchValue,
  onSearchChange,
  onSearchSubmit,
  onClearSearch,
}: MobileTopNavProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { data: session, status } = useSession()
  const [mounted, setMounted] = useState(false)
  const [localSearch, setLocalSearch] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)
  const { items } = useCartStore()

  useEffect(() => {
    setMounted(true)
  }, [])

  const cartCount =
    mounted && status === 'authenticated'
      ? items.reduce((sum, item) => sum + item.quantity, 0)
      : 0

  const isChatActive =
    pathname?.startsWith('/dashboard/customer/chat') ||
    pathname?.startsWith('/dashboard/admin/chat')

  const isCartActive = pathname === '/cart'

  const effectiveSearchValue =
    searchValue !== undefined ? searchValue : localSearch

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (onSearchChange) {
      onSearchChange(e.target.value)
    } else {
      setLocalSearch(e.target.value)
    }
  }

  const handleClear = () => {
    if (onClearSearch) {
      onClearSearch()
    } else {
      setLocalSearch('')
    }
    if (searchInputRef.current) {
      searchInputRef.current.focus()
    }
  }

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (searchInputRef.current) {
      searchInputRef.current.blur()
    }
    if (onSearchSubmit) {
      onSearchSubmit(e)
    } else if (effectiveSearchValue.trim()) {
      router.push(
        `/gadget?search=${encodeURIComponent(effectiveSearchValue.trim())}`
      )
    }
  }

  const handleBack = () => {
    if (onBack) {
      onBack()
      return
    }
    if (typeof window !== 'undefined') {
      const currentPath = window.location.pathname
      window.history.back()

      // Fallback jika tidak ada riwayat navigasi sebelumnya di browser tab
      setTimeout(() => {
        if (
          typeof window !== 'undefined' &&
          window.location.pathname === currentPath
        ) {
          if (backHref) {
            router.push(backHref)
          } else {
            router.push('/')
          }
        }
      }, 250)
      return
    }

    if (backHref) {
      router.push(backHref)
    } else {
      router.push('/')
    }
  }

  return (
    <header className="pointer-events-none sticky top-2.5 z-40 px-3 py-1 [transform:translate3d(0,0,0)]">
      {/* Floating Glass Top Capsule (Seirama dengan Floating Glass Bottom Dock) */}
      <div className="pointer-events-auto mx-auto flex h-12 w-full max-w-md items-center gap-2 rounded-full border border-white/75 bg-white/75 px-2 shadow-[0_10px_28px_-6px_rgba(15,23,42,0.16),0_2px_8px_rgba(15,23,42,0.05)] ring-1 ring-slate-900/[0.07] backdrop-blur-xl backdrop-saturate-150 dark:border-white/10 dark:bg-slate-900/75 dark:ring-white/10">
        {showBack ? (
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={handleBack}
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-slate-900/[0.05] text-slate-700 transition-all hover:text-orange-600 active:scale-90 dark:bg-white/10 dark:text-slate-200"
              aria-label="Kembali"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            {title && (
              <h1 className="min-w-0 flex-1 truncate text-sm font-extrabold text-slate-900 dark:text-white">
                {title}
              </h1>
            )}
          </div>
        ) : (
          <>
            {/* 1. Paling Kiri: Logo Icon */}
            <Link
              href="/gadget"
              prefetch={false}
              aria-label="AffiliateGadget Beranda"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-950 p-1.5 transition-transform active:scale-90"
            >
              <Image
                src="/logo.webp"
                alt=""
                width={24}
                height={24}
                className="h-full w-full object-contain"
                priority
              />
            </Link>

            {/* 2. Tengah: Floating Smart Search Bar (Tanpa placeholder, magnifier di kanan dalam search bar) */}
            {searchable ? (
              <form
                role="search"
                action=""
                onSubmit={handleSubmit}
                className="relative flex h-9 min-w-0 flex-1 items-center rounded-full border border-slate-900/[0.06] bg-slate-900/[0.045] transition-all focus-within:border-orange-500/60 focus-within:bg-white/95 dark:border-white/10 dark:bg-white/10 dark:focus-within:bg-slate-900/95"
              >
                <input
                  ref={searchInputRef}
                  type="search"
                  name="q"
                  inputMode="search"
                  enterKeyHint="search"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="off"
                  value={effectiveSearchValue}
                  onChange={handleInputChange}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' ||
                      e.keyCode === 13 ||
                      e.which === 13
                    ) {
                      e.currentTarget.blur()
                      handleSubmit(e)
                    }
                  }}
                  placeholder=""
                  aria-label="Cari gadget atau merek"
                  className="h-full w-full min-w-0 bg-transparent pl-3.5 pr-1 text-xs font-medium text-slate-900 outline-none dark:text-white [&::-webkit-search-cancel-button]:hidden"
                />
                {effectiveSearchValue && (
                  <button
                    type="button"
                    onClick={handleClear}
                    aria-label="Hapus kata kunci pencarian"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="submit"
                  aria-label="Cari produk smartphone"
                  className="mr-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:text-orange-600 focus:outline-none dark:text-slate-300 dark:hover:text-orange-400"
                >
                  <Search className="h-4 w-4" />
                </button>
              </form>
            ) : (
              <div className="min-w-0 flex-1" />
            )}
          </>
        )}

        {/* 3 & 4. Kanan: Logo Chat & Logo Keranjang */}
        <div className="flex shrink-0 items-center gap-1">
          <Link
            href={chatHref}
            prefetch={false}
            className={`flex h-9 w-9 items-center justify-center rounded-full transition-all active:scale-90 ${
              isChatActive
                ? 'bg-orange-500/15 text-orange-700 dark:bg-orange-500/20 dark:text-orange-400'
                : 'text-slate-700 hover:bg-slate-900/5 hover:text-orange-600 dark:text-slate-200 dark:hover:bg-white/10'
            }`}
            aria-label="Chat Customer Service"
            title="Chat"
          >
            <MessageSquare className="h-[19px] w-[19px]" strokeWidth={1.9} />
          </Link>

          <Link
            href="/cart"
            prefetch={false}
            onClick={(e) => {
              if (session?.user?.role && session.user.role !== 'CUSTOMER') {
                e.preventDefault()
                toast.error('Silahkan login menggunakan akun customer')
              }
            }}
            className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-all active:scale-90 ${
              isCartActive
                ? 'bg-orange-500/15 text-orange-700 dark:bg-orange-500/20 dark:text-orange-400'
                : 'text-slate-700 hover:bg-slate-900/5 hover:text-orange-600 dark:text-slate-200 dark:hover:bg-white/10'
            }`}
            aria-label="Keranjang Belanja"
          >
            <ShoppingBag className="h-[19px] w-[19px]" strokeWidth={1.9} />
            {mounted && cartCount > 0 && (
              <span className="absolute right-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-orange-600 px-1 text-[9px] font-bold text-white ring-2 ring-white/90 animate-in zoom-in dark:ring-slate-900">
                {cartCount > 9 ? '9+' : cartCount}
              </span>
            )}
          </Link>
        </div>
      </div>
    </header>
  )
}
