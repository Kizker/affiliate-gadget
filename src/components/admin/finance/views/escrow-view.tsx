'use client'

import React from 'react'
import { CourierBreakdown } from '../types'

interface EscrowViewProps {
  courierBreakdown: CourierBreakdown
}

export function EscrowView({ courierBreakdown }: EscrowViewProps) {
  return (
    <div className="space-y-5 duration-200 animate-in fade-in">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Shipped */}
        <div className="rounded-2xl border border-slate-200/80 bg-slate-100/50 p-5 dark:border-slate-700/40 dark:bg-slate-900/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-300">
              Dalam Pengiriman Kurir
            </span>
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-black text-slate-800">
              SHIPPED
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold text-slate-800 dark:text-slate-200">
            {courierBreakdown.shippedCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-800 dark:text-slate-300">
            Kurir JNE / Gojek sedang menuju alamat pembeli
          </p>
        </div>

        {/* In Progress */}
        <div className="rounded-2xl border border-orange-200/80 bg-orange-50/50 p-5 dark:border-orange-800/40 dark:bg-orange-950/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-orange-700 dark:text-orange-300">
              Sedang Dipacking Toko
            </span>
            <span className="rounded-full bg-orange-200 px-2 py-0.5 text-[10px] font-black text-orange-700">
              IN_PROGRESS
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold text-orange-700 dark:text-orange-300">
            {courierBreakdown.inProgressCount}
          </p>
          <p className="mt-1 text-[11px] text-orange-700 dark:text-orange-300">
            Menunggu kurir Biteship melakukan pickup
          </p>
        </div>

        {/* Paid */}
        <div className="rounded-2xl border border-orange-200/80 bg-orange-50/50 p-5 dark:border-orange-800/40 dark:bg-orange-950/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-orange-700 dark:text-orange-300">
              Pembayaran Terverifikasi
            </span>
            <span className="rounded-full bg-orange-200 px-2 py-0.5 text-[10px] font-black text-orange-700">
              PAID
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold text-orange-700 dark:text-orange-300">
            {courierBreakdown.paidCount}
          </p>
          <p className="mt-1 text-[11px] text-orange-700 dark:text-orange-300">
            Dana aman tersimpan di Rekening Escrow Midtrans
          </p>
        </div>

        {/* Complained */}
        <div className="rounded-2xl border border-slate-200/80 bg-slate-100/50 p-5 dark:border-slate-700/40 dark:bg-slate-900/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-300">
              Ditahan Komplain Retur
            </span>
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-black text-slate-800">
              COMPLAINED
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold text-slate-800 dark:text-slate-200">
            {courierBreakdown.complainedCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-800 dark:text-slate-300">
            Dana ditahan hingga investigasi retur garansi selesai
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
          Prinsip Keamanan Rekening Escrow Midtrans & Perlindungan Saldo
        </h3>
        <div className="mt-3 space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
          <p className="leading-relaxed">
            1. <strong>Pelepasan Otomatis:</strong> Dana penjualan ditahan
            secara aman di Rekening Escrow resmi Midtrans dan otomatis
            dilepaskan ke <strong>Saldo Siap Cair</strong> saat pesanan
            berstatus{' '}
            <span className="font-bold text-orange-600 dark:text-orange-400">
              COMPLETED
            </span>{' '}
            (pembeli mengonfirmasi pesanan diterima atau 3 hari pasca tiba
            kurir).
          </p>
          <p className="leading-relaxed">
            2. <strong>Perlindungan Beban Pengembalian:</strong> Jika terjadi
            klaim garansi 30 hari atau retur ganti unit baru, saldo escrow
            pesanan tersebut diproteksi hingga toko menyelesaikan
            servis/pengiriman unit pengganti kurir Biteship.
          </p>
          <p className="leading-relaxed">
            3. <strong>Pencairan Mandiri:</strong> Saldo yang telah selesai
            dapat langsung dicairkan kapan saja ke Rekening Bank Mandiri PT
            resmi cabang toko menggunakan verifikasi OTP 2FA WhatsApp.
          </p>
        </div>
      </div>
    </div>
  )
}
