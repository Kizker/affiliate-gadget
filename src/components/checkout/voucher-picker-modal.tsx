'use client'

import React, { useState } from 'react'
import {
  X,
  Ticket,
  CheckCircle2,
  AlertCircle,
  Search,
  Share2,
  Check,
} from 'lucide-react'
import { toast } from 'sonner'

export interface AvailableVoucher {
  id: string
  code: string
  description?: string | null
  discountType?: string
  discountPercent: number
  discountAmount?: number | null
  maxDiscountAmount?: number | null
  minimumPurchase: number
  totalQuota: number
  usedCount: number
  usagePerUser: number
  userUsageCount: number
  remainingUserQuota: number
  validFrom: string
  validUntil: string
  storeId?: string | null
  storeName?: string | null
  isGlobal?: boolean
  isStackable?: boolean
  isValid: boolean
  reason: string | null
  potentialDiscount: number
}

interface VoucherPickerModalProps {
  isOpen: boolean
  onClose: () => void
  vouchers: AvailableVoucher[]
  loading: boolean
  targetStoreName?: string
  subtotal: number
  appliedCodes: string[]
  onSelectVoucher: (code: string) => void
}

function formatCompactRupiah(amount: number): string {
  if (amount >= 1_000_000) {
    const jt = amount / 1_000_000
    const formatted = Number.isInteger(jt)
      ? jt.toString()
      : jt.toFixed(1).replace('.', ',')
    return `Rp${formatted}jt`
  }
  if (amount >= 1_000) {
    const rb = amount / 1_000
    const formatted = Number.isInteger(rb) ? rb.toString() : rb.toFixed(0)
    return `Rp${formatted}rb`
  }
  return `Rp${amount.toLocaleString('id-ID')}`
}

export function VoucherPickerModal({
  isOpen,
  onClose,
  vouchers,
  loading,
  appliedCodes,
  onSelectVoucher,
}: VoucherPickerModalProps) {
  const [search, setSearch] = useState('')
  const [copiedCode, setCopiedCode] = useState<string | null>(null)

  if (!isOpen) return null

  const filteredVouchers = vouchers.filter((v) => {
    if (!search.trim()) return true
    const q = search.trim().toLowerCase()
    return (
      v.code.toLowerCase().includes(q) ||
      (v.description && v.description.toLowerCase().includes(q)) ||
      (v.storeName && v.storeName.toLowerCase().includes(q))
    )
  })

  const validVouchers = filteredVouchers.filter((v) => v.isValid)
  const invalidVouchers = filteredVouchers.filter((v) => !v.isValid)

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    } catch {
      return dateStr
    }
  }

  const handleShareVoucher = (v: AvailableVoucher, e: React.MouseEvent) => {
    e.stopPropagation()
    const url = `${window.location.origin}/voucher/claim?code=${encodeURIComponent(v.code)}`
    navigator.clipboard
      .writeText(url)
      .then(() => {
        setCopiedCode(v.code)
        toast.success(`Tautan voucher ${v.code} berhasil disalin!`)
        setTimeout(() => setCopiedCode(null), 2500)
      })
      .catch(() => {
        toast.error('Gagal menyalin tautan voucher')
      })
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="voucher-picker-title"
      className="fixed inset-0 z-50 flex h-[100dvh] items-center justify-center overflow-hidden px-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pt-[max(0.75rem,env(safe-area-inset-top,0px))] sm:p-4"
    >
      {/* Backdrop */}
      <div
        className="backdrop-blur-xs fixed inset-0 bg-black/60 transition-opacity"
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div className="relative z-10 flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:max-h-[88dvh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800 sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400">
              <Ticket className="h-4 w-4" />
            </div>
            <h2
              id="voucher-picker-title"
              className="truncate text-sm font-bold text-slate-950 dark:text-white sm:text-base"
            >
              Pilih Voucher Promo
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Tutup modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search Bar */}
        <div className="border-b border-slate-100 bg-slate-50/60 px-4 py-2.5 dark:border-slate-800/80 dark:bg-slate-900/40 sm:px-5">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode atau promo voucher..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-orange-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>

        {/* Voucher List Scroll Area */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-orange-500 border-t-transparent" />
              <p className="mt-2.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                Memeriksa voucher yang berlaku...
              </p>
            </div>
          ) : filteredVouchers.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <Ticket className="mb-2.5 h-9 w-9 text-slate-200 dark:text-slate-700" />
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Tidak ada voucher yang ditemukan
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                {search
                  ? `Tidak ada hasil untuk "${search}".`
                  : 'Saat ini belum ada voucher promo yang tersedia.'}
              </p>
            </div>
          ) : (
            <>
              {/* Section 1: Valid & Applicable Vouchers */}
              {validVouchers.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Siap Digunakan ({validVouchers.length})
                  </p>

                  <div className="space-y-2.5">
                    {validVouchers.map((v) => {
                      const isAlreadyApplied = appliedCodes.includes(v.code)
                      const isFixed = v.discountType === 'FIXED_AMOUNT'
                      const stubValue = isFixed
                        ? formatCompactRupiah(
                            v.discountAmount || v.potentialDiscount
                          )
                        : `${v.discountPercent}%`
                      const stubLabel = isFixed ? 'POTONGAN' : 'DISKON'

                      return (
                        <div
                          key={v.id}
                          className={`group relative flex items-stretch overflow-hidden rounded-2xl border transition-all ${
                            isAlreadyApplied
                              ? 'border-emerald-300 bg-emerald-50/40 dark:border-emerald-800/80 dark:bg-emerald-950/20'
                              : 'border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.04)] hover:border-orange-300 dark:border-slate-800 dark:bg-slate-800/80 dark:hover:border-orange-600/70'
                          }`}
                        >
                          {/* Left Ticket Stub */}
                          <div
                            className={`relative flex w-[84px] shrink-0 flex-col items-center justify-center px-2 py-3 text-center text-white sm:w-[94px] ${
                              isAlreadyApplied
                                ? 'bg-gradient-to-br from-emerald-500 to-emerald-600'
                                : 'bg-gradient-to-br from-orange-500 to-orange-600'
                            }`}
                          >
                            <span className="text-sm font-black leading-none tracking-tight sm:text-base">
                              {stubValue}
                            </span>
                            <span className="mt-1 text-[8.5px] font-bold tracking-widest text-white/85">
                              {stubLabel}
                            </span>

                            {/* Ticket Cutout Notches along vertical tear-line */}
                            <span
                              aria-hidden="true"
                              className="absolute -right-1.5 -top-1.5 h-3 w-3 rounded-full border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900"
                            />
                            <span
                              aria-hidden="true"
                              className="absolute -bottom-1.5 -right-1.5 h-3 w-3 rounded-full border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900"
                            />
                          </div>

                          {/* Dashed Tear Line + Right Ticket Body (max 3 clean rows) */}
                          <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5 border-l border-dashed border-slate-200/90 px-3 py-2.5 dark:border-slate-700/80">
                            {/* Row 1: Code + Scope + Share */}
                            <div className="flex items-center justify-between gap-1.5">
                              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                                <span className="truncate font-mono text-xs font-extrabold tracking-wide text-slate-900 dark:text-white">
                                  {v.code}
                                </span>
                                <span className="shrink-0 text-[10px] text-slate-300 dark:text-slate-600">
                                  •
                                </span>
                                <span className="truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                  {v.storeName || 'Global Platform'}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => handleShareVoucher(v, e)}
                                title="Bagikan Voucher"
                                aria-label={`Bagikan voucher ${v.code}`}
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                              >
                                {copiedCode === v.code ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Share2 className="h-3 w-3" />
                                )}
                              </button>
                            </div>

                            {/* Row 2: Savings / Short Benefit + optional non-stackable note */}
                            <div className="flex items-center gap-1.5">
                              <p className="min-w-0 flex-1 truncate text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                Hemat Rp{' '}
                                {v.potentialDiscount.toLocaleString('id-ID')}
                                {v.description ? ` · ${v.description}` : ''}
                              </p>
                              {v.isStackable === false && (
                                <span className="shrink-0 rounded bg-rose-50 px-1.5 py-0.5 text-[9px] font-semibold text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
                                  Tidak dapat ditumpuk
                                </span>
                              )}
                            </div>

                            {/* Row 3: Compact Condition Meta + Inline Action CTA */}
                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <span className="min-w-0 truncate text-[10px] text-slate-400 dark:text-slate-500">
                                {v.minimumPurchase > 0
                                  ? `Min. ${formatCompactRupiah(v.minimumPurchase)}`
                                  : 'Tanpa min.'}{' '}
                                • s/d {formatDate(v.validUntil)}
                              </span>

                              {isAlreadyApplied ? (
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[10.5px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Terpasang
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onSelectVoucher(v.code)
                                    onClose()
                                  }}
                                  className="shadow-xs shrink-0 rounded-full bg-orange-500 px-3.5 py-1 text-[10.5px] font-bold text-white transition hover:bg-orange-600 active:scale-95"
                                >
                                  Gunakan
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Section 2: Ineligible / Condition not met Vouchers */}
              {invalidVouchers.length > 0 && (
                <div className="space-y-2.5 pt-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Voucher Belum Memenuhi Syarat ({invalidVouchers.length})
                  </p>

                  <div className="space-y-2">
                    {invalidVouchers.map((v) => {
                      const isFixed = v.discountType === 'FIXED_AMOUNT'
                      const stubValue = isFixed
                        ? formatCompactRupiah(v.discountAmount || 0)
                        : `${v.discountPercent}%`

                      return (
                        <div
                          key={v.id}
                          className="relative flex items-stretch overflow-hidden rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 opacity-80 dark:border-slate-800 dark:bg-slate-800/40"
                        >
                          {/* Muted Left Ticket Stub */}
                          <div className="relative flex w-[84px] shrink-0 flex-col items-center justify-center bg-slate-200 px-2 py-2.5 text-center text-slate-500 dark:bg-slate-800 dark:text-slate-400 sm:w-[94px]">
                            <span className="text-sm font-black leading-none tracking-tight sm:text-base">
                              {stubValue}
                            </span>
                            <span className="mt-1 text-[8.5px] font-bold tracking-widest opacity-80">
                              {isFixed ? 'POTONGAN' : 'DISKON'}
                            </span>
                            <span
                              aria-hidden="true"
                              className="absolute -right-1.5 -top-1.5 h-3 w-3 rounded-full border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                            />
                            <span
                              aria-hidden="true"
                              className="absolute -bottom-1.5 -right-1.5 h-3 w-3 rounded-full border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                            />
                          </div>

                          {/* Right Body */}
                          <div className="flex min-w-0 flex-1 flex-col justify-between gap-1 border-l border-dashed border-slate-200 px-3 py-2 dark:border-slate-700/80">
                            <div className="flex items-center justify-between gap-1.5">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate font-mono text-xs font-bold text-slate-600 dark:text-slate-300">
                                  {v.code}
                                </span>
                                {v.storeName && (
                                  <span className="truncate text-[10px] text-slate-400">
                                    • {v.storeName}
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={(e) => handleShareVoucher(v, e)}
                                title="Bagikan Voucher"
                                aria-label={`Bagikan voucher ${v.code}`}
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:text-slate-600"
                              >
                                <Share2 className="h-3 w-3" />
                              </button>
                            </div>

                            <p className="flex items-center gap-1 truncate text-[10.5px] font-medium text-rose-600 dark:text-rose-400">
                              <AlertCircle className="h-3 w-3 shrink-0" />
                              <span className="truncate">
                                {v.reason || 'Belum Memenuhi Syarat'}
                              </span>
                            </p>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
