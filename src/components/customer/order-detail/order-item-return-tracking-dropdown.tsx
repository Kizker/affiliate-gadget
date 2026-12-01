'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import {
  ChevronDown,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Clock,
  Truck,
  CreditCard,
  Wrench,
  Package,
  Search,
  Copy,
  Check,
  MapPin,
  Play,
  Printer,
  MessageCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { formatPrice } from './order-detail-types'

export interface OrderItemReturnTrackingDropdownProps {
  matchedReturn: {
    id?: string
    status: string
    type?: string | null
    reason?: string | null
    reasonLabel?: string | null
    description?: string | null
    images?: string[]
    refundAmount?: number | null
    bankName?: string | null
    bankAccountNumber?: string | null
    bankAccountName?: string | null
    returnCourier?: string | null
    returnTrackingNumber?: string | null
    storeResponse?: string | null
    createdAt?: string | Date | null
    packageReceivedAt?: string | Date | null
    qcNotes?: string | null
  }
  order: {
    id: string
    orderNumber: string
    total: number
    store?: {
      id?: string
      name?: string
      address?: string
      city?: string
      phone?: string | null
    } | null
    courierCode?: string | null
    trackingNumber?: string | null
  }
  storeName?: string
  onOpenResiModal?: (waybill: string, courier: string) => void
  onViewThermalLabel?: () => void
  viewingThermalLabel?: boolean
  onSaveReturnTracking?: (
    courier: string,
    trackingNumber: string
  ) => Promise<void>
  isSavingReturnTracking?: boolean
}

export function OrderItemReturnTrackingDropdown({
  matchedReturn,
  order,
  storeName,
  onOpenResiModal,
  onViewThermalLabel,
  viewingThermalLabel,
  onSaveReturnTracking,
  isSavingReturnTracking = false,
}: OrderItemReturnTrackingDropdownProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [copiedResi, setCopiedResi] = useState(false)
  const [localCourier, setLocalCourier] = useState(
    matchedReturn.returnCourier || 'JNE'
  )
  const [localTrackingNumber, setLocalTrackingNumber] = useState(
    matchedReturn.returnTrackingNumber || ''
  )

  const isRefund =
    matchedReturn.type === 'REFUND' ||
    String(matchedReturn.reason || '')
      .toLowerCase()
      .includes('refund') ||
    String(matchedReturn.reasonLabel || '')
      .toLowerCase()
      .includes('refund')
  const isRepair = Boolean(
    matchedReturn.storeResponse?.includes('[SEDANG_DIPERBAIKI]') ||
    matchedReturn.storeResponse?.includes('[PERBAIKAN_SELESAI]')
  )

  const actionText = isRefund
    ? 'Refund'
    : matchedReturn.type === 'REPLACEMENT'
      ? 'Tukar Unit'
      : isRepair
        ? 'Perbaikan'
        : 'Retur'

  const statusMeta = (() => {
    switch (matchedReturn.status) {
      case 'PENDING':
        return {
          title: `Menunggu Verifikasi ${actionText}`,
          subtitle: 'Pengajuan sedang ditinjau tim purna jual toko',
          badgeClass:
            'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60',
          dotClass: 'bg-amber-500',
        }
      case 'IN_REVIEW':
        return {
          title: `${actionText} Sedang Ditinjau / QC Fisik`,
          subtitle: matchedReturn.returnTrackingNumber
            ? 'Paket retur sedang dalam perjalanan atau proses QC fisik'
            : 'Menunggu instruksi pengiriman paket retur',
          badgeClass:
            'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-900/60',
          dotClass: 'bg-indigo-500',
        }
      case 'APPROVED':
        return {
          title: `${actionText} Disetujui`,
          subtitle: 'Pengajuan disetujui, silakan serahkan paket ke kurir',
          badgeClass:
            'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900/60',
          dotClass: 'bg-blue-500',
        }
      case 'COMPLETED':
        return {
          title: isRefund ? 'Refund Selesai' : `${actionText} Selesai`,
          subtitle: isRefund
            ? 'Dana telah berhasil dikembalikan ke rekening'
            : 'Unit baru pengganti telah diserahkan & selesai',
          badgeClass:
            'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60',
          dotClass: 'bg-emerald-500',
        }
      case 'REJECTED':
        return {
          title: `Pengajuan ${actionText} Ditolak`,
          subtitle: 'Pengajuan tidak memenuhi syarat kebijakan garansi',
          badgeClass:
            'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/60',
          dotClass: 'bg-rose-500',
        }
      default:
        return {
          title: `Status ${actionText}: ${matchedReturn.status}`,
          subtitle: '',
          badgeClass:
            'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-900/60',
          dotClass: 'bg-purple-500',
        }
    }
  })()

  const copyResi = (no: string) => {
    navigator.clipboard.writeText(no)
    setCopiedResi(true)
    toast.success('Nomor resi retur berhasil disalin!')
    setTimeout(() => setCopiedResi(false), 2000)
  }

  const effectiveStoreName = storeName || order.store?.name || 'Toko Cabang'

  return (
    <div className="mt-2.5 w-full max-w-full overflow-hidden rounded-2xl border border-slate-200/90 bg-slate-50/70 p-2.5 transition-all dark:border-slate-800 dark:bg-slate-900/80 sm:p-3">
      {/* Dropdown Header Trigger */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold sm:px-2.5 sm:text-[10.5px] ${statusMeta.badgeClass}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass} ${
                matchedReturn.status === 'PENDING' ||
                matchedReturn.status === 'IN_REVIEW'
                  ? 'animate-pulse'
                  : ''
              }`}
            />
            <span>{statusMeta.title}</span>
          </span>
          <span className="hidden truncate text-[11px] text-slate-500 dark:text-slate-400 sm:inline">
            {statusMeta.subtitle}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1 text-[10.5px] font-semibold text-slate-600 transition hover:text-slate-900 dark:text-slate-300 dark:hover:text-white sm:text-[11px]">
          <span>{isOpen ? 'Tutup' : 'Lacak Status & Kurir'}</span>
          <ChevronDown
            className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </div>
      </button>

      {/* Dropdown Content */}
      {isOpen && (
        <div className="mt-3 w-full max-w-full space-y-3.5 overflow-hidden border-t border-slate-200/80 pt-3.5 text-xs dark:border-slate-800">
          {/* Header Ringkasan: Jenis Klaim & Tanggal Pengajuan */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 pb-2.5">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {isRepair ? (
                  <Wrench className="h-4 w-4" />
                ) : isRefund ? (
                  <CreditCard className="h-4 w-4" />
                ) : (
                  <RotateCcw className="h-4 w-4" />
                )}
              </div>
              <div>
                <h4 className="font-bold text-slate-900 dark:text-white">
                  {isRepair
                    ? 'Servis & Perbaikan Unit (Garansi)'
                    : isRefund
                      ? 'Pengembalian Dana (Refund)'
                      : 'Penggantian Unit Baru'}
                </h4>
                {matchedReturn.createdAt && (
                  <p className="text-[10.5px] text-slate-400">
                    Diajukan pada{' '}
                    {new Date(matchedReturn.createdAt).toLocaleDateString(
                      'id-ID',
                      {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      }
                    )}
                  </p>
                )}
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${statusMeta.badgeClass}`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
              />
              <span>
                {matchedReturn.status === 'APPROVED'
                  ? 'Pengajuan Disetujui'
                  : matchedReturn.status === 'COMPLETED'
                    ? isRefund
                      ? 'Refund Berhasil'
                      : 'Unit Baru Dikirim'
                    : matchedReturn.status === 'REJECTED'
                      ? 'Pengajuan Ditolak'
                      : matchedReturn.status === 'IN_REVIEW'
                        ? 'Sedang Ditinjau'
                        : 'Menunggu Verifikasi Toko'}
              </span>
            </span>
          </div>

          {/* 3-Step Stepper */}
          <div className="rounded-xl border border-slate-200/60 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="relative flex items-center justify-between">
              <div className="absolute left-6 right-6 top-3 h-0.5 bg-slate-200 dark:bg-slate-700" />
              <div
                className="absolute left-6 top-3 h-0.5 bg-slate-800 transition-all duration-300 dark:bg-slate-200"
                style={{
                  width:
                    matchedReturn.status === 'COMPLETED'
                      ? 'calc(100% - 3rem)'
                      : matchedReturn.status === 'APPROVED' ||
                          matchedReturn.status === 'IN_REVIEW'
                        ? '50%'
                        : '0%',
                }}
              />

              {/* Step 1: Diajukan */}
              <div className="relative z-10 flex flex-col items-center gap-1">
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900">
                  <Check className="h-3 w-3 stroke-[3]" />
                </div>
                <span className="text-[10px] font-bold text-slate-800 dark:text-slate-200">
                  Diajukan
                </span>
              </div>

              {/* Step 2: Pemeriksaan / Verifikasi */}
              <div className="relative z-10 flex flex-col items-center gap-1">
                <div
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                    matchedReturn.status === 'COMPLETED' ||
                    matchedReturn.status === 'APPROVED'
                      ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
                      : matchedReturn.status === 'REJECTED'
                        ? 'bg-rose-500 text-white'
                        : 'border-2 border-slate-800 bg-white text-slate-800 dark:border-slate-200 dark:bg-slate-900 dark:text-white'
                  }`}
                >
                  {matchedReturn.status === 'COMPLETED' ||
                  matchedReturn.status === 'APPROVED' ? (
                    <Check className="h-3 w-3 stroke-[3]" />
                  ) : matchedReturn.status === 'REJECTED' ? (
                    <XCircle className="h-3 w-3" />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-slate-800 dark:bg-slate-200" />
                  )}
                </div>
                <span className="text-[10px] font-bold text-slate-800 dark:text-slate-200">
                  {matchedReturn.status === 'REJECTED'
                    ? 'Ditolak'
                    : isRepair
                      ? 'Perbaikan'
                      : 'Verifikasi'}
                </span>
              </div>

              {/* Step 3: Selesai */}
              <div className="relative z-10 flex flex-col items-center gap-1">
                <div
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                    matchedReturn.status === 'COMPLETED'
                      ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
                      : 'border-2 border-slate-200 bg-white text-slate-300 dark:border-slate-700 dark:bg-slate-900'
                  }`}
                >
                  {matchedReturn.status === 'COMPLETED' ? (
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

          {/* Rincian Status & Rekening / Refund */}
          <div className="space-y-2 rounded-xl border border-slate-200/60 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            {/* Kendala & Deskripsi Pembeli */}
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
              <span className="shrink-0 text-slate-400">Kendala:</span>
              <div className="text-right">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                  {matchedReturn.reasonLabel ||
                    matchedReturn.reason ||
                    'Kendala fungsional unit'}
                </span>
                {matchedReturn.description && (
                  <p className="ml-auto mt-1 max-w-sm text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    &ldquo;{matchedReturn.description}&rdquo;
                  </p>
                )}
              </div>
            </div>

            {/* Rekening & Nominal Refund jika Refund */}
            {isRefund && (
              <>
                {matchedReturn.bankAccountNumber && (
                  <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                    <span className="shrink-0 text-slate-400">
                      Rekening Refund:
                    </span>
                    <div className="text-right">
                      <p className="font-mono font-bold text-slate-900 dark:text-white">
                        {matchedReturn.bankName || 'Bank'} •{' '}
                        {matchedReturn.bankAccountNumber}
                      </p>
                      {matchedReturn.bankAccountName && (
                        <p className="text-[11px] text-slate-400">
                          a.n. {matchedReturn.bankAccountName}
                        </p>
                      )}
                    </div>
                  </div>
                )}
                {matchedReturn.refundAmount ? (
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      Total Refund:
                    </span>
                    <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                      {formatPrice(matchedReturn.refundAmount)}
                    </span>
                  </div>
                ) : null}
              </>
            )}

            {/* Bukti Unboxing (Thumbnails) */}
            {matchedReturn.images && matchedReturn.images.length > 0 && (
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                <span className="shrink-0 text-slate-400">
                  Bukti ({matchedReturn.images.length}):
                </span>
                <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
                  {matchedReturn.images.map((img, i) => {
                    const isVideo = /\.(mp4|webm|mov)$/i.test(img)
                    return (
                      <a
                        key={i}
                        href={img}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 transition hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800"
                      >
                        {isVideo ? (
                          <Play className="h-3.5 w-3.5 text-slate-500" />
                        ) : (
                          <img
                            src={img}
                            alt="Bukti"
                            className="h-full w-full object-cover"
                          />
                        )}
                      </a>
                    )
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Contextual Status Banners */}
          {matchedReturn.status === 'PENDING' && (
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300">
              <Clock className="h-4 w-4 shrink-0 text-slate-500" />
              <p className="leading-snug">
                Pengajuan sedang dalam antrean verifikasi toko cabang (estimasi
                1x24 jam kerja).
              </p>
            </div>
          )}

          {matchedReturn.status === 'IN_REVIEW' &&
            (matchedReturn.returnTrackingNumber ? (
              matchedReturn.packageReceivedAt ||
              matchedReturn.storeResponse?.includes(
                '[Paket Fisik Tiba di Cabang]'
              ) ? (
                <div className="space-y-2 rounded-xl border border-indigo-200/90 bg-indigo-50/70 p-3 text-xs text-indigo-950 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-indigo-200">
                  <div className="flex items-center gap-2 font-bold text-indigo-950 dark:text-indigo-100">
                    <CheckCircle2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    <span>
                      Paket Telah Tiba di Cabang &bull; Sedang Pemeriksaan Fisik
                      (QC)
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-indigo-900/90 dark:text-indigo-200/90">
                    Paket fisik retur telah sampai di {effectiveStoreName}.
                    Teknisi saat ini sedang melakukan verifikasi fisik unit dan
                    pengujian fungsi garansi sebelum memproses{' '}
                    {isRefund
                      ? 'pencairan refund'
                      : 'pengiriman unit baru pengganti'}
                    .
                  </p>
                  {matchedReturn.qcNotes && (
                    <div className="rounded-lg border border-indigo-200/60 bg-white/70 p-2 text-[10.5px] text-slate-700 dark:bg-slate-900/60 dark:text-slate-300">
                      <span className="font-bold text-indigo-900 dark:text-indigo-300">
                        Catatan QC:{' '}
                      </span>
                      <span className="italic">
                        &ldquo;{matchedReturn.qcNotes}&rdquo;
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5 rounded-xl border border-blue-200/90 bg-blue-50/70 p-3 text-xs text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-blue-950 dark:text-blue-100">
                      <Truck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      <span>Unit Rusak Sedang Dikirim Balik ke Toko</span>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-blue-900 dark:text-blue-200">
                      <span>
                        {matchedReturn.returnCourier || 'JNE'} —{' '}
                        {matchedReturn.returnTrackingNumber}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          copyResi(matchedReturn.returnTrackingNumber!)
                        }
                        className="rounded border border-blue-200 bg-white px-1.5 py-0.5 text-[10px] text-blue-700 hover:bg-blue-50"
                      >
                        {copiedResi ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  </div>
                  {onOpenResiModal && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenResiModal(
                          matchedReturn.returnTrackingNumber!,
                          matchedReturn.returnCourier || 'JNE'
                        )
                      }
                      className="shadow-2xs inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-blue-700"
                    >
                      <Search className="h-3.5 w-3.5" />
                      <span>Lacak Resi (Biteship)</span>
                    </button>
                  )}
                </div>
              )
            ) : (
              <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300">
                <Search className="h-4 w-4 shrink-0 text-slate-500" />
                <p className="leading-snug">
                  Tim After Sales sedang memeriksa foto/video unboxing dan
                  detail kendala produk Anda.
                </p>
              </div>
            ))}

          {/* APPROVED: Instruksi & Input Resi / Resi Resmi */}
          {matchedReturn.status === 'APPROVED' && (
            <div className="space-y-3 rounded-xl border border-slate-200/90 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>Pengajuan Disetujui — Silakan Kirim Unit Rusak</span>
              </div>
              {matchedReturn.storeResponse && (
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {matchedReturn.storeResponse}
                </p>
              )}

              {/* Alamat Toko */}
              <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 p-2.5 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-200">
                <div className="flex items-center gap-1.5 font-bold">
                  <MapPin className="h-3.5 w-3.5 text-slate-500" />
                  <span>Alamat Toko Tujuan Pengembalian:</span>
                </div>
                <p className="mt-1 font-semibold">
                  {order.store?.name || effectiveStoreName}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {order.store?.address || 'Alamat fisik toko cabang'}
                  {order.store?.city ? `, ${order.store.city}` : ''}
                </p>
                {order.store?.phone && (
                  <p className="text-[11px] text-slate-500">
                    Kontak: {order.store.phone}
                  </p>
                )}
              </div>

              {matchedReturn.returnTrackingNumber ? (
                <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50/50 p-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <span className="text-[10.5px] text-slate-400">
                      Resi Pengembalian:
                    </span>
                    <p className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                      {matchedReturn.returnCourier || 'JNE'} —{' '}
                      {matchedReturn.returnTrackingNumber}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onViewThermalLabel && (
                      <button
                        type="button"
                        onClick={onViewThermalLabel}
                        disabled={viewingThermalLabel}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                      >
                        <Printer className="mr-1 inline h-3 w-3" />
                        <span>
                          {viewingThermalLabel
                            ? 'Menyiapkan...'
                            : 'Cetak Label'}
                        </span>
                      </button>
                    )}
                    {onOpenResiModal && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenResiModal(
                            matchedReturn.returnTrackingNumber!,
                            matchedReturn.returnCourier || 'JNE'
                          )
                        }
                        className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900"
                      >
                        <Search className="mr-1 inline h-3 w-3" />
                        <span>Lacak Kurir Live</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-orange-200 bg-orange-50/60 p-2.5">
                  <span className="font-semibold text-orange-950 dark:text-orange-200">
                    Input Resi Pengiriman Balik:
                  </span>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                    <select
                      value={localCourier}
                      onChange={(e) => setLocalCourier(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                    >
                      <option value="JNE">JNE Express</option>
                      <option value="J&T">J&T Express</option>
                      <option value="SICEPAT">SiCepat</option>
                      <option value="GOJEK">Gojek Instant</option>
                    </select>
                    <input
                      type="text"
                      placeholder="Nomor resi..."
                      value={localTrackingNumber}
                      onChange={(e) => setLocalTrackingNumber(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs"
                    />
                    {onSaveReturnTracking && (
                      <button
                        type="button"
                        disabled={
                          isSavingReturnTracking || !localTrackingNumber.trim()
                        }
                        onClick={() =>
                          onSaveReturnTracking(
                            localCourier,
                            localTrackingNumber.trim()
                          )
                        }
                        className="rounded-lg bg-orange-600 px-3 py-1 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-50"
                      >
                        {isSavingReturnTracking ? 'Menyimpan...' : 'Kirim Resi'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* REJECTED Banner */}
          {matchedReturn.status === 'REJECTED' && (
            <div className="space-y-2 rounded-xl border border-rose-200/80 bg-rose-50/70 p-3 text-xs dark:border-rose-900/50 dark:bg-rose-950/30">
              <div className="flex items-start gap-2">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <div className="flex-1">
                  <p className="font-bold text-rose-950 dark:text-rose-100">
                    Pengajuan Retur / Klaim Garansi Ditolak
                  </p>
                  <p className="mt-1 leading-relaxed text-rose-800/90 dark:text-rose-300/90">
                    {matchedReturn.storeResponse
                      ? matchedReturn.storeResponse.replace(
                          /\[Ditolak After Sales\]\s*/g,
                          ''
                        )
                      : 'Pengajuan pengembalian belum memenuhi syarat verifikasi toko.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* COMPLETED Banner (Green for Refund, Blue for Replacement) */}
          {matchedReturn.status === 'COMPLETED' &&
            (isRefund ? (
              <div className="space-y-1.5 rounded-xl border border-emerald-200/80 bg-emerald-50/80 p-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                <div className="flex items-center gap-2 font-bold text-emerald-950 dark:text-emerald-100">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>Pengembalian Dana Selesai</span>
                </div>
                <p className="text-[11px] leading-relaxed text-emerald-800/90 dark:text-emerald-300/90">
                  Dana sebesar{' '}
                  <strong className="font-semibold text-emerald-950 dark:text-emerald-100">
                    {formatPrice(matchedReturn.refundAmount || order.total)}
                  </strong>{' '}
                  telah dikembalikan ke rekening tujuan (
                  {matchedReturn.bankName
                    ? `${matchedReturn.bankName} - ${matchedReturn.bankAccountNumber}`
                    : 'rekening terdaftar'}
                  ).
                </p>
                {matchedReturn.storeResponse && (
                  <p className="text-[10.5px] italic text-emerald-700/80 dark:text-emerald-400/80">
                    &ldquo;
                    {matchedReturn.storeResponse
                      .replace(/\[REFUND_DANA\]\s*/g, '')
                      .replace(/dana escrow/gi, 'dana')
                      .replace(/escrow/gi, '')}
                    &rdquo;
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-2 rounded-xl border border-blue-200/80 bg-blue-50/70 p-3 text-xs text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-blue-950 dark:text-blue-100">
                    <Package className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span>Unit Baru Pengganti Telah Dikirim &amp; Selesai</span>
                  </div>
                  <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                    Selesai
                  </span>
                </div>
                {matchedReturn.returnTrackingNumber && (
                  <div className="flex items-center justify-between rounded-lg border border-blue-200/90 bg-white p-2">
                    <span className="font-mono text-xs font-bold text-slate-900">
                      Resi: {matchedReturn.returnCourier || 'JNE'} —{' '}
                      {matchedReturn.returnTrackingNumber}
                    </span>
                    {onOpenResiModal && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenResiModal(
                            matchedReturn.returnTrackingNumber!,
                            matchedReturn.returnCourier || 'JNE'
                          )
                        }
                        className="rounded bg-blue-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-blue-700"
                      >
                        Lacak
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}

          {/* Footer Coordination Link */}
          <div className="flex items-center justify-between border-t border-slate-200/60 pt-2 text-[11px] text-slate-500">
            <span>Perlu koordinasi langsung seputar status klaim unit?</span>
            <Link
              href={`/dashboard/customer/chat?orderId=${order.id}&storeId=${order.store?.id || ''}&type=after_sales`}
              className="inline-flex items-center gap-1 font-bold text-orange-600 hover:underline dark:text-orange-400"
            >
              <MessageCircle className="h-3 w-3" />
              <span>Chat Toko &rarr;</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
