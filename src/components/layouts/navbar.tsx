'use client'

import { useState, useEffect, useRef } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useSession, signOut } from 'next-auth/react'
import {
  Smartphone,
  Search,
  ShoppingCart,
  ShoppingBag,
  ShieldCheck,
  User,
  LogOut,
  ChevronDown,
  MessageSquare,
  HelpCircle,
  Heart,
} from 'lucide-react'
import { useCartStore } from '@/lib/store/cart-store'
import { useWishlistStore } from '@/lib/store/wishlist-store'
import { LogoutConfirmModal } from '@/components/auth/logout-confirm-modal'
import { toast } from 'sonner'

interface NavbarProps {
  variant?: 'light' | 'dark'
}

export function Navbar({ variant = 'light' }: NavbarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { data: session, status } = useSession()
  const [mounted, setMounted] = useState(false)
  const [userDropdownOpen, setUserDropdownOpen] = useState(false)
  const userDropdownRef = useRef<HTMLDivElement>(null)
  const [showLogoutModal, setShowLogoutModal] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  const { items, setUserId: cartSetUserId } = useCartStore()
  const wishlistSetUserId = useWishlistStore((state) => state.setUserId)
  // Guard with mounted & authenticated to prevent hydration mismatch and hide badge when unauthenticated
  const itemCount =
    mounted && status === 'authenticated'
      ? items.reduce((sum, item) => sum + item.quantity, 0)
      : 0
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    session?.user?.image || null
  )

  // Reaktif: sinkronisasi keranjang belanja & wishlist dengan status sesi NextAuth
  useEffect(() => {
    if (status === 'authenticated' && session?.user?.id) {
      cartSetUserId(session.user.id)
      wishlistSetUserId(session.user.id)
    } else if (status === 'unauthenticated') {
      // Bersihkan seketika keranjang lokal & wishlist jika belum login / sudah logout
      cartSetUserId(null)
      wishlistSetUserId(null)
    }
  }, [status, session?.user?.id, cartSetUserId, wishlistSetUserId])

  useEffect(() => {
    setMounted(true)
    const handleScroll = () => {
      const snapContainer = document.getElementById('snap-container')
      const scrollPos = snapContainer ? snapContainer.scrollTop : window.scrollY
      setScrolled(scrollPos > 10)
    }
    // Listen to both window and snap container
    window.addEventListener('scroll', handleScroll, { passive: true })
    const snapContainer = document.getElementById('snap-container')
    if (snapContainer) {
      snapContainer.addEventListener('scroll', handleScroll, { passive: true })
    }
    return () => {
      window.removeEventListener('scroll', handleScroll)
      const el = document.getElementById('snap-container')
      if (el) el.removeEventListener('scroll', handleScroll)
    }
  }, [])

  // Sync and fetch profile avatar for active session
  useEffect(() => {
    if (
      status === 'authenticated' &&
      (session?.user?.id || session?.user?.email)
    ) {
      if (session?.user?.image) {
        setAvatarUrl(session.user.image)
      }
      // Always fetch latest profile avatar from database to avoid stale JWT cache mismatch
      fetch('/api/user/profile')
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.user?.image) {
            setAvatarUrl(data.user.image)
          }
        })
        .catch(() => {})
    } else if (status === 'unauthenticated') {
      setAvatarUrl(null)
    }
  }, [status, session?.user?.id, session?.user?.email, session?.user?.image])

  // Dengarkan event update foto profil real-time di seluruh komponen & tab
  useEffect(() => {
    const handleProfileUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ image?: string }>
      if (customEvent.detail?.image) {
        setAvatarUrl(customEvent.detail.image)
      }
    }
    window.addEventListener('profile-updated', handleProfileUpdated)
    return () => {
      window.removeEventListener('profile-updated', handleProfileUpdated)
    }
  }, [])

  // Close menus on route change
  useEffect(() => {
    setUserDropdownOpen(false)
  }, [pathname])

  // Menutup dropdown menu profil saat pengguna menekan di luar field
  useEffect(() => {
    if (!userDropdownOpen) return

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (
        userDropdownRef.current &&
        !userDropdownRef.current.contains(event.target as Node)
      ) {
        setUserDropdownOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('touchstart', handleClickOutside, {
      passive: true,
    })
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('touchstart', handleClickOutside)
    }
  }, [userDropdownOpen])

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (searchQuery.trim()) {
      router.push(`/gadget?search=${encodeURIComponent(searchQuery.trim())}`)
    }
  }

  const getChatLink = () => {
    if (!session) return '/login?callbackUrl=/dashboard/customer/chat'
    const role = (session.user as any)?.role
    if (role === 'AFTER_SALES') {
      return '/dashboard/after-sales/chat'
    }
    if (
      role === 'SUPER_ADMIN' ||
      role === 'ADMIN' ||
      role === 'STORE_ADMIN' ||
      role === 'STORE_SALES' ||
      role === 'STORE_STAFF' ||
      role === 'FINANCE_ADMIN' ||
      role === 'CONTENT_EDITOR'
    ) {
      return '/dashboard/admin/chat'
    }
    return '/dashboard/customer/chat'
  }

  const getDashboardLink = () => {
    if (!session) return '/login'
    const role = (session.user as any)?.role
    if (role === 'AFTER_SALES') return '/dashboard/after-sales'
    if (
      role === 'SUPER_ADMIN' ||
      role === 'ADMIN' ||
      role === 'STORE_ADMIN' ||
      role === 'STORE_SALES' ||
      role === 'STORE_STAFF' ||
      role === 'FINANCE_ADMIN' ||
      role === 'CONTENT_EDITOR'
    ) {
      return '/dashboard/admin'
    }
    if (role === 'MITRA') return '/dashboard/mitra'
    if ((session.user as any)?.isTechnician || role === 'TECHNICIAN')
      return '/dashboard/teknisi'
    return '/'
  }

  const navLinks = [
    { href: '/', label: 'Beranda' },
    { href: '/gadget', label: 'Produk' },
    { href: '/toko', label: 'Toko' },
    { href: '/servis', label: 'Servis' },
  ]

  const isSearchPage =
    pathname.startsWith('/gadget') || pathname.startsWith('/toko')

  return (
    <header
      className={`fixed left-0 right-0 top-0 z-50 transition-all duration-300 ${
        scrolled
          ? 'border-b border-slate-200/50 bg-white/85 shadow-[0_2px_20px_rgba(0,0,0,0.02)] backdrop-blur-xl dark:border-slate-800/50 dark:bg-slate-950/85'
          : 'border-b border-slate-100/70 bg-white/70 backdrop-blur-md dark:border-slate-900 dark:bg-slate-950/70'
      }`}
    >
      <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-2 sm:gap-4">
          {/* 1. Brand Logo (Official v4 Navbar Lockup — Light & Dark) */}
          <Link
            href="/"
            className="group flex shrink-0 items-center focus:outline-none"
            aria-label="AffiliateGadget Beranda"
          >
            <Image
              src="/brand/logo-navbar-light.svg"
              alt="Affiliate Gadget"
              width={154}
              height={32}
              unoptimized
              priority
              className="h-7 w-auto object-contain transition-transform duration-200 group-hover:scale-[1.02] dark:hidden sm:h-8"
            />
            <Image
              src="/brand/logo-navbar-dark.svg"
              alt="Affiliate Gadget"
              width={154}
              height={32}
              unoptimized
              priority
              className="hidden h-7 w-auto object-contain transition-transform duration-200 group-hover:scale-[1.02] dark:block sm:h-8"
            />
          </Link>

          {/* 2. Center: Dedicated Floating Nav Island (Ultra-Clean Whitespace) */}
          <nav
            aria-label="Navigasi utama"
            className="backdrop-blur-xs hidden items-center rounded-full border border-slate-200/40 bg-slate-100/70 p-1 dark:border-slate-800/60 dark:bg-slate-900/60 md:flex"
          >
            {navLinks.map((link) => {
              const isActive =
                link.href === '/'
                  ? pathname === '/'
                  : pathname.startsWith(link.href)
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  prefetch={true}
                  aria-current={isActive ? 'page' : undefined}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold tracking-wide transition-all duration-200 ${
                    isActive
                      ? 'shadow-xs border border-orange-500/25 bg-orange-50 font-bold text-orange-700 dark:border-orange-500/30 dark:bg-orange-950/40 dark:text-orange-400'
                      : 'text-slate-600 hover:bg-white/60 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-white'
                  }`}
                >
                  {link.label}
                </Link>
              )
            })}
          </nav>

          {/* 3. Right: Utility & Action Cluster */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            {/* Minimalist Search Capsule (Hidden on /gadget and /toko where in-page search is active) */}
            {!isSearchPage && (
              <form
                onSubmit={handleSearchSubmit}
                className="relative hidden items-center duration-200 animate-in fade-in lg:flex"
              >
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari..."
                  aria-label="Cari produk atau toko"
                  className="focus:shadow-xs w-32 rounded-full border border-slate-200/70 bg-slate-50/80 py-1.5 pl-8 pr-3 text-xs font-medium text-slate-900 outline-none transition-all duration-300 placeholder:text-slate-400 focus:w-48 focus:border-slate-300 focus:bg-white dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-100 dark:focus:border-slate-700 xl:w-36"
                />
                <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
              </form>
            )}

            {/* Live Chat / Pesan Button (Placed Next to Cart) */}
            <Link
              href={getChatLink()}
              prefetch={false}
              className={`h-8.5 w-8.5 relative flex items-center justify-center rounded-full border transition-all duration-200 active:scale-95 sm:h-9 sm:w-9 ${
                pathname.startsWith('/dashboard/customer/chat') ||
                pathname.startsWith('/dashboard/admin/chat') ||
                pathname.startsWith('/dashboard/after-sales/chat')
                  ? 'shadow-xs border-orange-500 bg-orange-50 text-orange-600 dark:border-orange-500 dark:bg-orange-950/40 dark:text-orange-400'
                  : 'shadow-xs border-slate-200/70 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
              aria-label="Pesan Live Chat"
              title="Pesan & Live Chat"
            >
              <MessageSquare className="h-4 w-4" />
            </Link>

            {/* Cart Button */}
            <Link
              href="/cart"
              prefetch={false}
              onClick={(e) => {
                if (session?.user?.role && session.user.role !== 'CUSTOMER') {
                  e.preventDefault()
                  toast.error('Silahkan login menggunakan akun customer')
                }
              }}
              className={`h-8.5 w-8.5 relative flex items-center justify-center rounded-full border transition-all duration-200 active:scale-95 sm:h-9 sm:w-9 ${
                pathname === '/cart'
                  ? 'shadow-xs border-orange-500 bg-orange-50 text-orange-600 dark:border-orange-500 dark:bg-orange-950/40 dark:text-orange-400'
                  : 'shadow-xs border-slate-200/70 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
              aria-label="Keranjang Belanja"
              title="Keranjang Belanja"
            >
              <ShoppingCart className="h-4 w-4" />
              {mounted && itemCount > 0 && (
                <span className="shadow-xs absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-orange-500 text-[9.5px] font-semibold leading-none text-white duration-150 animate-in zoom-in">
                  {itemCount > 9 ? '9+' : itemCount}
                </span>
              )}
            </Link>

            {/* User Session Auth Control */}
            {!mounted || status === 'loading' ? (
              <div className="h-8 w-14 animate-pulse rounded-full bg-slate-100 dark:bg-slate-800 sm:w-16" />
            ) : session?.user ? (
              <div ref={userDropdownRef} className="relative">
                <button
                  type="button"
                  onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                  aria-label="Menu akun pengguna"
                  aria-expanded={userDropdownOpen}
                  className="shadow-xs flex items-center gap-1.5 rounded-full border border-slate-200/70 bg-white p-1 text-xs font-semibold text-slate-800 transition-all duration-200 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 sm:gap-2 sm:py-1 sm:pl-1 sm:pr-2.5"
                >
                  {avatarUrl ? (
                    <div className="relative h-6 w-6 shrink-0 overflow-hidden rounded-full border border-slate-200/80 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                      <img
                        src={avatarUrl}
                        alt={session.user.name || 'Avatar'}
                        className="h-full w-full object-cover"
                        onError={() => setAvatarUrl(null)}
                      />
                    </div>
                  ) : (
                    <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-950 text-[10px] font-black text-white dark:bg-blue-600">
                      {(session.user.name || 'U').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="hidden max-w-[80px] truncate sm:inline-block">
                    {session.user.name?.split(' ')[0] || 'Akun'}
                  </span>
                  <ChevronDown className="hidden h-3 w-3 text-slate-400 sm:inline-block" />
                </button>

                {/* Dropdown Menu */}
                {userDropdownOpen && (
                  <div className="absolute right-0 z-50 mt-2 w-60 rounded-2xl border border-slate-200/80 bg-white p-2 shadow-xl duration-150 animate-in fade-in zoom-in-95 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center gap-3 border-b border-slate-100 px-3 py-2.5 dark:border-slate-800">
                      {avatarUrl ? (
                        <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full border border-slate-200/80 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                          <img
                            src={avatarUrl}
                            alt={session.user.name || 'Avatar'}
                            className="h-full w-full object-cover"
                            onError={() => setAvatarUrl(null)}
                          />
                        </div>
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-950 text-xs font-black text-white dark:bg-blue-600">
                          {(session.user.name || 'U').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          {session.user.name}
                        </p>
                        <p className="truncate text-[10px] text-slate-400">
                          {session.user.email}
                        </p>
                        <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {(session.user as any)?.role || 'CUSTOMER'}
                        </span>
                      </div>
                    </div>

                    <div className="py-1">
                      {(session.user as any)?.role === 'CUSTOMER' ||
                      !(session.user as any)?.role ? (
                        <>
                          <Link
                            href="/dashboard/customer/orders"
                            className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <ShoppingBag className="h-3.5 w-3.5 text-slate-400" />{' '}
                            Pesanan Saya
                          </Link>
                          <Link
                            href="/dashboard/customer/wishlist"
                            className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <Heart className="h-3.5 w-3.5 text-rose-500" />{' '}
                            Wishlist Saya
                          </Link>
                          <Link
                            href="/dashboard/customer/settings"
                            className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <User className="h-3.5 w-3.5 text-slate-400" />{' '}
                            Profil Saya
                          </Link>
                          <Link
                            href="/hubungi-kami"
                            className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <HelpCircle className="h-3.5 w-3.5 text-slate-400" />{' '}
                            Bantuan
                          </Link>
                        </>
                      ) : (
                        <Link
                          href={getDashboardLink()}
                          onClick={() => setUserDropdownOpen(false)}
                          className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <User className="h-3.5 w-3.5 text-slate-400" /> Panel
                          Dashboard
                        </Link>
                      )}
                    </div>

                    <div className="border-t border-slate-100 pt-1 dark:border-slate-800">
                      <button
                        onClick={() => {
                          setUserDropdownOpen(false)
                          setShowLogoutModal(true)
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
                      >
                        <LogOut className="h-3.5 w-3.5" /> Keluar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* Mobile icon button: direct link to /login on small screens */}
                <Link
                  href="/login"
                  prefetch={true}
                  className="shadow-xs flex h-11 min-h-[44px] w-11 min-w-[44px] touch-manipulation items-center justify-center rounded-full border border-slate-200/70 bg-white text-slate-700 transition-all hover:bg-slate-50 active:scale-95 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 sm:hidden"
                  aria-label="Masuk Akun"
                  title="Masuk Akun"
                >
                  <User className="h-4 w-4" />
                </Link>

                {/* Tablet & Desktop text buttons */}
                <div className="hidden items-center gap-1 sm:flex">
                  <Link
                    href="/login"
                    prefetch={true}
                    className="rounded-full px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100/70 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Masuk
                  </Link>
                  <Link
                    href="/register"
                    prefetch={false}
                    className="shadow-xs inline-flex items-center justify-center rounded-full bg-orange-700 px-3.5 py-1.5 text-xs font-bold text-white transition-all duration-200 hover:bg-orange-800 active:scale-95"
                  >
                    Daftar
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      <LogoutConfirmModal
        isOpen={showLogoutModal}
        onClose={() => setShowLogoutModal(false)}
        onConfirm={async () => {
          cartSetUserId(null)
          wishlistSetUserId(null)
          await signOut({ redirect: false })
        }}
      />
    </header>
  )
}

export default Navbar
