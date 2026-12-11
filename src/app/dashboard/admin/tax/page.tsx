'use client'

import { useState, useEffect, useCallback } from 'react'
import { useSession } from 'next-auth/react'
import { usePageGuard } from '@/hooks/use-page-guard'
import { toast } from 'sonner'
import {
  Scale,
  RefreshCw,
  Wallet,
  CheckCircle2,
  Landmark,
  ShieldCheck,
  Building2,
  Loader2,
  Clock,
  ArrowDownToLine,
  X,
  CreditCard,
  ChevronDown,
} from 'lucide-react'
import {
  IndonesianTaxConfig,
  TaxWithdrawalRecord,
} from '@/lib/tax/tax-config-store'
import { SUPERADMIN_HOLDING_BANK_ACCOUNT } from '@/lib/finance-constants'

interface TaxApiResponse {
  success: boolean
  canManageConfig: boolean
  role: string
  taxes: Array<
    IndonesianTaxConfig & {
      stats: {
        settledAmount: number
        escrowAmount: number
        txCount: number
      }
    }
  >
  summary: {
    activeTaxCount: number
    totalCollectedSettled: number
    totalInEscrowTax: number
    totalTaxWithdrawn: number
    availableTaxBalance: number
  }
  superadminBankAccount?: {
    bankName: string
    accountNumber: string
    accountName: string
  }
  taxLedger: Array<{
    id: string
    orderId: string
    orderNumber: string
    storeName: string
    companyName: string
    npwp: string
    customerName: string
    orderStatus: string
    subtotalAfterDiscount: number
    totalTaxDeducted: number
    taxItems: Array<{
      id: string
      shortName: string
      amount: number
      ebillingKapKjs: string
    }>
    date: string
  }>
  withdrawals: TaxWithdrawalRecord[]
  updatedAt: string
}

export default function AdminTaxManagementPage() {
  usePageGuard('/dashboard/admin/tax')
  const { data: session } = useSession()

  const [activeTab, setActiveTab] = useState<
    'CONFIG' | 'LEDGER' | 'WITHDRAWALS'
  >('CONFIG')
  const [data, setData] = useState<TaxApiResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [updatingTaxId, setUpdatingTaxId] = useState<string | null>(null)
  const [expandedTaxIds, setExpandedTaxIds] = useState<Record<string, boolean>>(
    {}
  )

  const toggleTaxExpand = (id: string) => {
    setExpandedTaxIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }))
  }

  // Modal Tarik Saldo Kas Pajak (Rekening Superadmin yang sama dengan Keuangan)
  const [showWithdrawModal, setShowWithdrawModal] = useState(false)
  const [withdrawAmount, setWithdrawAmount] = useState('')
  const [withdrawNotes, setWithdrawNotes] = useState('')
  const [withdrawOtpCode, setWithdrawOtpCode] = useState('')
  const [sendingTaxOtp, setSendingTaxOtp] = useState(false)
  const [taxOtpCooldown, setTaxOtpCooldown] = useState(0)
  const [taxOtpExpiry, setTaxOtpExpiry] = useState(0)
  const [submittingWithdraw, setSubmittingWithdraw] = useState(false)

  useEffect(() => {
    if (!showWithdrawModal) return
    const timer = setInterval(() => {
      setTaxOtpCooldown((prev) => Math.max(0, prev - 1))
      setTaxOtpExpiry((prev) => Math.max(0, prev - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [showWithdrawModal])

  const requestTaxOtpInline = useCallback(async () => {
    try {
      setSendingTaxOtp(true)
      const res = await fetch('/api/admin/stepup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request' }),
      })
      const json = await res.json()
      if (res.ok && json.success) {
        setTaxOtpCooldown(json.cooldown || 60)
        setTaxOtpExpiry(json.expiresIn || 300)
        if (json.devCode) {
          toast.info(`[Dev OTP]: ${json.devCode}`)
        }
      } else {
        toast.error(json.error || 'Gagal mengirim OTP WhatsApp')
      }
    } catch {
      toast.error('Gagal mengirim kode OTP WhatsApp')
    } finally {
      setSendingTaxOtp(false)
    }
  }, [])

  const openTaxWithdrawModal = useCallback(
    (prefillAmount: number) => {
      setWithdrawAmount(prefillAmount > 0 ? String(prefillAmount) : '')
      setWithdrawOtpCode('')
      setShowWithdrawModal(true)
      if (prefillAmount > 0 && taxOtpCooldown <= 0) {
        requestTaxOtpInline()
      }
    },
    [taxOtpCooldown, requestTaxOtpInline]
  )

  const superadminBank = data?.superadminBankAccount || {
    bankName: SUPERADMIN_HOLDING_BANK_ACCOUNT.bankName,
    accountNumber: SUPERADMIN_HOLDING_BANK_ACCOUNT.accountNumber,
    accountName: SUPERADMIN_HOLDING_BANK_ACCOUNT.accountName,
  }

  const fetchTaxData = useCallback(async () => {
    try {
      setLoading(true)
      const res = await fetch('/api/admin/tax')
      const json = await res.json()
      if (res.ok && json.success) {
        setData(json)
      } else {
        toast.error(json.error || 'Gagal memuat data pajak')
      }
    } catch {
      toast.error('Gagal terhubung ke server perpajakan')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchTaxData()
  }, [fetchTaxData])

  const handleToggleTax = async (tax: IndonesianTaxConfig) => {
    if (!data?.canManageConfig) {
      toast.error(
        'Hanya Superadmin yang memiliki wewenang mengubah kebijakan pajak'
      )
      return
    }

    try {
      setUpdatingTaxId(tax.id)
      const newStatus = !tax.isEnabled
      const updatedTaxes = data.taxes.map((t) =>
        t.id === tax.id ? { ...t, isEnabled: newStatus } : t
      )

      const res = await fetch('/api/admin/tax', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxes: updatedTaxes.map((t) => ({
            id: t.id,
            isEnabled: t.isEnabled,
            rate: t.rate,
          })),
        }),
      })

      const json = await res.json()
      if (res.ok && json.success) {
        toast.success(
          `${tax.shortName} berhasil ${newStatus ? 'diaktifkan' : 'dinonaktifkan'}`
        )
        fetchTaxData()
      } else {
        toast.error(json.error || 'Gagal memperbarui status pajak')
      }
    } catch {
      toast.error('Terjadi kesalahan saat menyimpan pengaturan pajak')
    } finally {
      setUpdatingTaxId(null)
    }
  }

  const executeTaxWithdrawal = useCallback(
    async (stepUpToken?: string) => {
      const numAmount = Number(withdrawAmount)
      if (!numAmount || numAmount <= 0) {
        toast.error('Nominal penarikan dana tidak valid')
        return
      }

      const available = data?.summary.availableTaxBalance || 0
      if (numAmount > available) {
        toast.error(
          `Nominal melebihi saldo kas pajak siap tarik (Rp ${available.toLocaleString('id-ID')})`
        )
        return
      }

      if (!stepUpToken && withdrawOtpCode.trim().length !== 6) {
        toast.error('Masukkan 6 digit kode OTP WhatsApp')
        return
      }

      try {
        setSubmittingWithdraw(true)
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        }
        if (stepUpToken) {
          headers['x-admin-stepup-token'] = stepUpToken
        }

        const res = await fetch('/api/admin/tax', {
          method: 'PATCH',
          headers,
          body: JSON.stringify({
            action: 'WITHDRAW_TAX',
            amount: numAmount,
            bankName: superadminBank.bankName,
            accountNumber: superadminBank.accountNumber,
            accountName: superadminBank.accountName,
            notes: withdrawNotes.trim() || 'Penarikan Kas Penampungan Pajak',
            otpCode: withdrawOtpCode.trim() || undefined,
          }),
        })

        const json = await res.json()
        if (res.ok && json.success) {
          toast.success('Penarikan saldo kas pajak berhasil diproses!')
          setShowWithdrawModal(false)
          setWithdrawAmount('')
          setWithdrawNotes('')
          setWithdrawOtpCode('')
          setActiveTab('WITHDRAWALS')
          fetchTaxData()
        } else {
          toast.error(json.error || 'Gagal memproses penarikan saldo pajak')
        }
      } catch {
        toast.error('Terjadi kesalahan koneksi saat memproses penarikan')
      } finally {
        setSubmittingWithdraw(false)
      }
    },
    [
      withdrawAmount,
      withdrawNotes,
      withdrawOtpCode,
      data?.summary.availableTaxBalance,
      superadminBank.bankName,
      superadminBank.accountNumber,
      superadminBank.accountName,
      fetchTaxData,
    ]
  )

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    await executeTaxWithdrawal()
  }

  const formatRupiah = (val: number) =>
    `Rp ${Number(val || 0).toLocaleString('id-ID')}`

  const availableBalance = data?.summary.availableTaxBalance || 0

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8">
      {/* Header Utama Ramping */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-orange-500/10 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400">
            <Scale className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-black text-slate-950 dark:text-white sm:text-2xl">
              Pajak Negara
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Kas penampungan pajak transaksi &amp; penarikan dana eksklusif
              pajak
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchTaxData}
            disabled={loading}
            className="shadow-xs inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
            />
            <span>Segarkan</span>
          </button>

          {data?.canManageConfig && (
            <button
              onClick={() => openTaxWithdrawModal(availableBalance)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white shadow-sm shadow-orange-500/20 transition hover:bg-orange-600 active:scale-95"
              title="Tarik Saldo Pajak ke Rekening Superadmin"
            >
              <Wallet className="h-4 w-4" />
              <span>Tarik Saldo</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 Kartu KPI Bento Bersih */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* Card 1: Saldo Pajak Siap Tarik */}
        <div className="shadow-xs rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Saldo Pajak Siap Tarik
            </span>
            <span className="rounded-lg bg-orange-500/10 p-2 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400">
              <Landmark className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-slate-950 dark:text-white">
            {formatRupiah(availableBalance)}
          </p>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-[11px] text-slate-500">
              Kas pajak terpisah dari keuangan
            </span>
            {data?.canManageConfig && (
              <button
                onClick={() => openTaxWithdrawModal(availableBalance)}
                className="text-[11px] font-bold text-orange-600 hover:underline dark:text-orange-400"
              >
                Tarik Saldo &rarr;
              </button>
            )}
          </div>
        </div>

        {/* Card 2: Pajak Tertahan Escrow */}
        <div className="shadow-xs rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Pajak Tertahan (Escrow)
            </span>
            <span className="rounded-lg bg-blue-500/10 p-2 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-slate-950 dark:text-white">
            {formatRupiah(data?.summary.totalInEscrowTax || 0)}
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            Pesanan sedang diproses / dikirim
          </p>
        </div>

        {/* Card 3: Total Dana Pajak Ditarik */}
        <div className="shadow-xs rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Total Dana Pajak Ditarik
            </span>
            <span className="rounded-lg bg-emerald-500/10 p-2 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-slate-950 dark:text-white">
            {formatRupiah(data?.summary.totalTaxWithdrawn || 0)}
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            {data?.withdrawals.length || 0} kali penarikan dana
          </p>
        </div>

        {/* Card 4: Kebijakan Pajak Aktif */}
        <div className="shadow-xs rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Kebijakan Pajak
            </span>
            <span className="rounded-lg bg-purple-500/10 p-2 text-purple-600 dark:bg-purple-950/40 dark:text-purple-400">
              <ShieldCheck className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-slate-950 dark:text-white">
            {data?.summary.activeTaxCount || 0} / {data?.taxes.length || 6}
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            Jenis pajak aktif dikenakan
          </p>
        </div>
      </div>

      {/* Navigasi Tab Sederhana */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        <button
          onClick={() => setActiveTab('CONFIG')}
          className={`rounded-2xl px-4 py-2 text-xs font-bold transition ${
            activeTab === 'CONFIG'
              ? 'shadow-xs bg-slate-950 text-white dark:bg-white dark:text-slate-950'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400'
          }`}
        >
          Kebijakan Pajak ({data?.taxes.length || 6})
        </button>
        <button
          onClick={() => setActiveTab('LEDGER')}
          className={`rounded-2xl px-4 py-2 text-xs font-bold transition ${
            activeTab === 'LEDGER'
              ? 'shadow-xs bg-slate-950 text-white dark:bg-white dark:text-slate-950'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400'
          }`}
        >
          Jurnal Pemotongan Pesanan ({data?.taxLedger.length || 0})
        </button>
        <button
          onClick={() => setActiveTab('WITHDRAWALS')}
          className={`rounded-2xl px-4 py-2 text-xs font-bold transition ${
            activeTab === 'WITHDRAWALS'
              ? 'shadow-xs bg-slate-950 text-white dark:bg-white dark:text-slate-950'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400'
          }`}
        >
          Riwayat Penarikan Dana Pajak ({data?.withdrawals.length || 0})
        </button>
      </div>

      {/* TAB 1: KONFIGURASI & DASAR HUKUM UU */}
      {activeTab === 'CONFIG' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            {data?.taxes.map((tax) => {
              const isUpdating = updatingTaxId === tax.id
              const isExpanded = Boolean(expandedTaxIds[tax.id])
              return (
                <div
                  key={tax.id}
                  className={`relative flex flex-col justify-between rounded-3xl border p-5 transition ${
                    tax.isEnabled
                      ? 'shadow-xs border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900'
                      : 'border-slate-200 bg-slate-50/80 opacity-75 dark:border-slate-800 dark:bg-slate-950/40'
                  }`}
                >
                  <div>
                    {/* Header Kartu Pajak */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-black text-white dark:bg-white dark:text-slate-900">
                            {tax.code}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              tax.isEnabled
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                            }`}
                          >
                            {tax.isEnabled ? '● Aktif Dikenakan' : '○ Nonaktif'}
                          </span>
                        </div>
                        <h3 className="mt-2 text-sm font-extrabold text-slate-900 dark:text-white">
                          {tax.name}
                        </h3>
                        <p className="mt-0.5 text-xs font-bold text-orange-600 dark:text-orange-400">
                          {tax.basisLabel}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {/* Toggle Button (Superadmin Only) */}
                        {data.canManageConfig && (
                          <button
                            type="button"
                            onClick={() => handleToggleTax(tax)}
                            disabled={isUpdating}
                            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                              tax.isEnabled
                                ? 'bg-orange-500'
                                : 'bg-slate-300 dark:bg-slate-700'
                            } ${isUpdating ? 'cursor-not-allowed opacity-50' : ''}`}
                          >
                            <span
                              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                                tax.isEnabled
                                  ? 'translate-x-5'
                                  : 'translate-x-0'
                              }`}
                            />
                          </button>
                        )}

                        {/* Icon-Only Dropdown Toggle */}
                        <button
                          type="button"
                          onClick={() => toggleTaxExpand(tax.id)}
                          aria-expanded={isExpanded}
                          aria-label={
                            isExpanded
                              ? 'Tutup detail kebijakan pajak'
                              : 'Lihat detail kebijakan pajak'
                          }
                          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
                        >
                          <ChevronDown
                            className={`h-4 w-4 transition-transform duration-200 ${
                              isExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* Rincian Edukasi Perpajakan (Dropdown) */}
                    {isExpanded && (
                      <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                        <div>
                          <span className="font-bold text-slate-700 dark:text-slate-300">
                            Dasar Hukum:
                          </span>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                            {tax.legalBasis}
                          </p>
                        </div>

                        <div>
                          <span className="font-bold text-slate-700 dark:text-slate-300">
                            Tujuan &amp; Penjelasan:
                          </span>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                            {tax.purposeExplanation}
                          </p>
                        </div>

                        <div>
                          <span className="font-bold text-slate-700 dark:text-slate-300">
                            Alur Dana:
                          </span>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                            {tax.moneyFlowExplanation}
                          </p>
                        </div>

                        <div className="rounded-xl bg-slate-100/70 p-2.5 text-[11px] dark:bg-slate-800/50">
                          <span className="font-bold text-slate-700 dark:text-slate-300">
                            Kode e-Billing DJP:
                          </span>
                          <p className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white">
                            {tax.ebillingKapKjs}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Statistik Pemotongan Real-Time */}
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                    <span className="text-slate-500">
                      Terkumpul Siap Setor:
                    </span>
                    <strong className="font-mono text-sm font-black text-slate-950 dark:text-white">
                      {formatRupiah(tax.stats.settledAmount)}
                    </strong>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* TAB 2: JURNAL PEMOTONGAN PESANAN */}
      {activeTab === 'LEDGER' && (
        <div className="shadow-xs rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-extrabold text-slate-950 dark:text-white">
                Jurnal Pemotongan Pajak Pesanan
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pencatatan riil pemotongan pajak dari setiap pesanan yang telah
                dibayar
              </p>
            </div>
            <span className="rounded-xl bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {data?.taxLedger.length || 0} Transaksi
            </span>
          </div>

          {loading ? (
            <div className="flex h-48 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-orange-500" />
            </div>
          ) : !data?.taxLedger || data.taxLedger.length === 0 ? (
            <div className="py-12 text-center text-slate-400">
              Belum ada riwayat pemotongan pajak pesanan.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:border-slate-800">
                    <th className="pb-3">Pesanan &amp; Tanggal</th>
                    <th className="pb-3">Toko / NPWP</th>
                    <th className="pb-3">Nilai Transaksi</th>
                    <th className="pb-3">Rincian Pajak</th>
                    <th className="pb-3 text-right">Potongan Pajak</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.taxLedger.map((row) => (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30"
                    >
                      <td className="py-3 pr-3">
                        <p className="font-mono font-bold text-slate-900 dark:text-white">
                          #{row.orderNumber}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {new Date(row.date).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </p>
                      </td>
                      <td className="py-3 pr-3">
                        <p className="font-bold text-slate-800 dark:text-slate-200">
                          {row.storeName}
                        </p>
                        <p className="font-mono text-[10px] text-slate-400">
                          {row.npwp}
                        </p>
                      </td>
                      <td className="py-3 pr-3 font-mono font-bold text-slate-800 dark:text-slate-200">
                        {formatRupiah(row.subtotalAfterDiscount)}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex flex-wrap gap-1">
                          {row.taxItems.map((item, idx) => (
                            <span
                              key={idx}
                              className="rounded-md bg-orange-50 px-1.5 py-0.5 text-[10px] font-bold text-orange-700 dark:bg-orange-950/40 dark:text-orange-300"
                            >
                              {item.shortName}: {formatRupiah(item.amount)}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 text-right font-mono font-bold text-rose-600 dark:text-rose-400">
                        -{formatRupiah(row.totalTaxDeducted)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: RIWAYAT PENARIKAN DANA PAJAK */}
      {activeTab === 'WITHDRAWALS' && (
        <div className="shadow-xs rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-extrabold text-slate-950 dark:text-white">
                Riwayat Penarikan Dana Pajak
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pencatatan penarikan dana eksklusif kas penampungan pajak
              </p>
            </div>
            {data?.canManageConfig && (
              <button
                onClick={() => openTaxWithdrawModal(availableBalance)}
                className="shadow-xs inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-orange-600"
              >
                <Wallet className="h-3.5 w-3.5" />
                <span>Tarik Saldo</span>
              </button>
            )}
          </div>

          {!data?.withdrawals || data.withdrawals.length === 0 ? (
            <div className="py-12 text-center text-slate-400">
              Belum ada riwayat penarikan dana kas pajak.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {data.withdrawals.map((w) => (
                <div
                  key={w.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-950/30 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-black tracking-wider text-white">
                        {w.refNumber}
                      </span>
                      <span className="text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400">
                        ● Berhasil Ditarik
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300">
                      Tujuan: <strong>{w.bankName}</strong> —{' '}
                      <code className="font-mono font-bold">
                        {w.accountNumber}
                      </code>{' '}
                      (a.n. {w.accountName})
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Ditarik oleh <strong>{w.requestedBy}</strong> pada{' '}
                      {new Date(w.createdAt).toLocaleDateString('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {w.notes ? ` • ${w.notes}` : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">
                      Nominal Ditarik
                    </p>
                    <p className="font-mono text-base font-black text-emerald-600 dark:text-emerald-400">
                      {formatRupiah(w.amount)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL TARIK DANA PAJAK (EKSKLUSIF PAJAK) */}
      {showWithdrawModal && (
        <div className="backdrop-blur-xs fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-500/10 text-orange-600">
                  <ArrowDownToLine className="h-4 w-4" />
                </span>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Tarik Saldo Kas Pajak
                </h3>
              </div>
              <button
                onClick={() => setShowWithdrawModal(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleWithdrawSubmit} className="mt-4 space-y-3.5">
              {/* Box Info Saldo Siap Tarik */}
              <div className="rounded-2xl border border-orange-200 bg-orange-50/70 p-3.5 dark:border-orange-900/60 dark:bg-orange-950/30">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-orange-700 dark:text-orange-400">
                  Saldo Kas Pajak Siap Tarik
                </span>
                <p className="mt-1 font-mono text-xl font-black text-orange-950 dark:text-orange-200">
                  {formatRupiah(availableBalance)}
                </p>
              </div>

              {/* Rekening Tujuan Pencairan (Rekening Superadmin yang sama dengan Keuangan) */}
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Rekening Tujuan Pencairan (Superadmin)
                </label>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {superadminBank.bankName} · {superadminBank.accountName}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                    {superadminBank.accountNumber}
                  </p>
                </div>
              </div>

              {/* Input Nominal */}
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Nominal Penarikan (Rp):{' '}
                    <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (availableBalance > 0) {
                        setWithdrawAmount(String(availableBalance))
                      } else {
                        toast.error('Saldo kas pajak siap tarik saat ini Rp 0')
                      }
                    }}
                    className="text-[10.5px] font-bold text-orange-600 hover:underline dark:text-orange-400"
                  >
                    Tarik Semua
                  </button>
                </div>
                <input
                  type="number"
                  required
                  min="1"
                  max={availableBalance > 0 ? availableBalance : undefined}
                  placeholder="Masukkan nominal penarikan..."
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-orange-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </div>

              {/* Catatan */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Catatan (Opsional):
                </label>
                <input
                  type="text"
                  placeholder="Keterangan penarikan saldo kas pajak..."
                  value={withdrawNotes}
                  onChange={(e) => setWithdrawNotes(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-orange-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </div>

              {/* Kode OTP WhatsApp (Langsung di bawah catatan dalam modal yang sama) */}
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Kode OTP WhatsApp (6 Digit):{' '}
                    <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex items-center gap-2 text-[10.5px]">
                    {taxOtpExpiry > 0 && (
                      <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                        {Math.floor(taxOtpExpiry / 60)}:
                        {(taxOtpExpiry % 60).toString().padStart(2, '0')}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={requestTaxOtpInline}
                      disabled={sendingTaxOtp || taxOtpCooldown > 0}
                      className="font-bold text-orange-600 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 dark:text-orange-400"
                    >
                      {sendingTaxOtp
                        ? 'Mengirim...'
                        : taxOtpCooldown > 0
                          ? `Kirim Ulang (${taxOtpCooldown}d)`
                          : 'Kirim Ulang OTP'}
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={6}
                  placeholder="000000"
                  value={withdrawOtpCode}
                  onChange={(e) =>
                    setWithdrawOtpCode(
                      e.target.value.replace(/[^0-9]/g, '').slice(0, 6)
                    )
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white py-2 text-center font-mono text-base font-black tracking-widest text-slate-900 placeholder-slate-300 focus:border-orange-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowWithdrawModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    submittingWithdraw ||
                    availableBalance <= 0 ||
                    withdrawOtpCode.trim().length !== 6
                  }
                  className="shadow-xs inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-50"
                >
                  {submittingWithdraw ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Memproses...</span>
                    </>
                  ) : (
                    <span>Konfirmasi Tarik Saldo</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
