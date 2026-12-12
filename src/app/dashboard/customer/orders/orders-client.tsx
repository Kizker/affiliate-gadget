'use client'

import { useState, useMemo, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Navbar } from '@/components/layouts/navbar'
import { Footer } from '@/components/layouts/footer'
import Link from 'next/link'
import Image from 'next/image'
import {
  Package,
  Clock,
  CheckCircle,
  XCircle,
  ArrowRight,
  Search,
  Building2,
  Truck,
  ShieldCheck,
  ShoppingBag,
  Copy,
  Check,
  MessageSquare,
  Sparkles,
  RotateCcw,
  X,
  CreditCard,
  ChevronRight,
  ChevronDown,
  Undo2,
  AlertCircle,
  Star,
} from 'lucide-react'
import { ReturnModal } from '@/components/customer/return-modal'
import { RatingModal } from '@/components/modals/rating-modal'
import { MobileOrdersView } from '@/components/customer/mobile-orders-view'
import { OrderItemReturnTrackingDropdown } from '@/components/customer/order-detail/order-item-return-tracking-dropdown'
import { ThermalShippingLabel } from '@/components/shipping/thermal-shipping-label'
import { confirmDialog } from '@/components/ui/brand-confirm-dialog'
import {
  isReturnOrder,
  isReceivedOrder,
  isReplacementInTransit,
  isReplacementReceived,
  isWarrantyExpired,
  findReturnForOrderItem,
  getWarrantyRemainingBadgeText,
  getWarrantyRemainingDays,
  splitOrderItemsForDisplay,
} from '@/lib/order-return-utils'
import { toast } from 'sonner'
import {
  getOrderPaymentRemainingSeconds,
  formatPaymentCountdown,
} from '@/lib/order-expiration'
import {
  getOrderContextualTimestamp,
  sortOrdersByLatestProcess,
} from '@/lib/order-date-utils'

interface Order {
  id: string
  orderNumber: string
  status: string
  total: number
  subtotal?: number
  shippingCost?: number
  insuranceRate?: number
  insuranceFee?: number
  courierCode?: string | null
  courierService?: string | null
  trackingNumber?: string | null
  warrantyExpiryDate?: string | null
  createdAt: string
  updatedAt?: string
  notes?: string | null
  payment?: {
    id: string
    status: string
    notes?: string | null
    verifiedAt?: string | null
  } | null
  store?: {
    id: string
    name: string
    ptName?: string
    address?: string
    city: string
    phone?: string | null
  } | null
  items: Array<{
    id?: string
    type: string
    notes?: string | null
    variantId?: string | null
    variantName?: string | null
    quantity?: number
    price?: number
    subtotal?: number
    service?: { name: string; category: string }
    product?: {
      id: string
      name: string
      brand?: string | null
      images?: string[]
      category?: string | null
    }
    rentalItem?: { name: string; images?: string[] }
  }>
  review?: { rating: number; comment: string | null } | null
  reviews?: Array<{
    id?: string
    rating: number
    comment: string | null
    productId?: string | null
    variantName?: string | null
    images?: string[]
    videos?: string[]
  }>
  completedAt?: string | null
  customerConfirmedAt?: string | null
  complaints?: Array<{
    id: string
    status: string
    subject: string
    description: string
    images: string[]
    resolution: string | null
    rejectionNote: string | null
    createdAt: string
    resolvedAt: string | null
  }>
  returnRequests?: Array<{
    id: string
    type: string
    reason: string
    reasonLabel?: string | null
    description: string
    images: string[]
    videoUrl?: string | null
    bankName?: string | null
    bankAccountNumber?: string | null
    bankAccountName?: string | null
    refundAmount?: number | null
    status: string
    storeResponse?: string | null
    returnCourier?: string | null
    returnTrackingNumber?: string | null
    packageReceivedAt?: string | null
    qcStatus?: string | null
    qcNotes?: string | null
    createdAt: string
    resolvedAt?: string | null
  }>
}

function OrderPaymentCountdown({
  createdAt,
  payment,
  orderNumber,
}: {
  createdAt: string
  payment?: { notes?: string | null } | null
  orderNumber: string
}) {
  const getSecs = () => {
    return getOrderPaymentRemainingSeconds({ createdAt, payment })
  }

  const [timeLeft, setTimeLeft] = useState<number>(getSecs)
  const [hasExpired, setHasExpired] = useState(false)

  useEffect(() => {
    setTimeLeft(getSecs())
    const interval = setInterval(() => {
      const rem = getSecs()
      setTimeLeft(rem)
      if (rem <= 0) {
        clearInterval(interval)
        setHasExpired(true)
        fetch(
          `/api/payment/status?orderNumber=${encodeURIComponent(orderNumber)}`
        )
      }
    }, 1000)
    return () => clearInterval(interval)
  }, [createdAt, payment, orderNumber])

  if (hasExpired || timeLeft <= 0) {
    return (
      <div className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
        <AlertCircle className="h-3.5 w-3.5 text-rose-600" />
        <span>Batas Bayar Habis</span>
      </div>
    )
  }

  return (
    <div className="inline-flex items-center gap-1.5 rounded-full border border-orange-200/90 bg-orange-50/80 px-3 py-1 text-xs font-bold text-orange-600 dark:border-orange-900/60 dark:bg-orange-950/40 dark:text-orange-400">
      <Clock className="h-3.5 w-3.5 animate-pulse text-orange-500" />
      <span>Bayar dalam {formatPaymentCountdown(timeLeft)}</span>
    </div>
  )
}

const statusConfig: Record<
  string,
  {
    label: string
    badgeBg: string
    dotColor: string
    icon: React.ComponentType<{ className?: string }>
  }
> = {
  PENDING_PAYMENT: {
    label: 'Menunggu Pembayaran',
    badgeBg:
      'bg-amber-50/90 text-amber-700 border-amber-200/80 dark:bg-amber-950/40 dark:border-amber-900/60 dark:text-amber-300',
    dotColor: 'bg-amber-500',
    icon: Clock,
  },
  PAID: {
    label: 'Pembayaran Diterima',
    badgeBg:
      'bg-blue-50/90 text-blue-700 border-blue-200/80 dark:bg-blue-950/40 dark:border-blue-900/60 dark:text-blue-300',
    dotColor: 'bg-blue-500',
    icon: CheckCircle,
  },
  PROCESSING: {
    label: 'Diproses Toko',
    badgeBg:
      'bg-indigo-50/90 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/40 dark:border-indigo-900/60 dark:text-indigo-300',
    dotColor: 'bg-indigo-500',
    icon: Package,
  },
  IN_PROGRESS: {
    label: 'Sedang Dikirim',
    badgeBg:
      'bg-orange-50/90 text-orange-700 border-orange-200/80 dark:bg-orange-950/40 dark:border-orange-900/60 dark:text-orange-300',
    dotColor: 'bg-orange-500',
    icon: Truck,
  },
  SHIPPED: {
    label: 'Sedang Dikirim',
    badgeBg:
      'bg-orange-50/90 text-orange-700 border-orange-200/80 dark:bg-orange-950/40 dark:border-orange-900/60 dark:text-orange-300',
    dotColor: 'bg-orange-500',
    icon: Truck,
  },
  COMPLETED: {
    label: 'Selesai',
    badgeBg:
      'bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
    dotColor: 'bg-slate-600 dark:bg-slate-300',
    icon: CheckCircle,
  },
  CANCELLED: {
    label: 'Dibatalkan',
    badgeBg:
      'bg-rose-50/90 text-rose-700 border-rose-200/80 dark:bg-rose-950/40 dark:border-rose-900/60 dark:text-rose-300',
    dotColor: 'bg-rose-500',
    icon: XCircle,
  },
  RETURNED: {
    label: 'Dikembalikan (Retur)',
    badgeBg:
      'bg-purple-50/90 text-purple-700 border-purple-200/80 dark:bg-purple-950/40 dark:border-purple-900/60 dark:text-purple-300',
    dotColor: 'bg-purple-500',
    icon: RotateCcw,
  },
}

function getStatusMeta(order: Order) {
  if (isReplacementInTransit(order)) {
    return statusConfig.SHIPPED
  }
  if (isReplacementReceived(order)) {
    const nowMs = Date.now()
    const isUnder30Days =
      order.warrantyExpiryDate &&
      nowMs < new Date(order.warrantyExpiryDate).getTime()
    if (order.customerConfirmedAt && !order.completedAt && isUnder30Days) {
      return {
        label: 'Diterima (Garansi 30 Hari Aktif)',
        badgeBg:
          'bg-emerald-50/90 text-emerald-800 border-emerald-200/80 dark:bg-emerald-950/40 dark:border-emerald-900/60 dark:text-emerald-300',
        dotColor: 'bg-emerald-500',
        icon: ShieldCheck,
      }
    }
    if (order.status === 'COMPLETED' || order.completedAt) {
      return statusConfig.COMPLETED
    }
    return {
      label: 'Diterima',
      badgeBg:
        'bg-emerald-50/90 text-emerald-800 border-emerald-200/80 dark:bg-emerald-950/40 dark:border-emerald-900/60 dark:text-emerald-300',
      dotColor: 'bg-emerald-500',
      icon: CheckCircle,
    }
  }

  const latestReturn = order.returnRequests?.[0]
  if (order.status === 'RETURNED' || latestReturn) {
    const isRefund = latestReturn?.type === 'REFUND'
    const actionLabel = isRefund ? 'Refund' : 'Retur'

    if (latestReturn?.status === 'PENDING') {
      return {
        label: `Menunggu Verifikasi ${actionLabel}`,
        badgeBg:
          'bg-orange-50/90 text-orange-700 border-orange-200/80 dark:bg-orange-950/40 dark:border-orange-900/60 dark:text-orange-300',
        dotColor: 'bg-orange-500',
        icon: RotateCcw,
      }
    }
    if (latestReturn?.status === 'IN_REVIEW') {
      return {
        label: `${actionLabel} Sedang Ditinjau`,
        badgeBg:
          'bg-indigo-50/90 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/40 dark:border-indigo-900/60 dark:text-indigo-300',
        dotColor: 'bg-indigo-500',
        icon: RotateCcw,
      }
    }
    if (latestReturn?.status === 'APPROVED') {
      return {
        label: `${actionLabel} Disetujui`,
        badgeBg:
          'bg-emerald-50/90 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/40 dark:border-emerald-900/60 dark:text-emerald-300',
        dotColor: 'bg-emerald-500',
        icon: RotateCcw,
      }
    }
    if (latestReturn?.status === 'REJECTED') {
      return {
        label: `Pengajuan ${actionLabel} Ditolak`,
        badgeBg:
          'bg-rose-50/90 text-rose-700 border-rose-200/80 dark:bg-rose-950/40 dark:border-rose-900/60 dark:text-rose-300',
        dotColor: 'bg-rose-500',
        icon: RotateCcw,
      }
    }
    if (latestReturn?.status === 'COMPLETED') {
      return {
        label: isRefund ? 'Refund Selesai' : 'Tukar Unit Selesai',
        badgeBg:
          'bg-emerald-50/90 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/40 dark:border-emerald-900/60 dark:text-emerald-300',
        dotColor: 'bg-emerald-500',
        icon: RotateCcw,
      }
    }
    return {
      label: isRefund ? 'Pengembalian Dana (Refund)' : 'Dikembalikan (Retur)',
      badgeBg:
        'bg-purple-50/90 text-purple-700 border-purple-200/80 dark:bg-purple-950/40 dark:border-purple-900/60 dark:text-purple-300',
      dotColor: 'bg-purple-500',
      icon: RotateCcw,
    }
  }
  const nowMs = Date.now()
  const isWOver = isWarrantyExpired(order)
  const isUnder30Days =
    order.warrantyExpiryDate &&
    nowMs < new Date(order.warrantyExpiryDate).getTime()
  if (order.customerConfirmedAt && !order.completedAt && isUnder30Days) {
    return {
      label: 'Diterima (Garansi 30 Hari Aktif)',
      badgeBg:
        'bg-emerald-50/90 text-emerald-800 border-emerald-200/80 dark:bg-emerald-950/40 dark:border-emerald-900/60 dark:text-emerald-300',
      dotColor: 'bg-emerald-500',
      icon: ShieldCheck,
    }
  }
  return statusConfig[order.status] || statusConfig.PROCESSING
}

const DEFAULT_GADGET_IMAGE =
  'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=300&q=80'

export default function OrdersClient({
  initialOrders,
}: {
  initialOrders: Order[]
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const statusParam = searchParams?.get('status')
  const [selectedStatus, setSelectedStatus] = useState(statusParam || 'ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState(1)
  const [expandedOrders, setExpandedOrders] = useState<Record<string, boolean>>(
    {}
  )
  const [openTrackingItemKey, setOpenTrackingItemKey] = useState<string | null>(
    null
  )
  const [activeThermalLabel, setActiveThermalLabel] = useState<any>(null)
  const [viewingThermalLabel, setViewingThermalLabel] = useState(false)
  const [isCancellingReturn, setIsCancellingReturn] = useState(false)

  const toggleExpandOrder = (orderId: string) => {
    setExpandedOrders((prev) => ({
      ...prev,
      [orderId]: !prev[orderId],
    }))
  }

  const handleViewReturnThermalLabel = async (
    customAwb: string | undefined,
    order: Order
  ) => {
    const matchedRet = customAwb
      ? order.returnRequests?.find((r) => r.returnTrackingNumber === customAwb)
      : order.returnRequests?.[0]
    const awb = customAwb || matchedRet?.returnTrackingNumber
    if (!awb) return

    const buildFallbackLabel = (baseData?: any) => ({
      ...(baseData || {}),
      trackingNumber: awb,
      orderNumber: `RET-${order.orderNumber}`,
      courierCode:
        baseData?.courierCode ||
        matchedRet?.returnCourier ||
        order.courierCode ||
        'JNE',
      courierService: baseData?.courierService || order.courierService || 'REG',
      shippingCost: baseData?.shippingCost ?? 0,
      insuranceFee: baseData?.insuranceFee ?? 0,
      hasInsurance: true,
      weightGram: baseData?.weightGram || 500,
      originStore: {
        ...(baseData?.originStore || {}),
        name: baseData?.originStore?.name || 'Pembeli (Pengirim Retur)',
        companyName: 'Pengirim Retur (Customer)',
        address: baseData?.originStore?.address || 'Alamat Pembeli',
        city: baseData?.originStore?.city || '',
        phone: baseData?.originStore?.phone || '-',
      },
      destinationCustomer: {
        ...(baseData?.destinationCustomer || {}),
        name:
          order.store?.name ||
          baseData?.destinationCustomer?.name ||
          'Toko Cabang Tujuan Retur',
        address:
          order.store?.address ||
          baseData?.destinationCustomer?.address ||
          'Alamat Toko Cabang',
        city: order.store?.city || baseData?.destinationCustomer?.city || '',
        province: baseData?.destinationCustomer?.province || '',
        phone:
          order.store?.phone || baseData?.destinationCustomer?.phone || '-',
      },
      items:
        baseData?.items ||
        order.items.map((it) => ({
          name: it.product?.name || it.variantName || 'Unit Gadget Retur',
          quantity: it.quantity || 1,
          price: it.price || 0,
        })),
    })

    try {
      setViewingThermalLabel(true)
      const res = await fetch(
        `/api/shipping/tracking/awb-lookup?awb=${encodeURIComponent(awb)}`
      )
      if (res.ok) {
        const json = await res.json()
        if (json.data) {
          setActiveThermalLabel(buildFallbackLabel(json.data))
          return
        }
      }
      setActiveThermalLabel(buildFallbackLabel())
    } catch {
      setActiveThermalLabel(buildFallbackLabel())
    } finally {
      setViewingThermalLabel(false)
    }
  }

  const handleCancelReturn = async (
    targetReturnId: string | undefined,
    order: Order
  ) => {
    const idToCancel =
      (typeof targetReturnId === 'string' && targetReturnId) ||
      order.returnRequests?.[0]?.id
    if (!idToCancel || isCancellingReturn) return
    const targetReq =
      order.returnRequests?.find((r) => r.id === idToCancel) ||
      order.returnRequests?.[0]
    const isTargetRefund = Boolean(
      targetReq &&
      (targetReq.type === 'REFUND' ||
        String(targetReq.reason || '')
          .toLowerCase()
          .includes('refund') ||
        String(targetReq.reasonLabel || '')
          .toLowerCase()
          .includes('refund'))
    )
    const actionLabel = isTargetRefund ? 'Refund' : 'Retur'
    const confirmed = await confirmDialog({
      title: `Batalkan Pengajuan ${actionLabel}?`,
      description: `Pengajuan ${actionLabel.toLowerCase()} akan dibatalkan dan status unit kembali ke pesanan diterima.`,
      confirmText: `Ya, Batalkan ${actionLabel}`,
      cancelText: 'Kembali',
      variant: 'danger',
    })
    if (!confirmed) return

    setIsCancellingReturn(true)
    try {
      const res = await fetch(`/api/returns/${idToCancel}`, {
        method: 'DELETE',
      })
      const result = await res.json()
      if (res.ok && result.success) {
        toast.success(
          result.message ||
            `Pengajuan ${actionLabel.toLowerCase()} berhasil dibatalkan.`
        )
        router.refresh()
      } else {
        toast.error(
          result.error ||
            `Gagal membatalkan pengajuan ${actionLabel.toLowerCase()}`
        )
      }
    } catch {
      toast.error(
        `Terjadi kesalahan saat membatalkan ${actionLabel.toLowerCase()}`
      )
    } finally {
      setIsCancellingReturn(false)
    }
  }

  const ORDERS_PER_PAGE = 10
  // Prevent SSR/client hydration mismatch on dynamic count badges
  const [isMounted, setIsMounted] = useState(false)
  useEffect(() => {
    setIsMounted(true)
  }, [])

  useEffect(() => {
    if (statusParam) {
      setSelectedStatus(statusParam)
    } else {
      setSelectedStatus('ALL')
    }
    setCurrentPage(1)
  }, [statusParam])

  const handleStatusChange = (status: string) => {
    setSelectedStatus(status)
    setCurrentPage(1)
    const newUrl =
      status === 'ALL'
        ? '/dashboard/customer/orders'
        : `/dashboard/customer/orders?status=${status}`

    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', newUrl)
    }
    router.replace(newUrl, { scroll: false })
  }

  // Return Modal state
  const [returnModal, setReturnModal] = useState<{
    isOpen: boolean
    orderId: string
    orderNumber: string
    totalAmount?: number
    subtotal?: number
    shippingCost?: number
    tax?: number
    insuranceFee?: number
    items?: any[]
    initialSelectedItemId?: string | null
  }>({
    isOpen: false,
    orderId: '',
    orderNumber: '',
  })

  // Rating Modal state
  const [ratingModal, setRatingModal] = useState<{
    isOpen: boolean
    orderId: string
    orderNumber: string
    items?: any[]
    existingReviews?: any[]
    existingRating?: number
    existingComment?: string
    existingImages?: string[]
    existingVideos?: string[]
  }>({
    isOpen: false,
    orderId: '',
    orderNumber: '',
  })

  const openRatingModalForOrder = (
    order: Pick<Order, 'id' | 'orderNumber' | 'items' | 'review' | 'reviews'>
  ) => {
    const firstRev = order.reviews?.[0] || order.review
    setRatingModal({
      isOpen: true,
      orderId: order.id,
      orderNumber: order.orderNumber,
      items: order.items as any,
      existingReviews: order.reviews as any,
      existingRating: firstRev?.rating,
      existingComment: firstRev?.comment || undefined,
      existingImages: (firstRev as any)?.images,
      existingVideos: (firstRev as any)?.videos,
    })
  }

  const formatPrice = (price: number) => {
    if (typeof price !== 'number' || isNaN(price)) return 'Rp 0'
    return `Rp ${price.toLocaleString('id-ID')}`
  }

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text)
    setCopiedId(id)
    toast.success(`Nomor pesanan #${text} berhasil disalin`)
    setTimeout(() => setCopiedId(null), 2000)
  }

  // Calculate dynamic tab counts (including RETURNED)
  const counts = useMemo(() => {
    return {
      ALL: initialOrders.length,
      PENDING_PAYMENT: initialOrders.filter(
        (o) => o.status === 'PENDING_PAYMENT'
      ).length,
      PROCESSING: initialOrders.filter(
        (o) =>
          (o.status === 'PROCESSING' || o.status === 'PAID') &&
          !isReturnOrder(o)
      ).length,
      SHIPPED: initialOrders.filter(
        (o) =>
          isReplacementInTransit(o) ||
          ((o.status === 'SHIPPED' || o.status === 'IN_PROGRESS') &&
            !o.customerConfirmedAt &&
            !o.completedAt &&
            !isReturnOrder(o))
      ).length,
      RECEIVED: initialOrders.filter(isReceivedOrder).length,
      COMPLETED: initialOrders.filter(
        (o) => o.status === 'COMPLETED' && !isReturnOrder(o)
      ).length,
      CANCELLED: initialOrders.filter((o) => o.status === 'CANCELLED').length,
      RETURNED: initialOrders.filter(isReturnOrder).length,
    }
  }, [initialOrders])

  const filterOptions = [
    { value: 'ALL', label: 'Semua Pesanan', count: counts.ALL },
    {
      value: 'PENDING_PAYMENT',
      label: 'Belum Bayar',
      count: counts.PENDING_PAYMENT,
    },
    { value: 'PROCESSING', label: 'Diproses Toko', count: counts.PROCESSING },
    {
      value: 'SHIPPED',
      label: 'Sedang Dikirim',
      count: counts.SHIPPED,
    },
    { value: 'RECEIVED', label: 'Diterima', count: counts.RECEIVED },
    { value: 'COMPLETED', label: 'Selesai', count: counts.COMPLETED },
    { value: 'CANCELLED', label: 'Dibatalkan', count: counts.CANCELLED },
    {
      value: 'RETURNED',
      label: 'Dikembalikan (Retur)',
      count: counts.RETURNED,
    },
  ]

  const filteredOrders = useMemo(() => {
    const list = initialOrders.filter((order) => {
      // Status filter
      if (selectedStatus !== 'ALL') {
        if (selectedStatus === 'RETURNED') {
          if (!isReturnOrder(order)) return false
        } else if (selectedStatus === 'PROCESSING') {
          if (isReturnOrder(order)) return false
          if (order.status !== 'PROCESSING' && order.status !== 'PAID')
            return false
        } else if (selectedStatus === 'SHIPPED') {
          if (
            !isReplacementInTransit(order) &&
            (isReturnOrder(order) ||
              Boolean(order.customerConfirmedAt) ||
              Boolean(order.completedAt) ||
              (order.status !== 'SHIPPED' && order.status !== 'IN_PROGRESS'))
          )
            return false
        } else if (selectedStatus === 'RECEIVED') {
          if (!isReceivedOrder(order)) return false
        } else if (order.status !== selectedStatus) {
          return false
        } else if (selectedStatus === 'COMPLETED' && isReturnOrder(order)) {
          return false
        }
      }

      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        const matchNumber = order.orderNumber.toLowerCase().includes(q)
        const matchProduct = order.items.some(
          (i) =>
            i.product?.name?.toLowerCase().includes(q) ||
            i.product?.brand?.toLowerCase().includes(q) ||
            i.service?.name?.toLowerCase().includes(q)
        )
        const matchStore = order.store?.name?.toLowerCase().includes(q)
        return matchNumber || matchProduct || matchStore
      }

      return true
    })

    return sortOrdersByLatestProcess(list)
  }, [initialOrders, selectedStatus, searchQuery])

  const totalPages = Math.max(
    1,
    Math.ceil(filteredOrders.length / ORDERS_PER_PAGE)
  )

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(1)
    }
  }, [currentPage, totalPages])

  const paginatedOrders = useMemo(() => {
    const startIndex = (currentPage - 1) * ORDERS_PER_PAGE
    return filteredOrders.slice(startIndex, startIndex + ORDERS_PER_PAGE)
  }, [filteredOrders, currentPage])

  return (
    <>
      {/* 1. Mobile Shopee/Tokopedia-Style View */}
      <div className="block md:hidden">
        <MobileOrdersView
          orders={initialOrders}
          activeTab={selectedStatus}
          onTabChange={handleStatusChange}
          onOpenReturnModal={(order) => {
            setReturnModal({
              isOpen: true,
              orderId: order.id,
              orderNumber: order.orderNumber,
              totalAmount: order.total,
              items: order.items as any,
              initialSelectedItemId: order.items?.[0]?.id || null,
            })
          }}
          onOpenRatingModal={(order) => openRatingModalForOrder(order as any)}
        />
      </div>

      {/* 2. Desktop View */}
      <div className="hidden min-h-screen flex-col bg-slate-50/60 font-sans dark:bg-slate-950 md:flex">
        <Navbar variant="light" />

        <main className="flex-1 pb-20 pt-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            {/* Unified Control Panel: Status Filter Pills & Search Capsule (Sesuai Desain Manajemen Produk) */}
            <div className="shadow-2xs mb-6 flex flex-col items-stretch justify-between gap-3 rounded-3xl border border-slate-200/80 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900 sm:p-3 lg:flex-row lg:items-center">
              {/* Left: Status Filter Pills */}
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-2xl bg-slate-100/80 p-1 dark:bg-slate-800/80">
                {filterOptions.map((opt) => {
                  const isActive = selectedStatus === opt.value
                  return (
                    <button
                      key={opt.value}
                      onClick={() => handleStatusChange(opt.value)}
                      className={`flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all duration-200 ${
                        isActive
                          ? 'shadow-xs bg-white text-slate-950 dark:bg-slate-900 dark:text-white'
                          : 'text-slate-500 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {/* Hanya render badge count setelah client mount — mencegah SSR/hydration mismatch */}
                      {isMounted && opt.count > 0 && (
                        <span
                          className={`py-0.2 rounded-full px-1.5 text-[10px] font-black ${
                            isActive
                              ? 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                              : 'bg-slate-200/70 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {opt.count}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>

              {/* Right: Search Capsule */}
              <div className="flex w-full items-center gap-2 lg:w-auto">
                <div className="relative flex-1 lg:w-72">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value)
                      setCurrentPage(1)
                    }}
                    placeholder="Cari pesanan, nomor resi..."
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-8 text-xs font-medium outline-none transition focus:border-slate-900 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  />
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  {searchQuery && (
                    <button
                      onClick={() => {
                        setSearchQuery('')
                        setCurrentPage(1)
                      }}
                      className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Orders Bento List */}
            {filteredOrders.length === 0 ? (
              <div className="shadow-2xs rounded-3xl border border-slate-200/80 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800">
                  <Package className="h-7 w-7" />
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
                  Belum Ada Pesanan Ditemukan
                </h3>
                <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
                  {searchQuery
                    ? `Tidak ada transaksi yang cocok dengan kata kunci "${searchQuery}".`
                    : 'Anda belum memiliki transaksi pesanan pada status yang dipilih.'}
                </p>
                <Link
                  href="/gadget"
                  className="shadow-xs mt-5 inline-flex items-center gap-2 rounded-xl bg-slate-950 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-950"
                >
                  Jelajahi Katalog Gadget
                </Link>
              </div>
            ) : (
              <div className="space-y-4">
                {paginatedOrders.map((order) => {
                  const currentStatus = getStatusMeta(order)
                  const StatusIcon = currentStatus.icon
                  const isReturnedTab = selectedStatus === 'RETURNED'
                  const isShippedTab = selectedStatus === 'SHIPPED'
                  const isReplacementShippedCard =
                    isShippedTab && isReplacementInTransit(order)

                  // Pada tab SHIPPED (unit pengganti sedang dikirim) -> tampilkan KHUSUS barang pengganti saja.
                  // Pada tab RETURNED -> hanya tampilkan varian yang dikembalikan (aktif/ditolak/refund) saja.
                  const splitted = splitOrderItemsForDisplay(
                    order.items,
                    order.returnRequests
                  )
                  const replacementShippedSplitted = splitted.filter(
                    (d) =>
                      d.isReturnedUnit &&
                      d.matchedReturn?.status === 'COMPLETED' &&
                      d.matchedReturn?.type === 'REPLACEMENT'
                  )
                  const returnedSplitted = splitted.filter((d) => {
                    if (!d.isReturnedUnit) return false
                    if (
                      d.matchedReturn?.status === 'COMPLETED' &&
                      d.matchedReturn?.type === 'REPLACEMENT' &&
                      (isReplacementInTransit(order) ||
                        isReplacementReceived(order))
                    ) {
                      return false
                    }
                    return true
                  })
                  const displayItems =
                    isReplacementShippedCard &&
                    replacementShippedSplitted.length > 0
                      ? replacementShippedSplitted.map((d) => ({
                          ...d.item,
                          quantity: d.displayQuantity,
                          price: d.item.price,
                          subtotal: d.displaySubtotal,
                        }))
                      : isReturnedTab && returnedSplitted.length > 0
                        ? returnedSplitted.map((d) => ({
                            ...d.item,
                            quantity: d.displayQuantity,
                            price: d.item.price,
                            subtotal: d.displaySubtotal,
                          }))
                        : order.items

                  const firstItem = displayItems[0] || order.items[0]
                  const itemImage =
                    firstItem?.product?.images?.[0] ||
                    firstItem?.rentalItem?.images?.[0] ||
                    DEFAULT_GADGET_IMAGE

                  const contextualTime = getOrderContextualTimestamp(order)

                  return (
                    <div
                      key={order.id}
                      className="shadow-2xs hover:shadow-xs rounded-3xl border border-slate-200/80 bg-white p-5 transition-all duration-200 dark:border-slate-800 dark:bg-slate-900 sm:p-6"
                    >
                      {/* 1. Top Meta Bar: Store Badge, Monospace Order Number & Status Pill */}
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800/80">
                        <div className="flex flex-wrap items-center gap-2 text-xs sm:gap-3">
                          <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-100/90 px-3 py-1 font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                            <Building2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                            <span>
                              {order.store?.name || 'Cabang Resmi Toko'}
                            </span>
                          </div>

                          <button
                            onClick={() =>
                              copyToClipboard(order.orderNumber, order.id)
                            }
                            title="Salin nomor pesanan"
                            className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-xs font-bold text-slate-500 transition hover:text-slate-950 dark:text-slate-400 dark:hover:text-white"
                          >
                            <span>#{order.orderNumber}</span>
                            {copiedId === order.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5 text-slate-400" />
                            )}
                          </button>

                          <span className="hidden text-slate-300 dark:text-slate-700 sm:inline">
                            •
                          </span>

                          <span className="hidden text-xs font-medium text-slate-500 dark:text-slate-400 sm:inline">
                            <span className="text-slate-400 dark:text-slate-500">
                              {contextualTime.label}:{' '}
                            </span>
                            {contextualTime.shortDate}
                          </span>
                        </div>

                        {/* Semantic Status Badge & Countdown Timer */}
                        <div className="flex items-center gap-2">
                          {order.status === 'PENDING_PAYMENT' && (
                            <OrderPaymentCountdown
                              createdAt={order.createdAt}
                              payment={order.payment}
                              orderNumber={order.orderNumber}
                            />
                          )}
                          <div
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-bold ${currentStatus.badgeBg}`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${currentStatus.dotColor}`}
                            />
                            <span>{currentStatus.label}</span>
                          </div>
                        </div>
                      </div>

                      {/* 2. Main Body: Product Items List */}
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {/* Primary Item */}
                        {(() => {
                          const firstItemReturn = findReturnForOrderItem(
                            order.returnRequests,
                            firstItem,
                            order.items.length
                          )
                          const firstItemHref = `/dashboard/customer/orders/${order.id}?fromStatus=${selectedStatus}`

                          return (
                            <div className="py-4">
                              <Link
                                href={firstItemHref}
                                className="group flex items-start justify-between gap-4 transition-opacity active:opacity-75"
                              >
                                <div className="flex min-w-0 flex-1 items-start gap-4">
                                  <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-100 bg-white transition group-hover:border-slate-200 dark:border-slate-800 dark:bg-slate-800 sm:h-24 sm:w-24">
                                    <img
                                      src={itemImage}
                                      alt={firstItem?.product?.name || 'Gadget'}
                                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                                      onError={(e) => {
                                        e.currentTarget.src =
                                          DEFAULT_GADGET_IMAGE
                                      }}
                                    />
                                  </div>

                                  <div className="min-w-0 flex-1">
                                    {firstItem?.product?.brand && (
                                      <span className="text-[10px] font-black uppercase tracking-wider text-orange-600 dark:text-orange-400">
                                        {firstItem.product.brand}
                                      </span>
                                    )}
                                    <h3 className="line-clamp-1 text-base font-bold leading-snug text-slate-900 transition group-hover:text-orange-600 dark:text-white dark:group-hover:text-orange-400 sm:text-lg">
                                      {firstItem?.product?.name ||
                                        firstItem?.service?.name ||
                                        firstItem?.notes ||
                                        'Unit Smartphone Original'}
                                    </h3>

                                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                      {firstItem?.variantName && (
                                        <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                          Varian: {firstItem.variantName}
                                        </span>
                                      )}
                                      <span className="font-medium text-slate-700 dark:text-slate-300">
                                        {firstItem?.quantity || 1} Unit
                                      </span>
                                      <span className="text-slate-300 dark:text-slate-700">
                                        •
                                      </span>
                                      <span className="flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                                        <Sparkles className="h-3 w-3" /> Paket
                                        Bonus 3-in-1
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                {firstItem?.price ? (
                                  <div className="shrink-0 text-right">
                                    <span className="font-mono text-sm font-bold text-slate-900 dark:text-white sm:text-base">
                                      {formatPrice(
                                        firstItem.price *
                                          (firstItem.quantity || 1)
                                      )}
                                    </span>
                                  </div>
                                ) : null}
                              </Link>

                              {/* Action Buttons for firstItem: Jika tab RETURNED, item memiliki retur (single/shipped), atau multi-item sedang expanded */}
                              {(isReturnedTab ||
                                (displayItems.length <= 1 &&
                                  Boolean(firstItemReturn)) ||
                                (displayItems.length > 1 &&
                                  expandedOrders[order.id])) &&
                                (() => {
                                  const firstTrackingKey = `${order.id}-first-${firstItem?.id || 0}`
                                  const prod =
                                    firstItem?.product ||
                                    firstItem?.rentalItem ||
                                    firstItem?.service
                                  const chatParams = new URLSearchParams()
                                  chatParams.set('orderId', order.id)
                                  if (order.store?.id)
                                    chatParams.set('storeId', order.store.id)
                                  if (order.orderNumber)
                                    chatParams.set(
                                      'orderNumber',
                                      order.orderNumber
                                    )
                                  if (firstItem?.id)
                                    chatParams.set('orderItemId', firstItem.id)
                                  if (firstItem?.variantId)
                                    chatParams.set(
                                      'variantId',
                                      firstItem.variantId
                                    )
                                  if (firstItemReturn) {
                                    chatParams.set(
                                      'returnId',
                                      firstItemReturn.id
                                    )
                                    chatParams.set(
                                      'returnReason',
                                      firstItemReturn.reasonLabel ||
                                        firstItemReturn.reason ||
                                        ''
                                    )
                                    chatParams.set(
                                      'returnStatus',
                                      firstItemReturn.status
                                    )
                                    if (firstItemReturn.type)
                                      chatParams.set(
                                        'returnType',
                                        firstItemReturn.type
                                      )
                                  }

                                  // Prioritas nama varian spesifik agar konteks sesuai unit barang yang diklik
                                  const effectiveContextName =
                                    firstItem?.variantName ||
                                    prod?.name ||
                                    'Unit Smartphone Original'
                                  chatParams.set(
                                    'productName',
                                    effectiveContextName
                                  )
                                  if (firstItem?.variantName)
                                    chatParams.set(
                                      'variantName',
                                      firstItem.variantName
                                    )

                                  const prodImg =
                                    (firstItem as any)?.image ||
                                    (prod as any)?.images?.[0]
                                  if (prodImg)
                                    chatParams.set('productImage', prodImg)
                                  if (firstItem?.price)
                                    chatParams.set(
                                      'productPrice',
                                      String(firstItem.price)
                                    )

                                  const isAfterSales =
                                    Boolean(firstItemReturn) ||
                                    order.status === 'COMPLETED' ||
                                    order.status === 'RETURNED'
                                  if (isAfterSales) {
                                    chatParams.set('type', 'after_sales')
                                  }

                                  return (
                                    <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100/70 pt-2 dark:border-slate-800/70">
                                      {firstItemReturn && (
                                        <span className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-3 py-1.5 text-[10.5px] font-bold text-purple-700 dark:border-purple-800/60 dark:bg-purple-950/40 dark:text-purple-300">
                                          <RotateCcw className="h-3 w-3 text-purple-600" />
                                          <span>
                                            {(() => {
                                              const isRefund =
                                                firstItemReturn.type ===
                                                'REFUND'
                                              const actionText = isRefund
                                                ? 'Refund'
                                                : firstItemReturn.type ===
                                                    'REPLACEMENT'
                                                  ? 'Tukar Unit'
                                                  : 'Retur'

                                              if (
                                                firstItemReturn.status ===
                                                'PENDING'
                                              ) {
                                                return `Menunggu Verifikasi ${actionText}`
                                              }
                                              if (
                                                firstItemReturn.status ===
                                                'IN_REVIEW'
                                              ) {
                                                return `${actionText} Sedang Ditinjau`
                                              }
                                              if (
                                                firstItemReturn.status ===
                                                'COMPLETED'
                                              ) {
                                                return `${actionText} Selesai`
                                              }
                                              if (
                                                firstItemReturn.status ===
                                                'REJECTED'
                                              ) {
                                                return `${actionText} Ditolak`
                                              }
                                              return `${actionText} Disetujui`
                                            })()}
                                          </span>
                                        </span>
                                      )}

                                      <Link
                                        href={`/dashboard/customer/chat?${chatParams.toString()}`}
                                        onClick={(e) => e.stopPropagation()}
                                        className="shadow-2xs inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50 active:scale-95 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                                      >
                                        <MessageSquare className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                                        <span>Chat Toko</span>
                                      </Link>

                                      {firstItemReturn && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setOpenTrackingItemKey((prev) =>
                                              prev === firstTrackingKey
                                                ? null
                                                : firstTrackingKey
                                            )
                                          }
                                          aria-label={
                                            openTrackingItemKey ===
                                            firstTrackingKey
                                              ? 'Tutup pelacakan retur'
                                              : 'Buka pelacakan retur'
                                          }
                                          title={
                                            openTrackingItemKey ===
                                            firstTrackingKey
                                              ? 'Tutup pelacakan retur'
                                              : 'Buka pelacakan status & kurir retur'
                                          }
                                          className="shadow-2xs inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 active:scale-95 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                                        >
                                          <ChevronDown
                                            className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-200 ${
                                              openTrackingItemKey ===
                                              firstTrackingKey
                                                ? 'rotate-180 text-slate-900 dark:text-white'
                                                : ''
                                            }`}
                                          />
                                        </button>
                                      )}
                                    </div>
                                  )
                                })()}

                              {firstItemReturn &&
                                openTrackingItemKey ===
                                  `${order.id}-first-${firstItem?.id || 0}` && (
                                  <div className="mt-3 w-full">
                                    <OrderItemReturnTrackingDropdown
                                      matchedReturn={firstItemReturn}
                                      order={order}
                                      storeName={order.store?.name}
                                      onViewThermalLabel={(awb) =>
                                        handleViewReturnThermalLabel(awb, order)
                                      }
                                      viewingThermalLabel={viewingThermalLabel}
                                      onCancelReturn={(retId) =>
                                        handleCancelReturn(retId, order)
                                      }
                                      isCancellingReturn={isCancellingReturn}
                                      hideTrigger
                                      isOpen={true}
                                    />
                                  </div>
                                )}
                            </div>
                          )
                        })()}

                        {/* Additional Items when Expanded */}
                        {displayItems.length > 1 &&
                          expandedOrders[order.id] && (
                            <>
                              {displayItems
                                .slice(1)
                                .map((extraItem, extraIdx) => {
                                  const extraItemDetailHref = `/dashboard/customer/orders/${order.id}?fromStatus=${selectedStatus}`

                                  const extraImg =
                                    extraItem.product?.images?.[0] ||
                                    extraItem.rentalItem?.images?.[0] ||
                                    DEFAULT_GADGET_IMAGE
                                  return (
                                    <div
                                      key={extraItem.id || extraIdx}
                                      className="py-4"
                                    >
                                      <Link
                                        href={extraItemDetailHref}
                                        className="group flex items-start justify-between gap-4 transition-opacity active:opacity-75"
                                      >
                                        <div className="flex min-w-0 flex-1 items-start gap-4">
                                          <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-100 bg-white transition group-hover:border-slate-200 dark:border-slate-800 dark:bg-slate-800 sm:h-24 sm:w-24">
                                            <img
                                              src={extraImg}
                                              alt={
                                                extraItem.product?.name ||
                                                'Gadget'
                                              }
                                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                                              onError={(e) => {
                                                e.currentTarget.src =
                                                  DEFAULT_GADGET_IMAGE
                                              }}
                                            />
                                          </div>

                                          <div className="min-w-0 flex-1">
                                            {extraItem.product?.brand && (
                                              <span className="text-[10px] font-black uppercase tracking-wider text-orange-600 dark:text-orange-400">
                                                {extraItem.product.brand}
                                              </span>
                                            )}
                                            <h3 className="line-clamp-1 text-base font-bold leading-snug text-slate-900 transition group-hover:text-orange-600 dark:text-white dark:group-hover:text-orange-400 sm:text-lg">
                                              {extraItem.product?.name ||
                                                extraItem.service?.name ||
                                                extraItem.notes ||
                                                'Item Gadget'}
                                            </h3>

                                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                              {extraItem.variantName && (
                                                <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                                  Varian:{' '}
                                                  {extraItem.variantName}
                                                </span>
                                              )}
                                              <span className="font-medium text-slate-700 dark:text-slate-300">
                                                {extraItem.quantity || 1} Unit
                                              </span>
                                              <span className="text-slate-300 dark:text-slate-700">
                                                •
                                              </span>
                                              <span className="flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                                                <Sparkles className="h-3 w-3" />{' '}
                                                Paket Bonus 3-in-1
                                              </span>
                                            </div>
                                          </div>
                                        </div>

                                        {extraItem.price ? (
                                          <div className="shrink-0 text-right">
                                            <span className="font-mono text-sm font-bold text-slate-900 dark:text-white sm:text-base">
                                              {formatPrice(
                                                extraItem.price *
                                                  (extraItem.quantity || 1)
                                              )}
                                            </span>
                                          </div>
                                        ) : null}
                                      </Link>

                                      {/* Action Buttons for extraItem when order has multiple items and is expanded */}
                                      {(() => {
                                        const extraItemReturn =
                                          findReturnForOrderItem(
                                            order.returnRequests,
                                            extraItem,
                                            order.items.length
                                          )
                                        const extraTrackingKey = `${order.id}-extra-${extraItem.id || extraIdx}`
                                        const prod =
                                          extraItem.product ||
                                          extraItem.rentalItem ||
                                          extraItem.service
                                        const chatParams = new URLSearchParams()
                                        chatParams.set('orderId', order.id)
                                        if (order.store?.id)
                                          chatParams.set(
                                            'storeId',
                                            order.store.id
                                          )
                                        if (order.orderNumber)
                                          chatParams.set(
                                            'orderNumber',
                                            order.orderNumber
                                          )
                                        if (extraItem.id)
                                          chatParams.set(
                                            'orderItemId',
                                            extraItem.id
                                          )
                                        if (extraItem.variantId)
                                          chatParams.set(
                                            'variantId',
                                            extraItem.variantId
                                          )
                                        if (extraItemReturn) {
                                          chatParams.set(
                                            'returnId',
                                            extraItemReturn.id
                                          )
                                          chatParams.set(
                                            'returnReason',
                                            extraItemReturn.reasonLabel ||
                                              extraItemReturn.reason ||
                                              ''
                                          )
                                          chatParams.set(
                                            'returnStatus',
                                            extraItemReturn.status
                                          )
                                          if (extraItemReturn.type)
                                            chatParams.set(
                                              'returnType',
                                              extraItemReturn.type
                                            )
                                        }

                                        // Prioritas nama varian spesifik agar konteks sesuai unit barang yang diklik
                                        const effectiveContextName =
                                          extraItem.variantName ||
                                          prod?.name ||
                                          'Unit Smartphone Original'
                                        chatParams.set(
                                          'productName',
                                          effectiveContextName
                                        )
                                        if (extraItem.variantName)
                                          chatParams.set(
                                            'variantName',
                                            extraItem.variantName
                                          )

                                        const extraProdImg =
                                          (extraItem as any)?.image ||
                                          (prod as any)?.images?.[0]
                                        if (extraProdImg)
                                          chatParams.set(
                                            'productImage',
                                            extraProdImg
                                          )
                                        if (extraItem.price)
                                          chatParams.set(
                                            'productPrice',
                                            String(extraItem.price)
                                          )

                                        const isAfterSales =
                                          Boolean(extraItemReturn) ||
                                          order.status === 'COMPLETED' ||
                                          order.status === 'RETURNED'
                                        if (isAfterSales) {
                                          chatParams.set('type', 'after_sales')
                                        }

                                        return (
                                          <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100/70 pt-2 dark:border-slate-800/70">
                                            {extraItemReturn && (
                                              <span className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-3 py-1.5 text-[10.5px] font-bold text-purple-700 dark:border-purple-800/60 dark:bg-purple-950/40 dark:text-purple-300">
                                                <RotateCcw className="h-3 w-3 text-purple-600" />
                                                <span>
                                                  {(() => {
                                                    const isRefund =
                                                      extraItemReturn.type ===
                                                      'REFUND'
                                                    const actionText = isRefund
                                                      ? 'Refund'
                                                      : extraItemReturn.type ===
                                                          'REPLACEMENT'
                                                        ? 'Tukar Unit'
                                                        : 'Retur'

                                                    if (
                                                      extraItemReturn.status ===
                                                      'PENDING'
                                                    ) {
                                                      return `Menunggu Verifikasi ${actionText}`
                                                    }
                                                    if (
                                                      extraItemReturn.status ===
                                                      'IN_REVIEW'
                                                    ) {
                                                      return `${actionText} Sedang Ditinjau`
                                                    }
                                                    if (
                                                      extraItemReturn.status ===
                                                      'COMPLETED'
                                                    ) {
                                                      return `${actionText} Selesai`
                                                    }
                                                    if (
                                                      extraItemReturn.status ===
                                                      'REJECTED'
                                                    ) {
                                                      return `${actionText} Ditolak`
                                                    }
                                                    return `${actionText} Disetujui`
                                                  })()}
                                                </span>
                                              </span>
                                            )}

                                            {/* Chat Action */}
                                            <Link
                                              href={`/dashboard/customer/chat?${chatParams.toString()}`}
                                              onClick={(e) =>
                                                e.stopPropagation()
                                              }
                                              className="shadow-2xs inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50 active:scale-95 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                                            >
                                              <MessageSquare className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                                              <span>Chat Toko</span>
                                            </Link>

                                            {extraItemReturn && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setOpenTrackingItemKey(
                                                    (prev) =>
                                                      prev === extraTrackingKey
                                                        ? null
                                                        : extraTrackingKey
                                                  )
                                                }
                                                aria-label={
                                                  openTrackingItemKey ===
                                                  extraTrackingKey
                                                    ? 'Tutup pelacakan retur'
                                                    : 'Buka pelacakan retur'
                                                }
                                                title={
                                                  openTrackingItemKey ===
                                                  extraTrackingKey
                                                    ? 'Tutup pelacakan retur'
                                                    : 'Buka pelacakan status & kurir retur'
                                                }
                                                className="shadow-2xs inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 active:scale-95 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                                              >
                                                <ChevronDown
                                                  className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-200 ${
                                                    openTrackingItemKey ===
                                                    extraTrackingKey
                                                      ? 'rotate-180 text-slate-900 dark:text-white'
                                                      : ''
                                                  }`}
                                                />
                                              </button>
                                            )}
                                          </div>
                                        )
                                      })()}

                                      {(() => {
                                        const extraItemReturn =
                                          findReturnForOrderItem(
                                            order.returnRequests,
                                            extraItem,
                                            order.items.length
                                          )
                                        const extraTrackingKey = `${order.id}-extra-${extraItem.id || extraIdx}`
                                        if (
                                          !extraItemReturn ||
                                          openTrackingItemKey !==
                                            extraTrackingKey
                                        ) {
                                          return null
                                        }
                                        return (
                                          <div className="mt-3 w-full">
                                            <OrderItemReturnTrackingDropdown
                                              matchedReturn={extraItemReturn}
                                              order={order}
                                              storeName={order.store?.name}
                                              onViewThermalLabel={(awb) =>
                                                handleViewReturnThermalLabel(
                                                  awb,
                                                  order
                                                )
                                              }
                                              viewingThermalLabel={
                                                viewingThermalLabel
                                              }
                                              onCancelReturn={(retId) =>
                                                handleCancelReturn(retId, order)
                                              }
                                              isCancellingReturn={
                                                isCancellingReturn
                                              }
                                              hideTrigger
                                              isOpen={true}
                                            />
                                          </div>
                                        )
                                      })()}
                                    </div>
                                  )
                                })}
                            </>
                          )}
                      </div>

                      {/* 3. Centered Multi-Item Toggle Button */}
                      {displayItems.length > 1 && (
                        <div className="border-t border-slate-100 py-2 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => toggleExpandOrder(order.id)}
                            className="flex w-full cursor-pointer items-center justify-center gap-1.5 py-1 text-xs font-semibold text-slate-600 transition-colors hover:text-slate-900 active:scale-95 dark:text-slate-400 dark:hover:text-white"
                          >
                            <span>
                              {expandedOrders[order.id]
                                ? 'Sembunyikan'
                                : 'Lihat Semua'}
                            </span>
                            <ChevronDown
                              className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                                expandedOrders[order.id] ? 'rotate-180' : ''
                              }`}
                            />
                          </button>
                        </div>
                      )}

                      {/* 4. Card Footer: Badges (Left) & Total Price + Actions (Right) */}
                      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                        {/* Badges: Logistics & 30-Day Guarantee */}
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            <Truck className="h-3.5 w-3.5 text-orange-500" />
                            {order.courierCode || 'JNE'}{' '}
                            {order.courierService || 'REG'}
                          </span>
                          {(() => {
                            const remainingDays =
                              getWarrantyRemainingDays(order)
                            const isExpired =
                              remainingDays !== null && remainingDays <= 0
                            const badgeText =
                              getWarrantyRemainingBadgeText(order)

                            return (
                              <span
                                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                                  isExpired
                                    ? 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                    : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                }`}
                              >
                                <ShieldCheck
                                  className={`h-3.5 w-3.5 ${
                                    isExpired
                                      ? 'text-slate-400'
                                      : 'text-emerald-600'
                                  }`}
                                />
                                {badgeText}
                              </span>
                            )
                          })()}

                          {/* Return Status Chip if exists */}
                          {order.returnRequests &&
                            order.returnRequests.length > 0 && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                                  order.returnRequests[0].status ===
                                    'APPROVED' ||
                                  order.returnRequests[0].status === 'COMPLETED'
                                    ? 'border border-emerald-200/80 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                    : order.returnRequests[0].status ===
                                        'REJECTED'
                                      ? 'border border-rose-200/80 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                                      : 'border border-amber-200/80 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                                }`}
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>
                                  {(() => {
                                    const latestRet = order.returnRequests[0]
                                    const isRefund = latestRet.type === 'REFUND'
                                    const actionText = isRefund
                                      ? 'Refund'
                                      : latestRet.type === 'REPLACEMENT'
                                        ? 'Tukar Unit'
                                        : 'Retur'

                                    if (latestRet.status === 'APPROVED') {
                                      return `${actionText} Disetujui`
                                    }
                                    if (latestRet.status === 'COMPLETED') {
                                      return `${actionText} Selesai`
                                    }
                                    if (latestRet.status === 'REJECTED') {
                                      return `${actionText} Ditolak`
                                    }
                                    return `Pengajuan ${actionText} Diproses`
                                  })()}
                                </span>
                              </span>
                            )}
                        </div>

                        {/* Right: Total Price & Quick Action Buttons */}
                        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                          <div className="flex items-baseline gap-2">
                            <span className="text-xs font-medium text-slate-400">
                              {isReturnedTab
                                ? 'Total Pengembalian:'
                                : 'Total Pembayaran:'}
                            </span>
                            <span className="font-mono text-xl font-black text-slate-950 dark:text-white sm:text-2xl">
                              {formatPrice(
                                isReturnedTab
                                  ? displayItems.reduce(
                                      (sum, it) =>
                                        sum +
                                        (it.price || 0) * (it.quantity || 1),
                                      0
                                    ) || order.total
                                  : order.total
                              )}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {/* Jika pembelian satu per satu produk (items <= 1) dan bukan tab RETURNED, tombol aksi ada di footer. Pada tab RETURNED tombol aksi sudah terintegrasi di baris item */}
                            {!isReturnedTab && order.items.length <= 1 && (
                              <>
                                {(() => {
                                  const latestReturn = order.returnRequests?.[0]
                                  const firstItem = order.items?.[0]
                                  const firstProduct = firstItem?.product
                                  const chatParams = new URLSearchParams()
                                  chatParams.set('orderId', order.id)
                                  if (order.store?.id)
                                    chatParams.set('storeId', order.store.id)
                                  if (order.orderNumber)
                                    chatParams.set(
                                      'orderNumber',
                                      order.orderNumber
                                    )
                                  if (latestReturn) {
                                    chatParams.set('returnId', latestReturn.id)
                                    chatParams.set(
                                      'returnReason',
                                      latestReturn.reasonLabel ||
                                        latestReturn.reason ||
                                        ''
                                    )
                                    chatParams.set(
                                      'returnStatus',
                                      latestReturn.status
                                    )
                                    if (latestReturn.type)
                                      chatParams.set(
                                        'returnType',
                                        latestReturn.type
                                      )
                                  }
                                  if (firstItem?.id)
                                    chatParams.set('orderItemId', firstItem.id)
                                  if (firstItem?.variantId)
                                    chatParams.set(
                                      'variantId',
                                      firstItem.variantId
                                    )

                                  // Prioritas nama varian spesifik agar konteks sesuai unit barang
                                  const effectiveContextName =
                                    firstItem?.variantName ||
                                    firstProduct?.name ||
                                    'Unit Smartphone Original'
                                  chatParams.set(
                                    'productName',
                                    effectiveContextName
                                  )
                                  if (firstItem?.variantName)
                                    chatParams.set(
                                      'variantName',
                                      firstItem.variantName
                                    )

                                  const prodImg =
                                    (firstItem as any)?.image ||
                                    firstProduct?.images?.[0]
                                  if (prodImg)
                                    chatParams.set('productImage', prodImg)
                                  const effectiveChatPrice =
                                    firstItem?.price || order.total
                                  if (effectiveChatPrice)
                                    chatParams.set(
                                      'productPrice',
                                      String(effectiveChatPrice)
                                    )

                                  const isAfterSales =
                                    Boolean(latestReturn) ||
                                    order.status === 'COMPLETED' ||
                                    order.status === 'RETURNED'
                                  if (isAfterSales) {
                                    chatParams.set('type', 'after_sales')
                                  }

                                  return (
                                    <Link
                                      href={`/dashboard/customer/chat?${chatParams.toString()}`}
                                      className="shadow-2xs inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 active:scale-95 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                                    >
                                      <MessageSquare className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                                      <span>Chat Toko</span>
                                    </Link>
                                  )
                                })()}
                              </>
                            )}

                            {order.status === 'COMPLETED' &&
                              !isReturnOrder(order) &&
                              !isReturnedTab && (
                                <button
                                  type="button"
                                  onClick={() => openRatingModalForOrder(order)}
                                  className="shadow-2xs inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                                >
                                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                                  <span>Ulasan</span>
                                </button>
                              )}

                            {order.status === 'PENDING_PAYMENT' ? (
                              <Link
                                href={`/dashboard/customer/orders/${order.id}?fromStatus=${selectedStatus}`}
                                className="shadow-xs inline-flex items-center gap-1.5 rounded-full bg-orange-500 px-5 py-2 text-xs font-bold text-white transition hover:bg-orange-600 active:scale-95"
                              >
                                <CreditCard className="h-3.5 w-3.5" />
                                <span>Bayar Sekarang</span>
                              </Link>
                            ) : (
                              <Link
                                href={`/dashboard/customer/orders/${order.id}?fromStatus=${selectedStatus}`}
                                className="shadow-xs inline-flex items-center gap-1.5 rounded-full bg-slate-950 px-5 py-2 text-xs font-bold text-white transition hover:bg-slate-800 active:scale-95 dark:bg-white dark:text-slate-950"
                              >
                                <span>Rincian Pesanan</span>
                                <ChevronRight className="h-3.5 w-3.5" />
                              </Link>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {/* Minimalist Pagination */}
            {totalPages > 1 && (
              <div className="mt-6 flex items-center justify-between border-t border-slate-200/80 pt-4 dark:border-slate-800">
                <span className="shrink-0 whitespace-nowrap font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {paginatedOrders.length}/{filteredOrders.length}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentPage((p) => Math.max(1, p - 1))
                      window.scrollTo({ top: 0, behavior: 'smooth' })
                    }}
                    disabled={currentPage === 1}
                    className="shrink-0 cursor-pointer whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700"
                  >
                    Sebelumnya
                  </button>
                  <span className="shrink-0 whitespace-nowrap px-1 text-xs font-bold text-slate-800 dark:text-slate-200">
                    {currentPage}/{totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                      window.scrollTo({ top: 0, behavior: 'smooth' })
                    }}
                    disabled={currentPage === totalPages}
                    className="shrink-0 cursor-pointer whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700"
                  >
                    Selanjutnya
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>

        <Footer variant="light" />
      </div>

      {/* Return Modal (Shared) */}
      <ReturnModal
        isOpen={returnModal.isOpen}
        onClose={() => setReturnModal((prev) => ({ ...prev, isOpen: false }))}
        orderId={returnModal.orderId}
        orderNumber={returnModal.orderNumber}
        totalAmount={returnModal.totalAmount}
        subtotal={returnModal.subtotal}
        shippingCost={returnModal.shippingCost}
        tax={returnModal.tax}
        insuranceFee={returnModal.insuranceFee}
        items={returnModal.items}
        initialSelectedItemId={returnModal.initialSelectedItemId}
        onSuccess={() => router.refresh()}
      />
      {/* Rating & Review Modal (Shared) */}
      <RatingModal
        isOpen={ratingModal.isOpen}
        onClose={() => setRatingModal((prev) => ({ ...prev, isOpen: false }))}
        orderId={ratingModal.orderId}
        orderNumber={ratingModal.orderNumber}
        items={ratingModal.items}
        existingReviews={ratingModal.existingReviews}
        existingRating={ratingModal.existingRating}
        existingComment={ratingModal.existingComment}
        existingImages={ratingModal.existingImages}
        existingVideos={ratingModal.existingVideos}
        onSuccess={() => router.refresh()}
      />

      {activeThermalLabel && (
        <ThermalShippingLabel
          data={activeThermalLabel}
          onClose={() => setActiveThermalLabel(null)}
        />
      )}
    </>
  )
}
