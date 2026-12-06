'use client'

import { useEffect, useMemo } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { Navbar, Footer, MobileTopNav } from '@/components/layouts'
import { BrandLottieLoader } from '@/components/ui/brand-lottie-loader'
import CartItem from '@/components/cart/cart-item'
import CartSummary from '@/components/cart/cart-summary'
import { useCartStore } from '@/lib/store/cart-store'
import type { CartItem as CartItemType } from '@/types/cart'
import Link from 'next/link'
import {
  ShoppingBag,
  Loader2,
  ArrowRight,
  ShieldCheck,
  Trash2,
  Check,
  ArrowLeft,
  Store,
  MapPin,
} from 'lucide-react'

export default function CartPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const items = useCartStore((state) => state.items)
  const selectedItems = useCartStore((state) => state.selectedItems)
  const selectAllItems = useCartStore((state) => state.selectAllItems)
  const deselectAllItems = useCartStore((state) => state.deselectAllItems)
  const toggleStoreSelection = useCartStore(
    (state) => state.toggleStoreSelection
  )
  const removeSelectedItems = useCartStore((state) => state.removeSelectedItems)
  const setUserId = useCartStore((state) => state.setUserId)
  const syncFromServer = useCartStore((state) => state.syncFromServer)
  const userId = useCartStore((state) => state.userId)
  const getSelectedSummary = useCartStore((state) => state.getSelectedSummary)

  const { total: selectedTotal, itemCount: selectedCount } =
    getSelectedSummary()
  const hasSelected = selectedItems.length > 0

  const allSelected = items.length > 0 && selectedItems.length === items.length
  const someSelected =
    selectedItems.length > 0 && selectedItems.length < items.length

  const handleSelectAll = () => {
    if (allSelected) {
      deselectAllItems()
    } else {
      selectAllItems()
    }
  }

  // Pengelompokan barang berdasarkan toko fisik cabang
  const storeGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        storeId: string
        storeName: string
        storeCity?: string | null
        items: CartItemType[]
      }
    >()

    for (const item of items) {
      const storeId = item.storeId || item.store?.id || 'official-store'
      const rawStoreName = item.store?.name || 'Cabang Resmi Platform'
      const storeName = rawStoreName
        .replace(/^Affiliate Gadget\s*-\s*/i, '')
        .replace(/^AffiliateGadget Store\s*-\s*/i, '')
      const storeCity = item.store?.city || null

      if (!map.has(storeId)) {
        map.set(storeId, {
          storeId,
          storeName,
          storeCity,
          items: [],
        })
      }
      map.get(storeId)!.items.push(item)
    }

    return Array.from(map.values())
  }, [items])

  useEffect(() => {
    if (status === 'authenticated' && session?.user?.id) {
      if (userId !== session.user.id) {
        setUserId(session.user.id)
      } else {
        syncFromServer()
      }
    } else if (status === 'unauthenticated') {
      setUserId(null)
    }
  }, [session, status, userId, setUserId, syncFromServer])

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950">
        <div className="block md:hidden">
          <MobileTopNav showBack backHref="/gadget" title="Keranjang Belanja" />
        </div>
        <div className="hidden md:block">
          <Navbar variant="light" />
        </div>
        <div className="flex flex-1 items-center justify-center">
          <BrandLottieLoader size={80} label="Memuat keranjang..." />
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* 1. Top Navigation: Mobile Top Nav & Desktop Navbar */}
      <div className="block md:hidden">
        <MobileTopNav showBack backHref="/gadget" title="Keranjang Belanja" />
      </div>
      <div className="hidden md:block">
        <Navbar variant="light" />
      </div>

      <main className="flex flex-1 flex-col pb-24 pt-2 sm:pb-28 sm:pt-4 md:pb-24 md:pt-28 lg:pt-32">
        <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
          {/* Page Header (Desktop Only - Disembunyikan di Mobile karena sudah ada di MobileTopNav) */}
          <div className="mb-6 hidden flex-col gap-3 sm:flex-row sm:items-center sm:justify-between md:flex">
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-2xl">
                Keranjang Belanja
              </h1>
              {status === 'authenticated' && items.length > 0 && (
                <span className="rounded-full bg-slate-200/70 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {items.length} barang
                </span>
              )}
            </div>

            <Link
              href="/gadget"
              className="shadow-2xs inline-flex w-fit items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-600 transition-all hover:border-slate-300 hover:text-slate-950 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Lanjut Belanja</span>
            </Link>
          </div>

          {status === 'unauthenticated' ? (
            /* Unauthenticated State */
            <div className="shadow-xs mx-auto my-8 max-w-md space-y-4 rounded-3xl border border-slate-200/80 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900 sm:p-16">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-50 text-orange-600 dark:bg-orange-950/40">
                <ShoppingBag className="h-8 w-8" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-950 dark:text-white">
                  Silakan Masuk Terlebih Dahulu
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Untuk melihat dan melanjutkan pesanan di keranjang belanja,
                  Anda harus masuk ke akun pembeli terlebih dahulu.
                </p>
              </div>
              <div className="flex flex-col justify-center gap-2.5 pt-2 sm:flex-row">
                <Link
                  href="/login?redirect=/cart"
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-orange-500 px-6 py-3 text-xs font-bold text-white shadow-sm shadow-orange-500/25 transition hover:bg-orange-600"
                >
                  Masuk Sekarang <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href="/gadget"
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-slate-200/80 bg-white px-6 py-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                >
                  Katalog Produk
                </Link>
              </div>
            </div>
          ) : items.length === 0 ? (
            /* Empty State */
            <div className="shadow-xs mx-auto my-8 max-w-md space-y-4 rounded-3xl border border-slate-200/80 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900 sm:p-14">
              <img
                src="/brand/v4/illustrations/v4-empty-cart.svg"
                alt="Keranjang Belanja Kosong"
                width={156}
                height={130}
                decoding="async"
                className="mx-auto h-auto w-40 object-contain"
              />
              <div>
                <h2 className="text-lg font-bold text-slate-950 dark:text-white">
                  Keranjang Anda Masih Kosong
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Jelajahi smartphone second berkualitas bergaransi 30 hari
                  tukar unit dengan bonus aksesoris 3-in-1 lengkap.
                </p>
              </div>
              <div className="pt-2">
                <Link
                  href="/gadget"
                  className="inline-flex items-center gap-2 rounded-full bg-orange-500 px-6 py-3 text-xs font-bold text-white shadow-sm shadow-orange-500/25 transition hover:bg-orange-600"
                >
                  Mulai Belanja Sekarang <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              {/* Left Column: Selection Bar & Items List (8 cols) */}
              <div className="space-y-4 lg:col-span-8">
                {/* Select All & Multi-action Bar */}
                <div className="shadow-xs flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={allSelected}
                      onClick={handleSelectAll}
                      className={`flex h-5 w-5 items-center justify-center rounded-lg border transition-all duration-150 ${
                        allSelected
                          ? 'shadow-xs border-orange-500 bg-orange-500 text-white'
                          : someSelected
                            ? 'border-orange-400 bg-orange-100 text-orange-900 dark:border-orange-600 dark:bg-orange-950/50'
                            : 'border-slate-300 bg-slate-50 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800'
                      }`}
                      aria-label="Pilih semua item"
                    >
                      {allSelected && (
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                      )}
                      {someSelected && !allSelected && (
                        <div className="rounded-xs h-2 w-2 bg-slate-700 dark:bg-white" />
                      )}
                    </button>

                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Pilih Semua ({items.length})
                    </span>

                    {selectedItems.length > 0 && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {selectedItems.length} terpilih
                      </span>
                    )}
                  </div>

                  {selectedItems.length > 0 && (
                    <button
                      type="button"
                      onClick={removeSelectedItems}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 transition-colors hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Hapus ({selectedItems.length})</span>
                    </button>
                  )}
                </div>

                {/* Grouped Items by Store */}
                <div className="space-y-4 sm:space-y-5">
                  {storeGroups.map((group) => {
                    const groupItemIds = group.items.map((i) => i.id)
                    const selectedStoreItemIds = groupItemIds.filter((id) =>
                      selectedItems.includes(id)
                    )
                    const isStoreAllSelected =
                      groupItemIds.length > 0 &&
                      selectedStoreItemIds.length === groupItemIds.length
                    const isStoreSomeSelected =
                      selectedStoreItemIds.length > 0 && !isStoreAllSelected

                    return (
                      <section
                        key={group.storeId}
                        aria-label={`Kelompok Toko ${group.storeName}`}
                        className="shadow-xs overflow-hidden rounded-3xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900"
                      >
                        {/* Store Header Bar: Checkbox Toko, Icon Toko, Nama Toko, Kota Toko */}
                        <div className="flex items-center gap-2.5 border-b border-slate-100 bg-slate-50/75 px-4 py-3 dark:border-slate-800/80 dark:bg-slate-800/40 sm:px-5">
                          {/* Checkbox Toko */}
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={isStoreAllSelected}
                            onClick={() => toggleStoreSelection(group.storeId)}
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-lg border transition-all duration-150 ${
                              isStoreAllSelected
                                ? 'shadow-xs border-orange-500 bg-orange-500 text-white'
                                : isStoreSomeSelected
                                  ? 'border-orange-400 bg-orange-100 text-orange-900 dark:border-orange-600 dark:bg-orange-950/50'
                                  : 'border-slate-300 bg-slate-50 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800'
                            }`}
                            aria-label={`Pilih semua produk dari ${group.storeName}`}
                          >
                            {isStoreAllSelected && (
                              <Check className="h-3.5 w-3.5 stroke-[3]" />
                            )}
                            {isStoreSomeSelected && (
                              <div className="rounded-xs h-2 w-2 bg-slate-700 dark:bg-white" />
                            )}
                          </button>

                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <Store className="h-4 w-4 shrink-0 text-orange-500" />
                            <span className="truncate text-xs font-bold text-slate-950 dark:text-white sm:text-sm">
                              {group.storeName}
                            </span>

                            {group.storeCity && (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-200/60 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                <MapPin className="h-2.5 w-2.5 text-slate-400" />
                                <span>{group.storeCity}</span>
                              </span>
                            )}
                          </div>
                        </div>

                        {/* List Produk Milik Toko Ini */}
                        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {group.items.map((item) => (
                            <CartItem key={item.id} item={item} embedded />
                          ))}
                        </div>
                      </section>
                    )
                  })}
                </div>
              </div>

              {/* Right Column: Order Summary Sidebar (Desktop Only - Disembunyikan di Mobile) */}
              <div className="sticky top-28 hidden lg:col-span-4 lg:block">
                <CartSummary />
              </div>
            </div>
          )}
        </div>
      </main>

      {/* 2. Floating Glass Mobile Checkout Bar */}
      {status === 'authenticated' && hasSelected && (
        <aside
          aria-label="Bar Ringkasan Checkout Mobile"
          className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pt-1 md:hidden"
        >
          <div className="pointer-events-auto mx-auto flex max-w-md items-center justify-between gap-3 rounded-full border border-white/75 bg-white/75 py-2 pl-4 pr-2 shadow-[0_10px_28px_-6px_rgba(15,23,42,0.18),0_2px_8px_rgba(15,23,42,0.06)] ring-1 ring-slate-900/[0.07] backdrop-blur-xl backdrop-saturate-150 dark:border-white/10 dark:bg-slate-900/75 dark:ring-white/10">
            {/* Kiri: Total Harga Barang Diceklist */}
            <div className="flex min-w-0 flex-col">
              <span className="text-[10.5px] font-medium leading-tight text-slate-500 dark:text-slate-400">
                Total ({selectedCount} barang)
              </span>
              <span className="mt-0.5 truncate text-sm font-extrabold tabular-nums leading-tight tracking-tight text-orange-600 dark:text-orange-400">
                Rp {selectedTotal.toLocaleString('id-ID')}
              </span>
            </div>

            {/* Kanan: Button Lanjut ke Checkout */}
            <Link
              href="/checkout"
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-orange-500 px-5 py-2.5 text-xs font-bold text-white shadow-sm shadow-orange-500/25 transition-all hover:bg-orange-600 active:scale-95"
            >
              <span>Checkout</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </aside>
      )}

      {/* 3. Desktop Footer Only (Mobile tidak memakai navbar di keranjang) */}
      <div className="hidden md:block">
        <Footer variant="light" />
      </div>
    </div>
  )
}
