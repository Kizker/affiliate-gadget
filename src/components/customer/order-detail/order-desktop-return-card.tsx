'use client'

import React, { useState, useEffect } from 'react'
import Link from 'next/link'
import {
  Wrench,
  CreditCard,
  RotateCcw,
  Check,
  X,
  Play,
  Clock,
  Search,
  CheckCircle2,
  XCircle,
  Truck,
  Package,
  MessageSquare,
  MapPin,
  Copy,
  Printer,
  Loader2,
} from 'lucide-react'
import { toast } from 'sonner'
import { ProductGalleryLightbox } from '@/components/gadget/product-gallery-lightbox'
import { formatCustomerRejectionNote } from '@/lib/order-return-utils'
import {
  OrderData,
  OrderReturnRequest,
  formatPrice,
} from './order-detail-types'

interface OrderDesktopReturnCardProps {
  order: OrderData
  latestReturnRequest: OrderReturnRequest
  returnTrackingNumber: string
  setReturnTrackingNumber: (val: string) => void
  returnCourier?: string
  setReturnCourier?: (val: string) => void
  handleSaveReturnTracking: () => void
  isSavingReturnTracking: boolean
  onOpenResiModal: (waybill: string, courier: string) => void
  onViewThermalLabel?: () => void
  viewingThermalLabel?: boolean
}

export function OrderDesktopReturnCard({
  order,
  latestReturnRequest,
  returnTrackingNumber,
  setReturnTrackingNumber,
  returnCourier = 'JNE',
  setReturnCourier,
  handleSaveReturnTracking,
  isSavingReturnTracking,
  onOpenResiModal,
  onViewThermalLabel,
  viewingThermalLabel,
}: OrderDesktopReturnCardProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const isRepair = Boolean(
    latestReturnRequest.storeResponse?.includes('[SEDANG_DIPERBAIKI]') ||
    latestReturnRequest.storeResponse?.includes('[PERBAIKAN_SELESAI]')
  )
  const isRefund = latestReturnRequest.type === 'REFUND'
  const isReplacementShipped =
    latestReturnRequest.status === 'COMPLETED' && !isRefund
  const replacementWaybill =
    latestReturnRequest.returnTrackingNumber || order.trackingNumber || ''
  const replacementCourier =
    latestReturnRequest.returnCourier || order.courierCode || 'JNE'

  const rawEvidenceImages = Array.isArray(latestReturnRequest.images)
    ? latestReturnRequest.images.filter(Boolean)
    : []
  const evidencePhotos = rawEvidenceImages.filter(
    (u) => !/\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(u)
  )
  const evidenceVideos = Array.from(
    new Set([
      ...rawEvidenceImages.filter((u) =>
        /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(u)
      ),
      ...(latestReturnRequest.videoUrl ? [latestReturnRequest.videoUrl] : []),
    ])
  )
  const allEvidenceMedia = [...evidencePhotos, ...evidenceVideos]

  const [shipmentLoading, setShipmentLoading] = useState(false)
  const [shipmentStatusLabel, setShipmentStatusLabel] = useState<string>('')
  const [shipmentCheckpoints, setShipmentCheckpoints] = useState<
    Array<{
      id: string
      status: string
      description: string
      location: string
      timestamp: string
    }>
  >([])

  useEffect(() => {
    if (!isReplacementShipped || !replacementWaybill) return
    let cancelled = false
    setShipmentLoading(true)
    fetch(
      `/api/shipping/tracking/awb-lookup?awb=${encodeURIComponent(replacementWaybill)}`,
      { cache: 'no-store' }
    )
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return
        if (json?.success && json?.data) {
          setShipmentStatusLabel(json.data.statusLabel || '')
          setShipmentCheckpoints(
            Array.isArray(json.data.checkpoints) ? json.data.checkpoints : []
          )
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setShipmentLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [isReplacementShipped, replacementWaybill])

  return (
    <div className="shadow-2xs mb-6 overflow-hidden rounded-3xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900">
      {/* Header: Title, Date & Single Clean Status Badge */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/50 p-4 dark:border-slate-800/80 dark:bg-slate-800/30 sm:p-5">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
              latestReturnRequest.status === 'APPROVED' ||
              latestReturnRequest.status === 'COMPLETED'
                ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                : latestReturnRequest.status === 'REJECTED'
                  ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400'
                  : latestReturnRequest.status === 'IN_REVIEW'
                    ? isRepair
                      ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {isRepair ? (
              <Wrench className="h-5 w-5" />
            ) : isRefund ? (
              <CreditCard className="h-5 w-5" />
            ) : (
              <RotateCcw className="h-5 w-5" />
            )}
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-950 dark:text-white sm:text-base">
              {isRepair
                ? 'Servis & Perbaikan Unit (Garansi)'
                : isRefund
                  ? 'Pengembalian Dana (Refund)'
                  : 'Penggantian Unit Baru'}
            </h3>
            <p className="text-[11px] text-slate-400">
              Diajukan pada{' '}
              {new Date(latestReturnRequest.createdAt).toLocaleDateString(
                'id-ID',
                {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                }
              )}
            </p>
          </div>
        </div>

        {/* Status Pill Badge */}
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
            latestReturnRequest.status === 'APPROVED' ||
            latestReturnRequest.status === 'COMPLETED'
              ? 'border-slate-200 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              : latestReturnRequest.status === 'REJECTED'
                ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
                : latestReturnRequest.status === 'IN_REVIEW' && isRepair
                  ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200'
                  : 'border-slate-200 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              latestReturnRequest.status === 'APPROVED' ||
              latestReturnRequest.status === 'COMPLETED'
                ? 'bg-slate-700 dark:bg-slate-300'
                : latestReturnRequest.status === 'REJECTED'
                  ? 'bg-rose-500'
                  : 'bg-amber-500'
            }`}
          />
          {latestReturnRequest.status === 'APPROVED'
            ? 'Pengajuan Disetujui'
            : latestReturnRequest.status === 'COMPLETED'
              ? isRefund
                ? 'Refund Berhasil'
                : isRepair
                  ? 'Perbaikan Selesai & Dikirim'
                  : 'Unit Baru Dikirim'
              : latestReturnRequest.status === 'REJECTED'
                ? 'Pengajuan Ditolak'
                : latestReturnRequest.status === 'IN_REVIEW'
                  ? isRepair
                    ? 'Sedang Diperbaiki Teknisi'
                    : 'Sedang Ditinjau'
                  : 'Menunggu Verifikasi Toko'}
        </span>
      </div>

      {/* Body Content: Stepper & Flat Information Rows */}
      <div className="space-y-4 p-4 sm:p-6">
        {/* 3-Step Visual Progress Stepper */}
        <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
          <div className="relative flex items-center justify-between">
            <div className="absolute left-8 right-8 top-3 h-0.5 bg-slate-200 dark:bg-slate-700" />
            <div
              className="absolute left-8 top-3 h-0.5 bg-slate-800 transition-all duration-500 dark:bg-slate-200"
              style={{
                width:
                  latestReturnRequest.status === 'COMPLETED'
                    ? 'calc(100% - 4rem)'
                    : latestReturnRequest.status === 'APPROVED'
                      ? '50%'
                      : '0%',
              }}
            />

            {/* Step 1: Diajukan */}
            <div className="relative z-10 flex flex-col items-center gap-1">
              <div className="shadow-xs flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900">
                <Check className="h-3 w-3 stroke-[3]" />
              </div>
              <span className="text-[10px] font-bold text-slate-800 dark:text-slate-200">
                Diajukan
              </span>
            </div>

            {/* Step 2: Verifikasi / Pengerjaan Toko */}
            <div className="relative z-10 flex flex-col items-center gap-1">
              <div
                className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                  latestReturnRequest.status === 'APPROVED' ||
                  latestReturnRequest.status === 'COMPLETED'
                    ? 'shadow-xs bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
                    : latestReturnRequest.status === 'REJECTED'
                      ? 'shadow-xs bg-rose-500 text-white'
                      : 'animate-pulse border-2 border-slate-800 bg-white text-slate-800 dark:border-slate-200 dark:bg-slate-900 dark:text-white'
                }`}
              >
                {latestReturnRequest.status === 'APPROVED' ||
                latestReturnRequest.status === 'COMPLETED' ? (
                  <Check className="h-3 w-3 stroke-[3]" />
                ) : latestReturnRequest.status === 'REJECTED' ? (
                  <X className="h-3 w-3 stroke-[3]" />
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-800 dark:bg-slate-200" />
                )}
              </div>
              <span className="text-[10px] font-bold text-slate-800 dark:text-slate-200">
                {latestReturnRequest.status === 'REJECTED'
                  ? 'Ditolak'
                  : isRepair
                    ? latestReturnRequest.status === 'IN_REVIEW'
                      ? 'Sedang Diservis'
                      : 'Perbaikan'
                    : 'Verifikasi'}
              </span>
            </div>

            {/* Step 3: Selesai */}
            <div className="relative z-10 flex flex-col items-center gap-1">
              <div
                className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                  latestReturnRequest.status === 'COMPLETED'
                    ? 'shadow-xs bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
                    : 'border-2 border-slate-200 bg-white text-slate-300 dark:border-slate-700 dark:bg-slate-900'
                }`}
              >
                {latestReturnRequest.status === 'COMPLETED' ? (
                  <Check className="h-3 w-3 stroke-[3]" />
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
                )}
              </div>
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                {isRefund
                  ? 'Refund Cair'
                  : isRepair
                    ? 'Unit Dikirim'
                    : 'Unit Baru Dikirim'}
              </span>
            </div>
          </div>
        </div>

        {/* Flat Information Breakdown (disembunyikan saat unit pengganti sudah dikirim agar langsung tampilkan riwayat perjalanan paket) */}
        {!isReplacementShipped && (
          <div className="space-y-2.5 text-xs">
            {/* Kendala */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2.5 dark:border-slate-800">
              <span className="shrink-0 text-slate-400">Kendala:</span>
              <div className="text-right">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                  {latestReturnRequest.reasonLabel ||
                    latestReturnRequest.reason}
                </span>
              </div>
            </div>

            {/* Rekening Refund (if REFUND) */}
            {latestReturnRequest.type === 'REFUND' && (
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2.5 dark:border-slate-800">
                <span className="shrink-0 text-slate-400">
                  Rekening Refund:
                </span>
                <div className="text-right">
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {latestReturnRequest.bankName} •{' '}
                    {latestReturnRequest.bankAccountNumber}
                  </span>
                  <p className="text-[11px] text-slate-400">
                    a.n. {latestReturnRequest.bankAccountName}
                  </p>
                </div>
              </div>
            )}

            {/* Total Nilai Refund */}
            {latestReturnRequest.refundAmount && (
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2.5 dark:border-slate-800">
                <span className="shrink-0 font-semibold text-slate-600 dark:text-slate-300">
                  Total Refund:
                </span>
                <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                  {formatPrice(latestReturnRequest.refundAmount)}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Bukti Unboxing / Kerusakan (Foto & Video yang Bisa Di-play) */}
        {!isReplacementShipped && allEvidenceMedia.length > 0 && (
          <div className="rounded-xl border border-slate-200/70 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-800/30">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Bukti Unboxing / Kerusakan:
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {evidencePhotos.map((imgUrl, idx) => (
                <button
                  key={`photo-${idx}`}
                  type="button"
                  onClick={() => setLightboxIndex(idx)}
                  aria-label={`Lihat bukti foto ${idx + 1} layar penuh`}
                  className="group relative h-14 w-14 overflow-hidden rounded-xl border border-slate-200 transition hover:opacity-85 active:scale-95 dark:border-slate-700"
                >
                  <img
                    src={imgUrl}
                    alt={`Bukti ${idx + 1}`}
                    className="h-full w-full object-cover transition group-hover:scale-105"
                  />
                </button>
              ))}

              {evidenceVideos.map((_, vIdx) => {
                const targetIdx = evidencePhotos.length + vIdx
                return (
                  <button
                    key={`video-${vIdx}`}
                    type="button"
                    onClick={() => setLightboxIndex(targetIdx)}
                    aria-label={`Putar video bukti unboxing ${vIdx + 1}`}
                    className="flex h-14 w-20 cursor-pointer items-center justify-center gap-1 rounded-xl border border-orange-300 bg-slate-900 text-white transition hover:bg-slate-800 active:scale-95"
                  >
                    <Play className="h-4 w-4 fill-orange-400 text-orange-400" />
                    <span className="text-[10px] font-bold">
                      {evidenceVideos.length > 1
                        ? `Video ${vIdx + 1}`
                        : 'Video'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {latestReturnRequest.status === 'IN_REVIEW' &&
          (latestReturnRequest.returnTrackingNumber ? (
            latestReturnRequest.packageReceivedAt ||
            latestReturnRequest.storeResponse?.includes(
              '[Paket Fisik Tiba di Cabang]'
            ) ? (
              <div className="space-y-2.5 rounded-2xl border border-indigo-200/90 bg-indigo-50/70 p-4 text-xs text-indigo-950 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-indigo-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-indigo-950 dark:text-indigo-100">
                    <CheckCircle2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    <span>
                      Paket Telah Tiba di Cabang &bull; Sedang Pemeriksaan Fisik
                      (QC)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-bold text-indigo-800 dark:border-indigo-800 dark:bg-slate-900 dark:text-indigo-200">
                      SEDANG QC FISIK
                    </span>
                  </div>
                </div>
                <p className="text-[11px] leading-relaxed text-indigo-900/90 dark:text-indigo-200/90">
                  Paket fisik retur telah sampai di{' '}
                  {order.store?.name || 'toko cabang'}. Teknisi saat ini sedang
                  melakukan verifikasi fisik unit dan pengujian fungsi garansi
                  sebelum memproses{' '}
                  {isRefund
                    ? 'pencairan refund'
                    : 'pengiriman unit baru pengganti'}
                  .
                </p>
                {latestReturnRequest.qcNotes && (
                  <div className="rounded-xl border border-indigo-200/60 bg-white/70 p-2.5 text-[10.5px] text-slate-700 dark:bg-slate-900/60 dark:text-slate-300">
                    <span className="font-bold text-indigo-900 dark:text-indigo-300">
                      Catatan Teknisi Cabang:{' '}
                    </span>
                    <span className="italic">
                      &ldquo;{latestReturnRequest.qcNotes}&rdquo;
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5 rounded-2xl border border-blue-200/90 bg-blue-50/70 p-4 text-xs text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-blue-950 dark:text-blue-100">
                    <Truck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span>Unit Rusak Sedang Dikirim Balik ke Toko Cabang</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 font-mono text-xs font-bold text-blue-900 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-200">
                      {latestReturnRequest.returnCourier || 'JNE'} —{' '}
                      {latestReturnRequest.returnTrackingNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenResiModal(
                          latestReturnRequest.returnTrackingNumber!,
                          latestReturnRequest.returnCourier || 'JNE'
                        )
                      }
                      className="shadow-2xs inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-blue-700 active:scale-95"
                    >
                      <Search className="h-3.5 w-3.5" />
                      <span>Lacak Resi (Biteship)</span>
                    </button>
                  </div>
                </div>
                <p className="text-[11px] leading-relaxed text-blue-800/90 dark:text-blue-300/90">
                  Paket fisik saat ini sedang dalam perjalanan menuju toko
                  cabang ({order.store?.name || 'Toko Cabang'}). Tim After Sales
                  & teknisi toko akan segera melakukan pengecekan fisik (QC)
                  setelah paket tiba di toko sebelum memproses{' '}
                  {isRefund
                    ? 'pencairan refund'
                    : 'pengiriman unit baru pengganti'}
                  .
                </p>
              </div>
            )
          ) : isRepair ? (
            <div className="space-y-2 rounded-xl border border-amber-200/80 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              <div className="flex items-center gap-2 font-bold text-amber-950 dark:text-amber-100">
                <Wrench className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>Tahap 1: Unit Sedang Diperbaiki oleh Teknisi Toko</span>
              </div>
              <p className="text-[11px] leading-relaxed text-amber-800/90 dark:text-amber-300/90">
                {latestReturnRequest.storeResponse?.replace(
                  /\[SEDANG_DIPERBAIKI\]\s*/g,
                  ''
                ) ||
                  'Unit Anda telah diterima di service center toko cabang dan saat ini sedang ditangani oleh teknisi spesialis. Setelah perbaikan selesai, unit akan segera dikirimkan kembali ke alamat Anda dilengkapi nomor resi pelacakan live.'}
              </p>
              <div className="flex items-center gap-1.5 pt-1 text-[10.5px] font-semibold text-amber-700 dark:text-amber-400">
                <Clock className="h-3.5 w-3.5" />
                <span>
                  Status Live: Dalam antrean / pengerjaan servis teknisi
                </span>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300">
              <Search className="h-4 w-4 shrink-0 text-slate-500" />
              <p className="leading-snug">
                Tim After Sales sedang memeriksa foto/video unboxing dan detail
                kendala produk Anda.
              </p>
            </div>
          ))}

        {latestReturnRequest.status === 'APPROVED' && (
          <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
              <CheckCircle2 className="h-4 w-4 text-slate-600 dark:text-slate-400" />
              <span>Pengajuan Retur Disetujui — Silakan Kirim Unit Rusak</span>
            </div>
            {latestReturnRequest.storeResponse && (
              <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                {latestReturnRequest.storeResponse}
              </p>
            )}

            {/* Kartu Alamat Toko Cabang Tujuan Retur Fisik */}
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-200">
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                <MapPin className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                <span>Alamat Toko Cabang Tujuan Pengembalian Unit</span>
              </div>
              <div className="mt-2 space-y-1">
                <p className="font-bold text-slate-900 dark:text-white">
                  {order.store?.name || 'Toko Cabang Affiliate Gadget'}
                </p>
                <p className="leading-relaxed text-slate-600 dark:text-slate-300">
                  {order.store?.address || 'Alamat fisik toko cabang pengirim'}
                  {order.store?.city ? `, ${order.store.city}` : ''}
                </p>
                {order.store?.phone && (
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Kontak Penerima / CS: {order.store.phone}
                  </p>
                )}
              </div>
              <p className="mt-2 text-[10.5px] italic text-slate-500 dark:text-slate-400">
                *Kemas gadget dengan rapi dan aman (bubble wrap) beserta seluruh
                dus dan aksesoris bawaan asli.
              </p>
            </div>

            {/* Kartu Resi Pengembalian Resmi (Cashless Drop-Off) atau Form Input Fallback */}
            {latestReturnRequest.returnTrackingNumber ? (
              <div className="shadow-2xs rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Truck className="h-4 w-4 text-slate-700 dark:text-slate-300" />
                    <span className="font-bold text-slate-900 dark:text-white">
                      Resi Pengembalian Resmi (Cashless / Drop-Off)
                    </span>
                  </div>
                  <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    Gratis / Tercover Escrow
                  </span>
                </div>

                <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <span className="text-[11px] text-slate-400">
                      Ekspedisi &amp; No. Resi (AWB):
                    </span>
                    <div className="mt-0.5 flex items-center gap-2">
                      <span className="font-mono text-base font-black tracking-wider text-slate-900 dark:text-white">
                        {latestReturnRequest.returnCourier || 'JNE'} —{' '}
                        {latestReturnRequest.returnTrackingNumber}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(
                            latestReturnRequest.returnTrackingNumber!
                          )
                          toast.success('Nomor resi retur berhasil disalin!')
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        <Copy className="h-3 w-3" />
                        <span>Salin</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {onViewThermalLabel && (
                      <button
                        type="button"
                        onClick={onViewThermalLabel}
                        disabled={viewingThermalLabel}
                        className="shadow-2xs inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-50 active:scale-95 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      >
                        <Printer className="h-3.5 w-3.5 text-slate-600 dark:text-slate-400" />
                        <span>
                          {viewingThermalLabel
                            ? 'Menyiapkan...'
                            : 'Cetak Air Waybill (Label Retur)'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onOpenResiModal(
                          latestReturnRequest.returnTrackingNumber!,
                          latestReturnRequest.returnCourier || 'JNE'
                        )
                      }
                      className="shadow-2xs inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-slate-800 active:scale-95 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                    >
                      <Search className="h-3.5 w-3.5" />
                      <span>Lacak Pengiriman Balik (Live)</span>
                    </button>
                  </div>
                </div>

                <div className="mt-3 rounded-lg border border-slate-200/70 bg-slate-50/70 p-2.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Instruksi Penyerahan Paket ke Kurir:
                  </p>
                  <p className="mt-0.5 leading-relaxed">
                    Tunjukkan nomor resi ini ke kurir atau petugas gerai{' '}
                    <strong>
                      {latestReturnRequest.returnCourier || 'JNE'}
                    </strong>{' '}
                    terdekat (atau cetak label air waybill untuk ditempelkan
                    pada paket). Ongkos kirim pengembalian otomatis
                    dipotong/dicover dari proteksi transaksi garansi, Anda{' '}
                    <strong>TIDAK PERLU</strong> membayar biaya kirim secara
                    tunai di counter.
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-orange-200/80 bg-orange-50/60 p-3.5 dark:border-orange-900/60 dark:bg-orange-950/30">
                <div className="flex items-center gap-2 font-bold text-orange-950 dark:text-orange-100">
                  <Truck className="h-4 w-4 text-orange-600" />
                  <span>Input Resi Pengiriman Balik Unit Rusak</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                  Setelah menyerahkan paket ke kurir, pilih ekspedisi dan simpan
                  nomor resi pengiriman di bawah:
                </p>
                <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <select
                    value={returnCourier || 'JNE'}
                    onChange={(e) => setReturnCourier?.(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-orange-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white sm:w-36"
                  >
                    <option value="JNE">JNE Express</option>
                    <option value="J&T">J&T Express</option>
                    <option value="SICEPAT">SiCepat</option>
                    <option value="GOJEK">Gojek Instant</option>
                    <option value="GRAB">Grab Express</option>
                    <option value="ANTERAJA">Anteraja</option>
                    <option value="POS">Pos Indonesia</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Ketik nomor resi pengiriman balik..."
                    value={returnTrackingNumber}
                    onChange={(e) => setReturnTrackingNumber(e.target.value)}
                    className="w-full flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-orange-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    onClick={handleSaveReturnTracking}
                    disabled={
                      isSavingReturnTracking || !returnTrackingNumber.trim()
                    }
                    className="w-full rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-orange-700 disabled:opacity-50 sm:w-auto"
                  >
                    {isSavingReturnTracking ? 'Menyimpan...' : 'Kirim Resi'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {latestReturnRequest.status === 'REJECTED' && (
          <div className="space-y-2.5 rounded-2xl border border-rose-200/80 bg-rose-50/70 p-4 text-xs dark:border-rose-900/50 dark:bg-rose-950/30">
            <div className="flex items-start gap-2.5">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <div className="flex-1">
                <p className="font-bold text-rose-950 dark:text-rose-100">
                  Pengajuan Retur Ditolak
                </p>
                <p className="mt-1 leading-relaxed text-rose-800/90 dark:text-rose-300/90">
                  {formatCustomerRejectionNote(
                    latestReturnRequest.storeResponse,
                    latestReturnRequest.qcNotes
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-rose-200/60 pt-2.5 text-[11px] text-rose-800/80 dark:border-rose-900/40 dark:text-rose-300/80">
              <span>
                Butuh konsultasi lebih lanjut terkait hasil penolakan garansi
                ini?
              </span>
              <Link
                href={`/dashboard/customer/chat?orderId=${order.id}&storeId=${order.store?.id || ''}&type=after_sales`}
                className="inline-flex items-center gap-1 font-bold text-orange-600 hover:underline dark:text-orange-500"
              >
                <span>Chat Toko &rarr;</span>
              </Link>
            </div>
          </div>
        )}

        {latestReturnRequest.status === 'COMPLETED' &&
          (isRefund ? (
            <div className="space-y-2 rounded-xl border border-emerald-200/80 bg-emerald-50/80 p-3.5 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
              <div className="flex items-center gap-2 font-bold text-emerald-950 dark:text-emerald-100">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>Pengembalian Dana Selesai</span>
              </div>
              <p className="text-[11px] leading-relaxed text-emerald-800/90 dark:text-emerald-300/90">
                Dana sebesar{' '}
                <strong className="font-semibold text-emerald-950 dark:text-emerald-100">
                  {formatPrice(latestReturnRequest.refundAmount || order.total)}
                </strong>{' '}
                telah dikembalikan ke rekening tujuan (
                {latestReturnRequest.bankName
                  ? `${latestReturnRequest.bankName} - ${latestReturnRequest.bankAccountNumber}`
                  : 'rekening terdaftar'}
                ).
              </p>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-slate-200/70 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900">
              {/* Baris Resi Ringkas */}
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Truck className="h-3.5 w-3.5 shrink-0 text-orange-500" />
                  <span className="shrink-0 text-xs font-bold uppercase text-slate-800 dark:text-slate-100">
                    {replacementCourier}
                  </span>
                  {replacementWaybill && (
                    <>
                      <span className="text-slate-300 dark:text-slate-600">
                        •
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(replacementWaybill)
                          toast.success('Nomor resi berhasil disalin!')
                        }}
                        className="inline-flex min-w-0 cursor-pointer items-center gap-1 font-mono text-xs font-semibold text-slate-600 hover:text-orange-600 dark:text-slate-300"
                      >
                        <span className="truncate">{replacementWaybill}</span>
                        <Copy className="h-3 w-3 shrink-0 text-slate-400" />
                      </button>
                    </>
                  )}
                </div>
                {shipmentStatusLabel && (
                  <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                    {shipmentStatusLabel}
                  </span>
                )}
              </div>

              {/* Timeline Perjalanan Paket */}
              {shipmentLoading ? (
                <div className="flex items-center justify-center gap-2 py-4 text-xs text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin text-orange-500" />
                  <span>Memuat perjalanan paket...</span>
                </div>
              ) : shipmentCheckpoints.length > 0 ? (
                <div className="space-y-2.5">
                  {[...shipmentCheckpoints].reverse().map((cp, idx) => {
                    const isLatest = idx === 0
                    return (
                      <div key={cp.id || idx} className="relative flex gap-2.5">
                        <div className="flex flex-col items-center">
                          <span
                            className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                              isLatest
                                ? 'bg-emerald-500 ring-4 ring-emerald-500/15'
                                : 'bg-slate-300 dark:bg-slate-600'
                            }`}
                          />
                          {idx < shipmentCheckpoints.length - 1 && (
                            <span className="my-0.5 w-px flex-1 bg-slate-200 dark:bg-slate-700" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 pb-1">
                          <p
                            className={`text-xs leading-snug ${
                              isLatest
                                ? 'font-bold text-slate-900 dark:text-white'
                                : 'font-medium text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {cp.description}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10.5px] text-slate-400">
                            {cp.location && <span>{cp.location}</span>}
                            {cp.timestamp && (
                              <span>
                                {new Date(cp.timestamp).toLocaleString(
                                  'id-ID',
                                  {
                                    day: 'numeric',
                                    month: 'short',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  }
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="flex gap-2.5">
                  <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-orange-500 ring-4 ring-orange-500/15" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Unit baru diserahkan ke kurir {replacementCourier}
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-slate-400">
                      Menunggu pembaruan lokasi dari ekspedisi
                    </p>
                  </div>
                </div>
              )}
            </div>
          ))}

        {/* Live Chat Purna Jual Bar (disembunyikan saat unit pengganti sudah dikirim agar simpel) */}
        {!isReplacementShipped && (
          <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <span className="min-w-0 truncate whitespace-nowrap text-[11px] text-slate-500">
              Perlu bantuan klaim?
            </span>
            <Link
              href={`/dashboard/customer/chat?orderId=${order.id}&storeId=${order.store?.id || ''}&type=after_sales`}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-orange-200 bg-orange-50/70 px-3 py-1.5 text-xs font-bold text-orange-600 transition hover:bg-orange-100 dark:border-orange-900/50 dark:bg-orange-950/30 dark:text-orange-400"
            >
              <MessageSquare className="h-3.5 w-3.5 text-orange-600 dark:text-orange-500" />
              <span>Chat Toko</span>
            </Link>
          </div>
        )}
      </div>

      {/* Fullscreen Lightbox Preview (sama dengan halaman detail produk) */}
      <ProductGalleryLightbox
        isOpen={lightboxIndex !== null}
        onClose={() => setLightboxIndex(null)}
        images={allEvidenceMedia}
        videoUrls={evidenceVideos}
        initialIndex={lightboxIndex ?? 0}
        productName={
          isRefund ? 'Bukti Pengembalian Dana' : 'Bukti Penggantian Unit'
        }
        variantName={
          latestReturnRequest.reasonLabel ||
          latestReturnRequest.reason ||
          undefined
        }
      />
    </div>
  )
}
