import { Suspense } from 'react'
import { auth } from '@/auth'
import { redirect } from 'next/navigation'
import prisma from '@/lib/db'
import { batchCancelExpiredOrders } from '@/lib/order-expiration'
import { sortOrdersByLatestProcess } from '@/lib/order-date-utils'
import OrdersClient from './orders-client'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function CustomerOrdersPage() {
  const session = await auth()

  if (!session?.user?.id) {
    redirect('/login')
  }

  // Auto-cancel any overdue pending orders before querying
  await batchCancelExpiredOrders().catch((err) => {
    console.error(
      '[Customer Orders Page] Error running batchCancelExpiredOrders:',
      err
    )
  })

  // Pre-fetch orders on server for faster initial load
  const orders = await prisma.order.findMany({
    where: { userId: session.user.id },
    include: {
      payment: {
        select: {
          id: true,
          status: true,
          method: true,
          notes: true,
          verifiedAt: true,
          updatedAt: true,
        },
      },
      items: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          type: true,
          notes: true,
          variantId: true,
          variantName: true,
          quantity: true,
          price: true,
          subtotal: true,
          service: { select: { name: true, category: true } },
          product: {
            select: {
              id: true,
              name: true,
              brand: true,
              images: true,
              category: true,
            },
          },
          rentalItem: { select: { name: true, images: true } },
        },
      },
      store: {
        select: {
          id: true,
          name: true,
          companyName: true,
          address: true,
          city: true,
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
        take: 1,
      },
      returnRequests: {
        select: {
          id: true,
          type: true,
          reason: true,
          reasonLabel: true,
          description: true,
          images: true,
          videoUrl: true,
          bankName: true,
          bankAccountNumber: true,
          bankAccountName: true,
          refundAmount: true,
          status: true,
          storeResponse: true,
          returnCourier: true,
          returnTrackingNumber: true,
          packageReceivedAt: true,
          qcStatus: true,
          qcNotes: true,
          createdAt: true,
          resolvedAt: true,
        },
        orderBy: { createdAt: 'desc' },
      },
      reviews: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          rating: true,
          comment: true,
          productId: true,
          variantName: true,
          images: true,
          videos: true,
        },
      },
    },
    orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
  })

  // Transform for client
  const ordersData = orders.map((order) => ({
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status as string,
    total: order.total,
    subtotal: order.subtotal,
    shippingCost: order.shippingCost,
    insuranceRate: order.insuranceRate,
    insuranceFee: order.insuranceFee,
    courierCode: order.courierCode,
    courierService: order.courierService,
    trackingNumber: order.trackingNumber,
    warrantyExpiryDate: order.warrantyExpiryDate?.toISOString() ?? null,
    customerConfirmedAt: order.customerConfirmedAt?.toISOString() ?? null,
    completedAt: order.completedAt?.toISOString() ?? null,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    notes: order.notes,
    payment: order.payment
      ? {
          id: order.payment.id,
          status: order.payment.status,
          notes: order.payment.notes,
          verifiedAt: order.payment.verifiedAt?.toISOString() ?? null,
        }
      : null,
    store: order.store
      ? {
          id: order.store.id,
          name: order.store.name,
          ptName: order.store.companyName,
          address: order.store.address,
          city: order.store.city,
          phone: order.store.phone,
        }
      : null,
    items: order.items.map((item) => ({
      id: item.id,
      type: item.type as string,
      notes: item.notes,
      variantId: item.variantId,
      variantName: item.variantName,
      quantity: item.quantity,
      price: item.price,
      subtotal: item.subtotal,
      service: item.service
        ? { name: item.service.name, category: item.service.category as string }
        : undefined,
      product: item.product
        ? {
            id: item.product.id,
            name: item.product.name,
            brand: item.product.brand,
            images: item.product.images,
            category: item.product.category,
          }
        : undefined,
      rentalItem: item.rentalItem
        ? { name: item.rentalItem.name, images: item.rentalItem.images }
        : undefined,
    })),
    review: order.reviews[0]
      ? { rating: order.reviews[0].rating, comment: order.reviews[0].comment }
      : null,
    reviews: order.reviews.map((rev) => ({
      id: rev.id,
      rating: rev.rating,
      comment: rev.comment,
      productId: rev.productId,
      variantName: rev.variantName,
      images: rev.images,
      videos: rev.videos,
    })),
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
      packageReceivedAt: r.packageReceivedAt?.toISOString() ?? null,
      qcStatus: r.qcStatus ?? null,
      qcNotes: r.qcNotes ?? null,
      createdAt: r.createdAt.toISOString(),
      resolvedAt: r.resolvedAt?.toISOString() ?? null,
    })),
  }))

  return (
    <Suspense fallback={null}>
      <OrdersClient initialOrders={sortOrdersByLatestProcess(ordersData)} />
    </Suspense>
  )
}
