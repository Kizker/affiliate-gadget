/**
 * Public AWB & Order Tracking Lookup API
 * Melacak paket berdasarkan nomor resi (JNE, Gojek, Biteship WYB) atau nomor pesanan tanpa login
 * Digunakan oleh halaman publik /resi
 */
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/db'
import {
  getTrackingByAWB,
  getDynamicTrackingTimeline,
  ShippingBookingRecord,
} from '@/lib/shipping/biteship-client'
import { detectShippingException } from '@/lib/shipping/exception-detector'
import { validateAWB } from '@/lib/shipping/awb-validator'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'

function maskPublicName(name?: string | null): string {
  const clean = (name || 'Customer').trim()
  if (clean.length <= 2) return clean[0] + '*'
  return clean
    .split(/\s+/)
    .map((part) =>
      part.length <= 2
        ? part[0] + '*'
        : `${part[0]}${'*'.repeat(Math.min(4, part.length - 1))}`
    )
    .join(' ')
}

export async function GET(request: NextRequest) {
  try {
    // Rate limit public tracking lookup to prevent AWB/order enumeration
    const clientIp = getClientIp(request.headers)
    const rl = await checkRateLimit(`awb-lookup:ip:${clientIp}`, 30, 60)
    if (!rl.success) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Terlalu banyak permintaan pelacakan. Silakan coba sebentar lagi.',
        },
        { status: 429 }
      )
    }
    const { searchParams } = new URL(request.url)
    const rawInput = searchParams.get('awb') || searchParams.get('q')

    if (!rawInput) {
      return NextResponse.json(
        {
          success: false,
          error: 'Parameter nomor resi atau nomor order wajib diisi',
        },
        { status: 400 }
      )
    }

    const cleanInput = rawInput.trim().toUpperCase().replace(/^#/, '')

    // Validate AWB / Order Number format
    const validation = validateAWB(cleanInput)
    if (!validation.valid) {
      return NextResponse.json(
        {
          success: false,
          error:
            validation.error ||
            'Format nomor resi atau nomor pesanan tidak valid',
        },
        { status: 400 }
      )
    }

    // 1. Look up in shipping store (Biteship simulation / records)
    let record: ShippingBookingRecord | null = getTrackingByAWB(cleanInput)

    // 1b. Check ReturnRequest tracking (Pengiriman balik dari pembeli ke toko)
    if (!record) {
      const returnReq = await prisma.returnRequest.findFirst({
        where: {
          returnTrackingNumber: { equals: cleanInput, mode: 'insensitive' },
        },
        include: {
          order: {
            include: {
              store: true,
              user: {
                include: {
                  addresses: {
                    orderBy: { isDefault: 'desc' },
                    take: 1,
                  },
                },
              },
              items: {
                include: { product: true, rentalItem: true, service: true },
              },
            },
          },
          user: {
            include: {
              addresses: {
                orderBy: { isDefault: 'desc' },
                take: 1,
              },
            },
          },
        },
      })

      if (returnReq && returnReq.order) {
        const order = returnReq.order
        const isReplacementOutbound =
          returnReq.status === 'COMPLETED' && returnReq.type === 'REPLACEMENT'
        const isGojek = (returnReq.returnCourier || order.courierCode || '')
          .toUpperCase()
          .includes('GOJEK')
        const trackingNumber = returnReq.returnTrackingNumber || cleanInput

        if (isReplacementOutbound) {
          const defaultAddr =
            order.user?.addresses?.[0] || returnReq.user?.addresses?.[0]
          const isOrderDelivered = order.status === 'COMPLETED'
          record = {
            orderId: order.id,
            orderNumber: order.orderNumber,
            courierCode: isGojek ? 'GOJEK' : 'JNE',
            courierService:
              order.courierService || (isGojek ? 'INSTANT' : 'REG'),
            trackingNumber,
            status: isOrderDelivered ? 'DELIVERED' : 'DROPPING_OFF',
            statusLabel: isOrderDelivered
              ? 'Unit Pengganti Telah Diterima Pembeli'
              : 'Unit Pengganti Sedang Dikirim ke Pembeli',
            driver: isGojek
              ? {
                  name: 'Budi Santoso',
                  phone: '0812-8841-9023',
                  plateNumber: 'B 4821 KZZ',
                  vehicleModel: 'Honda Vario 160 Hitam',
                }
              : undefined,
            originStore: {
              name: order.store?.name || 'Toko Cabang Resmi',
              companyName:
                order.store?.companyName ||
                order.store?.name ||
                'Toko Cabang Resmi',
              address: order.store?.address || 'Alamat Toko Cabang',
              city: order.store?.city || 'Indonesia',
              phone: order.store?.phone || '081234567890',
            },
            destinationCustomer: {
              name: order.user?.name || returnReq.user?.name || 'Pembeli',
              address:
                defaultAddr?.fullAddress ||
                order.user?.address ||
                returnReq.user?.address ||
                'Alamat Pembeli',
              city:
                defaultAddr?.city ||
                order.user?.city ||
                returnReq.user?.city ||
                'Indonesia',
              province:
                defaultAddr?.province || order.user?.province || 'Indonesia',
              postalCode: defaultAddr?.postalCode || undefined,
              phone:
                defaultAddr?.phone ||
                order.user?.phone ||
                returnReq.user?.phone ||
                '081289901122',
            },
            checkpoints: [
              {
                id: 'CP-REP-1',
                status: 'ALLOCATED',
                description: `Resi unit pengganti resmi (${trackingNumber}) diterbitkan via Biteship setelah ACC Superadmin.`,
                location: order.store?.city || 'Toko Cabang',
                timestamp: (
                  returnReq.resolvedAt ||
                  returnReq.updatedAt ||
                  new Date()
                ).toISOString(),
              },
              {
                id: 'CP-REP-2',
                status: isOrderDelivered ? 'DELIVERED' : 'DROPPING_OFF',
                description: isOrderDelivered
                  ? 'Unit pengganti telah diterima dengan baik oleh pembeli.'
                  : `Unit pengganti siap / sedang dikirim oleh ${isGojek ? 'Gojek' : 'JNE Express'} menuju alamat pembeli.`,
                location: isOrderDelivered
                  ? defaultAddr?.city || order.user?.city || 'Tujuan'
                  : order.store?.city || 'Toko Cabang',
                timestamp: new Date(order.updatedAt).toISOString(),
              },
            ],
            bookedAt: (
              returnReq.resolvedAt ||
              returnReq.updatedAt ||
              new Date()
            ).toISOString(),
            estimatedDelivery: isGojek ? '1-2 Jam' : '1-3 Hari',
            items: (order.items || []).map((i) => ({
              name:
                i.product?.name ||
                i.rentalItem?.name ||
                i.service?.name ||
                'Unit Gadget Pengganti',
              quantity: i.quantity || 1,
              weightGram: i.product?.weightGram || 500,
            })),
          }
        } else {
          const isDelivered =
            Boolean(returnReq.packageReceivedAt) ||
            returnReq.status === 'COMPLETED' ||
            Boolean(
              returnReq.storeResponse?.includes('[Paket Fisik Tiba di Cabang]')
            )

          const checkpoints: any[] = [
            {
              id: 'CP-RET-1',
              status: 'ALLOCATED',
              description: `Nomor resi retur resmi (${trackingNumber}) diterbitkan otomatis via Biteship cashless drop-off.`,
              location: 'Sistem Logistik Affiliate Gadget',
              timestamp: new Date(returnReq.createdAt).toISOString(),
            },
            {
              id: 'CP-RET-2',
              status: isDelivered ? 'DROPPING_OFF' : 'PICKED_UP',
              description: `Paket retur diserahkan oleh pembeli (${maskPublicName(returnReq.user?.name || 'Customer')}) ke kurir ${returnReq.returnCourier || 'JNE'}.`,
              location: returnReq.user?.city || 'Gerai Ekspedisi Terdekat',
              timestamp: new Date(returnReq.createdAt).toISOString(),
            },
          ]

          if (isDelivered) {
            checkpoints.push({
              id: 'CP-RET-3',
              status: 'DELIVERED',
              description:
                returnReq.status === 'COMPLETED'
                  ? `Paket retur telah diterima di ${order.store?.name || 'Toko Cabang'} dan seluruh proses solusi garansi telah tuntas diselesaikan.`
                  : `Paket retur fisik telah tiba di ${order.store?.name || 'Toko Cabang'} dan sedang dalam pengujian teknis (QC).`,
              location: order.store?.city || 'Toko Cabang',
              timestamp: (
                returnReq.packageReceivedAt ||
                returnReq.resolvedAt ||
                new Date()
              ).toISOString(),
            })
          } else {
            checkpoints.push({
              id: 'CP-RET-3',
              status: 'DROPPING_OFF',
              description: `Paket retur dalam perjalanan menuju alamat toko cabang ${order.store?.name || 'Toko Cabang'} (${order.store?.city || ''}).`,
              location: 'Hub Transit Logistik Antar-Kota',
              timestamp: new Date().toISOString(),
            })
          }

          record = {
            orderId: order.id,
            orderNumber: order.orderNumber,
            courierCode: isGojek ? 'GOJEK' : 'JNE',
            courierService: isGojek ? 'INSTANT' : 'REG',
            trackingNumber,
            status: isDelivered ? 'DELIVERED' : 'DROPPING_OFF',
            statusLabel:
              returnReq.status === 'COMPLETED'
                ? 'Retur Tuntas: Solusi Garansi Selesai Dieksekusi'
                : isDelivered
                  ? 'Paket Retur Telah Tiba di Cabang (Sedang QC)'
                  : isGojek
                    ? 'Driver Gojek Sedang Mengantar Paket Retur ke Toko Cabang'
                    : 'Paket Retur Dalam Pengiriman ke Toko Cabang',
            driver: isGojek
              ? {
                  name: 'Andi Saputra (Kurir Retur)',
                  phone: '0812-8877-6655',
                  plateNumber: 'B 3912 KZZ',
                  vehicleModel: 'Honda Vario 160 Hitam',
                }
              : undefined,
            originStore: {
              name: `${returnReq.user?.name || 'Pembeli'} (Pengirim Retur)`,
              companyName: 'Pelanggan Retur',
              address: returnReq.user?.address || 'Alamat Pelanggan',
              city: returnReq.user?.city || 'Alamat Pembeli',
              phone: returnReq.user?.phone || '081289901122',
            },
            destinationCustomer: {
              name: `${order.store?.name || 'Toko Cabang'} (Penerima Retur)`,
              address: order.store?.address || 'Alamat Toko Cabang',
              city: order.store?.city || 'Toko Cabang',
              province: order.store?.city || 'Indonesia',
              phone: order.store?.phone || '081234567890',
            },
            checkpoints,
            bookedAt: new Date(returnReq.createdAt).toISOString(),
            estimatedDelivery: isGojek ? '1-2 Jam' : '1-2 Hari',
            items: (order.items || []).map((i) => ({
              name:
                i.product?.name ||
                i.rentalItem?.name ||
                i.service?.name ||
                'Unit Gadget',
              quantity: i.quantity || 1,
              weightGram: i.product?.weightGram || 500,
            })),
          }
        }
      }
    }

    // 2. If not found in shipping store, check Prisma database
    if (!record) {
      const order = await prisma.order.findFirst({
        where: {
          OR: [
            { trackingNumber: { equals: cleanInput, mode: 'insensitive' } },
            { orderNumber: { equals: cleanInput, mode: 'insensitive' } },
            { id: cleanInput },
          ],
        },
        include: {
          store: true,
          user: true,
          items: {
            include: { product: true, rentalItem: true, service: true },
          },
        },
      })

      if (order) {
        const isGojek = (order.courierCode || '').toUpperCase() === 'GOJEK'
        const trackingNumber =
          order.trackingNumber || (isGojek ? 'GK-2609230001' : 'JNE2609230001')

        record = {
          orderId: order.id,
          orderNumber: order.orderNumber,
          courierCode: isGojek ? 'GOJEK' : 'JNE',
          courierService: order.courierService || (isGojek ? 'INSTANT' : 'REG'),
          trackingNumber,
          status:
            order.status === 'COMPLETED'
              ? 'DELIVERED'
              : order.status === 'SHIPPED'
                ? 'DROPPING_OFF'
                : 'ALLOCATED',
          statusLabel:
            order.status === 'COMPLETED'
              ? 'Paket Telah Diterima'
              : order.status === 'SHIPPED'
                ? 'Paket Sedang Diantar Kurir'
                : isGojek
                  ? 'Driver Sedang Menuju Toko'
                  : 'Resi Terbit — Menunggu Pickup Ekspedisi',
          driver: isGojek
            ? {
                name: 'Budi Santoso',
                phone: '0812-8841-9023',
                plateNumber: 'B 4821 KZZ',
                vehicleModel: 'Honda Vario 160 Hitam',
              }
            : undefined,
          checkpoints: [
            {
              id: 'cp-init',
              status: order.status === 'COMPLETED' ? 'DELIVERED' : 'MANIFESTED',
              description:
                order.status === 'COMPLETED'
                  ? 'Paket telah diterima dengan baik oleh penerima.'
                  : order.status === 'SHIPPED'
                    ? `Paket sedang dalam perjalanan bersama kurir (${trackingNumber}).`
                    : `Paket telah diproses oleh ${isGojek ? 'Gojek' : 'JNE Express'} (${trackingNumber}).`,
              location: order.store?.city || 'Jakarta',
              timestamp: order.updatedAt.toISOString(),
            },
          ],
          bookedAt: order.createdAt.toISOString(),
          estimatedDelivery: isGojek ? '1-2 Jam' : '2-3 Hari',
          originStore: {
            name: order.store?.name || 'Toko Cabang',
            companyName: order.store?.companyName || 'PT Gadget Jaya Sentosa',
            address: order.store?.address || 'Jakarta',
            city: order.store?.city || 'Jakarta',
            phone: order.store?.phone || '081234567890',
          },
          destinationCustomer: {
            name: order.user?.name || 'Customer',
            address: order.user?.address || 'Alamat Customer',
            city: order.user?.city || 'Jakarta',
            province: order.user?.province || 'DKI Jakarta',
            postalCode: order.user?.postalCode || undefined,
            phone: order.user?.phone || '081298765432',
          },
          items: order.items.map((i) => ({
            name:
              i.product?.name ||
              i.rentalItem?.name ||
              i.service?.name ||
              'Gadget Smartphone',
            quantity: i.quantity,
            weightGram: i.product?.weightGram || 500,
          })),
        }
      }
    }

    if (!record) {
      return NextResponse.json(
        {
          success: false,
          error: `Nomor resi atau pesanan "${cleanInput}" tidak ditemukan dalam sistem kami`,
        },
        { status: 404 }
      )
    }

    // Apply dynamic timeline & redact customer PII (full address & phone) from public unauthenticated response
    const liveRecord = getDynamicTrackingTimeline(record)
    const sanitizedRecord = {
      ...liveRecord,
      destinationCustomer: liveRecord.destinationCustomer
        ? {
            ...liveRecord.destinationCustomer,
            name: maskPublicName(liveRecord.destinationCustomer.name),
            address: `${liveRecord.destinationCustomer.city || 'Kota Tujuan'}, ${liveRecord.destinationCustomer.province || 'Indonesia'}`,
            phone: '****-****-****',
          }
        : liveRecord.destinationCustomer,
      originStore:
        liveRecord.originStore?.companyName === 'Pelanggan Retur'
          ? {
              ...liveRecord.originStore,
              name: `${maskPublicName(liveRecord.originStore.name)} (Pengirim Retur)`,
              address: liveRecord.originStore.city || 'Alamat Pembeli',
              phone: '****-****-****',
            }
          : liveRecord.originStore,
    }
    const exception = detectShippingException(sanitizedRecord.checkpoints)

    return NextResponse.json({
      success: true,
      data: sanitizedRecord,
      exception: exception.type !== 'NONE' ? exception : null,
    })
  } catch (error) {
    console.error('Error in AWB lookup:', error)
    return NextResponse.json(
      { success: false, error: 'Terjadi kesalahan server saat melacak paket' },
      { status: 500 }
    )
  }
}
