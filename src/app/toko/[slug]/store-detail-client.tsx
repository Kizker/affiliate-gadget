'use client'

import { useState, useEffect, useMemo } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import {
  Navbar,
  Footer,
  MobileTopNav,
  MobileBottomNav,
} from '@/components/layouts'
import {
  MapPin,
  Clock,
  ExternalLink,
  Sparkles,
  Building2,
  CheckCircle2,
  X,
  Compass,
  Heart,
} from 'lucide-react'
import { toast } from 'sonner'
import { useSession } from 'next-auth/react'
import { useWishlistSafe } from '@/lib/store/wishlist-store'
import { StorePublicProfile } from '@/types/store-public'
import { resolveStorePageContent } from '@/lib/store-page-content'
import { useIsMobile } from '@/hooks/use-is-mobile'
import { StoreReviewsSection } from '@/components/store/store-reviews-section'

function ProductCardImage({ src, alt }: { src: string; alt: string }) {
  const [imgSrc, setImgSrc] = useState(src)

  useEffect(() => {
    setImgSrc(src)
  }, [src])

  return (
    <Image
      src={
        imgSrc ||
        'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=600&q=80'
      }
      alt={alt}
      fill
      loading="lazy"
      sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
      onError={() => {
        setImgSrc(
          'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=600&q=80'
        )
      }}
      className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
    />
  )
}

function StoreAvatarImage({
  src,
  alt,
  sizes = '56px',
}: {
  src?: string | null
  alt: string
  sizes?: string
}) {
  const defaultAvatar =
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&q=80'
  const [imgSrc, setImgSrc] = useState(src || defaultAvatar)

  return (
    <Image
      src={imgSrc}
      alt={alt}
      fill
      sizes={sizes}
      onError={() => setImgSrc(defaultAvatar)}
      className="object-cover"
    />
  )
}

interface StoreDetailClientProps {
  initialStore: StorePublicProfile
  initialIsMobile: boolean
}

export default function StoreDetailClient({
  initialStore,
  initialIsMobile,
}: StoreDetailClientProps) {
  const { data: session, status } = useSession()
  const isNonCustomerRole = Boolean(
    status === 'authenticated' &&
    session?.user?.role &&
    session.user.role !== 'CUSTOMER'
  )
  const { isInWishlist, toggleItem } = useWishlistSafe()
  const isMobile = useIsMobile(768, initialIsMobile)
  const [mounted, setMounted] = useState(false)
  const [store] = useState<StorePublicProfile>(initialStore)
  const [activeCategory, setActiveCategory] = useState<string>('ALL')
  const [visibleProductsCount, setVisibleProductsCount] = useState<number>(12)
  const [showChatPopup, setShowChatPopup] = useState<boolean>(true)

  useEffect(() => {
    setVisibleProductsCount(12)
  }, [activeCategory])

  useEffect(() => {
    setMounted(true)
  }, [])

  const handleChatClick = (e: React.MouseEvent) => {
    if (isNonCustomerRole) {
      e.preventDefault()
      toast.error('Silahkan login menggunakan akun customer')
    }
  }

  const toggleWishlist = (item: any, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (isNonCustomerRole) {
      toast.error('Silahkan login menggunakan akun customer')
      return
    }
    const imageUrl =
      (item.images && item.images[0]) ||
      'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=600&q=80'

    const wasAdded = toggleItem({
      id: item.id,
      name: item.name,
      price: item.price,
      image: imageUrl,
      href: `/gadget/${item.slug || item.id}`,
      storeName: store?.name || 'Toko Resmi',
    })
    if (wasAdded) {
      toast.success(`Ditambahkan ke Wishlist: ${item.name}`)
    } else {
      toast.info(`Dihapus dari Wishlist: ${item.name}`)
    }
  }

  // Smooth scroll helper for sections
  const scrollToSection = (id: string) => {
    if (typeof window === 'undefined') return
    const el = document.getElementById(id)
    if (el) {
      const navOffset = 65
      const elementTop = el.getBoundingClientRect().top
      const targetPosition = elementTop + window.scrollY - navOffset
      window.scrollTo({
        top: targetPosition,
        behavior: 'smooth',
      })
    }
  }

  // Resolve dynamic store content with graceful fallback
  const content = useMemo(() => resolveStorePageContent(store), [store])
  const topFlagship = content.topFlagship

  // Filter products cleanly by category & sort by most purchased (soldCount descending)
  const filteredProducts = useMemo(() => {
    if (!store?.products) return []
    let list = store.products
    if (activeCategory === 'PHONE') {
      list = store.products.filter(
        (p: any) =>
          p.category?.toUpperCase() === 'SMARTPHONE' ||
          p.category?.toUpperCase() === 'HP' ||
          p.name?.toLowerCase().includes('iphone') ||
          p.name?.toLowerCase().includes('galaxy') ||
          p.name?.toLowerCase().includes('pro max') ||
          p.name?.toLowerCase().includes('pixel')
      )
    } else if (activeCategory === 'WEARABLE') {
      list = store.products.filter(
        (p: any) =>
          p.name?.toLowerCase().includes('watch') ||
          p.name?.toLowerCase().includes('airpods') ||
          p.name?.toLowerCase().includes('headphone') ||
          p.name?.toLowerCase().includes('earphone')
      )
    } else if (activeCategory === 'ACCESSORY') {
      list = store.products.filter(
        (p: any) =>
          p.name?.toLowerCase().includes('powerbank') ||
          p.name?.toLowerCase().includes('case') ||
          p.name?.toLowerCase().includes('charger') ||
          p.brand?.toLowerCase() === 'anker'
      )
    }

    return [...list].sort((a: any, b: any) => {
      const aSold = Number(a.soldCount) || 0
      const bSold = Number(b.soldCount) || 0
      if (bSold !== aSold) return bSold - aSold

      const aScore = (Number(a.rating) || 0) * (Number(a.totalReview) || 0)
      const bScore = (Number(b.rating) || 0) * (Number(b.totalReview) || 0)
      if (bScore !== aScore) return bScore - aScore

      return (
        new Date(b.createdAt || 0).getTime() -
        new Date(a.createdAt || 0).getTime()
      )
    })
  }, [store, activeCategory])

  const showMobile = !mounted ? initialIsMobile : isMobile
  const showDesktop = !mounted ? !initialIsMobile : !isMobile

  return (
    <div className="min-h-screen bg-white pb-24 text-black selection:bg-neutral-900 selection:text-white dark:bg-neutral-950 dark:text-white md:pb-0">
      {/* 0A. DESKTOP NAVBAR */}
      {showDesktop && (
        <div className="hidden md:block">
          <Navbar variant="light" />
        </div>
      )}

      {/* 0B. MOBILE TOP NAV (Konsisten 100% dengan Halaman Beranda) */}
      {showMobile && (
        <div className="block md:hidden">
          <MobileTopNav
            chatHref={`/dashboard/customer/chat?storeId=${store.id}`}
          />
        </div>
      )}

      <main id="main-content">
        {/* ─────────────────────────────────────────────────────────────
          1A. DESKTOP HERO VIEWPORT: PAS 1 LAYAR PENUH (100vh)
      ───────────────────────────────────────────────────────────── */}
        {showDesktop && (
          <section
            id="hero"
            className="relative hidden h-screen max-h-screen w-full items-center justify-between overflow-hidden bg-[#FBFBFD] pb-4 pt-16 dark:bg-neutral-950 md:flex"
          >
            {/* Left Column (50%): Flagship Cutout Phones Artwork */}
            <div className="relative flex h-full max-h-[calc(100vh-5rem)] w-1/2 items-center justify-start overflow-hidden pl-4 lg:pl-8">
              <Image
                src={content.hero.desktopImage}
                alt={content.hero.title}
                fill
                priority
                fetchPriority="high"
                loading="eager"
                sizes="50vw"
                className="origin-left object-contain object-left transition-transform duration-700"
              />
            </div>

            {/* Right Column (50%): Sleek Typography & Actions */}
            <div className="z-10 flex w-1/2 flex-col items-start justify-center space-y-3.5 py-4 pl-4 pr-8 lg:pl-8 lg:pr-16">
              <span className="inline-block text-xs font-bold uppercase tracking-widest text-[#0070F3] dark:text-sky-400 sm:text-sm">
                {content.hero.kicker}
              </span>

              <h1 className="line-clamp-2 text-2xl font-black leading-tight tracking-tight text-neutral-950 dark:text-white sm:text-3xl lg:text-4xl xl:text-5xl">
                {content.hero.title}
              </h1>

              <p className="line-clamp-2 max-w-lg text-sm leading-relaxed text-neutral-600 dark:text-neutral-300 lg:text-base">
                {content.hero.desktopDesc}
              </p>

              {content.hero.priceText && (
                <p className="text-xl font-black tabular-nums text-neutral-900 dark:text-white lg:text-2xl">
                  {content.hero.priceText}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                {topFlagship ? (
                  <Link
                    href={`/gadget/${(topFlagship as any).slug || topFlagship.id}${content.hero.targetVariantId ? `?variant=${content.hero.targetVariantId}` : ''}`}
                    aria-label={`Beli sekarang produk unggulan ${topFlagship.name}`}
                    className="rounded-full bg-black px-8 py-3.5 text-xs font-bold text-white shadow-md transition hover:bg-neutral-800 active:scale-95 dark:bg-white dark:text-black dark:hover:bg-neutral-200"
                  >
                    Beli Sekarang
                  </Link>
                ) : (
                  <a
                    href="#katalog-produk"
                    aria-label="Lihat koleksi perangkat toko"
                    className="rounded-full bg-black px-8 py-3.5 text-xs font-bold text-white shadow-md transition hover:bg-neutral-800 active:scale-95 dark:bg-white dark:text-black dark:hover:bg-neutral-200"
                  >
                    Lihat Koleksi
                  </a>
                )}

                <Link
                  href={`/dashboard/customer/chat?storeId=${store.id}`}
                  onClick={handleChatClick}
                  aria-label={`Chat konsultasi langsung dengan gerai ${store.name}`}
                  className="shadow-xs rounded-full border border-neutral-300 bg-white px-7 py-3.5 text-xs font-bold text-neutral-900 transition hover:border-black hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-white"
                >
                  Chat Konsultasi
                </Link>
              </div>
            </div>
          </section>
        )}

        {/* ─────────────────────────────────────────────────────────────
          1B. MOBILE HERO VIEWPORT: LUXURY FLAGSHIP MOBILE EXPERIENCE
          Selalu penuh 100% sampai dasar layar (100lvh / min-h-100dvh) pada semua jenis HP
          baik saat navbar browser muncul maupun tersembunyi agar seksi di bawah tidak mengintip
      ───────────────────────────────────────────────────────────── */}
        {showMobile && (
          <section className="relative flex h-[100lvh] min-h-[100dvh] w-full flex-col justify-between overflow-hidden bg-gradient-to-b from-[#F5F6F8] via-[#FAFBFD] to-white pt-5 dark:from-neutral-950 dark:via-neutral-900 dark:to-neutral-950 md:hidden">
            {/* Top: Clean Editorial Typography */}
            <div className="z-10 shrink-0 space-y-2 px-5 text-center">
              {/* Kicker Tag */}
              <div className="inline-flex items-center gap-1 pt-1 text-[11px] font-bold uppercase tracking-widest text-[#0070F3] dark:text-sky-400">
                <span>{content.hero.mobileKicker}</span>
                <Sparkles className="h-3 w-3" />
              </div>

              {/* Main Flagship Title */}
              <h1 className="line-clamp-3 text-2xl font-black leading-tight tracking-tight text-neutral-950 dark:text-white sm:text-3xl">
                {content.hero.title}
              </h1>

              <p className="mx-auto line-clamp-2 max-w-sm px-3 text-xs text-neutral-500 dark:text-neutral-400">
                {content.hero.mobileDesc}
              </p>

              {content.hero.priceText && (
                <div className="flex items-center justify-center gap-2 pt-0.5">
                  <span className="text-base font-black tabular-nums text-neutral-950 dark:text-white">
                    {content.hero.priceText}
                  </span>
                  <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[10px] font-bold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                    Garansi 30 Hari
                  </span>
                </div>
              )}

              {/* Single Action Button: Beli Sekarang */}
              <div className="flex items-center justify-center pt-2">
                {topFlagship ? (
                  <Link
                    href={`/gadget/${(topFlagship as any).slug || topFlagship.id}${content.hero.targetVariantId ? `?variant=${content.hero.targetVariantId}` : ''}`}
                    aria-label={`Beli sekarang produk unggulan ${topFlagship.name}`}
                    className="rounded-full bg-black px-8 py-3 text-center text-xs font-bold text-white shadow-md transition-transform active:scale-95 dark:bg-white dark:text-black"
                  >
                    Beli Sekarang
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => scrollToSection('katalog-produk')}
                    aria-label="Lihat koleksi perangkat toko"
                    className="cursor-pointer rounded-full bg-black px-8 py-3 text-center text-xs font-bold text-white shadow-md transition-transform active:scale-95 dark:bg-white dark:text-black"
                  >
                    Beli Sekarang
                  </button>
                )}
              </div>
            </div>

            {/* Center/Bottom: Full-Width Edge-to-Edge Flagship Phones Image */}
            <div className="relative min-h-[280px] w-full flex-1 overflow-hidden">
              <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-24 bg-gradient-to-b from-[#FAFBFD] via-[#FAFBFD]/70 to-transparent dark:from-neutral-950 dark:via-neutral-950/70 sm:h-32" />

              <Image
                src={content.hero.mobileImage}
                alt={content.hero.title}
                fill
                priority
                fetchPriority="high"
                loading="eager"
                sizes="100vw"
                className="object-cover object-center [-webkit-mask-image:linear-gradient(to_bottom,transparent_0%,black_30%,black_100%)] [mask-image:linear-gradient(to_bottom,transparent_0%,black_30%,black_100%)]"
              />
            </div>
          </section>
        )}

        {/* ─────────────────────────────────────────────────────────────
          1C. MOBILE STORE PROFILE & CABANG IDENTITY STRIP (Mobile Only)
      ───────────────────────────────────────────────────────────── */}
        {showMobile && (
          <section className="block border-y border-neutral-100 bg-white px-4 py-3.5 dark:border-neutral-900 dark:bg-neutral-950 md:hidden">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="shadow-2xs relative h-11 w-11 shrink-0 overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-100 dark:border-neutral-800">
                  <StoreAvatarImage
                    src={store.logo}
                    alt={store.name}
                    sizes="44px"
                  />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <h2 className="truncate text-sm font-bold text-neutral-950 dark:text-white">
                      {store.name}
                    </h2>
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  </div>
                  <p className="truncate text-[11px] text-neutral-600 dark:text-neutral-400">
                    {store.companyName || 'Gerai Resmi PT'} • {store.city}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => scrollToSection('informasi-gerai')}
                aria-label="Info Cabang — menuju informasi cabang gerai"
                className="shrink-0 cursor-pointer rounded-full border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-[11px] font-semibold text-neutral-700 active:scale-95 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
              >
                Info Cabang
              </button>
            </div>
          </section>
        )}

        {/* ─────────────────────────────────────────────────────────────
          1D. MOBILE CATEGORY FILTER BAR (Mobile Only - Natural Flow)
      ───────────────────────────────────────────────────────────── */}
        {showMobile && (
          <div className="no-scrollbar shadow-2xs flex items-center gap-2 overflow-x-auto border-b border-neutral-200/70 bg-white px-4 py-2.5 dark:border-neutral-800 dark:bg-neutral-950 md:hidden">
            {[
              { id: 'ALL', label: `Semua (${filteredProducts.length})` },
              { id: 'PHONE', label: 'Smartphone' },
              { id: 'WEARABLE', label: 'Watch & Audio' },
              { id: 'ACCESSORY', label: 'Aksesoris' },
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setActiveCategory(cat.id)
                  scrollToSection('katalog-produk')
                }}
                aria-pressed={activeCategory === cat.id}
                aria-label={`${cat.label} — filter produk kategori`}
                className={`shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  activeCategory === cat.id
                    ? 'shadow-xs bg-black text-white dark:bg-white dark:text-black'
                    : 'bg-neutral-100 text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
                }`}
              >
                {cat.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => scrollToSection('informasi-gerai')}
              aria-label="Info Gerai — menuju informasi gerai cabang"
              className="shrink-0 cursor-pointer rounded-full bg-neutral-100 px-3.5 py-1.5 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-200 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              Info Gerai
            </button>
          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────
          2. FIRST BIG EDITORIAL CAMPAIGN BANNER
      ───────────────────────────────────────────────────────────── */}
        <section
          id="banner-editorial"
          className="px-4 py-8 sm:px-6 sm:py-14 lg:px-8"
        >
          <div className="mx-auto max-w-7xl">
            <div className="relative overflow-hidden rounded-3xl bg-[#E2ECE6] shadow-sm transition-colors dark:bg-neutral-900">
              {content.editorial1.hasCustomBanner ? (
                <div className="relative min-h-[300px] w-full overflow-hidden sm:aspect-[16/9] sm:min-h-0 md:aspect-[21/9]">
                  <Image
                    src={content.editorial1.imageUrl}
                    alt={store.name}
                    fill
                    loading="lazy"
                    sizes="(max-width: 1280px) 100vw, 1200px"
                    className="object-cover object-center"
                  />
                  <div className="absolute inset-0 flex items-center bg-gradient-to-t from-black/95 via-black/80 to-black/40 sm:bg-gradient-to-r sm:from-black/90 sm:via-black/55 sm:to-transparent">
                    <div className="max-w-xl space-y-2.5 p-5 text-white sm:space-y-4 sm:p-12 lg:p-14">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300 drop-shadow-sm sm:text-xs">
                        <Sparkles className="h-3.5 w-3.5" />{' '}
                        {content.editorial1.kicker}
                      </span>
                      <div className="space-y-1">
                        <h2 className="line-clamp-2 text-xl font-black leading-tight tracking-tight drop-shadow-sm sm:line-clamp-none sm:text-3xl lg:text-5xl">
                          {content.editorial1.title}
                        </h2>
                        {content.editorial1.subtitle && (
                          <p className="text-xs font-bold text-sky-300 drop-shadow-sm sm:text-sm">
                            {content.editorial1.subtitle}
                          </p>
                        )}
                      </div>
                      <p className="drop-shadow-xs line-clamp-2 max-w-md text-xs leading-relaxed text-neutral-200 sm:line-clamp-none sm:text-sm">
                        {content.editorial1.description}
                      </p>
                      <div className="flex flex-wrap items-center gap-2.5 pt-1.5 sm:gap-5 sm:pt-2">
                        {content.editorial1.campaignProduct ? (
                          <Link
                            href={`/gadget/${(content.editorial1.campaignProduct as any).slug || content.editorial1.campaignProduct.id}${content.editorial1.targetVariantId ? `?variant=${content.editorial1.targetVariantId}` : ''}`}
                            aria-label={`Beli sekarang produk ${content.editorial1.campaignProduct.name}`}
                            className="rounded-full bg-white px-5 py-2.5 text-xs font-bold text-black shadow-md transition hover:bg-neutral-200 active:scale-95 sm:px-7 sm:py-3"
                          >
                            Beli Sekarang
                          </Link>
                        ) : (
                          <a
                            href="#katalog-produk"
                            aria-label="Beli Sekarang — produk penawaran khusus toko"
                            className="rounded-full bg-white px-5 py-2.5 text-xs font-bold text-black shadow-md transition hover:bg-neutral-200 active:scale-95 sm:px-7 sm:py-3"
                          >
                            Beli Sekarang
                          </a>
                        )}
                        <Link
                          href="/garansi"
                          aria-label="Pelajari garansi 30 hari ganti baru"
                          className="shadow-xs backdrop-blur-xs inline-flex items-center rounded-full border border-white/30 bg-black/40 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-black/60 sm:border-0 sm:bg-transparent sm:p-0 sm:font-bold sm:underline sm:underline-offset-4 sm:backdrop-blur-none"
                        >
                          Pelajari Garansi 30 Hari
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex min-h-[380px] flex-col items-center gap-6 sm:min-h-[460px] lg:grid lg:min-h-[500px] lg:grid-cols-12">
                  {/* Left Editorial Copy */}
                  <div className="z-10 order-1 w-full space-y-4 p-7 text-center sm:p-12 lg:col-span-5 lg:pl-16 lg:text-left">
                    <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 sm:text-sm">
                      {content.editorial1.kicker}
                    </p>

                    <div className="space-y-1">
                      <h2 className="text-2xl font-black leading-[1.08] tracking-tight text-neutral-950 dark:text-white sm:text-4xl lg:text-5xl">
                        {content.editorial1.title}
                      </h2>
                      {content.editorial1.subtitle && (
                        <div className="inline-flex items-center gap-1.5 text-sm font-bold text-sky-600 dark:text-sky-400 sm:text-base">
                          <span>{content.editorial1.subtitle}</span>
                          <Sparkles className="h-4 w-4" />
                        </div>
                      )}
                    </div>

                    <p className="mx-auto max-w-md text-xs leading-relaxed text-neutral-600 dark:text-neutral-300 sm:text-sm lg:mx-0">
                      {content.editorial1.description}
                    </p>

                    <div className="flex flex-wrap items-center justify-center gap-4 pt-2 sm:gap-5 lg:justify-start">
                      <Link
                        href="/garansi"
                        aria-label="Detail jaminan garansi unit"
                        className="text-xs font-bold text-neutral-900 underline underline-offset-4 transition-opacity hover:opacity-75 dark:text-white sm:text-sm"
                      >
                        Lebih detail
                      </Link>
                      {content.editorial1.campaignProduct ? (
                        <Link
                          href={`/gadget/${(content.editorial1.campaignProduct as any).slug || content.editorial1.campaignProduct.id}${content.editorial1.targetVariantId ? `?variant=${content.editorial1.targetVariantId}` : ''}`}
                          aria-label={`Beli produk ${content.editorial1.campaignProduct.name}`}
                          className="rounded-full border border-black bg-transparent px-8 py-2.5 text-xs font-bold text-black transition hover:bg-black hover:text-white dark:border-white dark:text-white dark:hover:bg-white dark:hover:text-black"
                        >
                          Beli
                        </Link>
                      ) : (
                        <a
                          href="#katalog-produk"
                          aria-label="Beli perangkat pilihan"
                          className="rounded-full border border-black bg-transparent px-8 py-2.5 text-xs font-bold text-black transition hover:bg-black hover:text-white dark:border-white dark:text-white dark:hover:bg-white dark:hover:text-black"
                        >
                          Beli
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Right Image Container */}
                  <div className="relative order-2 h-64 min-h-[260px] w-full sm:h-80 sm:min-h-[350px] lg:col-span-7 lg:h-full lg:min-h-[500px]">
                    <Image
                      src={content.editorial1.imageUrl}
                      alt={content.editorial1.title}
                      fill
                      loading="lazy"
                      sizes="(max-width: 1024px) 100vw, 60vw"
                      className="object-contain object-center lg:object-right"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ─────────────────────────────────────────────────────────────
          3. ULTRA-CLEAN PRODUCT GRID WITH ELEVATED SHADOW
      ───────────────────────────────────────────────────────────── */}
        <section
          id="katalog-produk"
          className="scroll-mt-16 border-y border-neutral-100 bg-[#F8F9FA] px-4 py-14 dark:border-neutral-900 dark:bg-neutral-950/70 sm:px-6 sm:py-20 lg:px-8"
        >
          <div className="mx-auto max-w-7xl">
            {/* Section Header */}
            <div className="space-y-3 pb-8 text-center sm:pb-12">
              <h2 className="text-2xl font-black tracking-tight text-neutral-950 dark:text-white sm:text-3xl lg:text-4xl">
                Koleksi Perangkat Siap Beli
              </h2>
              <p className="mx-auto max-w-lg text-xs text-neutral-600 dark:text-neutral-400 sm:text-sm">
                Seluruh unit telah melalui 32 tahap inspeksi teknisi dengan
                jaminan keaslian dan garansi toko 30 hari ganti unit baru.
              </p>

              {/* Samsung Minimal Category Tabs */}
              <div className="flex flex-wrap items-center justify-center gap-2 pt-3">
                {[
                  { id: 'ALL', label: 'Semua Produk' },
                  { id: 'PHONE', label: 'Smartphone' },
                  { id: 'WEARABLE', label: 'Watch & Audio' },
                  { id: 'ACCESSORY', label: 'Aksesoris' },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    aria-pressed={activeCategory === cat.id}
                    aria-label={`Pilih kategori ${cat.label}`}
                    className={`rounded-full px-4 py-2 text-xs font-semibold transition-all sm:px-5 ${
                      activeCategory === cat.id
                        ? 'bg-black text-white shadow-sm dark:bg-white dark:text-black'
                        : 'shadow-2xs bg-white text-neutral-600 hover:bg-neutral-100 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Elevated Product Grid */}
            {filteredProducts.length > 0 ? (
              <>
                <div className="grid grid-cols-2 gap-3 sm:gap-6 md:grid-cols-3 lg:grid-cols-4 lg:gap-8">
                  {filteredProducts
                    .slice(0, visibleProductsCount)
                    .map((item: any) => {
                      const imageUrl =
                        (item.images && item.images[0]) ||
                        'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=600&q=80'

                      return (
                        <div
                          key={item.id}
                          className="group relative flex flex-col justify-between rounded-2xl border border-neutral-200/90 bg-white p-3 shadow-[0_4px_20px_rgba(0,0,0,0.06)] transition-all duration-300 hover:-translate-y-1.5 hover:border-neutral-300 hover:shadow-[0_20px_35px_rgba(0,0,0,0.1)] dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700 dark:hover:shadow-[0_20px_35px_rgba(0,0,0,0.4)] sm:rounded-3xl sm:p-6"
                        >
                          {/* Top-Right: Wishlist Love Button */}
                          <button
                            type="button"
                            onClick={(e) => toggleWishlist(item, e)}
                            className="group/wish absolute right-3 top-3 z-20 flex h-7 w-7 items-center justify-center rounded-full border border-neutral-200/90 bg-white/95 text-neutral-400 shadow-sm backdrop-blur-md transition-all duration-200 hover:scale-110 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 active:scale-90 dark:border-neutral-700/80 dark:bg-neutral-900/95 dark:hover:border-rose-900/60 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 sm:right-5 sm:top-5 sm:h-8 sm:w-8"
                            aria-label="Wishlist"
                            title={
                              isInWishlist(item.id)
                                ? 'Hapus dari Wishlist'
                                : 'Tambah ke Wishlist'
                            }
                          >
                            <Heart
                              className={`h-3.5 w-3.5 transition-colors sm:h-4 sm:w-4 ${
                                isInWishlist(item.id)
                                  ? 'fill-rose-500 text-rose-500'
                                  : 'text-neutral-400 group-hover/wish:text-rose-500'
                              }`}
                            />
                          </button>

                          <Link
                            href={`/gadget/${item.slug || item.id}`}
                            className="flex h-full flex-col justify-between focus:outline-none"
                          >
                            {/* 1. Header: Brand & Product Name */}
                            <div className="space-y-1 pr-6 text-center sm:pr-8">
                              <span className="block text-[9px] font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 sm:text-[10px]">
                                {item.brand || 'Gadget'}
                              </span>
                              <h3 className="line-clamp-2 min-h-[2rem] text-xs font-bold tracking-tight text-neutral-900 transition-colors group-hover:text-black dark:text-white dark:group-hover:text-neutral-100 sm:min-h-[2.5rem] sm:text-base">
                                {item.name}
                              </h3>
                            </div>

                            {/* 2. Product Image Frame */}
                            <div className="relative my-2.5 aspect-[4/3] w-full overflow-hidden rounded-xl border border-neutral-200/60 bg-[#F8F9FA] dark:border-neutral-700/60 dark:bg-neutral-800 sm:my-4 sm:rounded-2xl">
                              <ProductCardImage
                                src={imageUrl}
                                alt={item.name}
                              />
                            </div>

                            {/* 3. Understated Price */}
                            <div className="pt-1 text-center">
                              <p className="text-xs font-bold tabular-nums text-neutral-950 dark:text-white sm:text-base">
                                Rp{' '}
                                {Number(item.price || 0).toLocaleString(
                                  'id-ID'
                                )}
                              </p>
                            </div>
                          </Link>
                        </div>
                      )
                    })}
                </div>

                {visibleProductsCount < filteredProducts.length && (
                  <div className="mt-10 flex flex-col items-center justify-center gap-3">
                    <p className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
                      Menampilkan{' '}
                      {Math.min(visibleProductsCount, filteredProducts.length)}{' '}
                      dari {filteredProducts.length} produk
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setVisibleProductsCount((prev) => prev + 12)
                      }
                      className="shadow-xs cursor-pointer rounded-full border border-neutral-300 bg-white px-8 py-3 text-xs font-bold text-neutral-900 transition hover:border-black hover:bg-neutral-50 active:scale-95 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:border-white"
                    >
                      Muat Lebih Banyak Produk (+
                      {Math.min(
                        12,
                        filteredProducts.length - visibleProductsCount
                      )}
                      )
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-3xl border border-dashed border-neutral-300 py-16 text-center text-xs text-neutral-500 dark:border-neutral-800">
                Belum ada produk di kategori ini.
              </div>
            )}
          </div>
        </section>

        {/* ─────────────────────────────────────────────────────────────
          4. SECOND EDITORIAL CAMPAIGN BANNER
      ───────────────────────────────────────────────────────────── */}
        <section
          id="banner-vision"
          className="px-4 py-8 sm:px-6 sm:py-14 lg:px-8"
        >
          <div className="mx-auto max-w-7xl">
            <div className="relative overflow-hidden rounded-3xl bg-[#F6F7F9] p-6 shadow-sm transition-colors dark:bg-neutral-900 sm:p-12 lg:p-16">
              <div className="flex min-h-[360px] flex-col items-center gap-8 lg:grid lg:min-h-[440px] lg:grid-cols-12">
                {/* Left Editorial Copy */}
                <div className="z-10 w-full space-y-4 text-center lg:col-span-5 lg:text-left">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400 sm:text-sm">
                    <span>{content.editorial2.kicker}</span>
                    <Sparkles className="h-3.5 w-3.5" />
                  </div>

                  <h2 className="text-2xl font-black leading-[1.08] tracking-tight text-neutral-950 dark:text-white sm:text-4xl lg:text-5xl">
                    {content.editorial2.title}
                  </h2>

                  <p className="mx-auto max-w-md text-xs leading-relaxed text-neutral-600 dark:text-neutral-400 sm:text-sm lg:mx-0">
                    {content.editorial2.description}
                  </p>

                  <div className="flex flex-wrap items-center justify-center gap-4 pt-2 sm:gap-5 lg:justify-start">
                    <Link
                      href="/servis"
                      aria-label="Lebih detail — pelajari servis kilat LCD 2 jam"
                      className="text-xs font-bold text-neutral-900 underline underline-offset-4 transition-opacity hover:opacity-75 dark:text-white sm:text-sm"
                    >
                      Lebih detail
                    </Link>
                    <a
                      href="#katalog-produk"
                      aria-label="Lihat semua produk katalog"
                      className="rounded-full border border-black bg-transparent px-8 py-2.5 text-xs font-bold text-black transition hover:bg-black hover:text-white dark:border-white dark:text-white dark:hover:bg-white dark:hover:text-black"
                    >
                      Lihat semua
                    </a>
                  </div>
                </div>

                {/* Right Image Container */}
                <div className="relative h-60 min-h-[240px] w-full sm:h-80 sm:min-h-[320px] lg:col-span-7 lg:h-full lg:min-h-[400px]">
                  <Image
                    src={content.editorial2.imageUrl}
                    alt={content.editorial2.title}
                    fill
                    loading="lazy"
                    sizes="(max-width: 1024px) 100vw, 60vw"
                    className="object-contain object-center lg:object-right"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ─────────────────────────────────────────────────────────────
          5. PHYSICAL STORE CREDIBILITY & LEGAL ENTITY SECTION
      ───────────────────────────────────────────────────────────── */}
        <section
          id="informasi-gerai"
          className="scroll-mt-16 border-t border-neutral-100 px-4 py-10 dark:border-neutral-900 sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="mx-auto max-w-7xl">
            <div className="mb-8 space-y-2 text-center sm:mb-10">
              <h2 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-white sm:text-2xl lg:text-3xl">
                Informasi Gerai Resmi & Badan Usaha
              </h2>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 sm:text-sm">
                Operasional toko fisik resmi di bawah naungan badan hukum
                perseroan terdaftar.
              </p>
            </div>

            {/* Mobile Only: Dedicated Compact Store Hub Card */}
            {showMobile && (
              <div className="block space-y-4 rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-[0_4px_20px_rgba(0,0,0,0.04)] dark:border-neutral-800 dark:bg-neutral-900 md:hidden">
                {/* Header: Legalitas PT */}
                <div className="flex items-start gap-3 border-b border-neutral-100 pb-3 dark:border-neutral-800">
                  <div className="shadow-xs flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-black text-white dark:bg-white dark:text-black">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      ✓ Badan Hukum Resmi PT (PKP)
                    </span>
                    <h3 className="truncate text-sm font-bold text-neutral-950 dark:text-white">
                      {store.companyName || 'PT Terverifikasi'}
                    </h3>
                    <p className="text-[11px] text-neutral-500">
                      NPWP: {store.taxId || 'Terdaftar di KPP Pratama'}
                      {content.info.tagline ? ` • ${content.info.tagline}` : ''}
                    </p>
                  </div>
                </div>

                {/* Address & Google Maps */}
                <div className="space-y-2.5">
                  <div className="flex items-start gap-2.5 text-xs text-neutral-600 dark:text-neutral-400">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-neutral-900 dark:text-white" />
                    <div>
                      <p className="font-medium leading-relaxed text-neutral-900 dark:text-neutral-200">
                        {store.address}
                      </p>
                      <p className="text-neutral-500">
                        {store.city}, {store.province}
                      </p>
                    </div>
                  </div>
                  {content.info.mapsUrl && (
                    <a
                      href={content.info.mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Buka petunjuk arah Google Maps menuju ${store.name}`}
                      className="shadow-2xs flex w-full items-center justify-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-4 py-2.5 text-xs font-bold text-neutral-900 transition-all active:scale-95 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                    >
                      <Compass className="h-3.5 w-3.5" />
                      <span>Petunjuk Arah Google Maps</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>

                {/* Hours & Chat Action */}
                <div className="flex items-center justify-between border-t border-neutral-100 pt-2 dark:border-neutral-800">
                  <div className="flex items-center gap-2 text-xs">
                    <Clock className="h-3.5 w-3.5 text-neutral-500" />
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                      {content.info.operatingHoursText}
                    </span>
                  </div>
                  <Link
                    href={`/dashboard/customer/chat?storeId=${store.id}`}
                    onClick={handleChatClick}
                    aria-label={`Chat petugas toko ${store.name}`}
                    className="text-xs font-bold text-blue-600 underline underline-offset-4 dark:text-sky-400"
                  >
                    Chat Petugas Toko →
                  </Link>
                </div>
              </div>
            )}

            {/* Desktop Only: 3 Columns Grid */}
            {showDesktop && (
              <div className="hidden gap-5 sm:gap-6 md:grid md:grid-cols-3">
                {/* 1. Legalitas PT */}
                <div className="space-y-3 rounded-3xl border border-neutral-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(0,0,0,0.04)] dark:border-neutral-800 dark:bg-neutral-900 sm:p-8">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-bold text-neutral-950 dark:text-white">
                    Legalitas & Badan Hukum
                  </h3>
                  <div className="space-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                    <p className="font-semibold text-neutral-900 dark:text-neutral-200">
                      {store.companyName || 'PT Terverifikasi'}
                    </p>
                    <p>NPWP: {store.taxId || 'Terdaftar di KPP Pratama'}</p>
                    {content.info.tagline && (
                      <p className="text-[11px] italic text-neutral-500 dark:text-neutral-400">
                        "{content.info.tagline}"
                      </p>
                    )}
                    <p className="pt-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      ✓ Pengusaha Kena Pajak (Faktur Resmi)
                    </p>
                  </div>
                </div>

                {/* 2. Lokasi Fisik Toko */}
                <div className="space-y-3 rounded-3xl border border-neutral-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(0,0,0,0.04)] dark:border-neutral-800 dark:bg-neutral-900 sm:p-8">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900">
                    <MapPin className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-bold text-neutral-950 dark:text-white">
                    Alamat Fisik Cabang
                  </h3>
                  <div className="space-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                    <p className="line-clamp-2 leading-relaxed">
                      {store.address}
                    </p>
                    <p className="font-medium">
                      {store.city}, {store.province}
                    </p>
                    {content.info.mapsUrl && (
                      <div className="pt-2">
                        <a
                          href={content.info.mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Petunjuk Google Maps menuju ${store.name}`}
                          className="inline-flex items-center gap-1 font-semibold text-black underline underline-offset-4 hover:opacity-75 dark:text-white"
                        >
                          Petunjuk Google Maps{' '}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    )}
                  </div>
                </div>

                {/* 3. Operasional & Kontak Toko */}
                <div className="space-y-3 rounded-3xl border border-neutral-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(0,0,0,0.04)] dark:border-neutral-800 dark:bg-neutral-900 sm:p-8">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-neutral-900 text-white dark:bg-white dark:text-neutral-900">
                    <Clock className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-bold text-neutral-950 dark:text-white">
                    Jam Buka & Layanan
                  </h3>
                  <div className="space-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                    <p className="font-medium text-neutral-900 dark:text-neutral-200">
                      {content.info.operatingHoursText}
                    </p>
                    <p>
                      {content.info.description ||
                        'Melayani beli di tempat, tes unit, & kirim instan'}
                    </p>
                    <div className="flex items-center gap-2 pt-2">
                      <Link
                        href={`/dashboard/customer/chat?storeId=${store.id}`}
                        onClick={handleChatClick}
                        aria-label={`Buka chat toko dengan ${store.name}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-black underline underline-offset-4 dark:text-white"
                      >
                        Buka Chat Toko →
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* ─────────────────────────────────────────────────────────────
          5B. STORE REVIEWS SECTION (Ulasan Pembeli & Galeri Media)
      ───────────────────────────────────────────────────────────── */}
        <StoreReviewsSection storeId={store.id} storeName={store.name} />
      </main>

      {/* ─────────────────────────────────────────────────────────────
          6A. DESKTOP FLOATING SALES SPECIALIST CHAT POPUP
      ───────────────────────────────────────────────────────────── */}
      {showDesktop && showChatPopup && (
        <aside
          aria-label="Pakar Penjualan Gerai"
          className="fixed bottom-6 right-6 z-40 hidden items-center gap-3 duration-500 animate-in fade-in slide-in-from-bottom-4 md:flex"
        >
          {/* Tooltip Chat Bubble */}
          <div className="relative max-w-xs rounded-2xl border border-neutral-200 bg-white p-3.5 shadow-xl dark:border-neutral-800 dark:bg-neutral-900">
            <button
              onClick={() => setShowChatPopup(false)}
              aria-label="Tutup pesan penawaran"
              className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-neutral-200 text-neutral-600 hover:bg-neutral-300 dark:bg-neutral-800 dark:text-neutral-400"
              title="Tutup Pesan"
            >
              <X className="h-3 w-3" />
            </button>
            <p className="text-[11px] font-medium leading-relaxed text-neutral-700 dark:text-neutral-300">
              Ingin penawaran eksklusif gerai <strong>{store.name}</strong>?
              Chat konsultan kami sekarang!
            </p>
            <div className="mt-2">
              <Link
                href={`/dashboard/customer/chat?storeId=${store.id}`}
                onClick={handleChatClick}
                aria-label={`Mulai chat konsultasi langsung dengan gerai ${store.name}`}
                className="text-[11px] font-bold text-sky-600 hover:underline dark:text-sky-400"
              >
                Mulai Chat Langsung →
              </Link>
            </div>
          </div>

          {/* Avatar Specialist Button */}
          <Link
            href={`/dashboard/customer/chat?storeId=${store.id}`}
            onClick={handleChatClick}
            aria-label={`Chat langsung dengan pakar toko ${store.name}`}
            className="group relative flex h-14 w-14 items-center justify-center rounded-full border-2 border-emerald-500 bg-white p-0.5 shadow-2xl transition hover:scale-105 dark:bg-neutral-900"
            title="Chat dengan Pakar Toko"
          >
            <div className="relative h-full w-full overflow-hidden rounded-full">
              <StoreAvatarImage
                src={store.logo}
                alt="Pakar Toko"
                sizes="56px"
              />
            </div>
            {/* Active Green Dot */}
            <span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-white bg-emerald-500 dark:border-neutral-900" />
          </Link>
        </aside>
      )}

      {/* Mobile Bottom Navigation Bar (Konsisten dengan Jaringan Toko & Beranda) */}
      {showMobile && (
        <div className="block md:hidden">
          <MobileBottomNav activeTab="toko" />
        </div>
      )}

      <Footer variant="light" />
    </div>
  )
}
