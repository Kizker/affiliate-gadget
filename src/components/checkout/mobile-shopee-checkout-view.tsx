'use client'

import { useState, useRef, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  MapPin,
  ChevronRight,
  Check,
  ShieldCheck,
  Ticket,
  CreditCard,
  Loader2,
  X,
  Plus,
  Home,
  Building2,
  Truck,
  Clock,
  AlertTriangle,
  QrCode,
} from 'lucide-react'
import { UserAddressItem } from '@/components/customer/address-modal'
import { ShippingOption } from '@/lib/shipping/shipping-engine'
import { StoreVoucherSelector } from '@/components/checkout/store-voucher-selector'
import {
  MIDTRANS_PAYMENT_CHANNELS,
  MidtransPaymentChannel,
} from '@/lib/constants/payment-channels'
import { toast } from 'sonner'

export interface CheckoutStorePackage {
  storeId: string
  storeName: string
  city?: string | null
  province?: string | null
  items: any[]
  courier: 'JNE' | 'GOJEK'
  courierService: string
  notes: string
  shippingCost: number
  insuranceFee: number
  subtotal: number
  shippingOptions?: ShippingOption[]
  loadingShippingRates?: boolean
  shippingDistanceKm?: number | null
  jneRegCost?: number
  jneYesCost?: number
  isJneYesAvailable?: boolean
  gojekCost?: number
  isGojekAvailable?: boolean
  gojekUnavailableReason?: string
}

interface MobileShopeeCheckoutViewProps {
  selectedItems: any[]
  storePackages?: CheckoutStorePackage[]
  onUpdateStoreCourier?: (
    storeId: string,
    courier: 'JNE' | 'GOJEK',
    courierService: string
  ) => void
  onUpdateStoreNotes?: (storeId: string, notes: string) => void
  isDirectBuy: boolean
  addresses: UserAddressItem[]
  selectedAddressId: string | null
  setSelectedAddressId: (id: string) => void
  onOpenNewAddressModal: () => void
  courier: 'JNE' | 'GOJEK'
  setCourier: (c: 'JNE' | 'GOJEK') => void
  courierService: string
  setCourierService: (s: string) => void
  notes: string
  setNotes: (n: string) => void
  voucherInput: string
  setVoucherInput: (v: string) => void
  handleApplyVoucher: () => void
  handleRemoveVoucher: (code?: string) => void
  appliedVouchers?: Array<{
    code: string
    discountPercent: number
    discountAmount: number
    maxDiscountAmount?: number | null
    minimumPurchase?: number
    description?: string | null
    targetStoreId?: string
    targetStoreName?: string
  }>
  appliedVoucher?: {
    code: string
    discountPercent: number
    discountAmount: number
    description?: string | null
    targetStoreId?: string
    targetStoreName?: string
  } | null
  voucherError: string | null
  isValidatingVoucher: boolean
  onOpenVoucherPicker?: () => void
  availableVouchersCount?: number
  validVouchersCount?: number
  selectedVoucherStoreId?: string | null
  setSelectedVoucherStoreId?: (storeId: string) => void
  paymentMethod?: 'GATEWAY' | 'MANUAL_TRANSFER'
  setPaymentMethod?: (m: 'GATEWAY' | 'MANUAL_TRANSFER') => void
  selectedPaymentChannel?: MidtransPaymentChannel
  setSelectedPaymentChannel?: (channel: MidtransPaymentChannel) => void
  termsAccepted: boolean
  setTermsAccepted: (accepted: boolean) => void
  subtotal: number
  insuranceFee: number
  shippingCost: number
  voucherDiscount: number
  total: number
  submitting: boolean
  handleSubmitOrder: () => void
  backHref: string
  // Real-time shipping engine props (fallback)
  shippingOptions?: ShippingOption[]
  loadingShippingRates?: boolean
  shippingDistanceKm?: number | null
  jneRegCost?: number
  jneYesCost?: number
  isJneYesAvailable?: boolean
  gojekCost?: number
  isGojekAvailable?: boolean
  gojekUnavailableReason?: string
}

export function MobileShopeeCheckoutView({
  selectedItems,
  storePackages,
  onUpdateStoreCourier,
  onUpdateStoreNotes,
  isDirectBuy,
  addresses,
  selectedAddressId,
  setSelectedAddressId,
  onOpenNewAddressModal,
  courier,
  setCourier,
  courierService,
  setCourierService,
  notes,
  setNotes,
  voucherInput,
  setVoucherInput,
  handleApplyVoucher,
  handleRemoveVoucher,
  appliedVouchers,
  appliedVoucher,
  voucherError,
  isValidatingVoucher,
  onOpenVoucherPicker,
  availableVouchersCount,
  validVouchersCount,
  selectedVoucherStoreId,
  setSelectedVoucherStoreId,
  paymentMethod,
  setPaymentMethod,
  selectedPaymentChannel = 'qris',
  setSelectedPaymentChannel,
  termsAccepted,
  setTermsAccepted,
  subtotal,
  insuranceFee,
  shippingCost,
  voucherDiscount,
  total,
  submitting,
  handleSubmitOrder,
  backHref,
  shippingOptions = [],
  loadingShippingRates = false,
  shippingDistanceKm: propShippingDistanceKm = null,
  jneRegCost = 15_000,
  jneYesCost = 28_000,
  gojekCost = 20_000,
  isGojekAvailable = true,
  gojekUnavailableReason,
}: MobileShopeeCheckoutViewProps) {
  const allAppliedVouchers =
    appliedVouchers && appliedVouchers.length > 0
      ? appliedVouchers
      : appliedVoucher
        ? [appliedVoucher]
        : []

  const [showVoucherBox, setShowVoucherBox] = useState(false)
  const [showNotesInput, setShowNotesInput] = useState(false)
  const [showAddressPicker, setShowAddressPicker] = useState(false)
  const [termsWarning, setTermsWarning] = useState(false)
  const termsRef = useRef<HTMLDivElement>(null)

  // Auto reset termsWarning setelah 700ms (berkedip sekali saja)
  useEffect(() => {
    if (!termsWarning) return
    const timer = setTimeout(() => {
      setTermsWarning(false)
    }, 700)
    return () => clearTimeout(timer)
  }, [termsWarning])

  const handleBuatPesanan = () => {
    if (!termsAccepted) {
      setTermsWarning(true)
      termsRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      })
      return
    }
    handleSubmitOrder()
  }

  const selectedAddress =
    addresses.find((a) => a.id === selectedAddressId) ??
    addresses.find((a) => a.isDefault) ??
    addresses[0] ??
    null

  // Ambil nama toko dari item pertama atau fallback
  const firstItemStore = selectedItems[0]?.store?.name
    ? selectedItems[0].store.name
        .replace('Affiliate Gadget - ', '')
        .replace('AffiliateGadget Store - ', '')
    : 'PT Gadget Jaya Sentosa (Roxy Mas Pusat)'

  const savingsTotal =
    voucherDiscount +
    selectedItems.reduce((sum, it) => {
      const orig = it.originalPrice ? it.originalPrice * it.quantity : 0
      const current = it.price * it.quantity
      return sum + (orig > current ? orig - current : 0)
    }, 0)

  const router = useRouter()

  const handleBack = () => {
    if (typeof window !== 'undefined') {
      const currentPath = window.location.pathname
      window.history.back()

      setTimeout(() => {
        if (
          typeof window !== 'undefined' &&
          window.location.pathname === currentPath
        ) {
          if (backHref) {
            router.push(backHref)
          } else {
            router.push('/cart')
          }
        }
      }, 250)
      return
    }
    if (backHref) {
      router.push(backHref)
    } else {
      router.push('/cart')
    }
  }

  return (
    <div className="min-h-screen select-none bg-[#F6F6F9] font-sans text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* 1. Floating Glass Top Header Checkout (Fixed + static spacer to prevent iOS pull-to-refresh sticky offset bug) */}
      <header className="pointer-events-none fixed left-0 right-0 top-1.5 z-30 px-3 pb-2 pt-1.5 md:hidden">
        <div className="pointer-events-auto mx-auto flex h-12 max-w-md items-center justify-between rounded-full border border-white/75 bg-white/75 px-3 shadow-[0_10px_28px_-6px_rgba(15,23,42,0.16),0_2px_8px_rgba(15,23,42,0.05)] ring-1 ring-slate-900/[0.07] backdrop-blur-xl backdrop-saturate-150 dark:border-white/10 dark:bg-slate-900/75 dark:ring-white/10">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleBack}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-slate-900/[0.05] text-orange-600 transition-colors active:scale-90 dark:bg-white/10 dark:text-orange-400"
              aria-label="Kembali"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h1 className="text-sm font-bold tracking-tight text-slate-950 dark:text-white">
              Checkout
            </h1>
          </div>
          <div className="flex items-center gap-1 pr-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Garansi 30 Hari</span>
          </div>
        </div>
      </header>
      <div aria-hidden="true" className="h-[66px] w-full shrink-0 md:hidden" />

      {/* Main Form Cards Container */}
      <main className="mx-auto max-w-md space-y-2.5 px-3 pb-20 pt-2.5">
        {/* 2. Alamat Pengiriman Card (Shopee Style) */}
        <div
          onClick={() => {
            if (addresses.length > 0) {
              setShowAddressPicker(true)
            } else {
              onOpenNewAddressModal()
            }
          }}
          className="shadow-2xs dark:active:bg-slate-850 cursor-pointer rounded-2xl border border-slate-200/70 bg-white p-3.5 transition-all active:bg-slate-50 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-orange-500" />
            <div className="min-w-0 flex-1">
              {selectedAddress ? (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-950 dark:text-white">
                      {selectedAddress.recipientName}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {selectedAddress.phone}
                    </span>
                    {selectedAddress.isDefault && (
                      <span className="py-0.2 rounded bg-orange-50 px-1.5 text-[9px] font-bold text-orange-600 dark:bg-orange-950/40 dark:text-orange-400">
                        Utama
                      </span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {selectedAddress.fullAddress}
                    {selectedAddress.district
                      ? `, ${selectedAddress.district}`
                      : ''}
                    {selectedAddress.city ? `, ${selectedAddress.city}` : ''}
                    {selectedAddress.province
                      ? `, ${selectedAddress.province}`
                      : ''}
                    {selectedAddress.postalCode
                      ? ` ${selectedAddress.postalCode}`
                      : ''}
                  </p>
                </>
              ) : (
                <div className="flex items-center justify-between py-1">
                  <span className="text-xs font-semibold text-orange-500">
                    + Pilih atau Tambah Alamat Pengiriman
                  </span>
                </div>
              )}
            </div>
            <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-400" />
          </div>
        </div>

        {/* 3. Toko & Daftar Barang Cards (Shopee Style Multi-Store) */}
        {(storePackages && storePackages.length > 0
          ? storePackages
          : [
              {
                storeId: 'default',
                storeName: firstItemStore,
                city: null,
                items: selectedItems,
                courier,
                courierService,
                notes,
                shippingCost,
                insuranceFee,
                subtotal,
                shippingOptions,
                loadingShippingRates,
                shippingDistanceKm: propShippingDistanceKm,
                jneRegCost,
                jneYesCost,
                isJneYesAvailable: false,
                gojekCost,
                isGojekAvailable,
                gojekUnavailableReason,
              },
            ]
        ).map((pkg, pIdx) => {
          const pkgCourier = pkg.courier
          const pkgService = pkg.courierService
          const pkgJneRegCost = pkg.jneRegCost ?? 28_000
          const pkgJneYesCost = pkg.jneYesCost ?? 35_000
          const isJneYesAvailable = Boolean(
            pkg.isJneYesAvailable ??
            pkg.shippingOptions?.some(
              (o) =>
                o.courierCode === 'JNE' &&
                o.courierService === 'YES' &&
                o.available
            )
          )
          const pkgGojekCost = pkg.gojekCost ?? 20_000
          const pkgIsGojekAvailable = pkg.isGojekAvailable ?? false
          const pkgGojekReason =
            pkg.gojekUnavailableReason ||
            (!pkgIsGojekAvailable
              ? 'Di luar area jangkauan pengiriman instan Gojek (maksimal 40 km).'
              : undefined)
          const shippingDistanceKm =
            pkg.shippingDistanceKm ?? propShippingDistanceKm ?? null
          const pkgSubtotal = pkg.items.reduce(
            (sum, it) =>
              sum +
              (it.rentalDays
                ? it.price * it.rentalDays * it.quantity
                : it.price * it.quantity),
            0
          )
          const pkgVouchers = allAppliedVouchers.filter(
            (v) => v.targetStoreId === pkg.storeId
          )
          const isVoucherStore = pkgVouchers.length > 0
          const pkgVoucherDiscount = pkgVouchers.reduce(
            (sum, v) => sum + v.discountAmount,
            0
          )
          const pkgTotal = Math.max(
            0,
            pkgSubtotal +
              pkg.shippingCost +
              pkg.insuranceFee -
              pkgVoucherDiscount
          )

          const handleCourierChange = (c: 'JNE' | 'GOJEK', s: string) => {
            if (onUpdateStoreCourier) {
              onUpdateStoreCourier(pkg.storeId, c, s)
            } else {
              setCourier(c)
              setCourierService(s)
            }
          }

          const handleNotesChange = (val: string) => {
            if (onUpdateStoreNotes) {
              onUpdateStoreNotes(pkg.storeId, val)
            } else {
              setNotes(val)
            }
          }

          return (
            <div
              key={pkg.storeId || pIdx}
              className="shadow-2xs space-y-3 rounded-2xl border border-slate-200/70 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
            >
              {/* Header Toko Cabang PT */}
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                  <span className="truncate text-xs font-bold text-slate-950 dark:text-white">
                    {pkg.storeName}
                  </span>
                  {isVoucherStore && (
                    <div className="flex flex-wrap gap-1">
                      {pkgVouchers.map((v) => (
                        <span
                          key={v.code}
                          className="rounded bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                        >
                          Voucher {v.code} (-Rp{' '}
                          {v.discountAmount.toLocaleString('id-ID')})
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                {pkg.city && (
                  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {pkg.city}
                  </span>
                )}
              </div>

              {/* Daftar Produk */}
              <div className="space-y-3">
                {pkg.items.map((item, idx) => {
                  const strikePrice =
                    item.originalPrice && item.originalPrice > item.price
                      ? item.originalPrice
                      : Math.round(item.price * 1.15)

                  return (
                    <div key={item.id || idx} className="flex gap-2.5">
                      {/* Thumbnail Foto */}
                      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-100 bg-slate-50 dark:border-slate-800 dark:bg-slate-800">
                        {item.image ? (
                          <img
                            src={item.image}
                            alt={item.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[10px] text-slate-400">
                            Gadget
                          </div>
                        )}
                      </div>

                      {/* Info Produk */}
                      <div className="flex min-w-0 flex-1 flex-col justify-between">
                        <div>
                          <h3 className="line-clamp-2 text-xs font-semibold leading-snug text-slate-950 dark:text-white">
                            {item.name}
                          </h3>
                          {item.variantName && (
                            <span className="mt-0.5 inline-block text-[11px] text-slate-500 dark:text-slate-400">
                              Variasi: {item.variantName}
                            </span>
                          )}
                        </div>

                        <div className="flex items-baseline justify-between pt-1">
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-xs font-bold text-slate-950 dark:text-white">
                              Rp {Number(item.price).toLocaleString('id-ID')}
                            </span>
                            <span className="text-[10px] text-slate-400 line-through">
                              Rp {strikePrice.toLocaleString('id-ID')}
                            </span>
                          </div>
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            x{item.quantity}
                          </span>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Proteksi Kerusakan & Asuransi Wajib (Shopee Style) */}
              <div className="rounded-xl border border-orange-100 bg-orange-50/40 p-2.5 dark:border-orange-900/30 dark:bg-orange-950/20">
                <div className="flex items-start gap-2">
                  <div className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded bg-orange-500 text-white">
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        Proteksi Kerusakan & Asuransi Kurir
                      </span>
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        Rp {pkg.insuranceFee.toLocaleString('id-ID')}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] leading-tight text-slate-500 dark:text-slate-400">
                      Unit second dilindungi garansi fisik 30 hari tukar unit &
                      asuransi ganti rugi 100% jika hilang/rusak di perjalanan.
                    </p>
                  </div>
                </div>
              </div>

              {/* Opsi Pengiriman Kurir (Shopee Style) */}
              <div className="space-y-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-950 dark:text-white">
                    Opsi Pengiriman Toko
                  </span>
                  <div className="flex items-center gap-1.5">
                    {pkg.loadingShippingRates ? (
                      <span className="flex items-center gap-1 text-[10px] font-semibold text-orange-600 dark:text-orange-400">
                        <Loader2 className="h-2.5 w-2.5 animate-spin" />
                        Cek Tarif API...
                      </span>
                    ) : (
                      <span className="text-[10px] font-medium text-slate-400">
                        Logistik Terproteksi
                      </span>
                    )}
                  </div>
                </div>

                {/* Pilihan JNE Express */}
                <div
                  onClick={() => {
                    handleCourierChange(
                      'JNE',
                      pkgService === 'YES' ? 'YES' : 'REG'
                    )
                  }}
                  className={`cursor-pointer rounded-xl border p-3 transition-all ${
                    pkgCourier === 'JNE'
                      ? 'border-emerald-500 bg-emerald-50/20 ring-1 ring-emerald-500/30 dark:border-emerald-500 dark:bg-emerald-950/20'
                      : 'border-slate-200/80 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                          pkgCourier === 'JNE'
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {pkgCourier === 'JNE' && (
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            JNE Express
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            Antar Kota & Provinsi
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          {pkgService === 'YES'
                            ? 'Layanan YES (1 Hari / Esok Sampai)'
                            : 'Layanan Reguler (2-3 Hari Kerja)'}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Rp{' '}
                      {(pkgService === 'YES'
                        ? pkgJneYesCost
                        : pkgJneRegCost
                      ).toLocaleString('id-ID')}
                    </span>
                  </div>

                  {/* Sub-Pilihan Paket JNE */}
                  {pkgCourier === 'JNE' && (
                    <div
                      className={`mt-2.5 grid gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800 ${
                        isJneYesAvailable ? 'grid-cols-2' : 'grid-cols-1'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleCourierChange('JNE', 'REG')
                        }}
                        className={`flex flex-col rounded-lg p-2 text-left transition-all ${
                          pkgService === 'REG'
                            ? 'border border-emerald-500 bg-emerald-500/10 font-bold text-emerald-950 dark:text-emerald-300'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span>JNE Reguler</span>
                          <span className="text-[9px] font-normal text-slate-500">
                            2-4 Hari
                          </span>
                        </div>
                        <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                          Rp {pkgJneRegCost.toLocaleString('id-ID')}
                        </span>
                      </button>

                      {isJneYesAvailable && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleCourierChange('JNE', 'YES')
                          }}
                          className={`flex flex-col rounded-lg p-2 text-left transition-all ${
                            pkgService === 'YES'
                              ? 'border border-emerald-500 bg-emerald-500/10 font-bold text-emerald-950 dark:text-emerald-300'
                              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="flex items-center gap-1">
                              JNE YES
                              <span className="py-0.2 rounded bg-orange-100 px-1 text-[8px] font-bold text-orange-700 dark:bg-orange-950/50 dark:text-orange-300">
                                Kilat
                              </span>
                            </span>
                            <span className="text-[9px] font-normal text-slate-500">
                              1 Hari
                            </span>
                          </div>
                          <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                            Rp {pkgJneYesCost.toLocaleString('id-ID')}
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Pilihan Gojek Instant */}
                <div
                  onClick={() => {
                    if (!pkgIsGojekAvailable) {
                      toast.error(
                        pkgGojekReason ||
                          'Jarak pengiriman melebihi batas maksimal 40 km untuk Gojek Instant. Silakan pilih JNE Express.'
                      )
                      return
                    }
                    handleCourierChange('GOJEK', 'INSTANT')
                  }}
                  className={`rounded-xl border p-3 transition-all ${
                    !pkgIsGojekAvailable
                      ? 'cursor-not-allowed border-dashed border-slate-200 bg-slate-50/70 opacity-60 dark:border-slate-800 dark:bg-slate-900/40'
                      : pkgCourier === 'GOJEK'
                        ? 'cursor-pointer border-emerald-500 bg-emerald-50/20 ring-1 ring-emerald-500/30 dark:border-emerald-500 dark:bg-emerald-950/20'
                        : 'cursor-pointer border-slate-200/80 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <div
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                          pkgCourier === 'GOJEK' && pkgIsGojekAvailable
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {pkgCourier === 'GOJEK' && pkgIsGojekAvailable && (
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            Gojek Instant Kurir
                          </span>
                          {shippingDistanceKm !== null && (
                            <span
                              className={`inline-flex shrink-0 items-center whitespace-nowrap rounded px-1.5 py-0.5 text-[9.5px] font-bold leading-none ${
                                pkgIsGojekAvailable
                                  ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                  : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              }`}
                            >
                              {shippingDistanceKm.toFixed(1)} km
                            </span>
                          )}
                          {!pkgIsGojekAvailable && (
                            <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded bg-rose-100 px-1.5 py-0.5 text-[9.5px] font-bold leading-none text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                              &gt; 40 km
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                          {pkgIsGojekAvailable
                            ? 'Langsung Sampai (Maks 1-2 Jam)'
                            : 'Di luar jangkauan (maks 40 km). Gunakan JNE.'}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 text-right text-xs font-bold ${
                        pkgIsGojekAvailable
                          ? 'text-slate-900 dark:text-white'
                          : 'text-slate-400 line-through'
                      }`}
                    >
                      Rp {pkgGojekCost.toLocaleString('id-ID')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Pesan untuk Penjual Toko Ini */}
              <div className="border-t border-slate-100 pt-2 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Pesan untuk Penjual
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {pkg.notes ? 'Catatan tersimpan' : 'Opsional'}
                  </span>
                </div>
                <div className="mt-1.5">
                  <input
                    type="text"
                    value={pkg.notes}
                    onChange={(e) => handleNotesChange(e.target.value)}
                    placeholder="Catatan untuk penjual (opsional)..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              {/* Subtotal Toko */}
              <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
                <div className="flex flex-col">
                  <span className="text-slate-500 dark:text-slate-400">
                    Subtotal Pesanan Toko ({pkg.items.length} produk)
                  </span>
                  {pkgVoucherDiscount > 0 && (
                    <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                      Diskon Voucher (
                      {pkgVouchers.map((v) => v.code).join(', ')}): -Rp{' '}
                      {pkgVoucherDiscount.toLocaleString('id-ID')}
                    </span>
                  )}
                </div>
                <span className="font-bold text-slate-900 dark:text-white">
                  Rp {pkgTotal.toLocaleString('id-ID')}
                </span>
              </div>
            </div>
          )
        })}

        {/* 4. Voucher & Diskon Platform (Shopee Style) */}
        <div className="shadow-2xs rounded-2xl border border-slate-200/70 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Ticket className="h-4 w-4 text-orange-500" />
              <span className="text-xs font-bold text-slate-950 dark:text-white">
                Voucher Diskon
                {allAppliedVouchers.length > 0 && (
                  <span className="py-0.2 ml-1.5 rounded-full bg-emerald-100 px-1.5 text-[9.5px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {allAppliedVouchers.length} Terpasang
                  </span>
                )}
              </span>
            </div>
            {allAppliedVouchers.length === 0 && !showVoucherBox && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenVoucherPicker) {
                      onOpenVoucherPicker()
                    } else {
                      setShowVoucherBox(true)
                    }
                  }}
                  className="flex items-center gap-1 text-xs font-semibold text-orange-500 hover:text-orange-600"
                >
                  {validVouchersCount !== undefined &&
                  validVouchersCount > 0 ? (
                    <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-600 dark:bg-orange-950/60 dark:text-orange-300">
                      {validVouchersCount} Siap Pakai
                    </span>
                  ) : (
                    <span>Pilih Voucher</span>
                  )}
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* List of applied vouchers with individual [X] removal */}
          {allAppliedVouchers.length > 0 && (
            <div className="mt-2.5 space-y-1.5">
              {allAppliedVouchers.map((v) => (
                <div
                  key={v.code}
                  className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 dark:border-emerald-800/60 dark:bg-emerald-950/40"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
                        {v.code}
                      </span>
                      {v.discountPercent ? (
                        <span className="py-0.2 rounded bg-emerald-200/80 px-1.5 text-[9px] font-extrabold text-emerald-900 dark:bg-emerald-900 dark:text-emerald-200">
                          {v.discountPercent}% OFF
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-[10px] text-emerald-700 dark:text-emerald-300">
                      {v.targetStoreName || 'Toko'} • Hemat Rp{' '}
                      {v.discountAmount.toLocaleString('id-ID')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveVoucher(v.code)}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-emerald-700 hover:bg-rose-100 hover:text-rose-600 dark:text-emerald-300 dark:hover:bg-rose-950 dark:hover:text-rose-300"
                    title={`Hapus voucher ${v.code}`}
                    aria-label={`Hapus voucher ${v.code}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Opsi Tambah Voucher Lagi */}
          {allAppliedVouchers.length > 0 && !showVoucherBox && (
            <div className="mt-2.5 flex items-center gap-2">
              {onOpenVoucherPicker && (
                <button
                  type="button"
                  onClick={onOpenVoucherPicker}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50/50 py-2 text-xs font-bold text-orange-600 transition hover:bg-orange-100/60 dark:border-orange-800 dark:bg-orange-950/30 dark:text-orange-400"
                >
                  <Ticket className="h-3.5 w-3.5" />
                  <span>Pilih Dari Daftar</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowVoucherBox(true)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Voucher Lain</span>
              </button>
            </div>
          )}

          {/* Input Form Tambah Voucher */}
          {showVoucherBox && (
            <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
              {onOpenVoucherPicker && (
                <button
                  type="button"
                  onClick={onOpenVoucherPicker}
                  className="flex w-full items-center justify-between rounded-xl border border-orange-200 bg-orange-50/70 p-2.5 text-xs font-bold text-orange-700 transition hover:bg-orange-100 active:scale-[0.99] dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-300"
                >
                  <div className="flex items-center gap-2">
                    <Ticket className="h-4 w-4 text-orange-600" />
                    <span>Pilih Dari Voucher Tersedia</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {validVouchersCount !== undefined &&
                    validVouchersCount > 0 ? (
                      <span className="rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-bold text-white">
                        {validVouchersCount} Siap Pakai
                      </span>
                    ) : availableVouchersCount ? (
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                        {availableVouchersCount} Voucher
                      </span>
                    ) : null}
                    <ChevronRight className="h-3.5 w-3.5 text-orange-500" />
                  </div>
                </button>
              )}

              {storePackages && storePackages.length > 1 && (
                <StoreVoucherSelector
                  stores={storePackages.map((pkg) => ({
                    storeId: pkg.storeId,
                    storeName: pkg.storeName,
                    city: pkg.city,
                    subtotal: pkg.subtotal,
                  }))}
                  selectedStoreId={
                    selectedVoucherStoreId || storePackages[0]?.storeId
                  }
                  onSelectStore={(storeId) =>
                    setSelectedVoucherStoreId?.(storeId)
                  }
                />
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={voucherInput}
                  onChange={(e) =>
                    setVoucherInput(e.target.value.toUpperCase())
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleApplyVoucher()
                    }
                  }}
                  placeholder="Contoh: SUPERGADGET"
                  disabled={isValidatingVoucher}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs uppercase outline-none focus:border-orange-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <button
                  type="button"
                  onClick={handleApplyVoucher}
                  disabled={isValidatingVoucher || !voucherInput.trim()}
                  className="shadow-2xs rounded-xl bg-orange-500 px-4 py-1.5 text-xs font-bold text-white transition hover:bg-orange-600 disabled:opacity-50"
                >
                  {isValidatingVoucher ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    'Pakai'
                  )}
                </button>
                {allAppliedVouchers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowVoucherBox(false)}
                    className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400"
                  >
                    Batal
                  </button>
                )}
              </div>
            </div>
          )}
          {voucherError && (
            <p className="mt-1.5 text-[11px] font-medium text-rose-500">
              {voucherError}
            </p>
          )}
        </div>

        {/* 5. Metode Pembayaran Card (Pilih Kanal Midtrans Sebelum Buat Pesanan) */}
        <div className="shadow-2xs space-y-2.5 rounded-2xl border border-slate-200/70 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-orange-500" />
              <span className="text-xs font-bold text-slate-950 dark:text-white">
                Metode Pembayaran
              </span>
            </div>
            <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[9.5px] font-bold text-orange-600 dark:bg-orange-950/40 dark:text-orange-400">
              {MIDTRANS_PAYMENT_CHANNELS.find(
                (c) => c.id === selectedPaymentChannel
              )?.shortName || 'QRIS'}
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Pilih Metode Pembayaran"
            className="space-y-1.5"
          >
            {MIDTRANS_PAYMENT_CHANNELS.map((channel) => {
              const isSelected = selectedPaymentChannel === channel.id
              return (
                <button
                  key={channel.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => {
                    setPaymentMethod?.('GATEWAY')
                    setSelectedPaymentChannel?.(channel.id)
                  }}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-xl border p-2.5 text-left transition-all active:scale-[0.99] ${
                    isSelected
                      ? 'border-orange-400 bg-orange-50/35 ring-1 ring-orange-200/60 dark:border-orange-700 dark:bg-orange-950/25'
                      : 'border-slate-200/80 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                        isSelected
                          ? 'border-orange-200 bg-white dark:border-orange-800/60 dark:bg-slate-900'
                          : 'border-slate-100 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60'
                      }`}
                    >
                      {channel.iconType === 'qris' ? (
                        <QrCode
                          className={`h-4 w-4 ${channel.iconColorClass}`}
                        />
                      ) : (
                        <Building2
                          className={`h-4 w-4 ${channel.iconColorClass}`}
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {channel.name}
                        </span>
                        {channel.badge && (
                          <span className="rounded bg-emerald-500 px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-wide text-white">
                            {channel.badge}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {channel.desc}
                      </p>
                    </div>
                  </div>
                  <div
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                      isSelected
                        ? 'border-orange-500 bg-orange-500 text-white'
                        : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800'
                    }`}
                  >
                    {isSelected && <Check className="h-2.5 w-2.5" />}
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* 6. Rincian Pembayaran Card (Shopee Style) */}
        <div className="shadow-2xs space-y-2 rounded-2xl border border-slate-200/70 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <span className="block text-xs font-bold text-slate-950 dark:text-white">
            Rincian Pembayaran
          </span>

          <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex justify-between">
              <span>Subtotal Produk</span>
              <span className="font-medium text-slate-900 dark:text-white">
                Rp {subtotal.toLocaleString('id-ID')}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Proteksi & Asuransi Wajib</span>
              <span className="font-medium text-slate-900 dark:text-white">
                Rp {insuranceFee.toLocaleString('id-ID')}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Subtotal Pengiriman</span>
              <span className="font-medium text-slate-900 dark:text-white">
                Rp {shippingCost.toLocaleString('id-ID')}
              </span>
            </div>
            <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
              <span>Paket Bonus 3-in-1 (Aksesoris)</span>
              <span className="font-semibold">Rp 0 (Gratis)</span>
            </div>
            {allAppliedVouchers.length > 0 ? (
              allAppliedVouchers.map((v) => (
                <div
                  key={v.code}
                  className="flex justify-between text-emerald-600 dark:text-emerald-400"
                >
                  <span className="truncate pr-2">
                    Diskon Voucher ({v.code} • {v.targetStoreName || 'Toko'})
                  </span>
                  <span className="shrink-0 font-bold tabular-nums">
                    -Rp {v.discountAmount.toLocaleString('id-ID')}
                  </span>
                </div>
              ))
            ) : voucherDiscount > 0 ? (
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                <span>Diskon Voucher</span>
                <span className="shrink-0 font-bold tabular-nums">
                  -Rp {voucherDiscount.toLocaleString('id-ID')}
                </span>
              </div>
            ) : null}
            <div className="flex justify-between border-t border-slate-100 pt-2 text-xs font-extrabold text-slate-950 dark:border-slate-800 dark:text-white">
              <span>Total Pembayaran</span>
              <span className="text-sm text-orange-500">
                Rp {total.toLocaleString('id-ID')}
              </span>
            </div>
          </div>
        </div>

        {/* 7. Syarat & Ketentuan Garansi Checkbox */}
        <div
          ref={termsRef}
          className={`shadow-2xs rounded-2xl border p-3.5 transition-all duration-300 ${
            termsWarning
              ? 'border-red-500 bg-red-50/70 shadow-md shadow-red-500/20 ring-2 ring-red-400 dark:border-red-500 dark:bg-red-950/30'
              : 'border-slate-200/70 bg-white dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <label className="flex cursor-default items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={true}
              disabled={true}
              readOnly={true}
              className="mt-0.5 h-4 w-4 shrink-0 cursor-not-allowed rounded border-orange-300 bg-orange-500 text-white accent-orange-500"
            />
            <span className="select-none leading-snug">
              <strong className="font-bold text-orange-600 dark:text-orange-400">
                [Wajib]
              </strong>{' '}
              Garansi resmi toko 30 hari tukar unit &amp; asuransi kurir
              terproteksi 100% otomatis aktif.
            </span>
          </label>
        </div>
      </main>

      {/* 7. Floating Glass Bottom Summary Bar */}
      <div className="pointer-events-none fixed bottom-0 left-0 right-0 z-40 px-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pt-1">
        <div className="pointer-events-auto mx-auto flex max-w-md items-center justify-between gap-3 rounded-full border border-white/75 bg-white/75 py-2 pl-4 pr-2 shadow-[0_10px_28px_-6px_rgba(15,23,42,0.18),0_2px_8px_rgba(15,23,42,0.06)] ring-1 ring-slate-900/[0.07] backdrop-blur-xl backdrop-saturate-150 dark:border-white/10 dark:bg-slate-900/75 dark:ring-white/10">
          {/* Sisi Kiri: Total & Hemat */}
          <div className="min-w-0">
            <div className="flex items-baseline gap-1">
              <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                Total:
              </span>
              <span className="truncate text-sm font-black text-orange-600 dark:text-orange-400">
                Rp {total.toLocaleString('id-ID')}
              </span>
            </div>
            {savingsTotal > 0 && (
              <p className="text-[10px] font-semibold text-orange-600 dark:text-orange-400">
                Hemat Rp {savingsTotal.toLocaleString('id-ID')}
              </p>
            )}
          </div>

          {/* Sisi Kanan: Tombol Buat Pesanan */}
          <button
            type="button"
            onClick={handleBuatPesanan}
            disabled={submitting || !selectedAddress}
            className="flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-orange-500 px-5 py-2.5 text-xs font-bold text-white shadow-sm shadow-orange-500/25 transition-all hover:bg-orange-600 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Memproses...</span>
              </>
            ) : (
              <span>Buat Pesanan</span>
            )}
          </button>
        </div>
      </div>

      {/* 8. Address Selection Bottom Sheet Modal (Shopee Style) */}
      {showAddressPicker && (
        <div className="backdrop-blur-xs fixed inset-0 z-50 flex items-end justify-center bg-black/50">
          <div className="flex max-h-[80vh] w-full max-w-md flex-col rounded-t-3xl bg-white p-4 shadow-2xl dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-sm font-bold text-slate-950 dark:text-white">
                Pilih Alamat Pengiriman
              </h2>
              <button
                type="button"
                onClick={() => setShowAddressPicker(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto py-3">
              {addresses.map((addr) => {
                const isSelected = selectedAddress?.id === addr.id
                return (
                  <div
                    key={addr.id}
                    onClick={() => {
                      setSelectedAddressId(addr.id)
                      setShowAddressPicker(false)
                    }}
                    className={`cursor-pointer rounded-2xl border p-3 transition-all ${
                      isSelected
                        ? 'border-orange-500 bg-orange-50/40 dark:border-orange-500 dark:bg-orange-950/20'
                        : 'border-slate-200/80 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                          isSelected
                            ? 'border-orange-500 bg-orange-500 text-white'
                            : 'border-slate-300'
                        }`}
                      >
                        {isSelected && (
                          <div className="h-1.5 w-1.5 rounded-full bg-white" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-950 dark:text-white">
                            {addr.recipientName}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {addr.phone}
                          </span>
                          <span className="py-0.2 rounded bg-slate-100 px-1.5 text-[9px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {addr.label || 'Rumah'}
                          </span>
                          {addr.isDefault && (
                            <span className="py-0.2 rounded bg-orange-50 px-1.5 text-[9px] font-bold text-orange-600 dark:bg-orange-950/40 dark:text-orange-400">
                              Utama
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                          {addr.fullAddress}
                          {addr.district ? `, ${addr.district}` : ''}
                          {addr.city ? `, ${addr.city}` : ''}
                          {addr.province ? `, ${addr.province}` : ''}
                          {addr.postalCode ? ` ${addr.postalCode}` : ''}
                        </p>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setShowAddressPicker(false)
                  onOpenNewAddressModal()
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-orange-500 bg-orange-50 py-2.5 text-xs font-bold text-orange-600 transition hover:bg-orange-100 active:scale-95 dark:bg-orange-950/30 dark:text-orange-400"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Alamat Baru</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
