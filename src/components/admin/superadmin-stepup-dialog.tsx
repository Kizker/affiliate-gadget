'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import {
  ShieldCheck,
  MessageSquare,
  Loader2,
  ArrowRight,
  RefreshCw,
  KeyRound,
} from 'lucide-react'
import { toast } from 'sonner'

export interface StepUpRequiredDetail {
  message?: string
  maskedPhone?: string | null
  onSuccess?: () => void
  onCancel?: () => void
}

export function SuperadminStepupDialog({ userRole }: { userRole?: string }) {
  const isSuperAdmin = userRole === 'SUPER_ADMIN'

  const [isOpen, setIsOpen] = useState(false)
  const [step, setStep] = useState<'IDLE' | 'OTP_SENT' | 'VERIFYING'>('IDLE')
  const [maskedPhone, setMaskedPhone] = useState<string>('')
  const [otpCode, setOtpCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [expiresIn, setExpiresIn] = useState(300)
  const [devCode, setDevCode] = useState<string | null>(null)

  const pendingCallbackRef = useRef<(() => void) | null>(null)
  const pendingCancelRef = useRef<(() => void) | null>(null)

  // Tangani event global window ketika ada response 403 STEP_UP_REQUIRED
  useEffect(() => {
    if (!isSuperAdmin) return

    const handleStepUpRequired = (e: CustomEvent<StepUpRequiredDetail>) => {
      setMaskedPhone(e.detail?.maskedPhone || '')
      pendingCallbackRef.current = e.detail?.onSuccess || null
      pendingCancelRef.current = e.detail?.onCancel || null
      setOtpCode('')
      setDevCode(null)
      setStep('IDLE')
      setIsOpen(true)
    }

    window.addEventListener(
      'superadmin-stepup-required',
      handleStepUpRequired as EventListener
    )
    return () => {
      window.removeEventListener(
        'superadmin-stepup-required',
        handleStepUpRequired as EventListener
      )
    }
  }, [isSuperAdmin])

  // Countdown timer untuk resend cooldown dan expiration
  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [cooldown])

  useEffect(() => {
    if (step !== 'OTP_SENT' || expiresIn <= 0) return
    const timer = setInterval(() => {
      setExpiresIn((prev) => {
        if (prev <= 1) {
          toast.error('Kode OTP telah kedaluwarsa. Silakan kirim ulang kode.')
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [step, expiresIn])

  // Kirim permintaan OTP WhatsApp ke backend via OpenWA
  const handleRequestOtp = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/admin/stepup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request' }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal mengirim OTP ke WhatsApp')
      }

      setMaskedPhone(data.maskedPhone || '')
      setExpiresIn(data.expiresIn || 300)
      setCooldown(data.cooldown || 60)
      if (data.devCode) {
        setDevCode(data.devCode)
      }
      setStep('OTP_SENT')
      toast.success(
        data.message || 'Kode verifikasi telah dikirim ke WhatsApp Anda'
      )
    } catch (err: any) {
      toast.error(err.message || 'Gagal mengirim OTP')
    } finally {
      setLoading(false)
    }
  }, [])

  // Verifikasi kode OTP yang dimasukkan
  const handleVerifyOtp = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      const cleanCode = otpCode.trim()
      if (!cleanCode || cleanCode.length < 6) {
        toast.error('Masukkan 6 digit kode OTP yang diterima di WhatsApp')
        return
      }

      setLoading(true)
      try {
        const res = await fetch('/api/admin/stepup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'verify', code: cleanCode }),
        })
        const data = await res.json()
        if (!res.ok || !data.success) {
          throw new Error(data.error || 'Verifikasi OTP gagal')
        }

        toast.success('Otorisasi WhatsApp berhasil! Aksi dilanjutkan.')
        setIsOpen(false)

        // Broadcast grant event agar komponen pemanggil tahu izin sudah diberikan
        window.dispatchEvent(
          new CustomEvent('superadmin-stepup-granted', {
            detail: { token: data.token },
          })
        )

        if (pendingCallbackRef.current) {
          pendingCallbackRef.current()
          pendingCallbackRef.current = null
        }
      } catch (err: any) {
        toast.error(err.message || 'Kode OTP salah')
      } finally {
        setLoading(false)
      }
    },
    [otpCode]
  )

  const handleClose = () => {
    if (loading) return
    setIsOpen(false)
    if (pendingCancelRef.current) {
      pendingCancelRef.current()
      pendingCancelRef.current = null
    }
  }

  if (!isSuperAdmin) return null

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="rounded-3xl border-slate-200/90 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:max-w-md">
        <DialogHeader className="space-y-2 text-center sm:text-left">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900 dark:text-white">
                Otorisasi Keamanan Superadmin
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
                Verifikasi via WhatsApp (OpenWA Gateway)
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="mt-2 space-y-4 text-xs">
          {step === 'IDLE' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                <p className="leading-relaxed">
                  Untuk melindungi integritas data platform, aksi perubahan data
                  ini memerlukan konfirmasi kode verifikasi yang dikirimkan ke
                  nomor WhatsApp resmi Superadmin.
                </p>
                {maskedPhone && (
                  <div className="mt-3 flex items-center gap-2 font-mono font-semibold text-slate-900 dark:text-white">
                    <MessageSquare className="h-4 w-4 text-emerald-600" />
                    <span>WhatsApp: {maskedPhone}</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleRequestOtp}
                disabled={loading}
                className="active:scale-98 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm shadow-emerald-600/25 transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Menghubungi OpenWA Gateway...</span>
                  </>
                ) : (
                  <>
                    <MessageSquare className="h-4 w-4" />
                    <span>Kirim Kode Verifikasi ke WhatsApp</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          )}

          {step === 'OTP_SENT' && (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-3.5 text-emerald-900 dark:border-emerald-800/80 dark:bg-emerald-950/40 dark:text-emerald-200">
                <p className="leading-relaxed">
                  Kode OTP 6-digit telah dikirim ke WhatsApp{' '}
                  <span className="font-mono font-bold">{maskedPhone}</span>.
                  Masa berlaku:{' '}
                  <span className="font-mono font-bold">
                    {Math.floor(expiresIn / 60)}:
                    {String(expiresIn % 60).padStart(2, '0')}
                  </span>
                </p>
                {devCode && (
                  <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                    Mode Dev Code:{' '}
                    <span className="font-mono font-bold">{devCode}</span>
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-300">
                  <KeyRound className="h-3.5 w-3.5 text-slate-500" />
                  <span>Masukkan 6 Digit Kode OTP</span>
                </label>
                <input
                  type="text"
                  maxLength={6}
                  inputMode="numeric"
                  autoFocus
                  required
                  value={otpCode}
                  onChange={(e) =>
                    setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="000000"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 text-center font-mono text-lg font-black tracking-[0.5em] outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Tidak menerima kode?</span>
                <button
                  type="button"
                  disabled={cooldown > 0 || loading}
                  onClick={handleRequestOtp}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-600 hover:underline disabled:no-underline disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {cooldown > 0
                      ? `Kirim Ulang (${cooldown}s)`
                      : 'Kirim Ulang'}
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={loading}
                  className="min-h-[42px] w-1/3 rounded-xl border border-slate-200 bg-white font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={loading || otpCode.length < 6}
                  className="active:scale-98 inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 font-bold text-white shadow-sm shadow-emerald-600/25 hover:bg-emerald-700 disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Memverifikasi...</span>
                    </>
                  ) : (
                    <span>Verifikasi &amp; Lanjutkan</span>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
