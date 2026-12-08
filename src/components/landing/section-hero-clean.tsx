'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { ArrowRight, Star } from 'lucide-react'
import { ImageWithFallback } from '@/components/ui/image-with-fallback'

export interface ShowcaseItem {
  id: string
  brand: string
  name: string
  tagline: string
  price: string
  originalPrice: string
  store: string
  image: string
  rating: number
  reviewCount: number
  href: string
  badge?: string
  badgeType?: 'bestseller' | 'promo' | 'default'
  salesCount?: number
  discountPct?: number
  savings?: number
}

const STORAGE_KEY = 'ag_hero_showcase_mode'

const DEFAULT_SHOWCASE_ITEMS: ShowcaseItem[] = []

function formatRupiah(num: number): string {
  return 'Rp ' + Math.round(num).toLocaleString('id-ID')
}

function resolveProductImage(p: any): string {
  if (
    Array.isArray(p.images) &&
    p.images.length > 0 &&
    typeof p.images[0] === 'string'
  ) {
    return p.images[0]
  }
  if (typeof p.images === 'string' && p.images.trim()) {
    return p.images
  }
  return 'https://images.unsplash.com/photo-1598327105666-5b89351aff97?w=900&q=80'
}

function buildBestsellers(products: any[]): ShowcaseItem[] {
  const sorted = [...products].sort((a, b) => {
    const soldA = a.soldCount || 0
    const soldB = b.soldCount || 0
    if (soldB !== soldA) return soldB - soldA
    const revA = a.totalReview || 0
    const revB = b.totalReview || 0
    if (revB !== revA) return revB - revA
    return (b.rating || 0) - (a.rating || 0)
  })

  const top3 = sorted.slice(0, 3)
  if (top3.length === 0) return []

  const mapItem = (p: any, rank: number): ShowcaseItem => {
    const sold = p.soldCount || 0
    return {
      id: p.id,
      brand: p.brand || 'Smartphone',
      name: p.name,
      tagline:
        sold > 0
          ? `🔥 ${sold} unit terjual • Garansi 30 Hari`
          : `Rating ⭐ ${p.rating || 4.9} • Garansi 30 Hari`,
      price: formatRupiah(p.price),
      originalPrice:
        p.originalPrice && p.originalPrice > p.price
          ? formatRupiah(p.originalPrice)
          : '',
      store: p.store?.city || p.store?.name || 'Toko Resmi',
      image: resolveProductImage(p),
      rating: typeof p.rating === 'number' ? p.rating : 4.9,
      reviewCount:
        typeof p.totalReview === 'number' ? p.totalReview : p.reviewCount || 25,
      href: `/gadget/${p.slug || p.id}`,
      badgeType: 'bestseller',
      salesCount: sold,
    }
  }

  // Podium layout: [Rank 2, Rank 1, Rank 3] agar index 1 (tengah/depan) adalah Rank 1 terlaris
  if (top3.length >= 3) {
    return [mapItem(top3[1], 2), mapItem(top3[0], 1), mapItem(top3[2], 3)]
  }
  return top3.map((p, i) => mapItem(p, i + 1))
}

function buildPromos(products: any[]): ShowcaseItem[] {
  const promoFiltered = products.filter(
    (p) => (p.originalPrice && p.originalPrice > p.price) || p.isPromoted
  )

  const sorted = [...promoFiltered].sort((a, b) => {
    const discA =
      a.originalPrice && a.originalPrice > a.price
        ? (a.originalPrice - a.price) / a.originalPrice
        : 0
    const discB =
      b.originalPrice && b.originalPrice > b.price
        ? (b.originalPrice - b.price) / b.originalPrice
        : 0
    if (discB !== discA) return discB - discA
    const diffA = (a.originalPrice || a.price) - a.price
    const diffB = (b.originalPrice || b.price) - a.price
    return diffB - diffA
  })

  const top3 = sorted.slice(0, 3)
  if (top3.length === 0) return []

  const mapItem = (p: any, rank: number): ShowcaseItem => {
    const origPrice =
      p.originalPrice && p.originalPrice > p.price
        ? p.originalPrice
        : Math.round(p.price * 1.15)
    const diff = origPrice - p.price
    const discPct = Math.round((diff / origPrice) * 100)
    const diffText =
      diff >= 1000000
        ? `${(diff / 1000000).toFixed(diff % 1000000 === 0 ? 0 : 1)} Jt`
        : `${Math.round(diff / 1000)} Rb`

    return {
      id: p.id,
      brand: p.brand || 'Smartphone',
      name: p.name,
      tagline: `Hemat Rp ${diffText} • Diskon ${discPct}%`,
      price: formatRupiah(p.price),
      originalPrice: formatRupiah(origPrice),
      store: p.store?.city || p.store?.name || 'Toko Resmi',
      image: resolveProductImage(p),
      rating: typeof p.rating === 'number' ? p.rating : 4.9,
      reviewCount:
        typeof p.totalReview === 'number' ? p.totalReview : p.reviewCount || 25,
      href: `/gadget/${p.slug || p.id}`,
      badge: `-${discPct}% Promo`,
      badgeType: 'promo',
      discountPct: discPct,
      savings: diff,
    }
  }

  // Podium layout: [Rank 2, Rank 1, Rank 3] agar index 1 (tengah/depan) adalah Diskon Tertinggi
  if (top3.length >= 3) {
    return [mapItem(top3[1], 2), mapItem(top3[0], 1), mapItem(top3[2], 3)]
  }
  return top3.map((p, i) => mapItem(p, i + 1))
}

export function SectionHeroClean() {
  const router = useRouter()
  // Initialized to 1 agar kartu tengah (Rank #1) tampil di depan foreground
  const [activeSlide, setActiveSlide] = useState(1)
  const [showcaseMode, setShowcaseMode] = useState<'bestseller' | 'promo'>(
    'bestseller'
  )
  const [showcaseItems, setShowcaseItems] = useState<ShowcaseItem[]>([])
  const [mounted, setMounted] = useState(false)

  const totalSlides = showcaseItems.length

  // Siklus pergantian otomatis per refresh & fetch katalog dinamis
  useEffect(() => {
    setMounted(true)

    // Evaluasi mode bergantian per refresh via sessionStorage
    let nextMode: 'bestseller' | 'promo' = 'bestseller'
    try {
      const savedMode = sessionStorage.getItem(STORAGE_KEY)
      if (savedMode === 'bestseller') {
        nextMode = 'promo'
      } else if (savedMode === 'promo') {
        nextMode = 'bestseller'
      } else {
        nextMode = 'bestseller'
      }
      sessionStorage.setItem(STORAGE_KEY, nextMode)
    } catch {
      // Fallback aman jika sessionStorage diblokir
    }

    setShowcaseMode(nextMode)

    async function loadGadgets() {
      try {
        const res = await fetch('/api/gadgets')
        const data = await res.json()
        if (data.success && Array.isArray(data.data) && data.data.length > 0) {
          const bList = buildBestsellers(data.data)
          const pList = buildPromos(data.data)

          let activeItems = nextMode === 'promo' ? pList : bList
          if (activeItems.length === 0) {
            activeItems = bList
          }
          setShowcaseItems(activeItems)
        } else {
          setShowcaseItems([])
        }
      } catch {
        setShowcaseItems([])
      }
    }

    loadGadgets()
  }, [])

  // Slideshow rotasi otomatis terus menerus setiap 3.5 detik
  useEffect(() => {
    if (totalSlides === 0) return
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % totalSlides)
    }, 3500)
    return () => clearInterval(timer)
  }, [totalSlides])

  return (
    <section className="relative flex h-screen items-center overflow-hidden bg-white pt-16 dark:bg-slate-950">
      {/* Soft Ambient Background Glow */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -z-10 h-[520px] w-[850px] -translate-x-1/2 rounded-full bg-gradient-to-tr from-orange-100/30 via-slate-100/20 to-blue-100/30 blur-3xl dark:from-orange-950/10 dark:via-slate-900/10 dark:to-blue-950/10" />

      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-14">
          {/* Left Column: Clear Value Proposition & Direct CTAs */}
          <div
            className={`space-y-4 text-left sm:space-y-6 ${
              showcaseItems.length > 0
                ? 'lg:col-span-6'
                : 'lg:col-span-12 lg:max-w-3xl'
            }`}
          >
            {/* High-Impact Headline */}
            <h1 className="text-3xl font-black leading-[1.1] tracking-tight text-slate-950 dark:text-white sm:text-4xl lg:text-[3.25rem]">
              Beli Gadget Second <br className="hidden sm:inline" />
              <span className="bg-gradient-to-r from-slate-950 via-blue-950 to-orange-600 bg-clip-text text-transparent dark:from-white dark:via-blue-300 dark:to-orange-400">
                Lebih Tenang &amp; Terjamin.
              </span>
            </h1>

            {/* Primary Action Pill Buttons */}
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/gadget"
                prefetch={false}
                className="active:scale-98 inline-flex items-center justify-center gap-2 rounded-full bg-orange-700 px-6 py-3 text-xs font-bold text-white shadow-sm shadow-orange-700/25 transition-all duration-200 hover:bg-orange-800 sm:text-sm"
              >
                <span>Jelajahi Gadget Second</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Right Column: 3-Card 3D Carousel — hidden on mobile, visible on desktop if products exist */}
          {showcaseItems.length > 0 && (
            <div className="hidden select-none lg:col-span-6 lg:block">
              <div className="relative mx-auto max-w-md sm:max-w-lg lg:max-w-none">
                {/* 3D Depth Cards Stage with Hardware Acceleration & Spatial Perspective */}
                <div
                  className="relative flex h-[430px] w-full items-center justify-center sm:h-[460px]"
                  style={{ perspective: '1200px' }}
                >
                  {showcaseItems.map((item, idx) => {
                    // Calculate circular offset: -1 (left), 0 (center/front), 1 (right)
                    let diff = (idx - activeSlide + totalSlides) % totalSlides
                    if (diff === 2) diff = -1

                    const isCenter = diff === 0
                    const isLeft = diff === -1
                    const isRight = diff === 1

                    // Motion values based on 3D depth position
                    const motionValues = isCenter
                      ? {
                          x: '0%',
                          scale: 1,
                          opacity: 1,
                          rotateY: 0,
                          zIndex: 30,
                          filter: 'blur(0px)',
                        }
                      : isLeft
                        ? {
                            x: '-34%',
                            scale: 0.84,
                            opacity: 0.62,
                            rotateY: 8,
                            zIndex: 10,
                            filter: 'blur(0.3px)',
                          }
                        : {
                            x: '34%',
                            scale: 0.84,
                            opacity: 0.62,
                            rotateY: -8,
                            zIndex: 10,
                            filter: 'blur(0.3px)',
                          }

                    return (
                      <motion.div
                        key={`${showcaseMode}-${item.id}`}
                        aria-hidden={!isCenter}
                        animate={motionValues}
                        initial={false}
                        transition={{
                          type: 'spring',
                          stiffness: 110,
                          damping: 19,
                          mass: 1.1,
                        }}
                        onClick={(e) => {
                          if (isLeft)
                            setActiveSlide(
                              (prev) => (prev - 1 + totalSlides) % totalSlides
                            )
                          if (isRight)
                            setActiveSlide((prev) => (prev + 1) % totalSlides)
                          if (isCenter) {
                            const target = e.target as HTMLElement
                            if (
                              !target.closest('a') &&
                              !target.closest('button')
                            ) {
                              router.push(item.href)
                            }
                          }
                        }}
                        className={`absolute w-[86%] cursor-pointer overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xl will-change-transform dark:border-slate-800 dark:bg-slate-900 sm:w-[80%] sm:p-5 ${
                          isCenter
                            ? 'shadow-2xl shadow-slate-900/15 dark:shadow-black/70'
                            : 'hover:opacity-60'
                        }`}
                        style={{
                          transformStyle: 'preserve-3d',
                          transformOrigin: 'center center',
                        }}
                      >
                        {/* Product Image Stage */}
                        <Link
                          href={isCenter ? item.href : '#'}
                          tabIndex={isCenter ? undefined : -1}
                          onClick={(e) => {
                            if (!isCenter) e.preventDefault()
                          }}
                          className={`block ${isCenter ? 'cursor-pointer' : ''}`}
                        >
                          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-slate-100 bg-slate-100 dark:border-slate-800/80 dark:bg-slate-950">
                            <ImageWithFallback
                              src={item.image}
                              alt={item.name}
                              fill
                              priority={isCenter}
                              sizes="(max-width: 640px) 100vw, 400px"
                              className="h-full w-full object-cover"
                              fallbackSrc="https://images.unsplash.com/photo-1598327105666-5b89351aff97?w=900&q=80"
                            />

                            {/* Top-Left: Mode & Ranking Badge (Hanya tampil untuk Promo, tanpa icon petir) */}
                            {item.badgeType === 'promo' && item.badge ? (
                              <div className="absolute left-2.5 top-2.5 z-10 flex items-center rounded-full bg-rose-600/95 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-white shadow-sm shadow-rose-600/30 backdrop-blur-md">
                                <span>{item.badge}</span>
                              </div>
                            ) : null}

                            {/* Top-Right: Solid Rating Capsule */}
                            <div className="absolute right-2.5 top-2.5 z-10 flex items-center gap-1 rounded-full border border-slate-200/90 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-900 shadow-md dark:border-slate-700/80 dark:bg-slate-900 dark:text-white">
                              <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400" />
                              <span className="font-extrabold tabular-nums text-slate-900 dark:text-white">
                                {item.rating.toFixed(1)}
                              </span>
                              <span className="text-[10px] font-normal tabular-nums text-slate-600 dark:text-slate-400">
                                ({item.reviewCount})
                              </span>
                            </div>
                          </div>
                        </Link>

                        {/* Product Metadata & Action (Consistent Fixed Height Layout) */}
                        <div className="mt-3.5 space-y-2">
                          <div className="flex items-center justify-between text-[11px]">
                            <span
                              className={`max-w-[170px] truncate font-semibold ${
                                item.badgeType === 'promo'
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : 'text-blue-700 dark:text-blue-400'
                              }`}
                            >
                              {item.tagline}
                            </span>
                            <span className="max-w-[140px] truncate text-right text-slate-600 dark:text-slate-400">
                              {item.store}
                            </span>
                          </div>

                          <Link
                            href={isCenter ? item.href : '#'}
                            tabIndex={isCenter ? undefined : -1}
                            onClick={(e) => {
                              if (!isCenter) e.preventDefault()
                            }}
                            className={`block ${isCenter ? 'cursor-pointer transition-colors hover:text-orange-700' : ''}`}
                          >
                            <p className="truncate text-base font-black tracking-tight text-slate-950 transition-colors dark:text-white sm:text-lg">
                              {item.name}
                            </p>
                          </Link>

                          {/* Price & Action Button */}
                          <div className="flex items-center justify-between border-t border-slate-100 pt-1 dark:border-slate-800/80">
                            <div className="flex flex-col">
                              <span className="text-lg font-black tabular-nums tracking-tight text-slate-950 dark:text-white sm:text-xl">
                                {item.price}
                              </span>
                              {item.originalPrice &&
                              item.originalPrice !== item.price ? (
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[10px] tabular-nums text-slate-600 line-through dark:text-slate-400">
                                    {item.originalPrice}
                                  </span>
                                  {item.discountPct && item.discountPct > 0 ? (
                                    <span className="py-0.2 rounded bg-rose-50 px-1 text-[9px] font-extrabold text-rose-700 dark:bg-rose-950/50 dark:text-rose-400">
                                      -{item.discountPct}%
                                    </span>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>

                            <div
                              className={`transition-opacity duration-300 ${isCenter ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'}`}
                            >
                              <Link
                                href={item.href}
                                tabIndex={isCenter ? undefined : -1}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-orange-700 px-4 py-2 text-xs font-bold text-white shadow-sm shadow-orange-700/25 transition-all hover:bg-orange-800 active:scale-95"
                              >
                                <span>Beli Sekarang</span>
                                <ArrowRight
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              </Link>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )
                  })}
                </div>

                {/* Minimalist Slide Indicator Dots (WCAG 2.5.8 24x24px minimum target size) */}
                <div className="mt-2 flex items-center justify-center gap-1">
                  {showcaseItems.map((_, idx) => {
                    const isActive = idx === activeSlide
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActiveSlide(idx)}
                        className="flex h-6 min-w-6 items-center justify-center rounded-full"
                        aria-label={`Lihat slide ${idx + 1}`}
                        aria-current={isActive ? 'true' : undefined}
                      >
                        <span
                          className={`block h-1.5 rounded-full transition-all duration-300 ${
                            isActive
                              ? 'shadow-xs w-7 bg-orange-600 shadow-orange-600/30'
                              : 'w-1.5 bg-slate-300/90 hover:bg-slate-400 dark:bg-slate-700 dark:hover:bg-slate-600'
                          }`}
                        />
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
