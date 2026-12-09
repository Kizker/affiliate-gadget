'use client'

import React from 'react'
import { RotateCcw, Package, Wrench, MapPin, X } from 'lucide-react'
import {
  ActiveOrderContext,
  ActiveServiceContext,
  ActiveProductContext,
} from './chat-types'

interface ChatOrderContextBarProps {
  activeOrderContext: ActiveOrderContext
  messageInput: string
  onSendMessage: (msgToSend: string) => void
  onDismiss: () => void
}

export function ChatOrderContextBar({
  activeOrderContext,
  messageInput,
  onSendMessage,
  onDismiss,
}: ChatOrderContextBarProps) {
  return (
    <div
      className={`flex shrink-0 items-center justify-between gap-2.5 border-t px-3.5 py-2 ${
        activeOrderContext.returnRequest
          ? 'border-purple-200/80 bg-gradient-to-r from-purple-50/90 via-orange-50/40 to-white dark:border-purple-900/40 dark:from-purple-950/40 dark:via-slate-900 dark:to-slate-900'
          : 'border-blue-100 bg-blue-50/80 dark:border-blue-900/40 dark:bg-blue-950/30'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {activeOrderContext.productImage ? (
          <img
            src={activeOrderContext.productImage}
            alt=""
            width={44}
            height={44}
            loading="lazy"
            decoding="async"
            className={`h-11 w-11 shrink-0 rounded-xl border bg-white object-cover p-0.5 ${
              activeOrderContext.returnRequest
                ? 'border-purple-200 dark:border-purple-800'
                : 'border-blue-200 dark:border-blue-800'
            }`}
          />
        ) : (
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
              activeOrderContext.returnRequest
                ? 'bg-purple-100 text-purple-600 dark:bg-purple-950 dark:text-purple-400'
                : 'bg-blue-100 text-blue-600 dark:bg-blue-950 dark:text-blue-400'
            }`}
          >
            {activeOrderContext.returnRequest ? (
              <RotateCcw className="h-5 w-5" />
            ) : (
              <Package className="h-5 w-5" />
            )}
          </div>
        )}
        {activeOrderContext.returnRequest ? (
          <div className="min-w-0 flex-1 space-y-0.5">
            <div>
              <span
                className={`inline-block whitespace-nowrap rounded-md px-1.5 py-0.5 text-[9.5px] font-black uppercase leading-none tracking-wider ${
                  activeOrderContext.returnRequest.status === 'COMPLETED'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300'
                }`}
              >
                {activeOrderContext.returnRequest.status === 'COMPLETED'
                  ? activeOrderContext.returnRequest.type === 'REFUND' ||
                    String(activeOrderContext.returnRequest.reason || '')
                      .toLowerCase()
                      .includes('refund')
                    ? 'Refund Selesai'
                    : 'Tukar Selesai'
                  : 'Pengajuan Retur'}
              </span>
            </div>
            {activeOrderContext.orderNumber && (
              <p className="truncate whitespace-nowrap font-mono text-[11px] font-bold leading-tight text-slate-900 dark:text-white">
                #{activeOrderContext.orderNumber}
              </p>
            )}
            <p className="truncate text-xs font-bold leading-tight text-slate-900 dark:text-white">
              {activeOrderContext.variantName ||
                activeOrderContext.productName ||
                'Unit Gadget'}
            </p>
            <p
              className={`truncate text-[11px] font-medium leading-tight ${
                activeOrderContext.returnRequest.status === 'COMPLETED'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-purple-700 dark:text-purple-300'
              }`}
            >
              {(activeOrderContext.returnRequest.reason || 'Kendala Unit')
                .replace(/^(kendala|kerusakan|alasan)\s*:\s*/i, '')
                .trim()}
            </p>
          </div>
        ) : (
          <div className="min-w-0 flex-1 space-y-0.5">
            <div>
              <span className="inline-block whitespace-nowrap rounded-md bg-blue-100 px-1.5 py-0.5 text-[9.5px] font-black uppercase leading-none tracking-wider text-blue-700 dark:bg-blue-900/60 dark:text-blue-300">
                Pesanan
              </span>
            </div>
            {activeOrderContext.orderNumber && (
              <p className="truncate whitespace-nowrap font-mono text-[11px] font-bold leading-tight text-slate-900 dark:text-white">
                #{activeOrderContext.orderNumber}
              </p>
            )}
            {activeOrderContext.productName && (
              <p className="truncate text-xs font-semibold leading-tight text-slate-800 dark:text-slate-200">
                {activeOrderContext.variantName ||
                  activeOrderContext.productName}
              </p>
            )}
            {activeOrderContext.total ? (
              <p className="whitespace-nowrap font-mono text-[11px] font-bold leading-tight text-orange-600 dark:text-orange-400">
                Rp {activeOrderContext.total.toLocaleString('id-ID')}
              </p>
            ) : null}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            const isCompletedRefund =
              activeOrderContext.returnRequest?.status === 'COMPLETED' &&
              (activeOrderContext.returnRequest?.type === 'REFUND' ||
                String(activeOrderContext.returnRequest?.reason || '')
                  .toLowerCase()
                  .includes('refund'))
            const defaultMsg = isCompletedRefund
              ? `Tanya Refund Selesai #${activeOrderContext.orderNumber || ''}`
              : activeOrderContext.returnRequest
                ? `Tanya Status Retur #${activeOrderContext.orderNumber || ''}`
                : `Tanya Pesanan #${activeOrderContext.orderNumber || ''}`
            const msgToSend = messageInput.trim() || defaultMsg
            onSendMessage(msgToSend)
          }}
          className={`shadow-2xs inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-[10.5px] font-bold transition sm:px-3 ${
            activeOrderContext.returnRequest?.status === 'COMPLETED'
              ? 'border-emerald-300 bg-emerald-600 text-white hover:bg-emerald-700'
              : activeOrderContext.returnRequest
                ? 'border-purple-300 bg-purple-600 text-white hover:bg-purple-700'
                : 'border-blue-300 bg-blue-600 text-white hover:bg-blue-700'
          }`}
        >
          <span>
            {activeOrderContext.returnRequest?.status === 'COMPLETED'
              ? activeOrderContext.returnRequest.type === 'REFUND' ||
                String(activeOrderContext.returnRequest.reason || '')
                  .toLowerCase()
                  .includes('refund')
                ? 'Tanya Refund Selesai'
                : 'Tanya Unit Pengganti'
              : activeOrderContext.returnRequest
                ? 'Tanya Status Retur'
                : 'Tanya Pesanan'}
          </span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup ringkasan pesanan"
          className="p-1 text-slate-400 transition hover:text-slate-600 dark:hover:text-slate-200"
          title="Tutup ringkasan"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

interface ChatServiceContextBarProps {
  activeServiceContext: ActiveServiceContext
  messageInput: string
  onSendMessage: (msgToSend: string) => void
  onDismiss: () => void
}

export function ChatServiceContextBar({
  activeServiceContext,
  messageInput,
  onSendMessage,
  onDismiss,
}: ChatServiceContextBarProps) {
  const isSpecificService = Boolean(activeServiceContext.serviceName)

  return (
    <div className="flex shrink-0 items-center justify-between gap-3 border-t border-emerald-100 bg-emerald-50/80 px-4 py-2.5 dark:border-emerald-900/40 dark:bg-emerald-950/30">
      <div className="flex min-w-0 items-center gap-2.5">
        {isSpecificService ? (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-900/50">
            <Wrench className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
          </div>
        ) : activeServiceContext.mitraImage ? (
          <img
            src={activeServiceContext.mitraImage}
            alt=""
            width={40}
            height={40}
            loading="lazy"
            decoding="async"
            className="h-10 w-10 shrink-0 rounded-xl border border-emerald-200/80 bg-white object-cover"
          />
        ) : (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-900/50">
            <Wrench className="h-5 w-5 text-emerald-600" />
          </div>
        )}
        <div className="min-w-0">
          {isSpecificService ? (
            <>
              <div className="flex items-center gap-1.5">
                <span className="shrink-0 text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400">
                  Layanan:
                </span>
                <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                  {activeServiceContext.serviceName}
                </span>
              </div>
              {activeServiceContext.servicePrice ? (
                <p className="mt-0.5 truncate whitespace-nowrap text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  {activeServiceContext.servicePrice}
                </p>
              ) : (
                <p className="mt-0.5 truncate whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                  {activeServiceContext.mitraName}
                </p>
              )}
            </>
          ) : (
            <>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400">
                  Konsultasi Servis:
                </span>
                <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                  {activeServiceContext.mitraName}
                </span>
              </div>
              {activeServiceContext.mitraCity && (
                <p className="mt-0.5 flex items-center gap-1 truncate whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                  <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                  <span className="truncate">
                    {activeServiceContext.mitraCity}
                  </span>
                </p>
              )}
            </>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            const defaultMsg = isSpecificService
              ? `Tanya Layanan: ${activeServiceContext.serviceName}`
              : `Konsultasi Servis: ${activeServiceContext.mitraName}`
            const msgToSend = messageInput.trim() || defaultMsg
            onSendMessage(msgToSend)
          }}
          className="shadow-2xs hidden cursor-pointer items-center gap-1 rounded-full border border-emerald-200 bg-white px-3 py-1 text-[10.5px] font-bold text-emerald-600 transition hover:bg-emerald-50 dark:border-emerald-900 dark:bg-slate-900 dark:text-emerald-300 sm:inline-flex"
        >
          <span>{isSpecificService ? 'Tanya Layanan' : 'Tanya Servis'}</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup ringkasan servis"
          className="p-1 text-slate-400 transition hover:text-slate-600 dark:hover:text-slate-200"
          title="Tutup ringkasan"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

interface ChatProductContextBarProps {
  activeProductContext: ActiveProductContext
  messageInput: string
  onSendMessage: (msgToSend: string) => void
  onDismiss: () => void
}

export function ChatProductContextBar({
  activeProductContext,
  messageInput,
  onSendMessage,
  onDismiss,
}: ChatProductContextBarProps) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-2.5 border-t border-orange-100 bg-orange-50/80 px-3.5 py-2 dark:border-orange-900/40 dark:bg-orange-950/30">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {activeProductContext.productImage ? (
          <img
            src={activeProductContext.productImage}
            alt=""
            width={40}
            height={40}
            loading="lazy"
            decoding="async"
            className="h-10 w-10 shrink-0 rounded-xl border border-orange-200/80 bg-white object-cover"
          />
        ) : (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-100 dark:bg-orange-900/50">
            <Package className="h-5 w-5 text-orange-600" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="shrink-0 text-[10px] font-black uppercase text-orange-600 dark:text-orange-400">
              Membahas:
            </span>
            <span className="truncate text-xs font-bold leading-tight text-slate-900 dark:text-white">
              {activeProductContext.productName}
            </span>
          </div>
          {activeProductContext.variantName && (
            <p className="truncate text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              Varian: {activeProductContext.variantName}
            </p>
          )}
          {activeProductContext.productPrice !== undefined && (
            <p className="whitespace-nowrap font-mono text-[11px] font-bold leading-snug text-orange-600 dark:text-orange-400">
              Rp {activeProductContext.productPrice.toLocaleString('id-ID')}
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            const defaultMsg = `Tanya Unit: ${activeProductContext.productName}${activeProductContext.variantName ? ` (${activeProductContext.variantName})` : ''}`
            const msgToSend = messageInput.trim() || defaultMsg
            onSendMessage(msgToSend)
          }}
          className="shadow-2xs hidden cursor-pointer items-center gap-1 rounded-full border border-orange-200 bg-white px-3 py-1 text-[10.5px] font-bold text-orange-600 transition hover:bg-orange-50 dark:border-orange-900 dark:bg-slate-900 dark:text-orange-300 sm:inline-flex"
        >
          <span>Tanya Unit</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup ringkasan produk"
          className="p-1 text-slate-400 transition hover:text-slate-600 dark:hover:text-slate-200"
          title="Tutup ringkasan"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
