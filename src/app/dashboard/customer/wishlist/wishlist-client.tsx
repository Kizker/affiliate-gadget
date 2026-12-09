'use client'

import React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Heart, ShoppingBag, Trash2 } from 'lucide-react'
import { Navbar } from '@/components/layouts/navbar'
import { MobileTopNav } from '@/components/layouts/mobile-top-nav'
import { MobileBottomNav } from '@/components/layouts/mobile-bottom-nav'
import { CustomerWishlistView } from '@/components/customer/customer-wishlist-view'
import { MobileToastIslandCapsule } from '@/components/ui/mobile-toast-island-capsule'
import { useWishlistSafe } from '@/lib/store/wishlist-store'
import { confirmDialog } from '@/components/ui/brand-confirm-dialog'
import { toast } from 'sonner'

export default function WishlistClient() {
  const router = useRouter()
  const { totalCount, clearWishlist } = useWishlistSafe()

  const handleClearAll = async () => {
    const confirmed = await confirmDialog({
      title: 'Kosongkan Wishlist?',
      description: 'Semua gadget yang tersimpan di wishlist akan dihapus.',
      confirmText: 'Kosongkan',
      cancelText: 'Batal',
      variant: 'danger',
    })
    if (confirmed) {
      clearWishlist()
      toast.success('Semua item Wishlist berhasil dikosongkan')
    }
  }

  const handleBackToProfile = () => {
    router.push('/dashboard/customer/settings')
  }

  return (
    <div className="min-h-[100dvh] bg-slate-50/50 text-slate-900 selection:bg-orange-500 selection:text-white dark:bg-slate-950 dark:text-slate-100 md:min-h-screen">
      {/* 1. Mobile Layout */}
      <div className="block md:hidden">
        {/* Floating Glass Top Header (Bertransformasi jadi Dynamic Camera Island Toast saat ada notifikasi) */}
        <header className="pointer-events-none fixed left-0 right-0 top-1.5 z-40 px-3 pb-2 pt-1.5 md:hidden">
          <MobileToastIslandCapsule
            left={
              <button
                type="button"
                onClick={handleBackToProfile}
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-slate-900/[0.05] text-slate-700 transition hover:text-slate-900 active:scale-90 dark:bg-white/10 dark:text-slate-200"
                aria-label="Kembali"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            }
            center={
              <h1 className="min-w-0 flex-1 truncate px-2 text-center text-sm font-bold text-slate-900 dark:text-white">
                Wishlist Saya
              </h1>
            }
            right={<div className="w-8" />}
          />
        </header>
        <div aria-hidden="true" className="h-[66px] w-full shrink-0" />

        <main className="p-4">
          <CustomerWishlistView
            isStandalonePage={true}
            onBackToOverview={handleBackToProfile}
          />
        </main>

        <MobileBottomNav />
      </div>

      {/* 2. Desktop Layout */}
      <div className="hidden min-h-screen md:block">
        <Navbar variant="light" />

        <main className="mx-auto max-w-5xl px-4 pb-20 pt-24 sm:px-6 lg:px-8">
          {/* Header Banner */}
          <div className="shadow-2xs mb-6 rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col items-start justify-between gap-4 border-b border-slate-100 pb-5 dark:border-slate-800 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-500 dark:bg-rose-950/40 dark:text-rose-400">
                  <Heart className="h-6 w-6 fill-rose-500" />
                </div>
                <div>
                  <div className="flex items-center gap-2.5">
                    <h1 className="text-lg font-bold text-slate-950 dark:text-white">
                      Wishlist Saya
                    </h1>
                    {totalCount > 0 && (
                      <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                        {totalCount}
                      </span>
                    )}
                    {totalCount > 0 && (
                      <button
                        type="button"
                        onClick={handleClearAll}
                        className="ml-2 flex items-center gap-1 rounded-lg border border-rose-200/80 bg-rose-50/50 px-2.5 py-1 text-xs font-semibold text-rose-600 transition hover:bg-rose-100 active:scale-95 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
                        title="Kosongkan Semua Wishlist"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Kosongkan</span>
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pantau dan amankan gadget bekas bergaransi 30 hari favorit
                    Anda
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Link
                  href="/dashboard/customer/settings"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Pengaturan Akun</span>
                </Link>
                <Link
                  href="/gadget"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-orange-600 active:scale-95"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span>Katalog Gadget</span>
                </Link>
              </div>
            </div>

            <div className="pt-5">
              <CustomerWishlistView isStandalonePage={true} />
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
