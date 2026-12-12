'use client'

import React from 'react'
import { FinanceStats, ReportData } from './types'

interface FinanceKpiCardsProps {
  stats: FinanceStats
  reportData: ReportData
  isConsolidated: boolean
  isPlatformCommissionOnly?: boolean
  onOpenWithdrawModal: () => void
}

export function FinanceKpiCards({
  stats,
  reportData,
  isConsolidated,
  isPlatformCommissionOnly = false,
  onOpenWithdrawModal,
}: FinanceKpiCardsProps) {
  const courierBreakdown = stats?.courierBreakdown ?? {
    shippedCount: 0,
    inProgressCount: 0,
    paidCount: 0,
    complainedCount: 0,
    totalEscrowOrders: 0,
  }

  return (
    <div className="no-scrollbar flex items-stretch gap-3 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:pb-0 lg:grid-cols-5">
      {/* Card 1: Saldo Siap Ditarik */}
      <div className="shadow-xs min-w-[200px] flex-1 rounded-2xl border border-slate-200/80 bg-white p-3.5 transition-all duration-200 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 sm:min-w-0 sm:p-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            SALDO SIAP CAIR
          </span>
          <span className="inline-block h-2 w-2 rounded-full bg-orange-500" />
        </div>
        <div className="mt-2.5">
          <div className="flex items-baseline gap-1">
            <span className="text-sm font-semibold text-slate-400">Rp</span>
            <p className="truncate text-xl font-black tabular-nums tracking-tight text-slate-950 dark:text-white">
              {stats.availableBalance.toLocaleString('id-ID')}
            </p>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800">
            <span className="text-[11px] text-slate-400">
              {stats.totalCompletedOrders ?? reportData.orders?.total ?? 0}{' '}
              transaksi · Non-pajak
            </span>
            <button
              type="button"
              onClick={onOpenWithdrawModal}
              className="inline-flex items-center text-xs font-bold text-slate-700 hover:underline dark:text-slate-400"
            >
              Tarik &gt;
            </button>
          </div>
        </div>
      </div>

      {/* Card 2: Pendapatan Kotor / GMV */}
      <div className="shadow-xs min-w-[200px] flex-1 rounded-2xl border border-slate-200/80 bg-white p-3.5 transition-all duration-200 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 sm:min-w-0 sm:p-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isPlatformCommissionOnly
              ? 'KOMISI PLATFORM'
              : isConsolidated
                ? 'TOTAL OMZET (GMV)'
                : 'PENDAPATAN KOTOR'}
          </span>
        </div>
        <div className="mt-2.5">
          <div className="flex items-baseline gap-1">
            <span className="text-sm font-semibold text-slate-400">Rp</span>
            <p className="truncate text-xl font-black tabular-nums tracking-tight text-slate-950 dark:text-white">
              {(isPlatformCommissionOnly
                ? stats.platformCommission
                : (reportData.financials?.grossRevenue ?? stats.grossRevenue)
              ).toLocaleString('id-ID')}
            </p>
          </div>
          <div className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-400 dark:border-slate-800">
            {isPlatformCommissionOnly
              ? 'Bagi Hasil Platform'
              : `${stats.totalUnitsSold || (reportData.financials?.totalCompletedUnits ?? 0)} unit terjual`}
          </div>
        </div>
      </div>

      {/* Card 3: Total HPP (Modal) */}
      <div className="shadow-xs min-w-[200px] flex-1 rounded-2xl border border-slate-200/80 bg-white p-3.5 transition-all duration-200 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 sm:min-w-0 sm:p-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            TOTAL HPP (MODAL)
          </span>
        </div>
        <div className="mt-2.5">
          <div className="flex items-baseline gap-1">
            <span className="text-sm font-semibold text-slate-400">Rp</span>
            <p className="truncate text-xl font-black tabular-nums tracking-tight text-slate-950 dark:text-white">
              {(isPlatformCommissionOnly
                ? 0
                : (reportData.financials?.cogs ?? 0)
              ).toLocaleString('id-ID')}
            </p>
          </div>
          <div className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-400 dark:border-slate-800">
            Bebas Modal
          </div>
        </div>
      </div>

      {/* Card 4: Laba Bersih Toko */}
      <div className="shadow-xs min-w-[200px] flex-1 rounded-2xl border border-slate-200/80 bg-white p-3.5 transition-all duration-200 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 sm:min-w-0 sm:p-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isPlatformCommissionOnly
              ? 'LABA BERSIH PLATFORM'
              : isConsolidated
                ? 'LABA KOMISI PLATFORM'
                : 'LABA BERSIH TOKO'}
          </span>
        </div>
        <div className="mt-2.5">
          <div className="flex items-baseline gap-1">
            <span className="text-sm font-semibold text-slate-400">Rp</span>
            <p className="truncate text-xl font-black tabular-nums tracking-tight text-slate-950 dark:text-white">
              {(isPlatformCommissionOnly || isConsolidated
                ? stats.platformCommission
                : Math.max(
                    0,
                    (stats as any).storeNetProfit ??
                      reportData.financials?.storeNetProfit ??
                      reportData.financials?.netProfit ??
                      stats.completedNetRevenue
                  )
              ).toLocaleString('id-ID')}
            </p>
          </div>
          <div className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] font-semibold text-orange-600 dark:border-slate-800">
            {isPlatformCommissionOnly
              ? '100% Laba Jasa'
              : `Margin ${reportData.financials?.netMarginPct ?? 0}%`}
          </div>
        </div>
      </div>

      {/* Card 5: Dana Escrow (Tertahan) */}
      <div className="shadow-xs min-w-[200px] flex-1 rounded-2xl border border-slate-200/80 bg-white p-3.5 transition-all duration-200 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 sm:min-w-0 sm:p-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isPlatformCommissionOnly
              ? 'KOMISI ESCROW (TERTAHAN)'
              : 'DANA ESCROW (TERT...'}
          </span>
        </div>
        <div className="mt-2.5">
          <div className="flex items-baseline gap-1">
            <span className="text-sm font-semibold text-slate-400">Rp</span>
            <p className="truncate text-xl font-black tabular-nums tracking-tight text-slate-950 dark:text-white">
              {stats.escrowBalance.toLocaleString('id-ID')}
            </p>
          </div>
          <div className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-400 dark:border-slate-800">
            {courierBreakdown.totalEscrowOrders} pesanan dalam proses
          </div>
        </div>
      </div>
    </div>
  )
}
