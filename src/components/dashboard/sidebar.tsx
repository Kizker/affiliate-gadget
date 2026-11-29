'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { signOut, useSession } from 'next-auth/react'
import { LogoutConfirmModal } from '@/components/auth/logout-confirm-modal'
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Users,
  Settings,
  LogOut,
  Menu,
  X,
  Wrench,
  Calendar,
  DollarSign,
  MessageSquare,
  BarChart3,
  Store,
  AlertTriangle,
  ExternalLink,
  Smartphone,
  ChevronRight,
  ShieldCheck,
  PanelLeftClose,
  Wallet,
  RotateCcw,
  Layers,
  Tag,
  Heart,
  Sparkles,
  Radio,
  Headphones,
  QrCode,
  Scale,
  Edit3,
} from 'lucide-react'
import { useSidebarSafe } from '@/context/sidebar-context'
import { useAdminNotifications } from '@/context/admin-notifications-context'

interface NavItem {
  icon: React.ElementType
  label: string
  href: string
  badge?: string
  isLive?: boolean
}

interface NavSection {
  title: string
  items: NavItem[]
}

// Super Admin Navigation (Melihat seluruh aktivitas platform & semua toko)
const superAdminNavSections: NavSection[] = [
  {
    title: 'Utama',
    items: [
      { icon: LayoutDashboard, label: 'Dashboard', href: '/dashboard/admin' },
    ],
  },
  {
    title: 'Katalog & Toko',
    items: [
      {
        icon: Layers,
        label: 'Etalase Toko',
        href: '/dashboard/admin/etalase',
      },
      {
        icon: Smartphone,
        label: 'Katalog Gadget',
        href: '/dashboard/admin/products',
      },
      { icon: ShoppingCart, label: 'Pesanan', href: '/dashboard/admin/orders' },
      { icon: Store, label: 'Daftar Toko', href: '/dashboard/admin/mitras' },
      { icon: Tag, label: 'Voucher Promo', href: '/dashboard/admin/vouchers' },
      { icon: Sparkles, label: 'Iklan Toko', href: '/dashboard/admin/ads' },
    ],
  },
  {
    title: 'Operasional',
    items: [
      {
        icon: Wallet,
        label: 'Keuangan & Laporan',
        href: '/dashboard/admin/finance',
      },
      {
        icon: Scale,
        label: 'Pajak',
        href: '/dashboard/admin/tax',
      },
      { icon: Radio, label: 'Siaran Langsung', href: '/dashboard/admin/live' },
      { icon: MessageSquare, label: 'Pesan', href: '/dashboard/admin/chat' },
    ],
  },
  {
    title: 'Purna Jual & Retur',
    items: [
      {
        icon: RotateCcw,
        label: 'Persetujuan Retur (ACC)',
        href: '/dashboard/admin/returns',
      },
    ],
  },
  {
    title: 'Sistem',
    items: [
      { icon: Users, label: 'Kelola Pengguna', href: '/dashboard/admin/users' },
      {
        icon: Layers,
        label: 'Grup Cabang & After Sales',
        href: '/dashboard/admin/groups',
      },
      {
        icon: QrCode,
        label: 'WhatsApp Gateway',
        href: '/dashboard/admin/whatsapp',
      },
      {
        icon: Settings,
        label: 'Pengaturan',
        href: '/dashboard/admin/settings',
      },
    ],
  },
]

// Admin Platform Navigation (Mengelola platform tanpa akses detail omzet/pesanan internal per toko)
const adminPlatformNavSections: NavSection[] = [
  {
    title: 'Utama',
    items: [
      { icon: LayoutDashboard, label: 'Dashboard', href: '/dashboard/admin' },
    ],
  },
  {
    title: 'Katalog & Toko',
    items: [
      {
        icon: Layers,
        label: 'Etalase Toko',
        href: '/dashboard/admin/etalase',
      },
      {
        icon: Smartphone,
        label: 'Katalog Gadget',
        href: '/dashboard/admin/products',
      },
      { icon: Store, label: 'Daftar Toko', href: '/dashboard/admin/mitras' },
    ],
  },
  {
    title: 'Layanan',
    items: [
      {
        icon: RotateCcw,
        label: 'Pengembalian & Klaim Garansi',
        href: '/dashboard/admin/returns',
      },
    ],
  },
  {
    title: 'Sistem',
    items: [
      {
        icon: Settings,
        label: 'Pengaturan',
        href: '/dashboard/admin/settings',
      },
    ],
  },
]

// After Sales Navigation (Mengelola chat selesai dan retur grup cabang)
const afterSalesNavSections: NavSection[] = [
  {
    title: 'Utama',
    items: [
      {
        icon: LayoutDashboard,
        label: 'Dashboard',
        href: '/dashboard/after-sales',
      },
    ],
  },
  {
    title: 'Layanan Purna Jual',
    items: [
      {
        icon: MessageSquare,
        label: 'Live Chat Selesai',
        href: '/dashboard/after-sales/chat',
      },
      {
        icon: RotateCcw,
        label: 'Retur & Komplain',
        href: '/dashboard/after-sales/returns',
      },
      {
        icon: Headphones,
        label: 'Bantuan Superadmin',
        href: '/dashboard/after-sales/chat?cs=true',
      },
    ],
  },
  {
    title: 'Pengaturan',
    items: [
      {
        icon: Settings,
        label: 'Pengaturan Akun',
        href: '/dashboard/after-sales/settings',
      },
    ],
  },
]

// Mitra Navigation (Workshop & Servis)
const mitraNavSections: NavSection[] = [
  {
    title: 'Utama',
    items: [
      {
        icon: LayoutDashboard,
        label: 'Dashboard Mitra',
        href: '/dashboard/mitra',
      },
    ],
  },
  {
    title: 'Operasional',
    items: [
      {
        icon: MessageSquare,
        label: 'Chat Konsultasi Pelanggan',
        href: '/dashboard/admin/chat',
      },
    ],
  },
  {
    title: 'Layanan & Bantuan',
    items: [
      {
        icon: Edit3,
        label: 'Edit Profil Toko',
        href: '/dashboard/mitra/profile/edit',
      },
      {
        icon: Settings,
        label: 'Pengaturan',
        href: '/dashboard/mitra/settings',
      },
      {
        icon: Headphones,
        label: 'Bantuan Superadmin',
        href: '/dashboard/admin/chat?cs=true',
      },
    ],
  },
]

// Store Admin Navigation (Mengelola toko miliknya sendiri sesuai blueprint)
const storeAdminNavSections: NavSection[] = [
  {
    title: 'Utama',
    items: [
      { icon: LayoutDashboard, label: 'Dashboard', href: '/dashboard/admin' },
    ],
  },
  {
    title: 'Operasional',
    items: [
      {
        icon: Layers,
        label: 'Etalase Toko',
        href: '/dashboard/admin/etalase',
      },
      {
        icon: Smartphone,
        label: 'Katalog Gadget',
        href: '/dashboard/admin/products',
      },
      { icon: ShoppingCart, label: 'Pesanan', href: '/dashboard/admin/orders' },
      {
        icon: RotateCcw,
        label: 'Retur & Garansi',
        href: '/dashboard/admin/returns',
      },
      { icon: Tag, label: 'Voucher Promo', href: '/dashboard/admin/vouchers' },
      { icon: Radio, label: 'Siaran Langsung', href: '/dashboard/admin/live' },
      {
        icon: Wallet,
        label: 'Keuangan & Laporan',
        href: '/dashboard/admin/finance',
      },
      {
        icon: Scale,
        label: 'Pajak',
        href: '/dashboard/admin/tax',
      },
      { icon: MessageSquare, label: 'Pesan', href: '/dashboard/admin/chat' },
      {
        icon: Headphones,
        label: 'Bantuan Superadmin',
        href: '/dashboard/admin/chat?cs=true',
      },
      {
        icon: Sparkles,
        label: 'Pengajuan Iklan',
        href: '/dashboard/admin/ads',
      },
    ],
  },
  {
    title: 'Pengaturan',
    items: [
      {
        icon: Settings,
        label: 'Profil Toko',
        href: '/dashboard/admin/settings',
      },
    ],
  },
]

// Customer Navigation
const customerNavSections: NavSection[] = [
  {
    title: 'Akun Pembeli',
    items: [
      { icon: LayoutDashboard, label: 'Beranda', href: '/' },
      {
        icon: ShoppingCart,
        label: 'Pesanan Saya',
        href: '/dashboard/customer/orders',
      },
      {
        icon: Heart,
        label: 'Wishlist Saya',
        href: '/dashboard/customer/wishlist',
      },
      { icon: ShieldCheck, label: 'Klaim Garansi', href: '/garansi' },
      {
        icon: Settings,
        label: 'Pengaturan',
        href: '/dashboard/customer/settings',
      },
    ],
  },
]

interface SidebarProps {
  variant?: 'dark' | 'light'
  forceRole?: string
  storeSlug?: string | null
}

export function Sidebar({
  variant = 'light',
  forceRole,
  storeSlug,
}: SidebarProps) {
  const sidebarCtx = useSidebarSafe()
  const { counts, markAsRead } = useAdminNotifications()

  const [localOpen, setLocalOpen] = useState(false)
  const [showLogoutModal, setShowLogoutModal] = useState(false)
  const pathname = usePathname()
  const { data: session } = useSession()

  const [mounted, setMounted] = useState(false)
  const [currentSearch, setCurrentSearch] = useState('')
  useEffect(() => {
    setMounted(true)
    if (typeof window !== 'undefined') {
      setCurrentSearch(window.location.search)
    }
  }, [pathname])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const syncSearch = () => setCurrentSearch(window.location.search)
    syncSearch()
    const timer = setInterval(syncSearch, 300)
    window.addEventListener('popstate', syncSearch)
    return () => {
      clearInterval(timer)
      window.removeEventListener('popstate', syncSearch)
    }
  }, [pathname])

  const [liveAvatar, setLiveAvatar] = useState<string | null>(null)

  useEffect(() => {
    if (session?.user?.image) {
      setLiveAvatar(session.user.image)
    }
    if (mounted && (session?.user?.id || session?.user?.email)) {
      fetch('/api/user/profile')
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.user?.image) {
            setLiveAvatar(data.user.image)
          }
        })
        .catch(() => {})
    }
  }, [mounted, session?.user?.image, session?.user?.id, session?.user?.email])

  useEffect(() => {
    const handleProfileUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ image?: string }>
      if (customEvent.detail?.image) {
        setLiveAvatar(customEvent.detail.image)
      }
    }
    window.addEventListener('profile-updated', handleProfileUpdated)
    return () =>
      window.removeEventListener('profile-updated', handleProfileUpdated)
  }, [])

  const displayUserImage = mounted
    ? liveAvatar || session?.user?.image || null
    : null

  const isMobileOpen = sidebarCtx ? sidebarCtx.isMobileOpen : localOpen
  const isCollapsed = sidebarCtx ? sidebarCtx.isCollapsed : false
  const toggleCollapse = () => {
    if (sidebarCtx) {
      sidebarCtx.toggleCollapse()
    }
  }
  const toggleMobile = () => {
    if (sidebarCtx) {
      sidebarCtx.toggleMobile()
    } else {
      setLocalOpen((prev) => !prev)
    }
  }
  const closeMobile = () => {
    if (sidebarCtx) {
      sidebarCtx.closeMobile()
    } else {
      setLocalOpen(false)
    }
  }

  const fallbackRole = useMemo(() => {
    if (pathname.startsWith('/dashboard/after-sales')) return 'AFTER_SALES'
    if (pathname.startsWith('/dashboard/mitra')) return 'MITRA'
    if (pathname.startsWith('/dashboard/customer')) return 'CUSTOMER'
    if (pathname.startsWith('/dashboard/teknisi')) return 'TECHNICIAN'
    return 'SUPER_ADMIN'
  }, [pathname])

  const effectiveRole = forceRole || session?.user?.role || fallbackRole

  const [activeSlug, setActiveSlug] = useState<string | null>(storeSlug || null)

  useEffect(() => {
    if (storeSlug) {
      setActiveSlug(storeSlug)
    } else if (
      (effectiveRole === 'STORE_ADMIN' || effectiveRole === 'STORE_SALES') &&
      !activeSlug
    ) {
      fetch('/api/admin/profile')
        .then((res) => res.json())
        .then((data) => {
          if (data?.store?.slug) {
            setActiveSlug(data.store.slug)
          }
        })
        .catch(() => {})
    }
  }, [storeSlug, effectiveRole, activeSlug])

  const isStoreAdminRole =
    effectiveRole === 'STORE_ADMIN' || effectiveRole === 'STORE_SALES'
  const publicHref = isStoreAdminRole
    ? activeSlug
      ? `/toko/${activeSlug}`
      : '/toko'
    : '/?preview=1'

  // Determine sections based on user role
  const navSections = useMemo(() => {
    if (effectiveRole === 'AFTER_SALES') {
      return afterSalesNavSections
    }
    if (effectiveRole === 'MITRA') {
      return mitraNavSections
    }
    if (effectiveRole === 'CUSTOMER') {
      return customerNavSections
    }
    if (effectiveRole === 'STORE_ADMIN' || effectiveRole === 'STORE_SALES') {
      return storeAdminNavSections
    }
    if (effectiveRole === 'ADMIN') {
      return adminPlatformNavSections
    }
    return superAdminNavSections
  }, [effectiveRole])

  const isLight = variant === 'light'

  // Helper to check if item is active
  const checkIsActive = (href: string) => {
    const [hrefPath, hrefQuery] = href.split('?')
    const isCsQuery = mounted && currentSearch.includes('cs=true')

    if (hrefQuery === 'cs=true') {
      return pathname === hrefPath && isCsQuery
    }

    if (
      (hrefPath === '/dashboard/admin/chat' ||
        hrefPath === '/dashboard/after-sales/chat') &&
      !hrefQuery
    ) {
      return pathname === hrefPath && !isCsQuery
    }

    if (
      href === '/dashboard/admin' ||
      href === '/dashboard/mitra' ||
      href === '/dashboard/after-sales'
    ) {
      return pathname === href
    }
    return (
      pathname === hrefPath ||
      (hrefPath !== '/' && pathname.startsWith(hrefPath + '/'))
    )
  }

  // Helper to get real-time actionable notification badge count per nav item
  const getItemBadgeCount = (href: string): number => {
    if (href === '/dashboard/admin/orders') return counts.orders
    if (
      href === '/dashboard/admin/chat?cs=true' ||
      href === '/dashboard/after-sales/chat?cs=true'
    )
      return counts.chatHelp || 0
    if (
      href === '/dashboard/admin/chat' ||
      href === '/dashboard/after-sales/chat'
    )
      return counts.chat
    if (href === '/dashboard/admin/finance') return counts.finance
    if (
      href === '/dashboard/admin/returns' ||
      href === '/dashboard/after-sales/returns'
    )
      return counts.returns + counts.complaints
    if (href === '/dashboard/admin/complaints') return counts.complaints
    if (href === '/dashboard/admin/ads') return counts.ads
    if (href === '/dashboard/admin/live') return counts.live
    if (href === '/dashboard/admin/mitras') return counts.mitras
    return 0
  }

  // Helper to get notification key from href
  const getSectionKeyFromHref = (href: string): string | null => {
    if (href === '/dashboard/admin/orders') return 'orders'
    if (
      href === '/dashboard/admin/chat' ||
      href === '/dashboard/after-sales/chat'
    )
      return 'chat'
    if (href === '/dashboard/admin/finance') return 'finance'
    if (href === '/dashboard/admin/complaints') return 'complaints'
    if (
      href === '/dashboard/admin/returns' ||
      href === '/dashboard/after-sales/returns'
    )
      return 'returns'
    if (href === '/dashboard/admin/ads') return 'ads'
    if (href === '/dashboard/admin/live') return 'live'
    if (href === '/dashboard/admin/mitras') return 'mitras'
    return null
  }

  // Get user initials
  const userInitials = useMemo(() => {
    const name =
      (mounted ? session?.user?.name : null) ||
      (effectiveRole === 'STORE_ADMIN' ? 'Mitra Toko' : 'Admin')
    const parts = name.trim().split(' ')
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
    }
    return name.slice(0, 2).toUpperCase()
  }, [mounted, session?.user?.name, effectiveRole])

  return (
    <>
      {/* Mobile Menu Toggle Button (Floating when header is not visible) */}
      <button
        suppressHydrationWarning
        onClick={toggleMobile}
        aria-label={isMobileOpen ? 'Tutup Menu Navigasi' : 'Buka Menu Navigasi'}
        className={`fixed left-4 top-2.5 z-50 flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white/90 text-slate-800 shadow-sm backdrop-blur-md transition-all active:scale-95 dark:border-slate-800 dark:bg-slate-900/90 dark:text-white lg:hidden`}
      >
        {isMobileOpen ? (
          <X className="h-5 w-5" />
        ) : (
          <Menu className="h-5 w-5" />
        )}
      </button>

      {/* Mobile Overlay */}
      {isMobileOpen && (
        <div
          onClick={closeMobile}
          className="backdrop-blur-xs fixed inset-0 z-40 bg-slate-950/40 transition-opacity lg:hidden"
        />
      )}

      {/* Sidebar Container */}
      <aside
        suppressHydrationWarning
        className={`fixed inset-y-0 left-0 z-40 h-[100dvh] max-h-[100dvh] transform border-r transition-all duration-300 ease-in-out ${
          isMobileOpen
            ? 'w-64 translate-x-0'
            : '-translate-x-full lg:translate-x-0'
        } ${isCollapsed ? 'lg:w-16' : 'lg:w-64'} ${
          isLight
            ? 'border-slate-200/80 bg-white shadow-[1px_0_12px_rgba(0,0,0,0.02)] dark:border-slate-800 dark:bg-slate-950'
            : 'border-slate-800 bg-slate-950 text-white'
        }`}
      >
        <div className="flex h-full min-h-full flex-col pb-[env(safe-area-inset-bottom,0px)]">
          {/* Brand Header with Desktop Collapse Button */}
          <div
            className={`flex h-16 items-center border-b border-slate-100 dark:border-slate-800/80 ${
              isCollapsed
                ? 'justify-center px-2'
                : 'justify-end pl-16 pr-4 lg:justify-between lg:px-4'
            }`}
          >
            {!isCollapsed ? (
              <>
                <Link
                  href="/"
                  onClick={closeMobile}
                  className="group ml-auto flex min-w-0 items-center gap-2.5 transition-opacity hover:opacity-90 lg:ml-0"
                >
                  <img
                    src="/logo.webp"
                    alt="Affiliate Gadget Logo"
                    className="shadow-2xs h-7 w-7 shrink-0 rounded-lg object-contain"
                  />
                  <div
                    className="flex min-w-0 flex-col"
                    suppressHydrationWarning
                  >
                    <span className="truncate text-sm font-black leading-tight tracking-tight text-slate-950 dark:text-white">
                      Affiliate<span className="text-orange-500">Gadget</span>
                    </span>
                    <span className="text-[10px] font-bold uppercase leading-none tracking-wider text-slate-400 dark:text-slate-500">
                      {effectiveRole === 'MITRA' ? 'Mitra Servis' : 'Admin'}
                    </span>
                  </div>
                </Link>

                {/* Desktop Collapse Button */}
                <button
                  onClick={toggleCollapse}
                  aria-label="Sembunyikan Sidebar"
                  title="Sembunyikan Sidebar"
                  className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 active:scale-95 dark:hover:bg-slate-800 dark:hover:text-slate-200 lg:flex"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </button>
              </>
            ) : (
              <div className="hidden w-full flex-col items-center justify-center lg:flex">
                <button
                  onClick={toggleCollapse}
                  aria-label="Buka Sidebar Lengkap"
                  className="group relative flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <img
                    src="/logo.webp"
                    alt="Logo"
                    className="shadow-2xs h-6 w-6 rounded-lg object-contain transition-opacity group-hover:opacity-0"
                  />
                  <PanelLeftClose className="absolute h-4 w-4 rotate-180 text-orange-500 opacity-0 transition-opacity group-hover:opacity-100" />

                  {/* Tooltip */}
                  <div className="pointer-events-none invisible absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 scale-95 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white opacity-0 shadow-xl transition-all duration-150 group-hover:visible group-hover:scale-100 group-hover:opacity-100 dark:bg-white dark:text-slate-950">
                    Buka Sidebar
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* Scrollable Navigation */}
          <nav
            className={`scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-800 flex-1 overflow-y-auto py-3 ${
              isCollapsed ? 'px-2' : 'px-3.5'
            }`}
          >
            <div className="space-y-4">
              {navSections.map((section, idx) => (
                <div key={section.title || idx} className="space-y-1">
                  {/* Micro Section Title or Minimal Divider in Mini Mode */}
                  {!isCollapsed ? (
                    <p className="px-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {section.title}
                    </p>
                  ) : (
                    idx > 0 && (
                      <div className="my-2 border-t border-slate-100 dark:border-slate-800/80" />
                    )
                  )}

                  {/* Section Links */}
                  <div className="space-y-0.5">
                    {section.items.map((item) => {
                      const Icon = item.icon
                      const isActive = checkIsActive(item.href)

                      const rawBadge = getItemBadgeCount(item.href)
                      const dynamicBadge = rawBadge
                      const hasDynamicBadge = dynamicBadge > 0
                      const isCustomerChatItem =
                        item.href === '/dashboard/admin/chat' ||
                        item.href === '/dashboard/after-sales/chat'
                      const isHelpChatItem =
                        item.href === '/dashboard/admin/chat?cs=true' ||
                        item.href === '/dashboard/after-sales/chat?cs=true'
                      const badgeBgClass = isCustomerChatItem
                        ? 'bg-blue-600 text-white dark:bg-blue-500 dark:text-white'
                        : isHelpChatItem
                          ? 'bg-indigo-600 text-white dark:bg-indigo-500 dark:text-white'
                          : 'bg-rose-500 text-white dark:bg-rose-600 dark:text-white'
                      const dotBgClass = isCustomerChatItem
                        ? 'bg-blue-500'
                        : isHelpChatItem
                          ? 'bg-indigo-500'
                          : 'bg-rose-500'
                      const dotPingClass = isCustomerChatItem
                        ? 'bg-blue-400'
                        : isHelpChatItem
                          ? 'bg-indigo-400'
                          : 'bg-rose-400'
                      const isLiveItem =
                        item.isLive ||
                        (item.href === '/dashboard/admin/live' &&
                          counts.live > 0)

                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => {
                            closeMobile()
                          }}
                          className={`group relative flex items-center rounded-xl text-xs font-medium transition-all duration-150 ${
                            isCollapsed
                              ? 'mx-auto h-10 w-10 justify-center'
                              : 'justify-between px-2.5 py-2'
                          } ${
                            isActive
                              ? 'shadow-xs bg-slate-900 font-semibold text-white dark:bg-white dark:text-slate-950'
                              : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-900/70 dark:hover:text-white'
                          }`}
                        >
                          <div
                            className={`flex items-center gap-2.5 ${
                              isCollapsed ? 'justify-center' : 'truncate'
                            }`}
                          >
                            <Icon
                              className={`h-4 w-4 shrink-0 transition-colors ${
                                isActive
                                  ? 'text-white dark:text-slate-950'
                                  : 'text-slate-400 group-hover:text-slate-700 dark:text-slate-500 dark:group-hover:text-slate-300'
                              }`}
                            />
                            {!isCollapsed && (
                              <span className="truncate">{item.label}</span>
                            )}
                          </div>

                          {/* Expanded Live Indicator & Badge */}
                          {!isCollapsed && isLiveItem && (
                            <span className="flex h-2 w-2 items-center justify-center">
                              <span className="absolute h-2 w-2 animate-ping rounded-full bg-emerald-400 opacity-75" />
                              <span className="relative h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            </span>
                          )}

                          {/* Dynamic Notification Count Badge (Expanded Mode) */}
                          {!isCollapsed && hasDynamicBadge && (
                            <span
                              className={`shadow-xs inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-black leading-none ${badgeBgClass}`}
                            >
                              {dynamicBadge > 99 ? '99+' : dynamicBadge}
                            </span>
                          )}

                          {/* Fallback Static Badge if no dynamic badge */}
                          {!isCollapsed &&
                            item.badge &&
                            !hasDynamicBadge &&
                            !isLiveItem && (
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
                                  isActive
                                    ? 'bg-white/20 text-white dark:bg-slate-900/20 dark:text-slate-950'
                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}

                          {/* Collapsed Mini Alert Dot */}
                          {isCollapsed && hasDynamicBadge && (
                            <span className="absolute right-1.5 top-1.5 flex h-2.5 w-2.5">
                              <span
                                className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${dotPingClass}`}
                              />
                              <span
                                className={`relative inline-flex h-2.5 w-2.5 rounded-full border border-white dark:border-slate-950 ${dotBgClass}`}
                              />
                            </span>
                          )}

                          {/* Collapsed Floating Tooltip on Hover */}
                          {isCollapsed && (
                            <div className="pointer-events-none invisible absolute left-full top-1/2 z-50 ml-3 flex -translate-y-1/2 scale-95 items-center gap-2 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white opacity-0 shadow-xl transition-all duration-150 group-hover:visible group-hover:scale-100 group-hover:opacity-100 dark:bg-white dark:text-slate-950">
                              <span>{item.label}</span>
                              {hasDynamicBadge ? (
                                <span
                                  className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${badgeBgClass}`}
                                >
                                  {dynamicBadge > 99 ? '99+' : dynamicBadge}
                                </span>
                              ) : item.badge ? (
                                <span className="rounded bg-orange-500 px-1.5 py-0.5 text-[9px] font-bold text-white">
                                  {item.badge}
                                </span>
                              ) : null}
                              {isLiveItem && (
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              )}
                            </div>
                          )}
                        </Link>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </nav>

          {/* Footer Area: Public Link & User Profile */}
          <div
            className={`border-t border-slate-100 bg-slate-50/50 dark:border-slate-800/80 dark:bg-slate-950 ${
              isCollapsed ? 'space-y-2 p-2' : 'space-y-2 p-3'
            }`}
          >
            {/* View Public Storefront Link */}
            {effectiveRole !== 'AFTER_SALES' &&
              (!isCollapsed ? (
                <Link
                  href={publicHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={
                    isStoreAdminRole
                      ? 'Buka Tampilan Halaman Toko Cabang Publik'
                      : 'Buka Halaman Depan Web Publik'
                  }
                  className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-white"
                >
                  <span className="flex items-center gap-2">
                    <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                    <span>
                      {isStoreAdminRole
                        ? 'Lihat Toko Publik'
                        : 'Lihat Web Publik'}
                    </span>
                  </span>
                  <ChevronRight className="h-3 w-3 text-slate-300 dark:text-slate-600" />
                </Link>
              ) : (
                <Link
                  href={publicHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={
                    isStoreAdminRole
                      ? 'Buka Tampilan Halaman Toko Cabang Publik'
                      : 'Buka Halaman Depan Web Publik'
                  }
                  className="group relative mx-auto flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-white"
                >
                  <ExternalLink className="h-4 w-4" />
                  {/* Tooltip */}
                  <div className="pointer-events-none invisible absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 scale-95 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white opacity-0 shadow-xl transition-all duration-150 group-hover:visible group-hover:scale-100 group-hover:opacity-100 dark:bg-white dark:text-slate-950">
                    Lihat Toko Publik
                  </div>
                </Link>
              ))}

            {/* User Profile Section */}
            {!isCollapsed ? (
              <div
                suppressHydrationWarning
                className="shadow-2xs flex items-center justify-between rounded-xl border border-slate-200/60 bg-white p-2 dark:border-slate-800 dark:bg-slate-900"
              >
                <Link
                  href={
                    effectiveRole === 'AFTER_SALES'
                      ? '/dashboard/after-sales/settings'
                      : effectiveRole === 'MITRA'
                        ? '/dashboard/mitra/settings'
                        : effectiveRole === 'CUSTOMER'
                          ? '/dashboard/customer/settings'
                          : '/dashboard/admin/settings'
                  }
                  className="flex min-w-0 items-center gap-2.5 transition hover:opacity-80"
                  title="Buka Pengaturan Akun"
                  suppressHydrationWarning
                >
                  {/* User Avatar */}
                  {displayUserImage ? (
                    <div className="relative h-7 w-7 shrink-0 overflow-hidden rounded-lg border border-slate-200/80 bg-slate-100 dark:border-slate-700">
                      <img
                        src={displayUserImage}
                        alt="Avatar"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border-2 border-white bg-emerald-500 dark:border-slate-900" />
                    </div>
                  ) : (
                    <div className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-[11px] font-black text-white dark:bg-white dark:text-slate-950">
                      {userInitials}
                      <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border-2 border-white bg-emerald-500 dark:border-slate-900" />
                    </div>
                  )}

                  {/* User Info */}
                  <div
                    className="flex min-w-0 flex-col"
                    suppressHydrationWarning
                  >
                    <p
                      suppressHydrationWarning
                      className="truncate text-xs font-semibold leading-tight text-slate-900 dark:text-white"
                    >
                      {(
                        (mounted ? session?.user?.name : null) ||
                        (effectiveRole === 'STORE_ADMIN'
                          ? 'Mitra Toko'
                          : 'Administrator')
                      )
                        .replace(/Multi-PT/gi, '')
                        .trim()}
                    </p>
                    <span
                      suppressHydrationWarning
                      className="mt-0.5 truncate text-[10px] font-medium leading-none text-slate-400 dark:text-slate-500"
                    >
                      {effectiveRole === 'STORE_ADMIN'
                        ? 'Akun Toko'
                        : effectiveRole === 'SUPER_ADMIN'
                          ? 'Superadmin Platform'
                          : effectiveRole === 'ADMIN'
                            ? 'Admin Platform'
                            : effectiveRole === 'AFTER_SALES'
                              ? 'Admin After Sales'
                              : effectiveRole === 'MITRA'
                                ? 'Mitra Servis'
                                : effectiveRole === 'TECHNICIAN'
                                  ? 'Teknisi Servis'
                                  : 'Customer'}
                    </span>
                  </div>
                </Link>

                {/* Sign Out Button */}
                <button
                  onClick={() => setShowLogoutModal(true)}
                  title="Keluar dari Panel Admin"
                  aria-label="Keluar"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div
                className="group relative flex flex-col items-center"
                suppressHydrationWarning
              >
                {displayUserImage ? (
                  <button
                    onClick={() => setShowLogoutModal(true)}
                    aria-label="Keluar"
                    className="shadow-2xs relative flex h-10 w-10 overflow-hidden rounded-xl border border-slate-200/80 bg-white transition hover:opacity-80"
                  >
                    <img
                      src={displayUserImage}
                      alt="Avatar"
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500 dark:border-slate-900" />
                  </button>
                ) : (
                  <button
                    onClick={() => setShowLogoutModal(true)}
                    aria-label="Keluar"
                    className="shadow-2xs relative flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-[11px] font-black text-white transition-colors hover:bg-red-600 dark:bg-white dark:text-slate-950 dark:hover:bg-red-600 dark:hover:text-white"
                  >
                    {userInitials}
                    <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500 dark:border-slate-900" />
                  </button>
                )}

                {/* Floating Tooltip with Logout */}
                <div
                  suppressHydrationWarning
                  className="pointer-events-none invisible absolute bottom-0 left-full z-50 ml-3 flex min-w-36 scale-95 flex-col gap-1 whitespace-nowrap rounded-xl bg-slate-900 p-2.5 text-xs text-white opacity-0 shadow-xl transition-all duration-150 group-hover:visible group-hover:scale-100 group-hover:opacity-100 dark:bg-slate-800 dark:text-slate-100"
                >
                  <p
                    className="truncate font-bold text-white"
                    suppressHydrationWarning
                  >
                    {(
                      (mounted ? session?.user?.name : null) ||
                      (effectiveRole === 'STORE_ADMIN'
                        ? 'Mitra Toko'
                        : 'Administrator')
                    )
                      .replace(/Multi-PT/gi, '')
                      .trim()}
                  </p>
                  <p
                    className="truncate text-[10px] text-slate-400"
                    suppressHydrationWarning
                  >
                    {(mounted ? session?.user?.role : null) || effectiveRole}
                  </p>
                  <div className="mt-1 border-t border-slate-800 pt-1 text-[10px] font-semibold text-red-400">
                    Klik untuk Logout ↗
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>

      <LogoutConfirmModal
        isOpen={showLogoutModal}
        onClose={() => setShowLogoutModal(false)}
        onConfirm={async () => {
          await signOut({ redirect: false })
        }}
        title="Keluar dari Panel Admin?"
      />
    </>
  )
}
