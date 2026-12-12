'use client'

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  Suspense,
} from 'react'
import { useSearchParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import Link from 'next/link'
import { MobileBottomNav } from '@/components/layouts/mobile-bottom-nav'
import { BrandLottieLoader } from '@/components/ui/brand-lottie-loader'
import { MobileCatalogView } from '@/components/gadget/mobile-catalog-view'
import {
  MobileTopHeroBanner,
  HeroSlideData,
} from '@/components/ads/mobile-top-hero-banner'

// Code-split desktop-only chrome (SSR preserved for 0 CLS on desktop, never downloaded on mobile)
const Navbar = dynamic(() =>
  import('@/components/layouts/navbar').then((m) => m.Navbar)
)
const Footer = dynamic(() =>
  import('@/components/layouts/footer').then((m) => m.Footer)
)
import {
  Search,
  Store,
  Smartphone,
  X,
  Package,
  Star,
  ChevronLeft,
  ChevronRight,
  Heart,
} from 'lucide-react'
import { toast } from 'sonner'
import { useWishlistSafe } from '@/lib/store/wishlist-store'
import { CustomSelect } from '@/components/ui/custom-select'
import {
  InFeedStoreAdCard,
  InFeedAdData,
} from '@/components/ads/in-feed-store-ad-card'
import { buildPaginatedCatalogGrid } from '@/lib/catalog-grid-layout'
import { sortProductsByRelevance } from '@/lib/relevance-scoring'
import {
  filterGadgetsWithSmartSearch,
  createProductFuseIndex,
  analyzeSmartQuery,
} from '@/lib/smart-search'
import {
  LiveBannerCard,
  LiveBannerData,
} from '@/components/live/live-banner-card'
import { useIsMobile } from '@/hooks/use-is-mobile'

export interface GadgetCatalogClientProps {
  initialIsMobile?: boolean
  initialGadgets?: any[]
  totalCatalogCount?: number
  hasMoreFromServer?: boolean
  initialHeroSlides?: HeroSlideData[]
  initialPromotedAds?: InFeedAdData[]
  initialLiveStreams?: LiveBannerData[]
}

function GadgetKatalogContent({
  initialIsMobile,
  initialGadgets = [],
  totalCatalogCount,
  hasMoreFromServer = false,
  initialHeroSlides,
  initialPromotedAds = [],
  initialLiveStreams = [],
}: GadgetCatalogClientProps) {
  const isMobile = useIsMobile(768, initialIsMobile)
  const hasInitialData = initialGadgets.length > 0
  const { isInWishlist, toggleItem } = useWishlistSafe()
  const searchParams = useSearchParams()
  const { data: session, status } = useSession()
  const [gadgets, setGadgets] = useState<any[]>(initialGadgets)
  const [promotedAds, setPromotedAds] =
    useState<InFeedAdData[]>(initialPromotedAds)
  const [liveStreams, setLiveStreams] =
    useState<LiveBannerData[]>(initialLiveStreams)
  const promotedAd = promotedAds[0] || null
  const GADGET_BRAND_STORAGE_KEY = 'affiliate_gadget_selected_brand'

  const [loading, setLoading] = useState(!hasInitialData)
  const [brand, setBrandState] = useState<string>(
    () => searchParams.get('brand') || 'ALL'
  )
  const [search, setSearch] = useState(() => searchParams.get('search') ?? '')
  const [sortBy, setSortBy] = useState('RELEVANCE')
  const [ignoreCorrection, setIgnoreCorrection] = useState(false)

  const fullCatalogLoadedRef = useRef<boolean>(
    hasInitialData && !hasMoreFromServer
  )
  const isFetchingRef = useRef<boolean>(false)

  const handleBrandChange = useCallback((newBrand: string) => {
    setBrandState(newBrand)
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href)
        if (newBrand === 'ALL') {
          sessionStorage.setItem(GADGET_BRAND_STORAGE_KEY, 'ALL')
          url.searchParams.delete('brand')
        } else {
          sessionStorage.setItem(GADGET_BRAND_STORAGE_KEY, newBrand)
          url.searchParams.set('brand', newBrand)
        }
        window.history.replaceState(
          null,
          '',
          url.pathname + (url.search ? url.search : '')
        )
      } catch (err) {
        console.error(err)
      }
    }
  }, [])

  const fetchGadgets = useCallback(
    async (force = false) => {
      if (isFetchingRef.current) return
      if (fullCatalogLoadedRef.current && !force) return

      isFetchingRef.current = true
      if (gadgets.length === 0) {
        setLoading(true)
      }

      try {
        const needAds = promotedAds.length === 0 && !hasInitialData
        const needLive = liveStreams.length === 0 && !hasInitialData

        const requests: Promise<Response>[] = [fetch('/api/gadgets?slim=true')]
        if (needAds) {
          requests.push(fetch('/api/ads?placement=PROMOTED_LIST&limit=20'))
        }
        if (needLive) {
          requests.push(fetch('/api/live-streams?status=LIVE&limit=3'))
        }

        const responses = await Promise.all(requests)
        const gRes = responses[0]
        const data = await gRes.json()
        if (data.success && Array.isArray(data.data)) {
          setGadgets(data.data)
          fullCatalogLoadedRef.current = true
        }

        let nextIdx = 1
        if (needAds && responses[nextIdx]) {
          const adData = await responses[nextIdx++].json()
          if (
            adData.success &&
            Array.isArray(adData.data) &&
            adData.data.length > 0
          ) {
            setPromotedAds(adData.data)
          }
        }
        if (needLive && responses[nextIdx]) {
          const liveData = await responses[nextIdx].json()
          if (liveData.success && Array.isArray(liveData.data)) {
            setLiveStreams(liveData.data)
          }
        }
      } catch (e) {
        console.error(e)
      } finally {
        isFetchingRef.current = false
        setLoading(false)
      }
    },
    [gadgets.length, promotedAds.length, liveStreams.length, hasInitialData]
  )

  const toggleWishlist = (item: any, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (
      status === 'authenticated' &&
      session?.user?.role &&
      session.user.role !== 'CUSTOMER'
    ) {
      toast.error('Silahkan login menggunakan akun customer')
      return
    }
    const rawImg =
      (item.images && item.images[0]) ||
      item.image ||
      'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=600&q=80'

    const storeName =
      typeof item.store === 'object'
        ? item.store?.name || item.store?.companyName
        : item.store

    const wasAdded = toggleItem({
      id: item.id,
      name: item.name,
      price: item.price,
      originalPrice: item.originalPrice,
      image: rawImg,
      href: `/gadget/${item.slug || item.id}`,
      rating: item.rating,
      reviewCount: item.totalReview,
      originCity: item.store?.city,
      storeName: storeName || 'Affiliate Gadget Official',
    })

    if (wasAdded) {
      toast.success(`Ditambahkan ke Wishlist: ${item.name}`)
    } else {
      toast.info(`Dihapus dari Wishlist: ${item.name}`)
    }
  }

  // Reset ignore correction when search query changes
  useEffect(() => {
    setIgnoreCorrection(false)
  }, [search])

  // Sync search & brand state jika URL param berubah atau saat kembali dari detail katalog
  useEffect(() => {
    const q = searchParams.get('search') ?? ''
    setSearch(q)

    const urlBrand = searchParams.get('brand')
    if (urlBrand) {
      setBrandState(urlBrand)
      try {
        sessionStorage.setItem(GADGET_BRAND_STORAGE_KEY, urlBrand)
      } catch {}
    } else if (typeof window !== 'undefined') {
      try {
        const cached = sessionStorage.getItem(GADGET_BRAND_STORAGE_KEY)
        if (cached && cached !== 'ALL') {
          setBrandState(cached)
          const url = new URL(window.location.href)
          url.searchParams.set('brand', cached)
          window.history.replaceState(null, '', url.pathname + url.search)
        }
      } catch {}
    }
  }, [searchParams])

  // Jika user langsung memfilter/mencari/mengurutkan dan full catalog belum dimuat, muat seketika
  useEffect(() => {
    if (
      !fullCatalogLoadedRef.current &&
      (search.trim().length > 0 || brand !== 'ALL' || sortBy !== 'RELEVANCE')
    ) {
      fetchGadgets()
    }
  }, [search, brand, sortBy, fetchGadgets])

  // Defer background sync sisa katalog lengkap ke interaksi user (scroll/touch/click/key) atau 6s fallback
  // agar main-thread & network 100% bersih pada jendela pengukuran LCP/TBT awal.
  useEffect(() => {
    if (!hasInitialData) {
      fetchGadgets()
      return
    }
    if (fullCatalogLoadedRef.current) return

    let triggered = false
    const triggerSync = () => {
      if (triggered || fullCatalogLoadedRef.current) return
      triggered = true
      cleanup()
      fetchGadgets()
    }

    const cleanup = () => {
      window.removeEventListener('scroll', triggerSync)
      window.removeEventListener('touchstart', triggerSync)
      window.removeEventListener('pointerdown', triggerSync)
      window.removeEventListener('keydown', triggerSync)
    }

    window.addEventListener('scroll', triggerSync, {
      once: true,
      passive: true,
    })
    window.addEventListener('touchstart', triggerSync, {
      once: true,
      passive: true,
    })
    window.addEventListener('pointerdown', triggerSync, {
      once: true,
      passive: true,
    })
    window.addEventListener('keydown', triggerSync, {
      once: true,
      passive: true,
    })

    const fallbackTimer = setTimeout(triggerSync, 6000)

    return () => {
      cleanup()
      clearTimeout(fallbackTimer)
    }
  }, [hasInitialData, fetchGadgets])

  const brands = ['ALL', 'Apple', 'Samsung', 'Xiaomi', 'ASUS', 'Vivo', 'Oppo']

  // Smart Search: Analisis Typo Tolerant & Fuzzy Matching (Fuse.js ML-grade)
  const { filtered, smartAnalysis } = useMemo(() => {
    // Fast path saat belum ada filter/pencarian (zero overhead di initial render)
    if (!search.trim() && brand === 'ALL') {
      return {
        filtered: gadgets,
        smartAnalysis: {
          originalQuery: '',
          effectiveQuery: '',
          hasCorrection: false,
          corrections: [],
        },
      }
    }

    if (ignoreCorrection) {
      const litFiltered = gadgets.filter((g) => {
        if (brand !== 'ALL' && g.brand?.toUpperCase() !== brand.toUpperCase()) {
          return false
        }
        if (!search) return true
        const s = search.toLowerCase()
        return (
          g.name?.toLowerCase().includes(s) ||
          g.brand?.toLowerCase().includes(s) ||
          g.store?.name?.toLowerCase().includes(s)
        )
      })
      return {
        filtered: litFiltered,
        smartAnalysis: {
          originalQuery: search,
          effectiveQuery: search,
          hasCorrection: false,
          corrections: [],
        },
      }
    }

    // Layer 1: Smart Search (dictionary + Levenshtein + Fuse vocab)
    const primaryResult = filterGadgetsWithSmartSearch(gadgets, search, brand)

    // Layer 2: Fuse.js direct product search sebagai ultimate fallback
    if (primaryResult.filtered.length === 0 && search.trim().length >= 2) {
      const brandFiltered =
        brand !== 'ALL'
          ? gadgets.filter(
              (g) => g.brand?.toUpperCase() === brand.toUpperCase()
            )
          : gadgets

      const fuseIndex = createProductFuseIndex(brandFiltered)
      const fuseResults = fuseIndex.search(search.trim())

      if (fuseResults.length > 0) {
        const fuseFiltered = fuseResults.map((r) => r.item)
        const analysis = analyzeSmartQuery(search)
        return {
          filtered: fuseFiltered,
          smartAnalysis: {
            ...analysis,
            hasCorrection:
              analysis.hasCorrection ||
              analysis.effectiveQuery !== search.toLowerCase(),
          },
        }
      }
    }

    return primaryResult
  }, [gadgets, search, brand, ignoreCorrection])

  // Apply sorting — Default "Paling Relevan" (Shopee-Style Multi-Factor Relevance)
  const sorted = useMemo(() => {
    if (sortBy === 'PRICE_LOW') {
      return [...filtered].sort(
        (a, b) => (Number(a.price) || 0) - (Number(b.price) || 0)
      )
    }
    if (sortBy === 'PRICE_HIGH') {
      return [...filtered].sort(
        (a, b) => (Number(b.price) || 0) - (Number(a.price) || 0)
      )
    }
    if (sortBy === 'RATING') {
      return [...filtered].sort(
        (a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0)
      )
    }
    if (sortBy === 'POPULAR' || sortBy === 'BEST_SELLER') {
      return [...filtered].sort(
        (a, b) => (Number(b.soldCount) || 0) - (Number(a.soldCount) || 0)
      )
    }
    if (sortBy === 'LATEST') {
      return [...filtered].sort((a, b) => {
        const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0
        const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0
        return dateB - dateA
      })
    }

    if (!search.trim() && brand === 'ALL' && filtered === gadgets) {
      return filtered
    }

    const effectiveSearch = ignoreCorrection
      ? search
      : smartAnalysis.effectiveQuery || search
    return sortProductsByRelevance(filtered, effectiveSearch)
  }, [
    filtered,
    sortBy,
    search,
    brand,
    gadgets,
    ignoreCorrection,
    smartAnalysis,
  ])

  // Desktop Pagination with exact 4-column balanced spans
  const [currentPage, setCurrentPage] = useState(1)

  useEffect(() => {
    setCurrentPage(1)
  }, [brand, search, sortBy])

  const { items: paginatedDesktopGridItems, totalPages } = useMemo(() => {
    return buildPaginatedCatalogGrid(sorted, promotedAds, currentPage, 12)
  }, [sorted, promotedAds, currentPage])

  const handlePageChange = (newPage: number) => {
    if (!fullCatalogLoadedRef.current) {
      fetchGadgets()
    }
    setCurrentPage(newPage)
    const el = document.getElementById('desktop-catalog-grid')
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } else {
      window.scrollTo({ top: 180, behavior: 'smooth' })
    }
  }

  const getPageNumbers = () => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1)
    }
    if (currentPage <= 4) {
      return [1, 2, 3, 4, 5, '...', totalPages]
    }
    if (currentPage >= totalPages - 3) {
      return [
        1,
        '...',
        totalPages - 4,
        totalPages - 3,
        totalPages - 2,
        totalPages - 1,
        totalPages,
      ]
    }
    return [
      1,
      '...',
      currentPage - 1,
      currentPage,
      currentPage + 1,
      '...',
      totalPages,
    ]
  }

  if (isMobile) {
    return (
      <div className="block md:hidden">
        <MobileCatalogView
          gadgets={sorted}
          loading={loading}
          brand={brand}
          setBrand={handleBrandChange}
          search={search}
          setSearch={setSearch}
          sortBy={sortBy}
          setSortBy={setSortBy}
          session={session}
          status={status}
          promotedAd={promotedAd}
          promotedAds={promotedAds}
          smartAnalysis={smartAnalysis}
          ignoreCorrection={ignoreCorrection}
          setIgnoreCorrection={setIgnoreCorrection}
          liveStreams={liveStreams}
          initialHeroSlides={initialHeroSlides}
          totalCatalogCount={totalCatalogCount}
        />
        <MobileBottomNav activeTab="beranda" />
      </div>
    )
  }

  return (
    <div className="hidden min-h-screen flex-col justify-between bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 md:flex">
      <Navbar variant="light" />

      <main id="main-content" className="pb-16 pt-20 sm:pb-20 sm:pt-28">
        <h1 className="sr-only">
          Katalog Smartphone & Gadget Original Garansi 30 Hari
        </h1>
        <div className="mx-auto max-w-7xl px-2.5 sm:px-6 lg:px-8">
          {/* Unified Filter, Search & Sort Control Panel */}
          <div className="shadow-2xs mb-3.5 flex flex-col items-stretch justify-between gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-2 dark:border-slate-800 dark:bg-slate-900 sm:mb-8 sm:rounded-3xl sm:p-3 lg:flex-row lg:items-center">
            {/* Left: Brand Pills Segment */}
            <div className="no-scrollbar flex items-center gap-1 overflow-x-auto py-0.5">
              {brands.map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => handleBrandChange(b)}
                  className={`whitespace-nowrap rounded-xl px-3 py-1.5 text-[11px] font-semibold transition-all duration-200 sm:rounded-2xl sm:px-4 sm:py-2 sm:text-xs ${
                    brand.toUpperCase() === b.toUpperCase() ||
                    (b === 'ALL' && (!brand || brand === 'ALL'))
                      ? 'shadow-xs border border-orange-500 bg-orange-50/80 font-bold text-orange-700 dark:border-orange-500 dark:bg-orange-950/30 dark:text-orange-400'
                      : 'border border-transparent text-slate-600 hover:bg-slate-100/80 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                  }`}
                >
                  {b === 'ALL' ? 'Semua Merek' : b}
                </button>
              ))}
            </div>

            {/* Right: Search Input & Sort Selector */}
            <div className="flex items-center gap-2 border-t border-slate-100 pt-2 dark:border-slate-800 lg:border-t-0 lg:pt-0">
              {/* Search Box */}
              <div className="relative flex-1 sm:w-64 lg:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  enterKeyHint="search"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur()
                    }
                  }}
                  placeholder="Cari iPhone, Samsung, Xiaomi..."
                  aria-label="Cari iPhone, Samsung, Xiaomi atau model smartphone"
                  className="w-full rounded-xl border border-slate-200/70 bg-slate-50/80 py-1.5 pl-8 pr-8 text-[11px] font-medium text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-400 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white sm:rounded-2xl sm:py-2 sm:pl-9 sm:text-xs [&::-webkit-search-cancel-button]:hidden"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Hapus kata kunci pencarian"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {/* Sort Dropdown */}
              <div className="shrink-0">
                <CustomSelect
                  value={sortBy}
                  onChange={(val) => setSortBy(val)}
                  ariaLabel="Urutkan katalog smartphone"
                  size="sm"
                  options={[
                    { value: 'RELEVANCE', label: 'Paling Relevan' },
                    { value: 'POPULAR', label: 'Terlaris' },
                    { value: 'LATEST', label: 'Urutan Terbaru' },
                    { value: 'PRICE_LOW', label: 'Harga Terendah' },
                    { value: 'PRICE_HIGH', label: 'Harga Tertinggi' },
                  ]}
                />
              </div>
            </div>
          </div>

          {/* Level 1 Hero Carousel Video Banner (Desktop & Tablet) */}
          <div className="mb-6 md:mb-8">
            <MobileTopHeroBanner initialSlides={initialHeroSlides} />
          </div>

          {/* Products Grid: 4 Columns on Desktop */}
          {loading ? (
            <div className="flex justify-center py-24">
              <BrandLottieLoader
                size={84}
                label="Memuat katalog smartphone..."
              />
            </div>
          ) : filtered.length === 0 ? (
            <div className="shadow-xs space-y-3 rounded-2xl border border-slate-200/80 bg-white p-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900 sm:rounded-3xl sm:p-10 sm:py-16">
              <img
                src="/brand/v4/illustrations/v4-empty-search.svg"
                alt="Tidak ada produk serupa"
                width={136}
                height={114}
                decoding="async"
                className="mx-auto h-auto w-32 object-contain"
              />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Tidak ada produk serupa
              </h3>
              <p className="text-xs text-slate-500">
                {search.trim()
                  ? `Tidak ada produk serupa untuk "${search.trim()}". Coba gunakan kata kunci lain atau pilih filter Semua Merek.`
                  : 'Tidak ada produk serupa yang tersedia untuk pilihan filter ini.'}
              </p>
              {search.trim() && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-orange-500 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-orange-600 active:scale-95"
                >
                  Lihat Semua Gadget
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Live Stream Banner — if any store is LIVE, show at top of grid */}
              {liveStreams.length > 0 && (
                <div className="mb-4 grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4">
                  {liveStreams.slice(0, 2).map((ls) => (
                    <LiveBannerCard key={ls.id} stream={ls} />
                  ))}
                </div>
              )}

              {/* Semantic H2 heading for proper WCAG heading order (H1 -> H2 -> H3) */}
              <h2 className="sr-only">
                Daftar Pilihan Produk Smartphone dan Gadget
              </h2>
              <div
                id="desktop-catalog-grid"
                className="grid scroll-mt-28 grid-cols-2 items-stretch gap-2 sm:gap-4 lg:grid-cols-4"
              >
                {paginatedDesktopGridItems.map((gridItem, idx) => {
                  if (gridItem.type === 'ad') {
                    return (
                      <InFeedStoreAdCard
                        key={`ad-${gridItem.data.id}-${idx}`}
                        ad={gridItem.data}
                      />
                    )
                  }

                  const item = gridItem.data
                  const totalStock = item.isEtalase
                    ? Number(item.stock) || 0
                    : item.variants && item.variants.length > 0
                      ? item.variants.reduce(
                          (sum: number, v: any) => sum + (Number(v.stock) || 0),
                          0
                        )
                      : Number(item.stock) || 0

                  return (
                    <div
                      key={item.id}
                      className="shadow-2xs sm:shadow-xs group relative flex flex-col justify-between rounded-2xl border-2 border-slate-200 bg-white p-2 transition-all duration-300 hover:-translate-y-1 hover:border-slate-300 hover:shadow-xl dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700 sm:rounded-3xl sm:p-4"
                    >
                      {/* Top-Right: Wishlist Love Button */}
                      <button
                        type="button"
                        onClick={(e) => toggleWishlist(item, e)}
                        className="group/wish absolute right-3.5 top-3.5 z-20 flex h-7 w-7 items-center justify-center rounded-full border border-slate-200/90 bg-white/95 text-slate-400 shadow-sm backdrop-blur-md transition-all duration-200 hover:scale-110 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 active:scale-90 dark:border-slate-700/80 dark:bg-slate-900/95 dark:hover:border-rose-900/60 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 sm:right-5 sm:top-5 sm:h-8 sm:w-8"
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
                              : 'text-slate-400 group-hover/wish:text-rose-500'
                          }`}
                        />
                      </button>

                      <Link
                        href={`/gadget/${item.slug || item.id}`}
                        prefetch={false}
                        className="block cursor-pointer focus:outline-none"
                      >
                        {/* 1. Media Header (Square Cropped Hero Photo) */}
                        <div className="relative mb-2 aspect-square w-full overflow-hidden rounded-xl border border-slate-100 bg-slate-100 dark:border-slate-800/80 dark:bg-slate-950/60 sm:mb-3.5 sm:rounded-2xl">
                          <Image
                            src={
                              (item.images && item.images[0]) ||
                              'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=600&q=80'
                            }
                            alt={item.name}
                            fill
                            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 50vw, 25vw"
                            className="object-cover transition-transform duration-500 group-hover:scale-105"
                            priority={idx < 4}
                          />

                          {/* Top-Left: Solid Clean Rating Capsule */}
                          <div className="absolute left-1.5 top-1.5 z-10 flex select-none items-center gap-1 rounded-full border border-slate-200/90 bg-white/95 px-1.5 py-0.5 text-[9px] font-bold text-slate-900 shadow-sm backdrop-blur-md transition-transform duration-300 group-hover:scale-105 dark:border-slate-700/80 dark:bg-slate-900 dark:text-white sm:left-2.5 sm:top-2.5 sm:gap-1.5 sm:px-2.5 sm:py-1 sm:text-[11px]">
                            <Star className="h-2.5 w-2.5 shrink-0 fill-amber-400 text-amber-400 sm:h-3 sm:w-3" />
                            <span className="font-extrabold tabular-nums tracking-tight text-slate-900 dark:text-white">
                              {(Number(item.totalReview) > 0
                                ? Number(item.rating ?? 0)
                                : 0
                              ).toFixed(1)}
                            </span>
                            <span className="hidden text-[10px] font-normal tabular-nums text-slate-600 dark:text-slate-400 sm:inline">
                              ({item.totalReview || 0})
                            </span>
                          </div>
                        </div>

                        {/* 2. Product Identity & Details */}
                        <div className="space-y-1.5 px-0.5 sm:space-y-2">
                          {/* Store & Semantic Stock Row */}
                          <div className="flex items-center justify-between gap-1 text-[10px] sm:text-xs">
                            <div className="flex min-w-0 items-center gap-1 truncate font-medium text-slate-600 dark:text-slate-400">
                              <Store className="h-2.5 w-2.5 shrink-0 text-slate-500 sm:h-3 sm:w-3" />
                              <span className="truncate text-[10px] sm:text-[11px]">
                                {item.store
                                  ? item.store.name
                                  : 'Affiliate Gadget Official'}
                              </span>
                            </div>

                            {/* Semantic Stock Pill */}
                            <div className="shrink-0">
                              {totalStock > 5 ? (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-100/90 px-1.5 py-0.5 text-[9px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300 sm:gap-1 sm:text-[10px]">
                                  <Package className="hidden h-2.5 w-2.5 text-slate-500 sm:inline" />
                                  <span>{totalStock} Unit</span>
                                </span>
                              ) : totalStock > 0 ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200/60 bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 sm:text-[10px]">
                                  <span>Sisa {totalStock}!</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-rose-200/60 bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-700 dark:bg-rose-950/40 dark:text-rose-400 sm:text-[10px]">
                                  <span>Habis</span>
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Title */}
                          <h3 className="line-clamp-2 min-h-[2rem] text-xs font-bold leading-tight text-slate-900 transition-colors group-hover:text-orange-600 dark:text-white sm:min-h-[2.5rem] sm:text-sm sm:leading-snug">
                            {item.name}
                          </h3>

                          {/* Price Row (Solid & Clear Formatting) */}
                          <div className="flex items-baseline justify-between gap-1 pt-0.5">
                            <span className="whitespace-nowrap text-xs font-black tabular-nums tracking-tight text-slate-950 dark:text-white sm:text-base sm:text-lg">
                              Rp {item.price.toLocaleString('id-ID')}
                            </span>

                            {item.isEtalase && item.productCount > 1 ? (
                              <span className="shrink-0 rounded-md bg-orange-50 px-1.5 py-0.5 text-[9px] font-bold text-orange-700 dark:bg-orange-950/40 dark:text-orange-400 sm:text-[10px]">
                                {item.productCount} Tipe
                              </span>
                            ) : item.variants && item.variants.length > 1 ? (
                              <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[9px] font-medium text-slate-700 dark:bg-slate-800 sm:text-[10px]">
                                {item.variants.length} Varian
                              </span>
                            ) : null}
                          </div>

                          {/* Bottom Row: Strikethrough Price (Left) & Terjual (Right) */}
                          <div className="flex items-center justify-between gap-1 pt-0.5 text-[10px] sm:text-[11px]">
                            {item.originalPrice &&
                            item.originalPrice > item.price ? (
                              <span className="whitespace-nowrap font-normal tabular-nums text-slate-500 line-through">
                                Rp {item.originalPrice.toLocaleString('id-ID')}
                              </span>
                            ) : (
                              <span />
                            )}
                            <span className="whitespace-nowrap font-medium text-slate-500 dark:text-slate-400">
                              Terjual {item.soldCount ?? 0}
                            </span>
                          </div>
                        </div>
                      </Link>
                    </div>
                  )
                })}
              </div>

              {/* Desktop Pagination Bar */}
              {totalPages > 1 && (
                <div className="shadow-2xs mt-10 flex flex-col items-center justify-between gap-4 rounded-3xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:px-6">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Halaman{' '}
                    <span className="font-bold text-slate-900 dark:text-white">
                      {currentPage}
                    </span>{' '}
                    dari{' '}
                    <span className="font-bold text-slate-900 dark:text-white">
                      {totalPages}
                    </span>{' '}
                    (
                    {totalCatalogCount && !search.trim() && brand === 'ALL'
                      ? Math.max(sorted.length, totalCatalogCount)
                      : sorted.length}{' '}
                    total gadget)
                  </p>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handlePageChange(currentPage - 1)}
                      disabled={currentPage === 1}
                      aria-label="Halaman sebelumnya"
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      <span className="hidden sm:inline">Sebelumnya</span>
                    </button>

                    {getPageNumbers().map((p, idx) =>
                      p === '...' ? (
                        <span
                          key={`ellipsis-${idx}`}
                          className="px-2 text-xs font-bold text-slate-400"
                        >
                          ...
                        </span>
                      ) : (
                        <button
                          key={`page-${p}`}
                          type="button"
                          onClick={() => handlePageChange(Number(p))}
                          aria-label={`Ke Halaman ${p}`}
                          aria-current={currentPage === p ? 'page' : undefined}
                          className={`min-w-[36px] cursor-pointer rounded-xl px-3 py-2 text-xs font-bold transition active:scale-95 ${
                            currentPage === p
                              ? 'bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-900'
                              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                          }`}
                        >
                          {p}
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      onClick={() => handlePageChange(currentPage + 1)}
                      disabled={currentPage === totalPages}
                      aria-label="Halaman selanjutnya"
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                    >
                      <span className="hidden sm:inline">Selanjutnya</span>
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </main>

      <Footer variant="light" />
    </div>
  )
}

export default function GadgetCatalogClient(props: GadgetCatalogClientProps) {
  return (
    <Suspense
      fallback={
        props.initialIsMobile ? (
          <div className="block md:hidden">
            <MobileCatalogView
              gadgets={props.initialGadgets || []}
              loading={
                !(props.initialGadgets && props.initialGadgets.length > 0)
              }
              brand="ALL"
              setBrand={() => {}}
              search=""
              setSearch={() => {}}
              sortBy="RELEVANCE"
              setSortBy={() => {}}
              session={null}
              status="unauthenticated"
              promotedAd={props.initialPromotedAds?.[0] || null}
              promotedAds={props.initialPromotedAds || []}
              liveStreams={props.initialLiveStreams || []}
              initialHeroSlides={props.initialHeroSlides}
              totalCatalogCount={props.totalCatalogCount}
            />
            <MobileBottomNav activeTab="beranda" />
          </div>
        ) : (
          <div className="hidden min-h-screen flex-col justify-between bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 md:flex">
            <Navbar variant="light" />
            <div className="mx-auto w-full max-w-7xl px-2.5 pb-16 pt-20 sm:px-6 sm:pb-20 sm:pt-28 lg:px-8">
              <div className="h-10 w-full animate-pulse rounded-2xl bg-slate-200/60 dark:bg-slate-800/60" />
            </div>
            <Footer variant="light" />
          </div>
        )
      }
    >
      <GadgetKatalogContent {...props} />
    </Suspense>
  )
}
