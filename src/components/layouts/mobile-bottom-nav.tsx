'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { Home, Store, ShoppingBag, User, LogIn, Wrench } from 'lucide-react'
import { useCartStore } from '@/lib/store/cart-store'
import { useEffect, useState } from 'react'

interface MobileBottomNavProps {
  activeTab?:
    | 'beranda'
    | 'katalog'
    | 'servis'
    | 'toko'
    | 'keranjang'
    | 'akun'
    | 'none'
  showCartTab?: boolean
}

export function MobileBottomNav({
  activeTab,
  showCartTab = false,
}: MobileBottomNavProps) {
  const pathname = usePathname()
  const { data: session, status } = useSession()
  const [mounted, setMounted] = useState(false)
  const [isVisible, setIsVisible] = useState(true)
  const { items } = useCartStore()

  useEffect(() => {
    setMounted(true)
  }, [])

  // Selalu tampilkan navbar saat halaman atau rute berubah
  useEffect(() => {
    setIsVisible(true)
  }, [pathname])

  // Scroll listener: Auto-hide saat scroll jauh ke bawah dan lepas jari,
  // dan munculkan kembali saat scroll ke atas.
  // Dilengkapi threshold hysteresis untuk mencegah micro-bounce momentum iOS saat jari dilepas.
  useEffect(() => {
    if (typeof window === 'undefined') return

    let lastScrollY = window.scrollY
    let ticking = false

    const SCROLL_DOWN_THRESHOLD = 15 // px ke bawah untuk mulai menutup
    const SCROLL_UP_THRESHOLD = 20 // px ke atas untuk membuka (mencegah false trigger dari getaran/bounce lepas jari iOS)
    const TOP_THRESHOLD = 70 // Di dekat puncak halaman selalu tampilkan

    const updateVisibility = () => {
      const currentScrollY = window.scrollY

      // 1. Dekat puncak halaman atau overscroll atas iOS -> selalu tampilkan
      if (currentScrollY <= TOP_THRESHOLD) {
        setIsVisible(true)
        lastScrollY = Math.max(0, currentScrollY)
        ticking = false
        return
      }

      // 2. Cegah trigger dari pantulan rubber-band di batas bawah halaman
      const maxScrollY =
        document.documentElement.scrollHeight - window.innerHeight
      if (currentScrollY >= maxScrollY - 20) {
        ticking = false
        return
      }

      const diff = currentScrollY - lastScrollY

      // 3. Scroll ke bawah melebihi threshold -> sembunyikan ke bawah
      if (diff > SCROLL_DOWN_THRESHOLD) {
        setIsVisible(false)
        lastScrollY = currentScrollY
      }
      // 4. Scroll ke atas melebihi threshold -> munculkan kembali
      else if (diff < -SCROLL_UP_THRESHOLD) {
        setIsVisible(true)
        lastScrollY = currentScrollY
      }

      ticking = false
    }

    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(updateVisibility)
        ticking = true
      }
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', handleScroll)
    }
  }, [])

  const isLoggedIn = mounted && status === 'authenticated' && !!session?.user
  const accountLabel = isLoggedIn ? 'Akun Saya' : 'Login'

  const itemCount =
    mounted && status === 'authenticated'
      ? items.reduce((sum, item) => sum + item.quantity, 0)
      : 0

  const isChatPage =
    pathname?.startsWith('/dashboard/customer/chat') ||
    pathname?.startsWith('/dashboard/admin/chat') ||
    pathname?.startsWith('/dashboard/after-sales/chat')

  const isCartPage = pathname?.startsWith('/cart')
  const isOrderConfirmationPage = pathname?.startsWith('/order-confirmation')

  // Resolve current active tab if not explicitly given
  const currentTab =
    activeTab !== undefined
      ? activeTab === 'katalog'
        ? 'beranda'
        : activeTab
      : isChatPage || isCartPage || isOrderConfirmationPage
        ? 'none'
        : pathname === '/' || pathname.startsWith('/gadget')
          ? 'beranda'
          : pathname.startsWith('/servis') ||
              pathname.startsWith('/rekomendasi')
            ? 'servis'
            : pathname.startsWith('/toko')
              ? 'toko'
              : pathname.startsWith('/dashboard') ||
                  pathname.startsWith('/login') ||
                  pathname.startsWith('/register')
                ? 'akun'
                : 'beranda'

  const accountHref = isLoggedIn
    ? session?.user?.role === 'AFTER_SALES'
      ? '/dashboard/after-sales'
      : session?.user?.role === 'MITRA'
        ? '/dashboard/mitra'
        : session?.user?.role === 'SUPER_ADMIN' ||
            session?.user?.role === 'ADMIN' ||
            session?.user?.role === 'STORE_ADMIN'
          ? '/dashboard/admin'
          : '/dashboard/customer/settings'
    : '/login?callbackUrl=/dashboard/customer/settings'

  return (
    <nav
      aria-label="Mobile Navigation Bar"
      className={`mobile-bottom-nav-fixed fixed bottom-0 left-0 right-0 z-50 flex justify-center px-4 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pt-1 md:hidden ${
        isVisible ? 'mobile-bottom-nav-visible' : 'mobile-bottom-nav-hidden'
      }`}
    >
      {/* Floating Glass Pill Dock (Instagram / iOS Minimalist Icon-Only) */}
      <div className="mx-auto flex w-fit items-center justify-center gap-1.5 rounded-full border border-white/75 bg-white/75 px-2.5 py-1.5 shadow-[0_10px_28px_-6px_rgba(15,23,42,0.18),0_2px_8px_rgba(15,23,42,0.06)] ring-1 ring-slate-900/[0.07] backdrop-blur-xl backdrop-saturate-150 dark:border-white/10 dark:bg-slate-900/75 dark:ring-white/10">
        {/* 1. Beranda */}
        <Link
          href="/gadget"
          prefetch={false}
          aria-label="Beranda Katalog Gadget"
          aria-current={currentTab === 'beranda' ? 'page' : undefined}
          className={`flex h-10 w-12 items-center justify-center rounded-full transition-all duration-200 active:scale-90 ${
            currentTab === 'beranda'
              ? 'bg-orange-500/15 text-orange-700 dark:bg-orange-500/20 dark:text-orange-400'
              : 'text-slate-600 hover:bg-slate-900/5 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white'
          }`}
        >
          <Home
            className={`h-[21px] w-[21px] transition-transform ${
              currentTab === 'beranda' ? 'scale-105' : ''
            }`}
            strokeWidth={currentTab === 'beranda' ? 2.4 : 1.9}
          />
        </Link>

        {/* 2. Servis */}
        <Link
          href="/servis"
          prefetch={false}
          aria-label="Layanan Servis Gadget"
          aria-current={currentTab === 'servis' ? 'page' : undefined}
          className={`flex h-10 w-12 items-center justify-center rounded-full transition-all duration-200 active:scale-90 ${
            currentTab === 'servis'
              ? 'bg-orange-500/15 text-orange-700 dark:bg-orange-500/20 dark:text-orange-400'
              : 'text-slate-600 hover:bg-slate-900/5 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white'
          }`}
        >
          <Wrench
            className={`h-[20px] w-[20px] transition-transform ${
              currentTab === 'servis' ? 'scale-105' : ''
            }`}
            strokeWidth={currentTab === 'servis' ? 2.4 : 1.9}
          />
        </Link>

        {/* 3. Toko */}
        <Link
          href="/toko"
          prefetch={false}
          aria-label="Daftar Toko Cabang"
          aria-current={currentTab === 'toko' ? 'page' : undefined}
          className={`flex h-10 w-12 items-center justify-center rounded-full transition-all duration-200 active:scale-90 ${
            currentTab === 'toko'
              ? 'bg-orange-500/15 text-orange-700 dark:bg-orange-500/20 dark:text-orange-400'
              : 'text-slate-600 hover:bg-slate-900/5 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white'
          }`}
        >
          <Store
            className={`h-[21px] w-[21px] transition-transform ${
              currentTab === 'toko' ? 'scale-105' : ''
            }`}
            strokeWidth={currentTab === 'toko' ? 2.4 : 1.9}
          />
        </Link>

        {/* Optional 4. Keranjang (if enabled) */}
        {showCartTab && (
          <Link
            href="/cart"
            prefetch={false}
            aria-label="Keranjang Belanja"
            aria-current={currentTab === 'keranjang' ? 'page' : undefined}
            className={`relative flex h-10 w-12 items-center justify-center rounded-full transition-all duration-200 active:scale-90 ${
              currentTab === 'keranjang'
                ? 'bg-orange-500/15 text-orange-700 dark:bg-orange-500/20 dark:text-orange-400'
                : 'text-slate-600 hover:bg-slate-900/5 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white'
            }`}
          >
            <div className="relative">
              <ShoppingBag
                className={`h-[21px] w-[21px] transition-transform ${
                  currentTab === 'keranjang' ? 'scale-105' : ''
                }`}
                strokeWidth={currentTab === 'keranjang' ? 2.4 : 1.9}
              />
              {itemCount > 0 && (
                <span className="absolute -right-2 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-orange-600 text-[9px] font-bold text-white ring-2 ring-white dark:ring-slate-900">
                  {itemCount > 9 ? '9+' : itemCount}
                </span>
              )}
            </div>
          </Link>
        )}

        {/* 4 (or 5). Akun Saya / Login */}
        <Link
          href={accountHref}
          prefetch={false}
          aria-label={accountLabel}
          aria-current={currentTab === 'akun' ? 'page' : undefined}
          className={`flex h-10 w-12 items-center justify-center rounded-full transition-all duration-200 active:scale-90 ${
            currentTab === 'akun'
              ? 'bg-orange-500/15 text-orange-700 dark:bg-orange-500/20 dark:text-orange-400'
              : 'text-slate-600 hover:bg-slate-900/5 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white'
          }`}
        >
          {isLoggedIn ? (
            <User
              className={`h-[21px] w-[21px] transition-transform ${
                currentTab === 'akun' ? 'scale-105' : ''
              }`}
              strokeWidth={currentTab === 'akun' ? 2.4 : 1.9}
            />
          ) : (
            <LogIn
              className={`h-[21px] w-[21px] transition-transform ${
                currentTab === 'akun' ? 'scale-105' : ''
              }`}
              strokeWidth={currentTab === 'akun' ? 2.4 : 1.9}
            />
          )}
        </Link>
      </div>
    </nav>
  )
}
