'use client'

import { useState, useEffect, useRef, useId } from 'react'
import { flushSync } from 'react-dom'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { MessageSquare, ShoppingBag, ArrowLeft, Search, X } from 'lucide-react'
import { useCartStore } from '@/lib/store/cart-store'
import { toast } from 'sonner'
import { useNavbarToastIsland } from '@/hooks/use-navbar-toast-island'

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
  const searchInputId = useId()
  const { data: session, status } = useSession()
  const [mounted, setMounted] = useState(false)
  const [localSearch, setLocalSearch] = useState('')
  const [isSearchOpen, setIsSearchOpen] = useState(
    Boolean(searchValue && searchValue.trim().length > 0)
  )
  const searchInputRef = useRef<HTMLInputElement>(null)
  const navCapsuleRef = useRef<HTMLDivElement>(null)
  const { items } = useCartStore()
  const navToast = useNavbarToastIsland()

  useEffect(() => {
    setMounted(true)
  }, [])

  const effectiveSearchValue =
    searchValue !== undefined ? searchValue : localSearch

  // Jika ada nilai pencarian aktif (misal dari URL query), otomatis buka search bar
  useEffect(() => {
    if (effectiveSearchValue.trim().length > 0) {
      setIsSearchOpen(true)
    }
  }, [effectiveSearchValue])

  // Tutup animasi search bar saat user klik di luar kapsul dan input masih kosong
  useEffect(() => {
    if (!isSearchOpen) return
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (
        navCapsuleRef.current &&
        !navCapsuleRef.current.contains(e.target as Node) &&
        !effectiveSearchValue.trim()
      ) {
        setIsSearchOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('touchstart', handleOutsideClick, {
      passive: true,
    })
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('touchstart', handleOutsideClick)
    }
  }, [isSearchOpen, effectiveSearchValue])

  const cartCount =
    mounted && status === 'authenticated'
      ? items.reduce((sum, item) => sum + item.quantity, 0)
      : 0

  const isChatActive =
    pathname?.startsWith('/dashboard/customer/chat') ||
    pathname?.startsWith('/dashboard/admin/chat')

  const isCartActive = pathname === '/cart'

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (onSearchChange) {
      onSearchChange(e.target.value)
    } else {
      setLocalSearch(e.target.value)
    }
  }

  const handleInputFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsSearchOpen(true)
    // Pastikan kursor berada di ujung kanan teks bila sudah ada keyword (hindari mengganggu caret iOS saat input kosong)
    const input = e.currentTarget
    const len = input.value.length
    if (len > 0) {
      try {
        input.setSelectionRange(len, len)
      } catch {}
      requestAnimationFrame(() => {
        try {
          const curLen = input.value.length
          if (curLen > 0) {
            input.setSelectionRange(curLen, curLen)
          }
        } catch {}
      })
    }
  }

  const handleOpenSearch = () => {
    // Commit state isSearchOpen secara sinkron di dalam user gesture sebelum focus() agar iOS WebKit tidak menolak keyboard
    flushSync(() => {
      setIsSearchOpen(true)
    })
    const input = searchInputRef.current
    if (input) {
      input.focus()
      const len = input.value.length
      if (len > 0) {
        try {
          input.setSelectionRange(len, len)
        } catch {}
      }
    }
  }

  const handleClear = () => {
    if (onClearSearch) {
      onClearSearch()
    } else if (onSearchChange) {
      onSearchChange('')
    } else {
      setLocalSearch('')
    }
    const input = searchInputRef.current
    if (input) {
      input.focus()
    }
  }

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!isSearchOpen) {
      handleOpenSearch()
      return
    }
    if (searchInputRef.current) {
      searchInputRef.current.blur()
    }
    if (!effectiveSearchValue.trim()) {
      setIsSearchOpen(false)
      return
    }
    if (onSearchSubmit) {
      onSearchSubmit(e)
    } else if (onSearchChange) {
      // Sudah terfilter real-time di halaman aktif (servis / toko / produk)
      return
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

  const isToastMode = navToast.isActive
  const isCompactLogo = isSearchOpen || isToastMode

  const toastRingClass = !isToastMode
    ? 'border-white/75 ring-slate-900/[0.07] dark:border-white/10 dark:ring-white/10'
    : navToast.toastType === 'error'
      ? 'border-rose-200/85 ring-rose-500/15 dark:border-rose-500/30 dark:ring-rose-500/20'
      : navToast.toastType === 'warning'
        ? 'border-amber-200/85 ring-amber-500/15 dark:border-amber-500/30 dark:ring-amber-500/20'
        : navToast.toastType === 'success'
          ? 'border-emerald-200/85 ring-emerald-500/15 dark:border-emerald-500/30 dark:ring-emerald-500/20'
          : 'border-orange-200/85 ring-orange-500/15 dark:border-orange-500/30 dark:ring-orange-500/20'

  const toastCaretClass =
    navToast.toastType === 'error'
      ? 'bg-rose-500'
      : navToast.toastType === 'warning'
        ? 'bg-amber-500'
        : navToast.toastType === 'success'
          ? 'bg-emerald-500'
          : 'bg-orange-500'

  const toastTextClass =
    navToast.toastType === 'error'
      ? 'text-rose-700 dark:text-rose-300'
      : 'text-slate-900 dark:text-white'

  return (
    <>
      <header className="pointer-events-none fixed left-0 right-0 top-1.5 z-40 px-3 pb-2.5 pt-1.5">
        {/* Floating Glass Top Capsule (Bertransformasi jadi Dynamic Camera Island Toast saat ada notifikasi) */}
        <div
          ref={navCapsuleRef}
          className={`pointer-events-auto relative mx-auto flex h-12 w-full max-w-md items-center gap-2 overflow-hidden rounded-full border bg-white/75 px-2 shadow-[0_10px_28px_-6px_rgba(15,23,42,0.16),0_2px_8px_rgba(15,23,42,0.05)] ring-1 backdrop-blur-xl backdrop-saturate-150 transition-colors duration-300 dark:bg-slate-900/75 ${toastRingClass}`}
        >
          {/* Camera Flash Light Sweep across glass capsule saat notifikasi muncul */}
          {isToastMode && (
            <span
              key={`sweep-${navToast.flashKey}`}
              aria-hidden="true"
              className="ag-nav-flash-sweep pointer-events-none absolute inset-y-0 left-0 z-30 w-28"
            />
          )}

          {/* Hairline progress bar tipis di tepi bawah kapsul selama notifikasi tampil */}
          {isToastMode && (
            <span
              key={`prog-${navToast.flashKey}`}
              aria-hidden="true"
              className={`pointer-events-none absolute bottom-0 left-5 right-5 z-30 h-[2px] origin-left rounded-full ${
                navToast.toastType === 'loading'
                  ? 'ag-nav-toast-progress-loading right-auto w-2/5 bg-gradient-to-r from-orange-500 to-amber-400'
                  : navToast.toastType === 'error'
                    ? 'ag-nav-toast-progress bg-gradient-to-r from-rose-500 to-rose-400'
                    : navToast.toastType === 'warning'
                      ? 'ag-nav-toast-progress bg-gradient-to-r from-amber-500 to-orange-500'
                      : navToast.toastType === 'success'
                        ? 'ag-nav-toast-progress bg-gradient-to-r from-emerald-500 to-orange-500'
                        : 'ag-nav-toast-progress bg-gradient-to-r from-orange-600 to-orange-400'
              }`}
            />
          )}

          {showBack && !isToastMode ? (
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
              {/* 1. Paling Kiri: Brand Lockup v4 / Ikon Kamera Retro dengan Efek Flash saat notifikasi */}
              <Link
                href="/gadget"
                prefetch={true}
                onClick={(e) => {
                  if (isToastMode) {
                    e.preventDefault()
                    navToast.dismissNow()
                    return
                  }
                  if (pathname === '/' || pathname === '/gadget') {
                    e.preventDefault()
                    window.scrollTo({ top: 0, behavior: 'smooth' })
                  }
                }}
                aria-label="AffiliateGadget Beranda"
                className={`relative flex h-9 shrink-0 items-center justify-center rounded-full transition-all duration-300 active:scale-90 ${
                  isCompactLogo ? 'w-9 p-0.5' : 'pl-1.5 pr-1'
                }`}
              >
                {isCompactLogo ? (
                  <>
                    <span
                      key={
                        isToastMode ? `cam-${navToast.flashKey}` : 'cam-idle'
                      }
                      className={`inline-flex items-center justify-center ${
                        isToastMode ? 'ag-nav-camera-recoil' : ''
                      }`}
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
                    {/* Efek kilatan flash cahaya keluar dari viewfinder kanan atas ikon kamera */}
                    {isToastMode && (
                      <span
                        key={`burst-${navToast.flashKey}`}
                        aria-hidden="true"
                        className="ag-nav-flash-burst pointer-events-none absolute -right-1 -top-1 z-20 h-6 w-6 rounded-full"
                      />
                    )}
                  </>
                ) : (
                  <>
                    <Image
                      src="/brand/logo-navbar-light.svg"
                      alt="Affiliate Gadget"
                      width={154}
                      height={32}
                      unoptimized
                      className="h-7 w-auto object-contain dark:hidden min-[360px]:h-8"
                      priority
                    />
                    <Image
                      src="/brand/logo-navbar-dark.svg"
                      alt="Affiliate Gadget"
                      width={154}
                      height={32}
                      unoptimized
                      className="hidden h-7 w-auto object-contain dark:block min-[360px]:h-8"
                      priority
                    />
                  </>
                )}
              </Link>

              {/* Layer Typewriter Notifikasi: diketik dari kiri -> kanan lalu dihapus backspace kanan -> kiri */}
              {isToastMode && (
                <div
                  role="status"
                  aria-live="polite"
                  onClick={navToast.dismissNow}
                  className="flex min-w-0 flex-1 cursor-pointer items-center overflow-hidden pr-1"
                >
                  <span
                    className={`truncate whitespace-nowrap text-[12px] font-semibold leading-tight tracking-tight ${toastTextClass}`}
                  >
                    {navToast.displayedText}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`ag-typewriter-caret ml-0.5 inline-block h-3.5 w-[1.5px] shrink-0 rounded-full ${toastCaretClass}`}
                  />
                </div>
              )}

              {/* 2. Tengah -> Kanan: Expandable Animated Smart Search Bar (Ikut bergeser keluar ke kanan saat notifikasi aktif) */}
              {searchable ? (
                <div
                  className={`ag-nav-icons-group flex min-w-0 items-center justify-end ${
                    isToastMode
                      ? navToast.iconsHidden
                        ? 'ag-nav-icons-hidden shrink-0'
                        : 'ag-nav-icons-visible w-9 shrink-0'
                      : 'flex-1'
                  }`}
                >
                  <form
                    role="search"
                    action=""
                    onSubmit={handleSubmit}
                    className={`group relative ml-auto flex h-9 items-center overflow-hidden rounded-full transition-all duration-300 ease-out ${
                      isSearchOpen && !isToastMode
                        ? 'w-full border border-slate-900/[0.07] bg-slate-900/[0.055] focus-within:border-orange-500/60 focus-within:bg-white/95 dark:border-white/10 dark:bg-white/10 dark:focus-within:bg-slate-900/95'
                        : 'w-9 border border-transparent bg-transparent'
                    }`}
                  >
                    {/* Input SELALU visible (tanpa opacity-0) & menerima direct tap di iPhone saat collapsed agar keyboard iOS Safari/WKWebView 100% langsung muncul */}
                    <input
                      id={searchInputId}
                      ref={searchInputRef}
                      type="search"
                      name="q"
                      dir="ltr"
                      inputMode="search"
                      enterKeyHint="search"
                      autoCapitalize="none"
                      autoCorrect="off"
                      autoComplete="off"
                      value={effectiveSearchValue}
                      onFocus={handleInputFocus}
                      onChange={handleInputChange}
                      onBlur={() => {
                        if (!effectiveSearchValue.trim()) {
                          setIsSearchOpen(false)
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.currentTarget.blur()
                          if (!effectiveSearchValue.trim()) {
                            setIsSearchOpen(false)
                          }
                        } else if (
                          e.key === 'Enter' ||
                          e.keyCode === 13 ||
                          e.which === 13
                        ) {
                          e.currentTarget.blur()
                          handleSubmit(e)
                        }
                      }}
                      placeholder=""
                      aria-label="Cari gadget, layanan servis, atau toko"
                      className={`h-full min-w-0 flex-1 appearance-none bg-transparent text-left text-xs font-medium outline-none [&::-webkit-search-cancel-button]:hidden ${
                        isSearchOpen && !isToastMode
                          ? 'pl-3.5 pr-1 text-slate-900 dark:text-white'
                          : 'w-full cursor-pointer p-0 text-transparent caret-transparent'
                      }`}
                    />
                    {isSearchOpen && !isToastMode && effectiveSearchValue && (
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onPointerDown={(e) => e.preventDefault()}
                        onClick={handleClear}
                        aria-label="Hapus kata kunci pencarian"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {isSearchOpen && !isToastMode ? (
                      <button
                        type="submit"
                        aria-label="Cari produk smartphone"
                        aria-expanded={true}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:text-orange-600 focus:outline-none active:scale-90 dark:text-slate-300 dark:hover:text-orange-400"
                      >
                        <Search
                          className="h-[19px] w-[19px]"
                          strokeWidth={1.9}
                        />
                      </button>
                    ) : (
                      /* pointer-events-none agar sentuhan jari iOS langsung mengenai <input type="search"> native (100% buka keyboard), sementara tetap valid sebagai button untuk keyboard/screen reader */
                      <button
                        type="button"
                        onClick={handleOpenSearch}
                        aria-label="Buka kolom pencarian"
                        aria-expanded={false}
                        aria-controls={searchInputId}
                        className="pointer-events-none absolute inset-0 z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-700 transition-colors group-hover:bg-slate-900/5 group-hover:text-orange-700 group-active:scale-90 dark:text-slate-200 dark:group-hover:bg-white/10"
                      >
                        <Search
                          className="h-[19px] w-[19px]"
                          strokeWidth={1.9}
                          aria-hidden="true"
                        />
                      </button>
                    )}
                  </form>
                </div>
              ) : (
                !isToastMode && <div className="min-w-0 flex-1" />
              )}
            </>
          )}

          {/* 3 & 4. Kanan: Logo Chat & Logo Keranjang (Bergeser keluar ke kanan saat notifikasi aktif, lalu masuk kembali ke kiri saat backspace) */}
          <div
            className={`ag-nav-icons-group flex shrink-0 items-center gap-1 overflow-hidden ${
              navToast.iconsHidden
                ? 'ag-nav-icons-hidden'
                : 'ag-nav-icons-visible'
            }`}
          >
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
      {/* Static in-flow spacer: eliminates iOS WKWebView pull-to-refresh sticky+transform overlap & scroll offset lock */}
      <div aria-hidden="true" className="h-[68px] w-full shrink-0" />
    </>
  )
}
