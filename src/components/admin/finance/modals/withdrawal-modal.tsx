'use client'

import React from 'react'
import { X, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  StoreInfo,
  WithdrawStep,
  WithdrawalSuccessData,
  WithdrawalErrorState,
} from '../types'

interface WithdrawalModalProps {
  isOpen: boolean
  onClose: () => void
  withdrawStep: WithdrawStep
  setWithdrawStep: (step: WithdrawStep) => void
  withdrawAmount: string
  setWithdrawAmount: (amount: string) => void
  withdrawOtpCode: string
  setWithdrawOtpCode: (otp: string) => void
  isSendingOtp: boolean
  isSubmittingWithdraw: boolean
  otpExpirySeconds: number
  otpCooldownSeconds: number
  withdrawalSuccessData: WithdrawalSuccessData | null
  withdrawalError: WithdrawalErrorState | null
  availableBalance: number
  store: StoreInfo | null
  withdrawalTargetPhone: string
  onProceedToOtpStep: () => void
  onResendWithdrawOtp: () => void
  onSubmitWithdrawVerification: () => void
}

export function WithdrawalModal({
  isOpen,
  onClose,
  withdrawStep,
  withdrawAmount,
  setWithdrawAmount,
  withdrawOtpCode,
  setWithdrawOtpCode,
  isSendingOtp,
  isSubmittingWithdraw,
  otpExpirySeconds,
  otpCooldownSeconds,
  withdrawalSuccessData,
  withdrawalError,
  availableBalance,
  store,
  onResendWithdrawOtp,
  onSubmitWithdrawVerification,
}: WithdrawalModalProps) {
  if (!isOpen) return null

  return (
    <div className="backdrop-blur-xs fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <div className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl duration-200 animate-in fade-in zoom-in-95 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {withdrawStep === 'SUCCESS'
                ? 'Pencairan Berhasil'
                : 'Tarik Saldo'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {withdrawalError && (
          <div className="mt-3.5 rounded-xl border border-slate-200 bg-slate-100 p-3 text-xs text-slate-800 dark:border-slate-700/60 dark:bg-slate-900/40 dark:text-slate-300">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-slate-700 dark:text-slate-400" />
              <div>
                <p className="font-bold">
                  {withdrawalError.code === 'COOLING_DOWN'
                    ? 'Penarikan Terkunci (Cooling-down)'
                    : withdrawalError.code === 'ACCOUNT_NAME_MISMATCH'
                      ? 'Kesesuaian Nama Rekening Ditolak'
                      : withdrawalError.code === 'OTP_BLOCKED'
                        ? 'Kode OTP Diblokir'
                        : 'Gagal Memproses Permintaan'}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed">
                  {withdrawalError.message}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Single-Form Withdrawal + Inline OTP Input */}
        {withdrawStep !== 'SUCCESS' && (
          <div className="mt-4 space-y-3.5">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                Rekening Tujuan Pencairan
              </label>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  {store?.bankAccount?.bankName || 'Bank Mandiri (Pusat)'} ·{' '}
                  {store?.bankAccount?.accountName ||
                    store?.companyName ||
                    'PT Affiliate Gadget Nusantara'}
                </p>
                <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                  {store?.bankAccount?.accountNumber || '1180099887766'}
                </p>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="block text-[11px] font-semibold text-slate-400">
                  Nominal Penarikan
                </label>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className="text-slate-400">
                    Maks:{' '}
                    <strong className="font-semibold text-slate-700 dark:text-slate-200">
                      Rp {availableBalance.toLocaleString('id-ID')}
                    </strong>
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (availableBalance > 0) {
                        setWithdrawAmount(availableBalance.toString())
                      } else {
                        toast.error('Saldo siap cair saat ini Rp 0')
                      }
                    }}
                    className="cursor-pointer font-semibold text-slate-900 underline underline-offset-2 hover:text-slate-700 dark:text-white dark:hover:text-slate-200"
                  >
                    Tarik Semua
                  </button>
                </div>
              </div>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                  Rp
                </span>
                <input
                  type="text"
                  value={
                    withdrawAmount
                      ? Number(
                          withdrawAmount.replace(/[^0-9]/g, '')
                        ).toLocaleString('id-ID')
                      : ''
                  }
                  onChange={(e) => {
                    const clean = e.target.value.replace(/[^0-9]/g, '')
                    setWithdrawAmount(clean)
                  }}
                  placeholder="500.000"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 font-mono text-sm font-bold text-slate-900 placeholder-slate-300 focus:border-slate-400 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <p className="mt-1 text-[10px] text-slate-400">
                Batas minimal penarikan Rp 100.000 (Bebas biaya transfer bank)
              </p>
            </div>

            {/* Form Kode OTP WhatsApp Langsung di Bawah Input */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="block text-[11px] font-semibold text-slate-400">
                  Kode OTP WhatsApp (6 Digit)
                </label>
                <div className="flex items-center gap-2 text-[11px]">
                  {otpExpirySeconds > 0 && (
                    <span className="font-mono font-bold text-orange-600 dark:text-orange-400">
                      {Math.floor(otpExpirySeconds / 60)}:
                      {(otpExpirySeconds % 60).toString().padStart(2, '0')}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={onResendWithdrawOtp}
                    disabled={isSendingOtp || otpCooldownSeconds > 0}
                    className="font-bold text-slate-700 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 dark:text-slate-400"
                  >
                    {isSendingOtp
                      ? 'Mengirim...'
                      : otpCooldownSeconds > 0
                        ? `Kirim Ulang (${otpCooldownSeconds}d)`
                        : 'Kirim Ulang OTP'}
                  </button>
                </div>
              </div>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={withdrawOtpCode}
                onChange={(e) =>
                  setWithdrawOtpCode(
                    e.target.value.replace(/[^0-9]/g, '').slice(0, 6)
                  )
                }
                placeholder="000000"
                className="w-full rounded-xl border border-slate-200 bg-white py-2 text-center font-mono text-base font-black tracking-widest text-slate-900 placeholder-slate-300 focus:border-slate-400 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={onSubmitWithdrawVerification}
                disabled={
                  isSubmittingWithdraw ||
                  !withdrawAmount ||
                  Number(withdrawAmount) <= 0 ||
                  withdrawOtpCode.trim().length !== 6
                }
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white transition hover:bg-slate-800 active:scale-95 disabled:opacity-50"
              >
                {isSubmittingWithdraw ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                <span>Konfirmasi Tarik Saldo</span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Sukses */}
        {withdrawStep === 'SUCCESS' && withdrawalSuccessData && (
          <div className="mt-4 space-y-4">
            <div className="flex flex-col items-center justify-center py-2 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-orange-100 text-orange-600 dark:bg-orange-950/60 dark:text-orange-400">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h4 className="mt-2 text-sm font-bold text-slate-900 dark:text-white">
                Penarikan Saldo Berhasil Diproses!
              </h4>
              <p className="mt-0.5 text-xs text-slate-400">
                Dana telah diteruskan ke sistem kliring Bank Mandiri
              </p>
            </div>

            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 text-xs dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="flex items-center justify-between py-1.5">
                <span className="text-slate-400">No. Referensi:</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                  {withdrawalSuccessData.refNumber}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-slate-400">Nominal Penarikan:</span>
                <span className="font-mono font-bold text-orange-600 dark:text-orange-400">
                  Rp {withdrawalSuccessData.amount.toLocaleString('id-ID')}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-slate-400">Rekening Tujuan:</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {withdrawalSuccessData.bankName}{' '}
                  {withdrawalSuccessData.accountNumber}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-slate-400">Pemilik Rekening:</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {withdrawalSuccessData.accountName}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full cursor-pointer rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-900"
            >
              Selesai & Tutup
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
