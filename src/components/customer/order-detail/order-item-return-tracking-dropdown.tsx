'use client'

import React, { useState } from 'react'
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
  storeName?: string
  onOpenResiModal?: (waybill: string, courier: string) => void
}

export function OrderItemReturnTrackingDropdown({
  matchedReturn,
  storeName,
  onOpenResiModal,
}: OrderItemReturnTrackingDropdownProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [copiedResi, setCopiedResi] = useState(false)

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

  return (
    <div className="mt-2.5 w-full rounded-2xl border border-slate-200/90 bg-slate-50/70 p-2.5 transition-all dark:border-slate-800 dark:bg-slate-900/80">
      {/* Dropdown Header Trigger */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${statusMeta.badgeClass}`}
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

        <div className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-slate-600 transition hover:text-slate-900 dark:text-slate-300 dark:hover:text-white">
          <span>{isOpen ? 'Sembunyikan' : 'Lacak Status & Kurir'}</span>
          <ChevronDown
            className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </div>
      </button>

      {/* Dropdown Content */}
      {isOpen && (
        <div className="mt-3 space-y-3 border-t border-slate-200/80 pt-3 text-xs dark:border-slate-800">
          {/* 3-Step Stepper Mini */}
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

              {/* Step 1 */}
              <div className="relative z-10 flex flex-col items-center gap-1">
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900">
                  <Check className="h-3 w-3 stroke-[3]" />
                </div>
                <span className="text-[10px] font-bold text-slate-800 dark:text-slate-200">
                  Diajukan
                </span>
              </div>

              {/* Step 2 */}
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
                    : 'Pemeriksaan'}
                </span>
              </div>

              {/* Step 3 */}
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
                  {isRefund ? 'Refund Selesai' : 'Selesai'}
                </span>
              </div>
            </div>
          </div>

          {/* Rincian Status & Rekening / Refund */}
          <div className="space-y-2 rounded-xl border border-slate-200/60 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            {/* Alasan / Kendala */}
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
              <span className="text-slate-400">Kendala Dilaporkan:</span>
              <span className="text-right font-semibold text-slate-800 dark:text-slate-200">
                {matchedReturn.reasonLabel ||
                  matchedReturn.reason ||
                  'Kendala fungsional unit'}
              </span>
            </div>

            {/* Rekening & Nominal Refund jika Refund */}
            {isRefund && (
              <>
                {matchedReturn.bankAccountNumber && (
                  <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                    <span className="text-slate-400">Rekening Tujuan:</span>
                    <div className="text-right">
                      <p className="font-mono font-bold text-slate-900 dark:text-white">
                        {matchedReturn.bankName || 'Bank'} •{' '}
                        {matchedReturn.bankAccountNumber}
                      </p>
                      {matchedReturn.bankAccountName && (
                        <p className="text-[11px] text-slate-500">
                          a.n. {matchedReturn.bankAccountName}
                        </p>
                      )}
                    </div>
                  </div>
                )}
                {matchedReturn.refundAmount ? (
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      Total Dana Dikembalikan:
                    </span>
                    <span className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">
                      {formatPrice(matchedReturn.refundAmount)}
                    </span>
                  </div>
                ) : null}
              </>
            )}

            {/* Pelacakan Kurir Retur / Balik jika ada AWB */}
            {matchedReturn.returnTrackingNumber && (
              <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <span className="text-[11px] text-slate-400">
                    Kurir &amp; No. Resi Retur:
                  </span>
                  <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-slate-900 dark:text-white">
                    <Truck className="h-3.5 w-3.5 text-blue-600" />
                    <span>
                      {matchedReturn.returnCourier || 'JNE'} —{' '}
                      {matchedReturn.returnTrackingNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyResi(matchedReturn.returnTrackingNumber!)
                      }
                      className="ml-1 inline-flex cursor-pointer items-center rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      title="Salin No Resi"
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
                    className="shadow-2xs inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-blue-700 active:scale-95"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>Lacak Kurir Live (Biteship)</span>
                  </button>
                )}
              </div>
            )}

            {/* Catatan Toko / Respon Purna Jual */}
            {matchedReturn.storeResponse && (
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-2 text-[11px] text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <span className="font-semibold text-slate-900 dark:text-white">
                  Respon Toko:{' '}
                </span>
                <span>
                  {matchedReturn.storeResponse
                    .replace(/\[REFUND_DANA\]\s*/gi, '')
                    .replace(/\[PENGGANTIAN_UNIT\]\s*/gi, '')
                    .replace(/\[PERBAIKAN_SELESAI\]\s*/gi, '')
                    .replace(/\[Ditolak After Sales\]\s*/gi, '')}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
