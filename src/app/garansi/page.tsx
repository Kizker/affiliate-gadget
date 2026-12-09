'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Navbar } from '@/components/layouts/navbar'
import { Footer } from '@/components/layouts/footer'
import {
  ShieldCheck,
  CheckCircle2,
  MessageCircle,
  Search,
  Check,
  XCircle,
  ArrowRight,
  Clock,
  Loader2,
  AlertCircle,
} from 'lucide-react'

interface WarrantyItemResult {
  id: string
  productId: string | null
  productName: string
  variantId: string | null
  variantName: string | null
  displayName: string
  quantity: number
  price: number
  image: string | null
}

interface CheckedWarrantyOrder {
  orderId: string
  orderNumber: string
  trackingNumber: string | null
  orderStatus: string
  productName: string
  items: WarrantyItemResult[]
  primaryItem: WarrantyItemResult | null
  storeId: string | null
  storeName: string
  hasAfterSalesGroup: boolean
  afterSalesGroupName: string | null
  purchaseDate: string
  expiryDate: string
  warrantyStatus: 'ACTIVE' | 'EXPIRED' | 'PENDING_DELIVERY' | 'VOID'
  daysLeft: number
}

export default function GaransiPage() {
  const router = useRouter()
  const [queryInput, setQueryInput] = useState('')
  const [checkedOrder, setCheckedOrder] = useState<CheckedWarrantyOrder | null>(
    null
  )
  const [hasSearched, setHasSearched] = useState(false)
  const [isChecking, setIsChecking] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = queryInput.trim()
    setHasSearched(true)
    setErrorMessage(null)

    if (!trimmed) {
      setCheckedOrder(null)
      return
    }

    setIsChecking(true)
    try {
      const res = await fetch(
        `/api/warranty/check?q=${encodeURIComponent(trimmed)}`,
        { cache: 'no-store' }
      )
      const json = await res.json().catch(() => null)

      if (res.ok && json?.success && json?.data) {
        setCheckedOrder(json.data)
      } else {
        setCheckedOrder(null)
        setErrorMessage(
          json?.error ||
            'Nomor pesanan atau resi tidak ditemukan. Mohon periksa kembali bukti transaksi Anda.'
        )
      }
    } catch {
      setCheckedOrder(null)
      setErrorMessage('Gagal memeriksa status garansi. Silakan coba lagi.')
    } finally {
      setIsChecking(false)
    }
  }

  const handleClaimToAfterSales = () => {
    if (!checkedOrder) return
    const chatParams = new URLSearchParams()
    chatParams.set('orderId', checkedOrder.orderId)
    chatParams.set('orderNumber', checkedOrder.orderNumber)
    if (checkedOrder.storeId) chatParams.set('storeId', checkedOrder.storeId)
    // Route langsung ke tim After Sales grup cabang (fallback otomatis ke Admin Toko bila tidak masuk grup)
    chatParams.set('type', 'after_sales')

    if (checkedOrder.primaryItem) {
      if (checkedOrder.primaryItem.id)
        chatParams.set('orderItemId', checkedOrder.primaryItem.id)
      if (checkedOrder.primaryItem.variantId)
        chatParams.set('variantId', checkedOrder.primaryItem.variantId)
      chatParams.set('productName', checkedOrder.primaryItem.displayName)
      if (checkedOrder.primaryItem.variantName)
        chatParams.set('variantName', checkedOrder.primaryItem.variantName)
      if (checkedOrder.primaryItem.image)
        chatParams.set('productImage', checkedOrder.primaryItem.image)
      if (checkedOrder.primaryItem.price)
        chatParams.set('productPrice', String(checkedOrder.primaryItem.price))
    }

    router.push(`/dashboard/customer/chat?${chatParams.toString()}`)
  }

  // 3-Step Claim Flow
  const claimSteps = [
    {
      step: '01',
      title: 'Verifikasi Pesanan',
      desc: 'Masukkan nomor pesanan atau nomor resi transaksi Anda pada kolom pencarian di atas.',
    },
    {
      step: '02',
      title: 'Diagnosa Cepat Teknisi',
      desc: 'Bawa unit ke counter cabang toko fisik terdekat atau hubungi chat After Sales.',
    },
    {
      step: '03',
      title: 'Tukar Unit Pengganti',
      desc: 'Setelah verifikasi kendala fungsional selesai, unit pengganti teruji diserahkan tanpa biaya servis.',
    },
  ]

  // Covered vs Excluded Matrix
  const coveredItems = [
    'Kerusakan fungsional layar (touchscreen error / flicker / dead pixel non-benturan)',
    'Kamera utama atau depan tidak berfungsi secara normal (kendala hardware)',
    'Masalah mikrofon, speaker, atau audio earpiece hardware',
    'Port pengisian daya atau modul charging tidak dapat mengisi daya normal',
    'Kendala konektivitas motherboard, sinyal provider, Bluetooth & Wi-Fi',
    'Jaminan IMEI resmi terdaftar dan aman seumur hidup',
  ]

  const excludedItems = [
    'Kerusakan fisik akibat benturan keras, terjatuh, atau layar retak setelah penerimaan',
    'Kerusakan akibat terkena cairan (air laut, hujan lebat, atau terendam)',
    'Modifikasi sistem operasi tidak resmi (rooting / jailbreak ilegal)',
    'Segel garansi toko pada baut unit dalam kondisi rusak, robek, atau hilang',
  ]

  const isWarrantyActive = checkedOrder?.warrantyStatus === 'ACTIVE'
  const isWarrantyExpiredStatus = checkedOrder?.warrantyStatus === 'EXPIRED'
  const isWarrantyPending = checkedOrder?.warrantyStatus === 'PENDING_DELIVERY'
  const isWarrantyVoid = checkedOrder?.warrantyStatus === 'VOID'

  return (
    <div className="flex min-h-screen flex-col justify-between bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Navbar variant="light" />

      <main className="pb-20 pt-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          {/* Centered Modern Verification Section (Zero Box Clutter) */}
          <div className="mx-auto mb-14 max-w-2xl space-y-3 text-center">
            {/* Trust Pill */}
            <div className="shadow-2xs inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-white px-3.5 py-1 text-[11px] font-semibold text-emerald-700 dark:border-slate-800 dark:bg-slate-900 dark:text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>Garansi 30 Hari Tukar Unit Gadget Second</span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">
              Cek Status &amp; Masa Berlaku Garansi
            </h1>

            <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400 sm:text-sm">
              Masukkan nomor pesanan atau nomor resi transaksi Anda untuk
              memeriksa sisa masa perlindungan unit.
            </p>

            {/* Seamless Unified Search Capsule */}
            <form onSubmit={handleCheck} className="mx-auto max-w-xl pt-3">
              <div className="shadow-2xs focus-within:shadow-xs relative flex items-center rounded-full border border-slate-200/80 bg-white p-1.5 transition-all focus-within:border-slate-400 dark:border-slate-800 dark:bg-slate-900">
                <Search className="ml-3.5 h-4 w-4 shrink-0 text-slate-400" />
                <input
                  type="text"
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder="Contoh: SPR-20261204-... atau GK-261204..."
                  className="w-full bg-transparent px-3 py-2 text-xs font-medium text-slate-900 outline-none placeholder:text-slate-400 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={isChecking}
                  className="shadow-2xs inline-flex shrink-0 items-center gap-1.5 rounded-full bg-slate-950 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 active:scale-[0.99] disabled:opacity-60 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100"
                >
                  {isChecking ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Memeriksa...</span>
                    </>
                  ) : (
                    <>
                      <span>Periksa</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* Search Results Display */}
            {hasSearched && !isChecking && checkedOrder && (
              <div
                className={`shadow-xs mt-8 space-y-4 rounded-3xl border p-6 text-left duration-200 animate-in fade-in zoom-in-95 ${
                  isWarrantyActive
                    ? 'border-emerald-200/80 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30'
                    : isWarrantyPending
                      ? 'border-blue-200/80 bg-blue-50/70 dark:border-blue-800 dark:bg-blue-950/30'
                      : 'border-rose-200/80 bg-rose-50/70 dark:border-rose-800 dark:bg-rose-950/30'
                }`}
              >
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 border-b pb-3 ${
                    isWarrantyActive
                      ? 'border-emerald-200/60 dark:border-emerald-800/60'
                      : isWarrantyPending
                        ? 'border-blue-200/60 dark:border-blue-800/60'
                        : 'border-rose-200/60 dark:border-rose-800/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {isWarrantyActive ? (
                      <span className="flex h-6 items-center rounded-full bg-emerald-600 px-2.5 text-[10px] font-bold uppercase tracking-wider text-white">
                        ✓ Proteksi Aktif
                      </span>
                    ) : isWarrantyPending ? (
                      <span className="flex h-6 items-center gap-1 rounded-full bg-blue-600 px-2.5 text-[10px] font-bold uppercase tracking-wider text-white">
                        <Clock className="h-3 w-3" />
                        Menunggu Diterima
                      </span>
                    ) : (
                      <span className="flex h-6 items-center gap-1 rounded-full bg-rose-600 px-2.5 text-[10px] font-bold uppercase tracking-wider text-white">
                        <AlertCircle className="h-3 w-3" />
                        {isWarrantyVoid
                          ? 'Garansi Tidak Berlaku'
                          : 'Garansi Habis'}
                      </span>
                    )}
                    <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                      {checkedOrder.orderNumber}
                    </span>
                  </div>

                  {isWarrantyActive ? (
                    <span className="shadow-2xs rounded-full bg-white px-3 py-0.5 text-xs font-bold text-emerald-700 dark:bg-slate-900 dark:text-emerald-400">
                      Sisa {checkedOrder.daysLeft} Hari Garansi
                    </span>
                  ) : isWarrantyPending ? (
                    <span className="shadow-2xs rounded-full bg-white px-3 py-0.5 text-xs font-bold text-blue-700 dark:bg-slate-900 dark:text-blue-400">
                      30 Hari (Belum Aktif)
                    </span>
                  ) : (
                    <span className="shadow-2xs rounded-full bg-white px-3 py-0.5 text-xs font-bold text-rose-600 dark:bg-slate-900 dark:text-rose-400">
                      {isWarrantyExpiredStatus
                        ? 'Masa Garansi Berakhir'
                        : checkedOrder.orderStatus === 'RETURNED'
                          ? 'Pesanan Diretur'
                          : 'Pesanan Dibatalkan'}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <div>
                    <p className="text-[11px] text-slate-500">Nama Gadget:</p>
                    <p className="mt-0.5 font-bold text-slate-900 dark:text-white">
                      {checkedOrder.productName}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Toko Pengirim:</p>
                    <p className="mt-0.5 font-semibold text-slate-800 dark:text-slate-200">
                      {checkedOrder.storeName}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">
                      Tanggal Pembelian:
                    </p>
                    <p className="mt-0.5 font-medium text-slate-700 dark:text-slate-300">
                      {checkedOrder.purchaseDate}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">
                      {isWarrantyExpiredStatus
                        ? 'Masa Garansi Berakhir:'
                        : 'Masa Garansi Hingga:'}
                    </p>
                    <p
                      className={`mt-0.5 font-bold ${
                        isWarrantyActive
                          ? 'text-emerald-800 dark:text-emerald-300'
                          : isWarrantyPending
                            ? 'text-blue-800 dark:text-blue-300'
                            : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {checkedOrder.expiryDate}
                    </p>
                  </div>
                </div>

                <div
                  className={`flex flex-col items-center justify-between gap-3 border-t pt-3 sm:flex-row ${
                    isWarrantyActive
                      ? 'border-emerald-200/60 dark:border-emerald-800/60'
                      : isWarrantyPending
                        ? 'border-blue-200/60 dark:border-blue-800/60'
                        : 'border-rose-200/60 dark:border-rose-800/60'
                  }`}
                >
                  <span className="text-[11px] text-slate-600 dark:text-slate-400">
                    {isWarrantyActive
                      ? 'Butuh pergantian unit karena kendala fungsional?'
                      : isWarrantyExpiredStatus
                        ? 'Masa garansi 30 hari telah berakhir karena pesanan sudah diselesaikan.'
                        : isWarrantyPending
                          ? 'Garansi 30 hari otomatis aktif setelah paket dikonfirmasi diterima.'
                          : 'Pesanan tidak memenuhi syarat klaim garansi.'}
                  </span>
                  {!isWarrantyVoid && (
                    <button
                      type="button"
                      onClick={handleClaimToAfterSales}
                      className="shadow-2xs inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 active:scale-95"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>
                        {isWarrantyActive
                          ? 'Ajukan Klaim ke Tim Garansi'
                          : 'Hubungi Tim After Sales'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {hasSearched && !isChecking && !checkedOrder && (
              <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-center text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                {errorMessage ||
                  'Nomor pesanan atau resi tidak ditemukan. Mohon periksa kembali bukti transaksi Anda.'}
              </div>
            )}
          </div>

          {/* 3-Step Simple Claim Flow (Horizontal Bento) */}
          <div className="mb-14">
            <div className="mb-8 space-y-1 text-center">
              <h2 className="text-xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-2xl">
                Alur Klaim 3 Langkah Sederhana
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Proses cepat dan transparan tanpa biaya servis tersembunyi
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {claimSteps.map((s, idx) => (
                <div
                  key={idx}
                  className="shadow-xs space-y-2.5 rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-xs font-bold text-slate-900 dark:bg-slate-800 dark:text-white">
                    {s.step}
                  </span>
                  <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                    {s.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {s.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Scope of Protection Matrix (Covered vs Excluded) */}
          <div className="shadow-xs rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 sm:p-10">
            <div className="mx-auto mb-8 max-w-2xl space-y-1 text-center">
              <h2 className="text-xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-2xl">
                Ketentuan &amp; Ruang Lingkup Garansi
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Transparansi penuh mengenai apa yang dilindungi selama 30 hari
                pertama kepemilikan.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {/* Covered */}
              <div className="space-y-3.5 rounded-2xl border border-slate-200/60 bg-slate-50/80 p-5 dark:border-slate-700/60 dark:bg-slate-800/40 sm:p-6">
                <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  <h3 className="text-xs font-bold text-slate-950 dark:text-white sm:text-sm">
                    Kerusakan yang Dilindungi Penuh
                  </h3>
                </div>
                <ul className="space-y-2.5">
                  {coveredItems.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300"
                    >
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Excluded */}
              <div className="space-y-3.5 rounded-2xl border border-slate-200/60 bg-slate-50/80 p-5 dark:border-slate-700/60 dark:bg-slate-800/40 sm:p-6">
                <div className="flex items-center gap-2 text-rose-500">
                  <XCircle className="h-4 w-4" />
                  <h3 className="text-xs font-bold text-slate-950 dark:text-white sm:text-sm">
                    Pengecualian Klaim (Non-Garansi)
                  </h3>
                </div>
                <ul className="space-y-2.5">
                  {excludedItems.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400"
                    >
                      <span className="mt-0.5 shrink-0 text-xs font-bold text-rose-500">
                        ✕
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </main>

      <Footer variant="light" />
    </div>
  )
}
