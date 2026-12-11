'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import {
  Check,
  RotateCcw,
  Clock,
  Star,
  Play,
  Ban,
  MessageCircle,
  ShieldCheck,
  Truck,
  MapPin,
  CheckCircle2,
  Search,
  XCircle,
  MessageSquare,
  Copy,
  Printer,
  ChevronDown,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  OrderData,
  OrderDetailItem,
  OrderReturnRequest,
  OrderComplaint,
  OrderReview,
  StatusBadgeInfo,
  DEFAULT_GADGET_IMAGE,
  formatPrice,
} from './order-detail-types'
import { AuditTimelineStep } from './order-desktop-audit-timeline-card'
import { CustomerPaymentBreakdown } from './customer-payment-breakdown'
import { splitOrderItemsForDisplay } from '@/lib/order-return-utils'
import { OrderItemReturnTrackingDropdown } from './order-item-return-tracking-dropdown'
import { InlinePackageTimeline } from '@/components/shipping/inline-package-timeline'
import type { OrderCancelRequestMetadata } from '@/lib/order-cancel-request'

interface OrderMobileViewProps {
  order: OrderData
  copied: boolean
  copyOrderNumber: () => void
  currentStatus: StatusBadgeInfo
  contextualTime: {
    label: string
    fullDateTime: string
  }
  latestReturnRequest: OrderReturnRequest | null
  latestComplaint: OrderComplaint | null
  returnTrackingNumber: string
  setReturnTrackingNumber: (val: string) => void
  returnCourier?: string
  setReturnCourier?: (val: string) => void
  handleSaveReturnTracking: () => void
  isSavingReturnTracking: boolean
  onOpenResiModal: (waybill: string, courier: string) => void
  handleViewThermalLabel: () => void
  handleViewReturnThermalLabel?: (awb?: string) => void
  viewingLabel: boolean
  auditTimeline: AuditTimelineStep[]
  chatParams: URLSearchParams
  canCancel: boolean
  cancelRequest?: OrderCancelRequestMetadata | null
  canConfirmReceived: boolean
  canManuallyComplete?: boolean
  canCancelReturn?: boolean
  isCancellingReturn?: boolean
  isWholeOrderReturnRejected?: boolean
  isCompleted: boolean
  hasActiveClaim: boolean
  canRequestReturnOrComplaint: boolean
  isConfirming: boolean
  currentReview: OrderReview | null
  customTotal?: number
  customSubtotal?: number
  customItems?: any[]
  customNote?: string
  hideShippingAndInsurance?: boolean
  paymentTitle?: string
  onOpenMedia?: (index: number) => void
  onPayNow: () => void
  onConfirmReceived: () => void
  onOpenCompleteModal?: () => void
  onCancelReturn?: () => void
  onOpenReturn: () => void
  onOpenReturnForItem?: (item: OrderDetailItem) => void
  onOpenComplaint: () => void
  onOpenRating: () => void
  onOpenRatingForItem?: (item: OrderDetailItem) => void
  onOpenCancel: () => void
}

export function OrderMobileView({
  order,
  copied,
  copyOrderNumber,
  currentStatus,
  contextualTime,
  latestReturnRequest,
  latestComplaint,
  returnTrackingNumber,
  setReturnTrackingNumber,
  returnCourier = 'JNE',
  setReturnCourier,
  handleSaveReturnTracking,
  isSavingReturnTracking,
  onOpenResiModal,
  handleViewThermalLabel,
  handleViewReturnThermalLabel,
  viewingLabel,
  auditTimeline,
  chatParams,
  canCancel,
  cancelRequest,
  canConfirmReceived,
  canManuallyComplete = false,
  canCancelReturn = false,
  isCancellingReturn = false,
  isWholeOrderReturnRejected = false,
  isCompleted,
  hasActiveClaim,
  canRequestReturnOrComplaint,
  isConfirming,
  currentReview,
  customTotal,
  customSubtotal,
  customItems,
  customNote,
  hideShippingAndInsurance,
  paymentTitle,
  onOpenMedia,
  onPayNow,
  onConfirmReceived,
  onOpenCompleteModal,
  onCancelReturn,
  onOpenReturn,
  onOpenReturnForItem,
  onOpenComplaint,
  onOpenRating,
  onOpenRatingForItem,
  onOpenCancel,
}: OrderMobileViewProps) {
  const [openTrackingItemId, setOpenTrackingItemId] = useState<string | null>(
    null
  )
  const totalItemCount = order.items.reduce(
    (acc, it) => acc + (it.quantity || 1),
    0
  )
  const displayItems = splitOrderItemsForDisplay(
    order.items,
    order.returnRequests
  )
  const isMultiDisplay = displayItems.length > 1 || order.items.length > 1
  const isReturnedOrder =
    order.status === 'RETURNED' || Boolean(latestReturnRequest)
  const showCompletedBadge = isCompleted && !isReturnedOrder
  const subtotalAmount =
    order.subtotal ||
    order.items.reduce(
      (sum, it) => sum + (it.subtotal || it.price * it.quantity),
      0
    )

  return (
    <div className="block space-y-3.5 pb-6 md:hidden">
      {/* ── CARD 1: STATUS PESANAN & WAKTU TRANSAKSI ────────────── */}
      <div className="shadow-xs rounded-2xl border border-slate-100 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2.5">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Status Pesanan
          </span>
          <div
            className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${
              showCompletedBadge
                ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                : currentStatus.badgeBg
            }`}
          >
            {showCompletedBadge ? 'Selesai' : currentStatus.label}
          </div>
        </div>

        <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800">
          <span className="text-slate-400 dark:text-slate-500">
            Waktu Transaksi
          </span>
          <span className="font-medium text-slate-800 dark:text-slate-200">
            {contextualTime.fullDateTime}
          </span>
        </div>
      </div>

      {/* ── CARD 2: PRODUK DIPESAN ──────────────────────────────── */}
      <div className="shadow-xs rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between pb-3">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            PRODUK DIPESAN
          </span>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {totalItemCount} Barang
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {displayItems.map((displayItem) => {
            const item = displayItem.item
            const itemImage =
              item.product?.images?.[0] ||
              item.rentalItem?.images?.[0] ||
              DEFAULT_GADGET_IMAGE
            const itemLink = item.product ? `/gadget/${item.product.slug}` : '#'
            const itemSpecificReturn = displayItem.matchedReturn
            const isItemClaimActive = Boolean(
              itemSpecificReturn &&
              ['PENDING', 'IN_REVIEW', 'APPROVED'].includes(
                itemSpecificReturn.status
              )
            )
            const isItemRejected = Boolean(
              itemSpecificReturn && itemSpecificReturn.status === 'REJECTED'
            )
            const isItemRefunded = Boolean(
              itemSpecificReturn &&
              itemSpecificReturn.status === 'COMPLETED' &&
              itemSpecificReturn.type === 'REFUND'
            )
            const isItemReplacementCompleted = Boolean(
              itemSpecificReturn &&
              itemSpecificReturn.status === 'COMPLETED' &&
              itemSpecificReturn.type !== 'REFUND'
            )
            const canReturnThisCard =
              canRequestReturnOrComplaint &&
              (!displayItem.isReturnedUnit || isItemReplacementCompleted) &&
              !isItemClaimActive &&
              !isItemRejected &&
              !isItemRefunded
            const showReturnStatusPill = Boolean(
              itemSpecificReturn &&
              !(isItemReplacementCompleted && canReturnThisCard)
            )

            return (
              <div key={displayItem.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-start gap-3">
                  <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-50 dark:bg-slate-800/80">
                    <img
                      src={itemImage}
                      alt={item.product?.name || 'Gadget'}
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        e.currentTarget.src = DEFAULT_GADGET_IMAGE
                      }}
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <Link
                      href={itemLink}
                      className="line-clamp-1 block text-sm font-bold text-slate-900 transition hover:text-orange-500 dark:text-white"
                    >
                      {item.product?.name ||
                        item.service?.name ||
                        item.notes ||
                        'Unit Gadget Original'}
                    </Link>
                    {item.variantName && (
                      <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-400">
                        {item.variantName.replace(/,/g, ' •')}
                      </p>
                    )}
                    <div className="mt-2 flex items-center justify-between text-xs">
                      <span className="text-xs font-medium text-slate-400 dark:text-slate-400">
                        {displayItem.displayQuantity}x
                      </span>
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {formatPrice(displayItem.displaySubtotal)}
                      </span>
                    </div>
                  </div>
                </div>

                {isMultiDisplay && (
                  <div className="mt-2.5 flex w-full flex-nowrap items-center justify-between gap-1.5 border-t border-slate-100/80 pt-2 dark:border-slate-800/80">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {showReturnStatusPill && itemSpecificReturn && (
                        <span className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-2 py-1 text-[10px] font-bold text-purple-700 dark:border-purple-800/60 dark:bg-purple-950/40 dark:text-purple-300">
                          <RotateCcw className="h-3 w-3 shrink-0 text-purple-600" />
                          <span className="truncate whitespace-nowrap">
                            {(() => {
                              const isRefund =
                                itemSpecificReturn.type === 'REFUND'
                              const actionText = isRefund
                                ? 'Refund'
                                : itemSpecificReturn.type === 'REPLACEMENT'
                                  ? 'Tukar Unit'
                                  : 'Retur'

                              if (itemSpecificReturn.status === 'PENDING') {
                                return `Menunggu Verifikasi ${actionText}`
                              }
                              if (itemSpecificReturn.status === 'IN_REVIEW') {
                                return `${actionText} Sedang Ditinjau`
                              }
                              if (itemSpecificReturn.status === 'COMPLETED') {
                                return `${actionText} Selesai`
                              }
                              if (itemSpecificReturn.status === 'REJECTED') {
                                return `${actionText} Ditolak`
                              }
                              return `${actionText} Disetujui`
                            })()}
                          </span>
                        </span>
                      )}

                      {canReturnThisCard && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenReturnForItem
                              ? onOpenReturnForItem(item)
                              : onOpenReturn()
                          }
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-orange-200/80 bg-orange-50/80 px-2.5 py-1 text-[11px] font-bold text-orange-600 transition hover:bg-orange-100 active:scale-95 dark:border-orange-900/50 dark:bg-orange-950/30 dark:text-orange-300"
                        >
                          <RotateCcw className="h-3 w-3 shrink-0" />
                          <span>Ajukan Retur Unit Ini</span>
                        </button>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {(() => {
                        const prod =
                          item.product || item.rentalItem || item.service
                        const itemChatParams = new URLSearchParams()
                        itemChatParams.set('orderId', order.id)
                        if (order.store?.id)
                          itemChatParams.set('storeId', order.store.id)
                        if (order.orderNumber)
                          itemChatParams.set('orderNumber', order.orderNumber)
                        if (item.id) itemChatParams.set('orderItemId', item.id)
                        if (item.variantId)
                          itemChatParams.set('variantId', item.variantId)

                        const effectiveContextName =
                          item.variantName ||
                          prod?.name ||
                          'Unit Smartphone Original'
                        itemChatParams.set('productName', effectiveContextName)
                        if (item.variantName)
                          itemChatParams.set('variantName', item.variantName)

                        const mobileProdImg =
                          (item as any)?.image || (prod as any)?.images?.[0]
                        if (mobileProdImg)
                          itemChatParams.set('productImage', mobileProdImg)
                        if (item.price)
                          itemChatParams.set('productPrice', String(item.price))
                        if (itemSpecificReturn) {
                          if (itemSpecificReturn.id)
                            itemChatParams.set(
                              'returnId',
                              itemSpecificReturn.id
                            )
                          itemChatParams.set(
                            'returnReason',
                            itemSpecificReturn.reasonLabel ||
                              itemSpecificReturn.reason ||
                              ''
                          )
                          itemChatParams.set(
                            'returnStatus',
                            itemSpecificReturn.status
                          )
                          if (itemSpecificReturn.type)
                            itemChatParams.set(
                              'returnType',
                              itemSpecificReturn.type
                            )
                        }
                        if (isCompleted || itemSpecificReturn)
                          itemChatParams.set('type', 'after_sales')

                        return (
                          <>
                            <Link
                              href={`/dashboard/customer/chat?${itemChatParams.toString()}`}
                              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-95 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-200"
                            >
                              <MessageCircle className="h-3 w-3 shrink-0 text-slate-500" />
                              <span>Chat</span>
                            </Link>

                            {/* Tombol Dropdown Icon Saja: Tampil 1 Baris dengan Status dan Chat */}
                            {displayItem.matchedReturn &&
                              !(
                                isItemReplacementCompleted && canReturnThisCard
                              ) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpenTrackingItemId((prev) =>
                                      prev === displayItem.id
                                        ? null
                                        : displayItem.id
                                    )
                                  }
                                  aria-label={
                                    openTrackingItemId === displayItem.id
                                      ? 'Tutup pelacakan retur'
                                      : 'Buka pelacakan retur'
                                  }
                                  title={
                                    openTrackingItemId === displayItem.id
                                      ? 'Tutup pelacakan retur'
                                      : 'Buka pelacakan status & kurir retur'
                                  }
                                  className="h-6.5 w-6.5 inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 active:scale-95 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-300"
                                >
                                  <ChevronDown
                                    className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-200 ${
                                      openTrackingItemId === displayItem.id
                                        ? 'rotate-180 text-slate-900 dark:text-white'
                                        : ''
                                    }`}
                                  />
                                </button>
                              )}
                          </>
                        )
                      })()}
                    </div>
                  </div>
                )}

                {/* Dropdown Pelacakan Kurir & Status Retur/Refund (Hanya jika tombol dropdown dibuka) */}
                {displayItem.matchedReturn &&
                  openTrackingItemId === displayItem.id && (
                    <div className="mt-3 w-full">
                      <OrderItemReturnTrackingDropdown
                        matchedReturn={displayItem.matchedReturn}
                        order={order}
                        storeName={order.store?.name}
                        onOpenResiModal={onOpenResiModal}
                        onViewThermalLabel={handleViewReturnThermalLabel}
                        viewingThermalLabel={viewingLabel}
                        hideTrigger
                        isOpen={true}
                      />
                    </div>
                  )}
              </div>
            )
          })}
        </div>

        {/* Bonus Tambahan Row */}
        <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
          <span className="text-slate-500 dark:text-slate-400">
            Bonus Tambahan
          </span>
          <span className="font-medium text-slate-800 dark:text-slate-200">
            Paket Aksesoris 3-in-1 (Gratis)
          </span>
        </div>
      </div>

      {/* ── CARD 3: PENGIRIMAN ──────────────────────────────────── */}
      <div className="shadow-xs rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            PENGIRIMAN
          </span>
        </div>

        <div className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">
              Toko Penjual
            </span>
            <span className="font-bold text-slate-900 dark:text-white">
              {order.store?.name || 'Affiliate Gadget WTC Surabaya'}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">
              Kurir & Layanan
            </span>
            <span className="font-bold text-slate-900 dark:text-white">
              {order.courierCode || 'JNE'} {order.courierService || 'YES'}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">No. Resi</span>
            {order.trackingNumber ? (
              <button
                type="button"
                onClick={() =>
                  onOpenResiModal(
                    order.trackingNumber || '',
                    order.courierCode || 'JNE'
                  )
                }
                className="cursor-pointer font-mono font-bold text-slate-900 hover:text-orange-500 dark:text-white dark:hover:text-orange-400"
                title="Cek Lacak Resi"
              >
                {order.trackingNumber}
              </button>
            ) : (
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                -
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">
              Status Pengiriman
            </span>
            <span
              className={`shrink-0 whitespace-nowrap font-bold ${
                showCompletedBadge
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : latestReturnRequest?.status === 'REJECTED' ||
                      currentStatus.label.includes('Ditolak')
                    ? 'text-rose-600 dark:text-rose-400'
                    : currentStatus.label === 'Sedang Dikirim'
                      ? 'text-orange-600 dark:text-orange-400'
                      : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {showCompletedBadge ? 'Telah Diterima' : currentStatus.label}
            </span>
          </div>
        </div>
      </div>

      {/* ── CARD 4: RINCIAN PEMBAYARAN ──────────────────────────── */}
      <div className="shadow-xs rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <CustomerPaymentBreakdown
          order={order}
          title={paymentTitle || 'RINCIAN PEMBAYARAN'}
          showStatusBadge={false}
          customTotal={customTotal}
          customSubtotal={customSubtotal}
          customItems={customItems}
          customNote={customNote}
          hideShippingAndInsurance={hideShippingAndInsurance}
        />
        {/* Pos biaya transparan: Subtotal Produk, Ongkos Kirim Kurir, Asuransi Pengiriman 100%, Total Pembayaran */}
      </div>

      {/* ── CARD 5: RIWAYAT TRANSAKSI ───────────────────────────── */}
      <div className="shadow-xs rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-slate-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              RIWAYAT TRANSAKSI
            </span>
          </div>
          <span className="shrink-0 whitespace-nowrap text-xs font-bold text-slate-700 dark:text-slate-300">
            {showCompletedBadge ? 'Diterima' : currentStatus.label}
          </span>
        </div>

        <div className="space-y-4">
          {auditTimeline.map((step, idx) => {
            const isLast = idx === auditTimeline.length - 1

            return (
              <div key={step.key} className="relative flex items-start gap-3">
                {/* Vertical connecting line */}
                {!isLast && (
                  <div
                    className={`absolute bottom-0 left-[9px] top-5 w-0.5 ${
                      step.isPassed
                        ? 'bg-emerald-200 dark:bg-emerald-900/60'
                        : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                  />
                )}

                {/* Indicator Icon */}
                <div
                  className={`relative z-10 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white ${
                    step.isCurrent
                      ? isCompleted
                        ? 'bg-orange-600'
                        : 'bg-orange-500 ring-2 ring-orange-200'
                      : step.isPassed
                        ? 'bg-emerald-500'
                        : 'border border-slate-200 bg-slate-100 text-slate-400'
                  }`}
                >
                  {step.isPassed || step.isCurrent ? (
                    <Check className="h-3 w-3 stroke-[3]" />
                  ) : (
                    <span className="text-[10px] text-slate-400">
                      {idx + 1}
                    </span>
                  )}
                </div>

                {/* Text Info */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-1">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {step.title}
                    </span>
                    {step.dateFormatted && (
                      <span className="text-[11px] font-normal text-slate-400">
                        {step.dateFormatted}
                      </span>
                    )}
                  </div>
                  {step.description && (
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {step.description}
                    </p>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* ── ACTION BUTTONS ───────────────────────────────────────── */}
      <div className="space-y-2.5 pt-1">
        {/* Existing Review Card (if already reviewed) */}
        {currentReview && (
          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/40 p-3.5 dark:border-amber-900/40 dark:bg-amber-950/20">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                Ulasan Anda
              </span>
              <div className="flex items-center gap-0.5">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    className={`h-3 w-3 ${
                      s <= currentReview.rating
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-slate-200 dark:text-slate-700'
                    }`}
                  />
                ))}
              </div>
            </div>
            {currentReview.comment && (
              <p className="line-clamp-3 text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">
                &ldquo;{currentReview.comment}&rdquo;
              </p>
            )}
            {((currentReview.images && currentReview.images.length > 0) ||
              (currentReview.videos && currentReview.videos.length > 0)) && (
              <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-1">
                {currentReview.images?.map((url, i) => (
                  <button
                    key={`rev-img-${i}`}
                    type="button"
                    onClick={() => onOpenMedia?.(i)}
                    className="relative h-11 w-11 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-slate-200 transition hover:opacity-90 dark:border-slate-800"
                  >
                    <Image
                      src={url}
                      alt="Foto ulasan"
                      fill
                      sizes="44px"
                      className="object-cover"
                    />
                  </button>
                ))}
                {currentReview.videos?.map((url, i) => {
                  const mediaIdx = (currentReview.images?.length || 0) + i
                  return (
                    <button
                      key={`rev-vid-${i}`}
                      type="button"
                      onClick={() => onOpenMedia?.(mediaIdx)}
                      className="relative flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-orange-300 bg-slate-950 dark:border-orange-800"
                    >
                      <video
                        src={url}
                        className="h-full w-full object-cover opacity-60"
                      />
                      <Play className="absolute h-3 w-3 fill-white text-white" />
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* Bayar Sekarang (jika menunggu pembayaran) */}
        {order.status === 'PENDING_PAYMENT' && (
          <button
            type="button"
            onClick={onPayNow}
            className="shadow-xs flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3.5 text-sm font-bold text-white transition hover:bg-slate-800 active:scale-[0.99] dark:bg-white dark:text-slate-950"
          >
            <span>Bayar Sekarang</span>
          </button>
        )}

        {/* Konfirmasi Pesanan Diterima (saat pesanan sedang dikirim / dalam proses) */}
        {canConfirmReceived && (
          <button
            type="button"
            onClick={onConfirmReceived}
            disabled={isConfirming}
            className="shadow-xs flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3.5 text-sm font-bold text-white transition hover:bg-slate-800 active:scale-[0.99] disabled:opacity-50 dark:bg-white dark:text-slate-950"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>
              {isConfirming
                ? 'Mengonfirmasi...'
                : 'Konfirmasi Pesanan Diterima'}
            </span>
          </button>
        )}

        {/* Tombol Batalkan Retur (HANYA saat status masih PENDING sebelum disetujui) */}
        {canCancelReturn && onCancelReturn && (
          <button
            type="button"
            onClick={onCancelReturn}
            disabled={isCancellingReturn}
            className="shadow-2xs flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-sm font-bold text-rose-700 transition hover:bg-rose-100 active:scale-[0.99] disabled:opacity-50 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
          >
            <XCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
            <span>
              {isCancellingReturn ? 'Membatalkan Retur...' : 'Batalkan Retur'}
            </span>
          </button>
        )}

        {/* Cetak AWB Retur & Pelacakan Real-Time (saat retur sudah disetujui / dikirim & AWB sudah turun) */}
        {!isMultiDisplay &&
          latestReturnRequest &&
          (latestReturnRequest.status === 'APPROVED' ||
            latestReturnRequest.status === 'IN_REVIEW') &&
          latestReturnRequest.returnTrackingNumber && (
            <div className="space-y-3">
              {handleViewReturnThermalLabel && (
                <button
                  type="button"
                  onClick={() =>
                    handleViewReturnThermalLabel(
                      latestReturnRequest.returnTrackingNumber!
                    )
                  }
                  disabled={viewingLabel}
                  className="shadow-xs flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3.5 text-sm font-bold text-white transition hover:bg-slate-800 active:scale-[0.99] disabled:opacity-50 dark:bg-white dark:text-slate-950"
                >
                  <Printer className="h-4 w-4 shrink-0" />
                  <span>
                    {viewingLabel
                      ? 'Menyiapkan Label AWB...'
                      : `Cetak AWB (${latestReturnRequest.returnTrackingNumber})`}
                  </span>
                </button>
              )}

              <InlinePackageTimeline
                trackingNumber={latestReturnRequest.returnTrackingNumber}
              />
            </div>
          )}

        {/* Status Ditolak (saat pengajuan retur satuan ditolak oleh admin — bukan Selesaikan Pesanan) */}
        {isWholeOrderReturnRejected && (
          <div className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-sm font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            <XCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>Ditolak</span>
          </div>
        )}

        {/* Tombol Selesaikan Pesanan (jika sudah diterima tapi belum diselesaikan & tidak sedang retur) */}
        {canManuallyComplete && onOpenCompleteModal && (
          <button
            type="button"
            onClick={onOpenCompleteModal}
            className="shadow-2xs flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50/90 px-4 py-3 text-sm font-bold text-emerald-800 transition hover:bg-emerald-100 active:scale-[0.99] dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>Selesaikan Pesanan</span>
          </button>
        )}

        {/* Primary Action: Ajukan Komplain / Klaim Garansi (hanya untuk pembelian 1 varian/item; untuk keranjang multi-varian gunakan tombol retur di masing-masing varian) */}
        {order.items.length <= 1 &&
          canRequestReturnOrComplaint &&
          !hasActiveClaim && (
            <button
              type="button"
              onClick={onOpenReturn}
              className="shadow-2xs flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-orange-500/30 bg-orange-50/70 px-4 py-3 text-sm font-bold text-orange-600 transition hover:bg-orange-100 active:scale-[0.99] dark:border-orange-500/40 dark:bg-orange-950/30 dark:text-orange-400"
            >
              <ShieldCheck className="h-4 w-4 text-orange-600 dark:text-orange-500" />
              <span>Ajukan Komplain / Klaim Garansi</span>
            </button>
          )}

        {/* Tombol chat di bawah HANYA tampil jika pembelian 1 produk (order.items.length <= 1 dan displayItems.length <= 1). Jika multi-produk (> 1), aksi chat berada di masing-masing produk */}
        {order.items.length <= 1 && displayItems.length <= 1 && (
          <>
            {/* Chat Action */}
            <Link
              href={`/dashboard/customer/chat?${chatParams.toString()}${
                isCompleted ? '&type=after_sales' : ''
              }`}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            >
              <MessageCircle className="h-3.5 w-3.5 text-slate-500" />
              <span>Chat Toko</span>
            </Link>
          </>
        )}

        {/* Status Pengajuan Pembatalan (Menunggu Persetujuan Toko / Refund Midtrans) */}
        {cancelRequest?.status === 'PENDING' &&
          order.status !== 'CANCELLED' && (
            <div className="space-y-1 rounded-xl border border-amber-200/90 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
              <div className="flex items-center gap-1.5 font-bold">
                <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>Menunggu Persetujuan Pembatalan dari Toko</span>
              </div>
              <p className="text-[11px] leading-relaxed text-amber-800/90 dark:text-amber-300/90">
                Estimasi dana escrow kembali via Midtrans:{' '}
                <span className="font-mono font-bold">
                  {formatPrice(cancelRequest.refundAmount)}
                </span>{' '}
                (potongan biaya transfer Midtrans{' '}
                {formatPrice(cancelRequest.midtransTransferFee)}).
              </p>
            </div>
          )}

        {cancelRequest?.status === 'REJECTED' &&
          order.status !== 'CANCELLED' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
              Pengajuan pembatalan ditolak toko. Pesanan sedang diproses untuk
              pengiriman.
            </div>
          )}

        {order.status === 'CANCELLED' &&
          cancelRequest?.status === 'APPROVED' &&
          cancelRequest.refundAmount > 0 && (
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3 text-[11px] text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
              Pembatalan disetujui toko. Dana escrow{' '}
              <span className="font-mono font-bold">
                {formatPrice(cancelRequest.refundAmount)}
              </span>{' '}
              (potongan biaya transfer Midtrans{' '}
              {formatPrice(cancelRequest.midtransTransferFee)}) telah otomatis
              dikirim kembali ke rekening Anda via Midtrans.
            </div>
          )}

        {/* Cancel Order (if eligible) */}
        {canCancel && (
          <button
            type="button"
            onClick={onOpenCancel}
            className="flex w-full cursor-pointer items-center justify-center gap-1.5 py-2 text-xs font-semibold text-slate-400 transition hover:text-rose-600"
          >
            <Ban className="h-3.5 w-3.5" />
            <span>
              {order.status === 'PENDING_PAYMENT'
                ? 'Batalkan Pesanan'
                : 'Ajukan Pembatalan Pesanan'}
            </span>
          </button>
        )}
      </div>
    </div>
  )
}
