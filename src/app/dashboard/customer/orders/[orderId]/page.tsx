import { Suspense } from 'react'
import { auth } from '@/auth'
import { redirect } from 'next/navigation'
import prisma from '@/lib/db'
import Link from 'next/link'
import { Package } from 'lucide-react'
import {
  Navbar,
  Footer,
  MobileTopNav,
  MobileBottomNav,
} from '@/components/layouts'
import { cancelExpiredOrderIfDue } from '@/lib/order-expiration'
import OrderDetailClient from './order-detail-client'

export const dynamic = 'force-dynamic'
export const revalidate = 0

interface Props {
  params: Promise<{ orderId: string }>
  searchParams?: Promise<{ fromStatus?: string; status?: string }>
}

export default async function CustomerOrderDetailPage({
  params,
  searchParams,
}: Props) {
  const session = await auth()

  if (!session?.user?.id) {
    redirect('/login')
  }

  const { orderId } = await params

  // Auto-cancel if overdue before querying
  await cancelExpiredOrderIfDue(orderId).catch((err) => {
    console.error('[Order Detail Page] Error checking expiration:', err)
  })

  // Fetch order data on server for faster initial load
  const order = await prisma.order.findUnique({
    where: {
      id: orderId,
      userId: session.user.id, // Ensure user owns this order
    },
    include: {
      items: {
        orderBy: { createdAt: 'desc' },
        include: {
          service: { select: { id: true, name: true, category: true } },
          product: {
            select: { id: true, name: true, images: true, brand: true },
          },
          rentalItem: { select: { id: true, name: true, images: true } },
        },
      },
      store: {
        select: {
          id: true,
          name: true,
          companyName: true,
          city: true,
          address: true,
          phone: true,
        },
      },
      complaints: {
        select: {
          id: true,
          status: true,
          subject: true,
          description: true,
          images: true,
          resolution: true,
          rejectionNote: true,
          createdAt: true,
          resolvedAt: true,
          assignedTo: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
      },
      returnRequests: {
        orderBy: { createdAt: 'desc' },
      },
      reviews: {
        take: 1,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          rating: true,
          comment: true,
          images: true,
          videos: true,
        },
      },
      payment: {
        select: {
          id: true,
          status: true,
          method: true,
          notes: true,
        },
      },
      voucherUsages: {
        orderBy: { usedAt: 'asc' },
        select: {
          discountApplied: true,
          voucher: {
            select: {
              code: true,
            },
          },
        },
      },
    },
  })

  if (!order) {
    const sp = searchParams ? await searchParams : {}
    const fromStatus = sp?.fromStatus || sp?.status
    const notFoundBackHref =
      fromStatus && fromStatus !== 'ALL'
        ? `/dashboard/customer/orders?status=${fromStatus}`
        : '/dashboard/customer/orders'

    return (
      <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950">
        <div className="block md:hidden">
          <MobileTopNav
            showBack={true}
            backHref={notFoundBackHref}
            title="Pesanan Tidak Ditemukan"
          />
        </div>
        <div className="hidden md:block">
          <Navbar variant="light" />
        </div>

        <main className="flex flex-1 items-center justify-center p-4 pb-24 pt-4 md:pb-24 md:pt-28">
          <div className="text-center">
            <Package className="mx-auto mb-4 h-16 w-16 text-slate-300 dark:text-slate-700" />
            <h2 className="mb-2 text-xl font-bold text-slate-900 dark:text-white">
              Pesanan tidak ditemukan
            </h2>
            <Link
              href={notFoundBackHref}
              className="inline-flex items-center gap-1.5 rounded-full bg-orange-500 px-5 py-2 text-xs font-bold text-white shadow-sm shadow-orange-500/25 transition hover:bg-orange-600"
            >
              Kembali ke Pesanan Saya
            </Link>
          </div>
        </main>

        <div className="block md:hidden">
          <MobileBottomNav activeTab="akun" />
        </div>
        <div className="hidden md:block">
          <Footer variant="light" />
        </div>
      </div>
    )
  }

  // Transform for client component - convert nulls to undefined and enums to strings
  const orderData = {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status as string,
    total: order.total,
    subtotal: order.subtotal,
    voucherCode: order.voucherCode,
    discountAmount: order.discountAmount,
    voucherUsages: (order.voucherUsages || []).map((u) => ({
      code: u.voucher.code,
      discountApplied: u.discountApplied,
    })),
    shippingCost: order.shippingCost,
    insuranceRate: order.insuranceRate,
    insuranceFee: order.insuranceFee,
    courierCode: order.courierCode,
    courierService: order.courierService,
    trackingNumber: order.trackingNumber,
    bonusChargerIncluded: order.bonusChargerIncluded,
    bonusProtectorIncluded: order.bonusProtectorIncluded,
    bonusCaseIncluded: order.bonusCaseIncluded,
    warrantyExpiryDate: order.warrantyExpiryDate?.toISOString() ?? null,
    customerConfirmedAt: order.customerConfirmedAt?.toISOString() ?? null,
    completedAt: order.completedAt?.toISOString() ?? null,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    notes: order.notes,
    paymentStatus:
      order.status === 'CANCELLED' || order.payment?.status === 'REJECTED'
        ? 'CANCELLED'
        : order.status === 'COMPLETED' ||
            order.status === 'SHIPPED' ||
            order.status === 'IN_PROGRESS' ||
            order.status === 'PAID' ||
            order.status === 'RETURNED' ||
            order.payment?.status === 'VERIFIED'
          ? 'PAID'
          : order.status === 'PENDING_PAYMENT' ||
              order.payment?.status === 'PENDING'
            ? 'PENDING'
            : 'PAID',
    store: order.store
      ? {
          id: order.store.id,
          name: order.store.name,
          ptName: order.store.companyName,
          city: order.store.city,
          address: order.store.address,
          phone: order.store.phone,
        }
      : null,
    complaints: order.complaints.map((c) => ({
      id: c.id,
      status: c.status as string,
      subject: c.subject,
      description: c.description,
      images: c.images,
      resolution: c.resolution,
      rejectionNote: c.rejectionNote,
      createdAt: c.createdAt.toISOString(),
      resolvedAt: c.resolvedAt?.toISOString() ?? null,
      assignedTo: c.assignedTo
        ? { name: c.assignedTo.name || 'Admin', email: '' }
        : null,
    })),
    returnRequests: order.returnRequests.map((r) => ({
      id: r.id,
      type: r.type as string,
      reason: r.reason,
      reasonLabel: r.reasonLabel,
      description: r.description,
      images: r.images,
      videoUrl: r.videoUrl,
      bankName: r.bankName,
      bankAccountNumber: r.bankAccountNumber,
      bankAccountName: r.bankAccountName,
      refundAmount: r.refundAmount,
      status: r.status as string,
      storeResponse: r.storeResponse,
      returnCourier: r.returnCourier,
      returnTrackingNumber: r.returnTrackingNumber,
      packageReceivedAt: (r as any).packageReceivedAt
        ? new Date((r as any).packageReceivedAt).toISOString()
        : null,
      qcStatus: (r as any).qcStatus ?? null,
      qcNotes: (r as any).qcNotes ?? null,
      createdAt: r.createdAt.toISOString(),
      resolvedAt: r.resolvedAt?.toISOString() ?? null,
    })),
    items: order.items.map((item) => ({
      id: item.id,
      type: item.type as string,
      quantity: item.quantity,
      price: item.price,
      subtotal: item.subtotal,
      notes: item.notes ?? undefined,
      variantId: item.variantId ?? undefined,
      variantName: item.variantName ?? undefined,
      service: item.service
        ? {
            id: item.service.id,
            name: item.service.name,
            category: item.service.category as string,
          }
        : undefined,
      product: item.product
        ? {
            id: item.product.id,
            name: item.product.name,
            brand: item.product.brand,
            slug: item.product.id,
            images: item.product.images,
          }
        : undefined,
      rentalItem: item.rentalItem
        ? {
            id: item.rentalItem.id,
            name: item.rentalItem.name,
            slug: item.rentalItem.id,
            images: item.rentalItem.images,
          }
        : undefined,
    })),
    review: order.reviews[0] ?? null,
  }

  return (
    <Suspense fallback={null}>
      <OrderDetailClient order={orderData} />
    </Suspense>
  )
}
