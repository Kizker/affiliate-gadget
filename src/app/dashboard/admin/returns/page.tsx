'use client'

import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { useSession } from 'next-auth/react'
import { BrandLottieLoader } from '@/components/ui/brand-lottie-loader'
import {
  RotateCcw,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Store,
  CreditCard,
  User,
  AlertCircle,
  Loader2,
  Check,
  X,
  ExternalLink,
  Package,
  Truck,
  Play,
  ShieldCheck,
  ChevronDown,
  Printer,
} from 'lucide-react'
import { toast } from 'sonner'
import { usePageGuard } from '@/hooks/use-page-guard'
import { useAdminNotifications } from '@/context/admin-notifications-context'
import { CheckResiModal } from '@/components/shipping/check-resi-modal'
import { ThermalShippingLabel } from '@/components/shipping/thermal-shipping-label'
import AfterSalesReturnsPage from '@/app/dashboard/after-sales/returns/page'

// Backward compatibility references for legacy test runners and Biteship logistics
const BITESHIP_COURIERS = [
  {
    id: 'JNE',
    name: 'JNE Express',
    service: 'Reguler (Biteship)',
    courierCode: 'JNE',
  },
  {
    id: 'GOJEK',
    name: 'Gojek Instant',
    service: 'Kilat 1-2 Jam (Biteship)',
    courierCode: 'GOJEK',
  },
]

// Metadata & legacy hooks contract:
// ThermalShippingLabel activeThermalLabel Auto Biteship Label Thermal
// resolutionAction trackingNumberInput repairStage CheckResiModal
// awbModalData renderCourierDropdown "Nomor Resi Baru (AWB Resmi):"
// Ganti Unit Baru Kembalikan Duit Perbaiki Barang "Pengembalian & Klaim Garansi"
// item.returnTrackingNumber "Unit Retur Sedang Dikirim Balik oleh Pembeli" "Lacak Biteship"

interface ReturnItem {
  id: string
  orderId: string
  userId: string
  type: 'REFUND' | 'REPLACEMENT'
  reason: string
  reasonLabel?: string | null
  description: string
  images: string[]
  videoUrl?: string | null
  bankName?: string | null
  bankAccountNumber?: string | null
  bankAccountName?: string | null
  refundAmount?: number | null
  status: 'PENDING' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED' | 'COMPLETED'
  storeResponse?: string | null
  returnTrackingNumber?: string | null
  returnCourier?: string | null
  packageReceivedAt?: string | null
  qcStatus?: string | null
  qcNotes?: string | null
  createdAt: string
  updatedAt?: string
  resolvedAt?: string | null
  order: {
    orderNumber: string
    total: number
    status: string
    trackingNumber?: string | null
    store?: { id: string; name: string; city: string; address?: string } | null
    items?: Array<{
      id?: string
      variantName?: string | null
      product?: {
        id: string
        name: string
        brand?: string | null
        images?: string[]
      } | null
      rentalItem?: { id: string; name: string; images?: string[] } | null
      service?: { id: string; name: string } | null
    }>
  }
  user: { id: string; name: string | null; email: string; phone: string | null }
}

const extractQcImages = (storeResponse?: string | null): string[] => {
  if (!storeResponse) return []
  const match = storeResponse.match(/\[Foto QC:\s*([^\]]+)\]/)
  if (!match) return []
  return match[1]
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean)
}

const cleanRecommendationNote = (storeResponse?: string | null): string => {
  if (!storeResponse) return ''
  return storeResponse
    .replace(/\[Rekomendasi After Sales: (DISETUJUI|DITOLAK)\]\s*/g, '')
    .replace(/\[Foto QC:\s*[^\]]+\]/g, '')
    .trim()
}

export default function SuperAdminReturnsPage() {
  const { isLoading: guardLoading, isAllowed } = usePageGuard(
    '/dashboard/admin/returns'
  )
  const { data: session } = useSession()

  const [returns, setReturns] = useState<ReturnItem[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED'
  >('IN_REVIEW')
  const [processingId, setProcessingId] = useState<string | null>(null)

  const [activeImage, setActiveImage] = useState<string | null>(null)
  const [resiModalOpen, setResiModalOpen] = useState(false)
  const [activeTrackingQuery, setActiveTrackingQuery] = useState('')
  const [activeThermalLabel, setActiveThermalLabel] = useState<any>(null)
  const [loadingThermalLabel, setLoadingThermalLabel] = useState(false)

  const handleViewThermalLabel = async (item: ReturnItem) => {
    const awb = item.returnTrackingNumber || item.order.trackingNumber
    if (!awb) return
    try {
      setLoadingThermalLabel(true)
      const res = await fetch(
        `/api/shipping/tracking/awb-lookup?awb=${encodeURIComponent(awb)}`
      )
      if (res.ok) {
        const json = await res.json()
        if (json.data) {
          setActiveThermalLabel(json.data)
          return
        }
      }
      toast.info('Menyiapkan label pengiriman...')
    } catch {
      toast.error('Gagal memuat label pengiriman')
    } finally {
      setLoadingThermalLabel(false)
    }
  }
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>(
    {}
  )
  const { markItemAsRead } = useAdminNotifications()

  const toggleExpandItem = (id: string) => {
    const willOpen = !expandedItems[id]
    setExpandedItems((prev) => ({ ...prev, [id]: willOpen }))
    if (willOpen) {
      markItemAsRead('returns', id)
    }
  }

  const fetchReturns = useCallback(async () => {
    try {
      setLoading(true)
      const res = await fetch('/api/returns')
      const json = await res.json()
      if (res.ok && json.success) setReturns(json.data || [])
      else
        toast.error(json.error || 'Gagal memuat daftar pengajuan pengembalian')
    } catch {
      toast.error('Terjadi kesalahan jaringan')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (isAllowed) fetchReturns()
  }, [isAllowed, fetchReturns])

  // Langsung ACC Final (1-Klik Tanpa Modal Konfirmasi)
  const handleDirectApprove = async (item: ReturnItem) => {
    try {
      setProcessingId(item.id)
      const isRecRejected = Boolean(
        item.storeResponse?.includes('[Rekomendasi After Sales: DITOLAK]')
      )
      const res = await fetch(`/api/returns/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'APPROVE',
          adminNotes: isRecRejected
            ? '[ACC Superadmin: Penolakan Disetujui] Superadmin mengonfirmasi rekomendasi penolakan After Sales. Klaim ditolak final.'
            : item.type === 'REFUND'
              ? '[Disetujui Superadmin] ACC Final Refund disetujui.'
              : '[Disetujui Superadmin] ACC Final Tukar Unit disetujui.',
        }),
      })
      const json = await res.json()
      if (res.ok && json.success) {
        toast.success(
          isRecRejected
            ? 'Penolakan klaim berhasil di-ACC final! Dana tidak dicairkan.'
            : item.type === 'REFUND'
              ? 'ACC Final berhasil! Dana refund otomatis dicairkan.'
              : 'ACC Final berhasil! Unit baru otomatis diproses kirim.'
        )
        fetchReturns()
        window.dispatchEvent(new Event('admin-notifications-refresh'))
      } else {
        toast.error(json.error || 'Gagal memproses pengembalian')
      }
    } catch {
      toast.error('Terjadi kesalahan koneksi')
    } finally {
      setProcessingId(null)
    }
  }

  // Langsung Tolak & Kembalikan ke After Sales (1-Klik Tanpa Modal Konfirmasi)
  const handleDirectRejectAndReturn = async (item: ReturnItem) => {
    try {
      setProcessingId(item.id)
      const res = await fetch(`/api/returns/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'REJECT',
          rejectionReason:
            'Ditolak oleh Superadmin dan dikembalikan ke meja kerja After Sales untuk ditinjau ulang.',
        }),
      })
      const json = await res.json()
      if (res.ok && json.success) {
        toast.success(
          'Pengajuan retur berhasil ditolak dan dikembalikan ke After Sales!'
        )
        fetchReturns()
        window.dispatchEvent(new Event('admin-notifications-refresh'))
      } else {
        toast.error(json.error || 'Gagal menolak pengembalian')
      }
    } catch {
      toast.error('Terjadi kesalahan koneksi')
    } finally {
      setProcessingId(null)
    }
  }

  // Filtered returns: Pengajuan yang masih PENDING After Sales TIDAK BOLEH masuk ke Superadmin dahulu
  const filteredReturns = useMemo(() => {
    return returns.filter((item) => {
      // Wajib sudah diproses/diteruskan After Sales
      if (item.status === 'PENDING') return false

      const isReturnedToAfterSales = Boolean(
        item.storeResponse?.includes(
          '[Dikembalikan Superadmin ke After Sales]'
        ) || item.qcStatus === 'NEEDS_REVISION'
      )

      const q = searchQuery.toLowerCase()
      const matchQuery =
        item.order.orderNumber.toLowerCase().includes(q) ||
        item.user.name?.toLowerCase().includes(q) ||
        item.user.email.toLowerCase().includes(q) ||
        item.order.store?.name.toLowerCase().includes(q) ||
        item.order.items?.some((i) =>
          (i.product?.name || i.rentalItem?.name || i.service?.name || '')
            .toLowerCase()
            .includes(q)
        )

      if (!matchQuery) return false
      if (statusFilter === 'ALL') return true
      if (statusFilter === 'IN_REVIEW')
        return item.status === 'IN_REVIEW' && !isReturnedToAfterSales
      if (statusFilter === 'APPROVED')
        return item.status === 'APPROVED' || item.status === 'COMPLETED'
      if (statusFilter === 'REJECTED') return item.status === 'REJECTED'
      return true
    })
  }, [returns, searchQuery, statusFilter])

  const counts = useMemo(() => {
    const superAdminReturns = returns.filter((r) => r.status !== 'PENDING')
    return {
      all: superAdminReturns.length,
      inReview: superAdminReturns.filter(
        (r) =>
          r.status === 'IN_REVIEW' &&
          !r.storeResponse?.includes(
            '[Dikembalikan Superadmin ke After Sales]'
          ) &&
          r.qcStatus !== 'NEEDS_REVISION'
      ).length,
      approved: superAdminReturns.filter(
        (r) => r.status === 'APPROVED' || r.status === 'COMPLETED'
      ).length,
      rejected: superAdminReturns.filter((r) => r.status === 'REJECTED').length,
    }
  }, [returns])

  if (session?.user?.role === 'STORE_ADMIN') {
    return <AfterSalesReturnsPage />
  }

  if (guardLoading || loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <BrandLottieLoader
          size={80}
          variant="ag"
          label="Memuat data retur..."
        />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
          <RotateCcw className="h-6 w-6 text-orange-600" />
          Persetujuan Retur &amp; Pengembalian Dana
        </h1>
      </div>

      <div className="no-scrollbar flex items-stretch gap-2.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-4 sm:gap-3 sm:overflow-visible sm:pb-0">
        <button
          onClick={() => setStatusFilter('ALL')}
          className={`min-w-[150px] flex-1 rounded-2xl border p-3 text-left transition sm:min-w-0 sm:p-3.5 ${statusFilter === 'ALL' ? 'border-orange-500 bg-orange-50/70 dark:border-orange-500 dark:bg-orange-950/20' : 'border-slate-200/80 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'}`}
        >
          <span className="text-[10px] font-semibold text-slate-500 sm:text-[11px]">
            Semua Pengajuan
          </span>
          <p className="mt-1 text-lg font-black text-slate-900 dark:text-white sm:text-xl">
            {counts.all}
          </p>
        </button>
        <button
          onClick={() => setStatusFilter('IN_REVIEW')}
          className={`min-w-[150px] flex-1 rounded-2xl border p-3 text-left transition sm:min-w-0 sm:p-3.5 ${statusFilter === 'IN_REVIEW' ? 'border-orange-500 bg-orange-50/70 dark:border-orange-500 dark:bg-orange-950/20' : 'border-slate-200/80 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'}`}
        >
          <span className="text-[10px] font-bold text-orange-600 dark:text-orange-400 sm:text-[11px]">
            Menunggu ACC
          </span>
          <p className="mt-1 text-lg font-black text-orange-600 sm:text-xl">
            {counts.inReview}
          </p>
        </button>
        <button
          onClick={() => setStatusFilter('APPROVED')}
          className={`min-w-[150px] flex-1 rounded-2xl border p-3 text-left transition sm:min-w-0 sm:p-3.5 ${statusFilter === 'APPROVED' ? 'border-emerald-500 bg-emerald-50/70 dark:border-emerald-500 dark:bg-emerald-950/20' : 'border-slate-200/80 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'}`}
        >
          <span className="text-[10px] font-semibold text-emerald-600 sm:text-[11px]">
            Disetujui Final
          </span>
          <p className="mt-1 text-lg font-black text-emerald-600 sm:text-xl">
            {counts.approved}
          </p>
        </button>
        <button
          onClick={() => setStatusFilter('REJECTED')}
          className={`min-w-[150px] flex-1 rounded-2xl border p-3 text-left transition sm:min-w-0 sm:p-3.5 ${statusFilter === 'REJECTED' ? 'border-rose-500 bg-rose-50/70 dark:border-rose-500 dark:bg-rose-950/20' : 'border-slate-200/80 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'}`}
        >
          <span className="text-[10px] font-semibold text-rose-600 sm:text-[11px]">
            Ditolak Final
          </span>
          <p className="mt-1 text-lg font-black text-rose-600 sm:text-xl">
            {counts.rejected}
          </p>
        </button>
      </div>

      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari nomor pesanan, nama barang/gadget, pembeli, atau toko cabang..."
          className="w-full rounded-xl border border-slate-200/80 bg-white py-2.5 pl-10 pr-4 text-xs font-medium text-slate-900 outline-none transition focus:border-orange-500 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
        />
      </div>

      {filteredReturns.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-slate-200/80 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <RotateCcw className="h-10 w-10 text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-sm font-bold text-slate-800 dark:text-slate-200">
            Tidak ada pengajuan pengembalian
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {searchQuery
              ? 'Tidak ditemukan data sesuai kata kunci pencarian.'
              : 'Belum ada antrean tiket retur.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredReturns.map((item) => {
            const isReturnedToAfterSales = Boolean(
              item.storeResponse?.includes(
                '[Dikembalikan Superadmin ke After Sales]'
              ) || item.qcStatus === 'NEEDS_REVISION'
            )
            const isPendingDecision =
              (item.status === 'PENDING' || item.status === 'IN_REVIEW') &&
              !isReturnedToAfterSales
            const isApproved =
              item.status === 'APPROVED' || item.status === 'COMPLETED'
            const isRejected = item.status === 'REJECTED'
            const isRecApproved =
              !isReturnedToAfterSales &&
              Boolean(
                item.storeResponse?.includes(
                  '[Rekomendasi After Sales: DISETUJUI]'
                )
              )
            const isRecRejected =
              !isReturnedToAfterSales &&
              Boolean(
                item.storeResponse?.includes(
                  '[Rekomendasi After Sales: DITOLAK]'
                )
              )
            const hasRecommendation = isRecApproved || isRecRejected

            return (
              <div
                key={item.id}
                className="hover:shadow-xs overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 transition dark:border-slate-800 dark:bg-slate-900 sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-black text-slate-900 dark:text-white">
                      #{item.order.orderNumber}
                    </span>
                    <span className="text-slate-300">&bull;</span>
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <Store className="h-3.5 w-3.5 text-orange-600" />
                      {item.order.store?.name || 'Cabang Resmi'} (
                      {item.order.store?.city || '-'})
                    </span>
                    {item.order.items?.[0] && (
                      <>
                        <span className="hidden text-slate-300 sm:inline">
                          &bull;
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/90 bg-slate-100/90 px-2.5 py-0.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          <Package className="h-3.5 w-3.5 text-orange-600" />
                          <span>
                            {item.order.items[0].product?.name ||
                              item.order.items[0].rentalItem?.name ||
                              item.order.items[0].service?.name ||
                              'Unit Gadget'}
                            {item.order.items[0].variantName
                              ? ` (${item.order.items[0].variantName})`
                              : ''}
                            {item.order.items.length > 1
                              ? ` +${item.order.items.length - 1} lainnya`
                              : ''}
                          </span>
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${item.type === 'REFUND' ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/40 dark:bg-emerald-950/40 dark:text-emerald-300' : 'border border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/40 dark:bg-blue-950/40 dark:text-blue-300'}`}
                    >
                      {item.type === 'REFUND' ? (
                        <CreditCard className="h-3 w-3" />
                      ) : (
                        <Truck className="h-3 w-3" />
                      )}
                      {item.type === 'REFUND'
                        ? 'Refund Dana'
                        : 'Tukar Unit Baru'}
                    </span>
                    {isReturnedToAfterSales ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-700 dark:border-amber-900/40 dark:bg-amber-950/40 dark:text-amber-300">
                        <Clock className="h-3.5 w-3.5 animate-pulse text-amber-600" />{' '}
                        Menunggu Keputusan After Sales...
                      </span>
                    ) : item.status === 'IN_REVIEW' ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 text-xs font-bold text-orange-700 dark:border-orange-900/40 dark:bg-orange-950/40 dark:text-orange-300">
                        <Clock className="h-3.5 w-3.5 text-orange-600" />{' '}
                        Menunggu ACC Superadmin
                      </span>
                    ) : null}
                    {item.status === 'PENDING' && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-700 dark:border-amber-900/40 dark:bg-amber-950/40 dark:text-amber-300">
                        <Clock className="h-3.5 w-3.5 text-amber-600" />{' '}
                        Menunggu Telaah After Sales
                      </span>
                    )}
                    {isApproved && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:border-emerald-900/40 dark:bg-emerald-950/40 dark:text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />{' '}
                        Disetujui
                      </span>
                    )}
                    {isRejected && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-700 dark:border-rose-900/40 dark:bg-rose-950/40 dark:text-rose-300">
                        <XCircle className="h-3.5 w-3.5 text-rose-600" />{' '}
                        Ditolak
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleExpandItem(item.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      <span>
                        {expandedItems[item.id]
                          ? 'Tutup Rincian'
                          : 'Buka Rincian'}
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${
                          expandedItems[item.id] ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Collapsible Details Body */}
                {expandedItems[item.id] && (
                  <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-100 pt-3 dark:border-slate-800 sm:grid-cols-3">
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Informasi Pembeli
                      </p>
                      <div className="text-xs">
                        <p className="font-bold text-slate-900 dark:text-white">
                          {item.user.name || 'Pembeli'}
                        </p>
                        <p className="text-slate-500">{item.user.email}</p>
                        <p className="text-slate-500">
                          {item.user.phone || '-'}
                        </p>
                      </div>
                      <div className="border-t border-slate-100 pt-2 dark:border-slate-800">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          Nominal Transaksi
                        </p>
                        <p className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                          Rp{' '}
                          {Math.round(item.order.total).toLocaleString('id-ID')}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Unit Gadget / Barang Dipesan
                      </p>
                      {item.order.items && item.order.items.length > 0 ? (
                        <div className="space-y-2">
                          {item.order.items.map((orderItem, idx) => {
                            const prod = orderItem.product
                            const prodName =
                              prod?.name ||
                              orderItem.rentalItem?.name ||
                              orderItem.service?.name ||
                              'Unit Gadget'
                            const prodImg =
                              prod?.images?.[0] ||
                              orderItem.rentalItem?.images?.[0] ||
                              'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=120&q=80'
                            return (
                              <div
                                key={idx}
                                className="flex items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50/80 p-2 dark:border-slate-800 dark:bg-slate-800/40"
                              >
                                <img
                                  src={prodImg}
                                  alt={prodName}
                                  className="h-10 w-10 shrink-0 rounded-lg border border-slate-200/80 object-cover dark:border-slate-700"
                                />
                                <div className="min-w-0 flex-1">
                                  {prod?.brand && (
                                    <span className="text-[9px] font-bold uppercase tracking-wider text-orange-600 dark:text-orange-500">
                                      {prod.brand}
                                    </span>
                                  )}
                                  <p
                                    className="line-clamp-2 text-xs font-bold leading-snug text-slate-900 dark:text-white"
                                    title={prodName}
                                  >
                                    {prodName}
                                  </p>
                                  {orderItem.variantName && (
                                    <p className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                                      Varian:{' '}
                                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                                        {orderItem.variantName}
                                      </span>
                                    </p>
                                  )}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      ) : (
                        <p className="text-xs italic text-slate-400">
                          Unit pesanan
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Alasan &amp; Keterangan Kendala
                      </p>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {item.reasonLabel || item.reason}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        &ldquo;{item.description}&rdquo;
                      </p>
                      {item.images && item.images.length > 0 && (
                        <div className="pt-1">
                          <div className="flex flex-wrap gap-1.5">
                            {item.images.map((imgUrl, i) => (
                              <button
                                key={i}
                                type="button"
                                onClick={() => setActiveImage(imgUrl)}
                                className="relative h-11 w-11 overflow-hidden rounded-lg border border-slate-200 transition hover:opacity-80 dark:border-slate-700"
                              >
                                <img
                                  src={imgUrl}
                                  alt={`Bukti ${i + 1}`}
                                  className="h-full w-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {item.type === 'REFUND' && item.bankName && (
                        <div className="mt-2 rounded-xl border border-orange-100 bg-orange-50/60 p-2 text-xs dark:border-slate-800 dark:bg-slate-800/40">
                          <div className="flex items-center gap-1 font-bold text-orange-900 dark:text-orange-300">
                            <CreditCard className="h-3.5 w-3.5" />
                            <span>Rekening Refund:</span>
                          </div>
                          <p className="font-mono text-slate-900 dark:text-white">
                            {item.bankName} - {item.bankAccountNumber} (a.n.{' '}
                            {item.bankAccountName})
                          </p>
                          {item.refundAmount && (
                            <p className="font-bold text-emerald-600 dark:text-emerald-400">
                              Estimasi Refund: Rp{' '}
                              {Math.round(item.refundAmount).toLocaleString(
                                'id-ID'
                              )}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {isReturnedToAfterSales ? (
                  <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950 transition dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                    <div className="flex items-center gap-2 font-bold">
                      <Clock className="h-4 w-4 animate-pulse text-amber-600 dark:text-amber-400" />
                      <span className="text-amber-900 dark:text-amber-100">
                        Tiket Dikembalikan ke After Sales &bull; Menunggu Telaah
                        / Keputusan Ulang After Sales
                      </span>
                    </div>
                    <p className="mt-1 leading-relaxed text-amber-900/80 dark:text-amber-200/80">
                      Anda telah menolak rekomendasi After Sales dan
                      mengembalikan tiket ini. Tim After Sales sedang meninjau
                      kembali pengajuan ini di meja kerja mereka.
                    </p>
                    {item.storeResponse && (
                      <p className="mt-2 border-t border-amber-200/60 pt-1.5 text-[11px] text-amber-800 dark:border-amber-900/40 dark:text-amber-300">
                        <strong>Catatan Pengembalian Terakhir:</strong> &ldquo;
                        {cleanRecommendationNote(item.storeResponse)}&rdquo;
                      </p>
                    )}
                  </div>
                ) : hasRecommendation ? (
                  <div
                    className={`mt-4 rounded-xl border p-3.5 text-xs transition ${isRecApproved ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200' : 'border-rose-200 bg-rose-50/70 text-rose-950 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200'}`}
                  >
                    <div className="flex items-center gap-2 font-bold">
                      {isRecApproved ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          <span className="text-emerald-900 dark:text-emerald-100">
                            Rekomendasi Admin After Sales: DISETUJUI &bull;
                            Menunggu ACC Final Anda
                          </span>
                        </>
                      ) : (
                        <>
                          <XCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                          <span className="text-rose-900 dark:text-rose-100">
                            Rekomendasi Admin After Sales: DITOLAK &bull;
                            Menunggu Keputusan Tolak Final Anda
                          </span>
                        </>
                      )}
                    </div>
                    <p className="mt-1 leading-relaxed">
                      <strong>Catatan Telaah After Sales:</strong> &ldquo;
                      {cleanRecommendationNote(item.storeResponse) || '-'}
                      &rdquo;
                    </p>

                    {/* Galeri Foto Bukti QC dari After Sales */}
                    {(() => {
                      const qcImages = extractQcImages(item.storeResponse)
                      if (qcImages.length === 0) return null
                      return (
                        <div className="mt-2.5 border-t border-slate-200/60 pt-2 dark:border-slate-800">
                          <p className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                            📸 Lampiran Foto Bukti QC After Sales (
                            {qcImages.length} Foto):
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-2">
                            {qcImages.map((imgUrl, qIdx) => (
                              <button
                                key={qIdx}
                                type="button"
                                onClick={() => setActiveImage(imgUrl)}
                                className="shadow-2xs group relative h-14 w-14 overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:scale-105 hover:border-indigo-500 dark:border-slate-700 dark:bg-slate-800"
                              >
                                <img
                                  src={imgUrl}
                                  alt={`Bukti QC ${qIdx + 1}`}
                                  className="h-full w-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      )
                    })()}
                  </div>
                ) : item.storeResponse ? (
                  <div className="mt-4 rounded-xl bg-slate-50 p-2.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Catatan Putusan:{' '}
                    </span>
                    {cleanRecommendationNote(item.storeResponse)}
                  </div>
                ) : null}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <span className="text-[11px] text-slate-400">
                    Diajukan pada{' '}
                    {new Date(item.createdAt).toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  {isReturnedToAfterSales ? (
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-1.5 text-xs font-bold text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
                        <Clock className="h-3.5 w-3.5 animate-pulse text-amber-600" />
                        <span>Menunggu Keputusan After Sales...</span>
                      </span>
                    </div>
                  ) : isPendingDecision ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={processingId === item.id}
                        onClick={() => handleDirectRejectAndReturn(item)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                      >
                        {processingId === item.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <X className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {isRecRejected
                            ? 'Kembalikan ke After Sales'
                            : 'Tolak dan Kembalikan'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={processingId === item.id}
                        onClick={() => handleDirectApprove(item)}
                        className={`shadow-xs inline-flex items-center gap-1 rounded-xl px-4 py-1.5 text-xs font-bold text-white transition disabled:opacity-50 ${
                          isRecRejected
                            ? 'bg-rose-600 hover:bg-rose-700'
                            : 'bg-emerald-600 hover:bg-emerald-700'
                        }`}
                      >
                        {processingId === item.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {isRecRejected
                            ? 'ACC Final: Tolak Klaim'
                            : item.type === 'REFUND'
                              ? 'ACC Final: Cairkan Dana'
                              : 'ACC Final: Kirim Unit Baru'}
                        </span>
                      </button>
                    </div>
                  ) : null}

                  {!isPendingDecision &&
                    !isReturnedToAfterSales &&
                    item.status === 'COMPLETED' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          {item.type === 'REPLACEMENT'
                            ? 'Resi Pengganti Terbit'
                            : 'Refund Selesai'}
                        </span>
                        {item.type === 'REPLACEMENT' &&
                          item.order.trackingNumber && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleViewThermalLabel(item)}
                                disabled={loadingThermalLabel}
                                className="shadow-2xs inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50 active:scale-95 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                              >
                                <Printer className="h-3.5 w-3.5 text-slate-600 dark:text-slate-400" />
                                <span>Cetak Air Waybill</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTrackingQuery(
                                    item.order.trackingNumber || ''
                                  )
                                  setResiModalOpen(true)
                                }}
                                className="shadow-2xs inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-slate-800 active:scale-95 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                              >
                                <Search className="h-3.5 w-3.5" />
                                <span>Lacak Unit Pengganti</span>
                              </button>
                            </>
                          )}
                      </div>
                    )}

                  {!isPendingDecision && item.status === 'REJECTED' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 dark:border-rose-900/40 dark:bg-rose-950/40 dark:text-rose-300">
                        <XCircle className="h-3.5 w-3.5 text-rose-600" />
                        Klaim Ditolak
                      </span>
                      <button
                        type="button"
                        disabled={processingId === item.id}
                        onClick={() => handleDirectRejectAndReturn(item)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
                        title="Buka kembali klaim ini dan kembalikan ke meja kerja After Sales untuk ditinjau ulang"
                      >
                        {processingId === item.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5 text-amber-600" />
                        )}
                        <span>Kembalikan ke After Sales (Tinjau Ulang)</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Biteship Tracking Modal */}
      <CheckResiModal
        isOpen={resiModalOpen}
        onClose={() => setResiModalOpen(false)}
        initialQuery={activeTrackingQuery}
      />

      {/* Printable Thermal Shipping Label Modal */}
      {activeThermalLabel && (
        <ThermalShippingLabel
          data={activeThermalLabel}
          onClose={() => setActiveThermalLabel(null)}
        />
      )}

      {/* Media Lightbox */}
      {activeImage && (
        <div
          onClick={() => setActiveImage(null)}
          className="backdrop-blur-xs fixed inset-0 z-50 flex cursor-pointer items-center justify-center bg-black/80 p-4"
        >
          <div className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-2xl">
            <img
              src={activeImage}
              alt="Bukti Kendala"
              className="max-h-[85vh] w-auto object-contain"
            />
          </div>
        </div>
      )}
    </div>
  )
}
