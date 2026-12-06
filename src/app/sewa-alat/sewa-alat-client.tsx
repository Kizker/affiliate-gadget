'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { Navbar } from '@/components/layouts/navbar'
import { Footer } from '@/components/layouts/footer'
import { SearchBar } from '@/components/catalog/search-bar'
import { FilterSidebar } from '@/components/catalog/filter-sidebar'
import { ProductCard } from '@/components/catalog/product-card'
import { SlidersHorizontal, X } from 'lucide-react'
import Image from 'next/image'
import Masonry from 'react-masonry-css'

interface RentalItem {
  id: string
  name: string
  description: string | null
  pricePerDay: number
  stock: number
  images: string[]
  isActive: boolean
  totalRented?: number
  rating?: number
  reviewCount?: number
}

interface SewaAlatClientPageProps {
  initialData: {
    rentalItems: RentalItem[]
    pagination: {
      page: number
      limit: number
      total: number
      totalPages: number
    }
    stats: {
      total: number
      available: number
      unavailable: number
    }
  }
}

// Skeleton Loading Component
function ProductSkeleton({
  imageAspect = 'aspect-[3/4]',
}: {
  imageAspect?: string
}) {
  return (
    <div className="mb-4 break-inside-avoid">
      <div className="relative animate-pulse overflow-hidden rounded-xl bg-gray-200">
        <div className={`${imageAspect} w-full`} />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-gray-300 to-transparent p-4">
          <div className="mb-2 h-4 w-3/4 rounded bg-gray-400/50" />
          <div className="mb-2 h-3 w-1/2 rounded bg-gray-400/40" />
          <div className="h-5 w-2/3 rounded bg-gray-400/50" />
        </div>
      </div>
    </div>
  )
}

export default function SewaAlatClientPage({
  initialData,
}: SewaAlatClientPageProps) {
  const [isFilterOpen, setIsFilterOpen] = useState(false)
  const [rentalItems, setRentalItems] = useState<RentalItem[]>(
    initialData.rentalItems
  )
  const [loading, setLoading] = useState(false) // Start false - we have initial data
  const [loadingMore, setLoadingMore] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [availability, setAvailability] = useState('all')
  const [priceRange, setPriceRange] = useState('')
  const [sortBy, setSortBy] = useState('popular')
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(
    initialData.pagination.page < initialData.pagination.totalPages
  )
  const [total, setTotal] = useState(initialData.pagination.total)
  const [stats, setStats] = useState(initialData.stats)
  const [isInitialLoad, setIsInitialLoad] = useState(true)

  const loaderRef = useRef<HTMLDivElement>(null)

  // Fetch rental items from API
  const fetchRentalItems = useCallback(
    async (pageNum: number, append: boolean = false) => {
      if (append) {
        setLoadingMore(true)
      } else {
        setLoading(true)
      }

      try {
        const params = new URLSearchParams({
          page: pageNum.toString(),
          limit: '12',
        })

        if (searchQuery) params.set('search', searchQuery)
        if (availability !== 'all') params.set('availability', availability)

        // Add sorting - always send sortBy param
        switch (sortBy) {
          case 'price-low':
            params.set('sortBy', 'pricePerDay')
            params.set('sortOrder', 'asc')
            break
          case 'price-high':
            params.set('sortBy', 'pricePerDay')
            params.set('sortOrder', 'desc')
            break
          case 'rating':
            params.set('sortBy', 'rating')
            params.set('sortOrder', 'desc')
            break
          case 'popular':
          default:
            params.set('sortBy', 'popular')
            params.set('sortOrder', 'desc')
            break
        }

        // Add price range filter
        if (priceRange) {
          switch (priceRange) {
            case 'under-50k':
              params.set('maxPrice', '50000')
              break
            case '50k-100k':
              params.set('minPrice', '50000')
              params.set('maxPrice', '100000')
              break
            case '100k-200k':
              params.set('minPrice', '100000')
              params.set('maxPrice', '200000')
              break
            case 'above-200k':
              params.set('minPrice', '200000')
              break
          }
        }

        const res = await fetch(`/api/rental-items?${params}`)
        if (!res.ok) throw new Error('Failed to fetch rental items')

        const data = await res.json()
        const newItems = data.rentalItems || []
        const totalPages = data.pagination?.totalPages || 1

        if (append) {
          setRentalItems((prev) => {
            const existingIds = new Set(prev.map((r) => r.id))
            const uniqueNew = newItems.filter(
              (r: RentalItem) => !existingIds.has(r.id)
            )
            return [...prev, ...uniqueNew]
          })
        } else {
          setRentalItems(newItems)
        }

        setTotal(data.pagination?.total || 0)
        setHasMore(pageNum < totalPages)
        setStats(data.stats || { total: 0, available: 0, unavailable: 0 })
      } catch (error) {
        console.error('Error fetching rental items:', error)
      } finally {
        setLoading(false)
        setLoadingMore(false)
      }
    },
    [searchQuery, availability, priceRange, sortBy]
  )

  // Only fetch on filter changes, not on initial load
  useEffect(() => {
    if (isInitialLoad) {
      setIsInitialLoad(false)
      return
    }
    setPage(1)
    setRentalItems([])
    fetchRentalItems(1, false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, availability, priceRange, sortBy])

  // Infinite scroll with IntersectionObserver
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !loading && !loadingMore) {
          setPage((prev) => prev + 1)
        }
      },
      { threshold: 0.01, rootMargin: '1200px 0px' }
    )

    if (loaderRef.current) {
      observer.observe(loaderRef.current)
    }

    return () => observer.disconnect()
  }, [hasMore, loading, loadingMore])

  // Load more when page changes
  useEffect(() => {
    if (page > 1) {
      fetchRentalItems(page, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page])

  const handleSearch = (query: string) => {
    setSearchQuery(query)
  }

  const handleSort = (value: string) => {
    setSortBy(value)
  }

  const handleFilterChange = (filters: Record<string, string[]>) => {
    const ketersediaan = filters['Ketersediaan']?.[0] || 'all'
    const harga = filters['Harga']?.[0] || ''

    setAvailability(ketersediaan)
    setPriceRange(harga)
  }

  const handleClearFilters = () => {
    setAvailability('all')
    setPriceRange('')
  }

  const filterGroups = [
    {
      title: 'Ketersediaan',
      type: 'radio' as const,
      options: [
        { value: 'all', label: 'Semua', count: stats.total },
        {
          value: 'available',
          label: 'Tersedia Sekarang',
          count: stats.available,
        },
      ],
    },
    {
      title: 'Harga',
      type: 'radio' as const,
      options: [
        { value: 'under-50k', label: 'Di bawah 50rb/hari' },
        { value: '50k-100k', label: '50rb - 100rb/hari' },
        { value: '100k-200k', label: '100rb - 200rb/hari' },
        { value: 'above-200k', label: 'Di atas 200rb/hari' },
      ],
    },
  ]

  return (
    <div className="relative min-h-screen overflow-hidden">
      {/* Background Image with Gradient Overlay */}
      <div className="fixed inset-0 -z-10">
        <Image
          src="https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=1920&q=80"
          alt=""
          fill
          priority
          className="object-cover"
          sizes="100vw"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-white/95 via-blue-50/90 to-white/95"></div>
      </div>

      <Navbar variant="light" />

      <main className="mx-auto max-w-7xl px-4 pb-8 pt-24 sm:px-6 lg:px-8">
        {/* Hero Section */}
        <div className="mb-8">
          <h1 className="mb-3 text-4xl font-bold text-gray-900">
            Sewa Alat &amp; Gadget
          </h1>
          <p className="text-lg text-gray-600">
            Sewa perangkat berkualitas untuk kebutuhan Anda
          </p>
        </div>

        {/* Stats Cards - Hidden on mobile */}
        <div className="mb-8 hidden grid-cols-1 gap-4 sm:grid sm:grid-cols-3">
          <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
            <p className="text-sm text-gray-500">Total Alat</p>
            <p className="mt-1 text-3xl font-bold text-gray-900">
              {stats.total}
            </p>
          </div>
          <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
            <p className="text-sm text-gray-500">Tersedia</p>
            <p className="mt-1 text-3xl font-bold text-green-600">
              {stats.available}
            </p>
          </div>
          <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
            <p className="text-sm text-gray-500">Tidak Tersedia</p>
            <p className="mt-1 text-3xl font-bold text-red-600">
              {stats.unavailable}
            </p>
          </div>
        </div>

        {/* Search Bar */}
        <SearchBar
          placeholder="Cari alat sewa..."
          onSearch={handleSearch}
          onSortChange={handleSort}
          sortOptions={[
            { value: 'popular', label: 'Paling Populer' },
            { value: 'price-low', label: 'Harga Terendah' },
            { value: 'price-high', label: 'Harga Tertinggi' },
            { value: 'rating', label: 'Rating Tertinggi' },
          ]}
        />

        {/* Mobile Filter Button */}
        <div className="mb-4 lg:hidden">
          <button
            onClick={() => setIsFilterOpen(true)}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-3 transition-colors hover:bg-gray-50"
          >
            <SlidersHorizontal className="h-5 w-5" />
            <span className="font-medium">Filter</span>
          </button>
        </div>

        {/* Main Content */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
          {/* Desktop Filter Sidebar */}
          <aside className="hidden lg:col-span-1 lg:block">
            <FilterSidebar
              filters={filterGroups}
              onFilterChange={handleFilterChange}
              onClearFilters={handleClearFilters}
            />
          </aside>

          {/* Mobile Filter Drawer */}
          {isFilterOpen && (
            <div className="fixed inset-0 z-50 lg:hidden">
              {/* Backdrop */}
              <div
                className="absolute inset-0 bg-black/50"
                onClick={() => setIsFilterOpen(false)}
              ></div>

              {/* Drawer */}
              <div className="absolute inset-y-0 left-0 w-80 max-w-[85vw] overflow-y-auto bg-white shadow-xl">
                <div className="sticky top-0 flex items-center justify-between border-b border-gray-200 bg-white px-6 py-4">
                  <h3 className="text-lg font-bold text-gray-900">Filter</h3>
                  <button
                    onClick={() => setIsFilterOpen(false)}
                    className="rounded-lg p-2 transition-colors hover:bg-gray-100"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <div className="p-6">
                  <FilterSidebar
                    filters={filterGroups}
                    onFilterChange={handleFilterChange}
                    onClearFilters={handleClearFilters}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Rental Items Grid */}
          <div className="lg:col-span-3">
            <div className="mb-4 flex items-center justify-between">
              <p className="text-sm text-gray-600">
                Menampilkan{' '}
                <span className="font-semibold">{rentalItems.length}</span> dari{' '}
                <span className="font-semibold">{total}</span> alat
              </p>
            </div>

            {/* Initial Loading State with Skeletons */}
            {loading ? (
              <Masonry
                breakpointCols={{ default: 4, 1280: 4, 1024: 3, 640: 2, 0: 2 }}
                className="-ml-4 flex w-auto"
                columnClassName="pl-4 bg-clip-padding"
              >
                {Array.from({ length: 12 }).map((_, i) => {
                  const aspects = [
                    'aspect-[3/4]',
                    'aspect-[4/5]',
                    'aspect-[3/5]',
                  ]
                  const aspectClass = aspects[i % aspects.length]
                  return <ProductSkeleton key={i} imageAspect={aspectClass} />
                })}
              </Masonry>
            ) : rentalItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12">
                <p className="text-gray-500">Tidak ada alat sewa ditemukan</p>
              </div>
            ) : (
              <>
                {/* Masonry Layout - All Screen Sizes */}
                <Masonry
                  breakpointCols={{
                    default: 4,
                    1280: 4,
                    1024: 3,
                    640: 2,
                    0: 2,
                  }}
                  className="-ml-4 flex w-auto"
                  columnClassName="pl-4 bg-clip-padding"
                >
                  {rentalItems.map((item, index) => {
                    // Create masonry effect with deterministic varied aspect ratios
                    const aspects = [
                      'aspect-[3/4]',
                      'aspect-[4/5]',
                      'aspect-[3/5]',
                    ]
                    const aspectClass = aspects[index % aspects.length]

                    return (
                      <div key={item.id} className="mb-4">
                        <ProductCard
                          id={item.id}
                          title={item.name}
                          image={item.images[0] || '/placeholder.png'}
                          description={
                            item.description?.slice(0, 50) ||
                            'Alat sewa berkualitas'
                          }
                          price={item.pricePerDay}
                          rating={item.rating}
                          reviewCount={item.reviewCount}
                          badge={
                            item.stock > 0
                              ? `Tersedia${item.totalRented ? ` | ${item.totalRented} disewa` : ''}`
                              : 'Tidak Tersedia'
                          }
                          badgeColor={item.stock > 0 ? 'green' : 'red'}
                          href={`/sewa-alat/${item.id}`}
                          actionLabel="Sewa Sekarang"
                          imageAspect={aspectClass}
                          priority={index < 4}
                        />
                      </div>
                    )
                  })}

                  {/* Loading More Skeletons */}
                  {loadingMore &&
                    Array.from({ length: 4 }).map((_, i) => (
                      <ProductSkeleton key={`loading-${i}`} />
                    ))}
                </Masonry>

                {/* Infinite Scroll Trigger */}
                <div
                  ref={loaderRef}
                  className="mt-8 flex h-10 items-center justify-center"
                >
                  {loadingMore && (
                    <div className="flex items-center gap-2 text-gray-500">
                      <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                      <span>Memuat lebih banyak...</span>
                    </div>
                  )}
                  {!hasMore && rentalItems.length > 0 && (
                    <p className="text-sm text-gray-500">
                      Semua alat sudah ditampilkan
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </main>

      <Footer variant="light" />
    </div>
  )
}
