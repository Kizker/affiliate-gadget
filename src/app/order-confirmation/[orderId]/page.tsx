'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import {
  Navbar,
  Footer,
  MobileTopNav,
  MobileBottomNav,
} from '@/components/layouts'
import { BrandLottieLoader } from '@/components/ui/brand-lottie-loader'
import {
  Package,
  Clock,
  ArrowRight,
  Copy,
  Check,
  Loader2,
  ShieldCheck,
  Truck,
  ShoppingBag,
} from 'lucide-react'
import { toast } from 'sonner'

interface OrderData {
  id: string
  orderNumber: string
  total: number
  status: string
  createdAt: string
  notes: string | null
  user: {
    name: string | null
    email: string
    phone: string | null
    address: string | null
  }
  items: Array<{
    id: string
    quantity: number
    price: number
    product: {
      id: string
      name: string
      images: string[]
    }
  }>
}

export default function OrderConfirmationPage({
  params,
}: {
  params: Promise<{ orderId: string }>
}) {
  const router = useRouter()
  const [order, setOrder] = useState<OrderData | null>(null)
  const [loading, setLoading] = useState(true)
  const [orderId, setOrderId] = useState<string>('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    params.then((p) => setOrderId(p.orderId))
  }, [params])

  useEffect(() => {
    if (!orderId) return

    const fetchOrder = async () => {
      try {
        const res = await fetch(`/api/orders/${orderId}`)
        if (res.ok) {
          const data = await res.json()
          setOrder(data.order)
        } else {
          router.push('/')
        }
      } catch (error) {
        console.error('Error fetching order:', error)
        router.push('/')
      } finally {
        setLoading(false)
      }
    }

    fetchOrder()
  }, [orderId, router])

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      toast.success('Nomor pesanan berhasil disalin')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Gagal menyalin nomor pesanan')
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <div className="block md:hidden">
          <MobileTopNav showBack backHref="/" title="Konfirmasi Pesanan" />
        </div>
        <div className="hidden md:block">
          <Navbar variant="light" />
        </div>

        <div className="flex flex-1 items-center justify-center">
          <BrandLottieLoader size={84} label="Memuat pesanan..." />
        </div>

        <div className="block md:hidden">
          <MobileBottomNav />
        </div>
        <div className="hidden md:block">
          <Footer variant="light" />
        </div>
      </div>
    )
  }

  if (!order) {
    return null
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* 1. Top Navigation: Mobile Top Nav & Desktop Navbar */}
      <div className="block md:hidden">
        <MobileTopNav showBack backHref="/" title="Konfirmasi Pesanan" />
      </div>
      <div className="hidden md:block">
        <Navbar variant="light" />
      </div>

      <main className="flex flex-1 flex-col justify-center pb-24 pt-3 sm:pt-4 md:pb-10 md:pt-20">
        <div className="mx-auto my-auto w-full max-w-2xl px-4 sm:px-6">
          <h1 className="sr-only">Konfirmasi Pesanan</h1>

          {/* Main Order Card */}
          <div className="shadow-xs overflow-hidden rounded-3xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900">
            {/* Order Card Header */}
            <div className="flex flex-col gap-2.5 border-b border-slate-100 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-800/30 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Nomor Pesanan
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-slate-950 dark:text-white sm:text-base">
                    {order.orderNumber}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(order.orderNumber)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200/80 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    title="Salin Nomor Pesanan"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" />
                        <span>Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Salin</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="inline-flex items-center gap-1.5 self-start rounded-full border border-amber-200/50 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 sm:self-auto">
                <Clock className="h-3 w-3" />
                <span>Menunggu Konfirmasi</span>
              </div>
            </div>

            {/* Items List */}
            <div className="space-y-3 p-4 sm:p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Rincian Produk
              </h2>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {order.items.map((item) => {
                  const name = item.product?.name || 'Gadget Smartphone'
                  const image = item.product?.images?.[0]

                  return (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-2xl border border-slate-100 bg-slate-50 dark:border-slate-800 sm:h-14 sm:w-14">
                        {image ? (
                          <Image
                            src={image}
                            alt={name}
                            fill
                            sizes="56px"
                            className="object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-400">
                            <Package className="h-6 w-6" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <h3 className="line-clamp-1 text-xs font-bold text-slate-900 dark:text-white">
                          {name}
                        </h3>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {item.quantity} unit × Rp{' '}
                          {item.price.toLocaleString('id-ID')}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <span className="text-xs font-bold tabular-nums text-slate-950 dark:text-white">
                          Rp{' '}
                          {(item.price * item.quantity).toLocaleString('id-ID')}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Total Amount */}
            <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-800/30 sm:p-5">
              <div>
                <span className="block text-xs font-bold text-slate-900 dark:text-white">
                  Total Pembayaran
                </span>
                <span className="block text-[10px] text-slate-400">
                  Termasuk PPN, Kurir & Asuransi
                </span>
              </div>
              <span className="text-base font-bold tabular-nums text-slate-950 dark:text-white sm:text-lg">
                Rp {order.total.toLocaleString('id-ID')}
              </span>
            </div>

            {/* Guarantees Box */}
            <div className="border-t border-slate-100 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 sm:p-4">
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                <div className="flex items-center gap-2 rounded-2xl border border-slate-100 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/50 sm:p-3">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                  <div className="min-w-0">
                    <span className="block truncate text-[11px] font-bold text-slate-900 dark:text-white sm:text-xs">
                      Garansi 30 Hari
                    </span>
                    <span className="block truncate text-[9.5px] text-slate-400 sm:text-[10px]">
                      Tukar unit resmi
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 rounded-2xl border border-slate-100 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/50 sm:p-3">
                  <Truck className="h-4 w-4 shrink-0 text-blue-600" />
                  <div className="min-w-0">
                    <span className="block truncate text-[11px] font-bold text-slate-900 dark:text-white sm:text-xs">
                      Asuransi 100%
                    </span>
                    <span className="block truncate text-[9.5px] text-slate-400 sm:text-[10px]">
                      Proteksi pengiriman
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Action CTAs */}
          <div className="mt-4 flex flex-col-reverse gap-2.5 sm:flex-row sm:gap-3">
            <Link
              href="/gadget"
              className="shadow-2xs flex flex-1 items-center justify-center gap-2 rounded-2xl border border-slate-200/80 bg-white py-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ShoppingBag className="h-4 w-4" />
              <span>Belanja Gadget Lainnya</span>
            </Link>

            <Link
              href="/dashboard/customer/orders"
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-orange-500 py-3 text-xs font-bold text-white shadow-sm shadow-orange-500/25 transition hover:bg-orange-600 active:scale-[0.99]"
            >
              <span>Cek Status & Klaim Garansi</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </main>

      {/* 3. Bottom Navigation: Mobile Bottom Nav & Desktop Footer */}
      <div className="block md:hidden">
        <MobileBottomNav />
      </div>
      <div className="hidden md:block">
        <Footer variant="light" />
      </div>
    </div>
  )
}
