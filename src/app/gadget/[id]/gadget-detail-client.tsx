'use client'

import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Image from 'next/image'
import Link from 'next/link'
import { RichText } from '@/components/ui/rich-text'
import { BrandLottieLoader } from '@/components/ui/brand-lottie-loader'
import { Navbar } from '@/components/layouts/navbar'
import { Footer } from '@/components/layouts/footer'
import { useCartStore } from '@/lib/store/cart-store'
import { ProductReviewsSection } from '@/components/gadget/product-reviews-section'
import { ShopeeMobileProductDetail } from '@/components/gadget/shopee-mobile-product-detail'
import {
  ShieldCheck,
  Gift,
  Truck,
  Store,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  MessageSquare,
  PhoneCall,
  RotateCcw,
  Sparkles,
  ShoppingBag,
  Check,
  MapPin,
  Clock,
  Plus,
  Minus,
  Package,
  Heart,
  Play,
  Star,
  Loader2,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { useWishlistSafe } from '@/lib/store/wishlist-store'
import { isVideoMedia } from '@/types/ads'
import { useIsMobile } from '@/hooks/use-is-mobile'
import { ProductGalleryLightbox } from '@/components/gadget/product-gallery-lightbox'

function getDesktopConditionBadge(item: any) {
  switch (item.condition) {
    case 'LIKE_NEW':
      return {
        label: 'Like New 99%',
        color:
          'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
      }
    case 'SECOND_MULUS':
      return {
        label: 'Mulus 95%',
        color:
          'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
      }
    case 'GRADE_A':
      return {
        label: 'Grade A',
        color:
          'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800',
      }
    default:
      return {
        label: 'Teruji Normal',
        color:
          'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
      }
  }
}

interface GadgetDetailClientProps {
  initialProduct?: any
  initialIsMobile?: boolean
}

export default function GadgetDetailClient({
  initialProduct,
  initialIsMobile = false,
}: GadgetDetailClientProps) {
  const isMobile = useIsMobile(1024, initialIsMobile)
  const [mounted, setMounted] = useState(false)

  const params = useParams()
  const router = useRouter()
  const searchParams = useSearchParams()
  const dealToken = searchParams?.get('dealToken')
  const { data: session, status } = useSession()
  const userRole = session?.user?.role
  const isNonCustomerRole = Boolean(
    status === 'authenticated' && userRole && userRole !== 'CUSTOMER'
  )
  const id = ((params?.id as string) || initialProduct?.id) as string

  // Compute default selected etalase item, variant and image from initialProduct
  const defaultEtalaseItem = useMemo(() => {
    if (
      !initialProduct?.etalaseItems ||
      !Array.isArray(initialProduct.etalaseItems) ||
      initialProduct.etalaseItems.length === 0
    ) {
      return null
    }

    // 1. Cek jika URL membawa parameter variant, cari item etalase mana yang memiliki variant tersebut!
    const requestedVariantId =
      searchParams?.get('variant') || searchParams?.get('variantId')
    if (requestedVariantId) {
      const byVariant = initialProduct.etalaseItems.find((i: any) =>
        i.product?.variants?.some((v: any) => v.id === requestedVariantId)
      )
      if (byVariant) return byVariant
    }

    // 2. Cek jika URL membawa parameter product / productId
    const requestedProductId =
      searchParams?.get('product') || searchParams?.get('productId')
    if (requestedProductId) {
      const byProd = initialProduct.etalaseItems.find(
        (i: any) => i.productId === requestedProductId
      )
      if (byProd) return byProd
    }

    if (initialProduct.activeProductId) {
      const byActive = initialProduct.etalaseItems.find(
        (i: any) => i.productId === initialProduct.activeProductId
      )
      if (byActive && (Number(byActive.totalStock) || 0) > 0) return byActive
    }
    const firstWithStock = initialProduct.etalaseItems.find(
      (i: any) => (Number(i.totalStock) || 0) > 0
    )
    return firstWithStock || initialProduct.etalaseItems[0]
  }, [initialProduct, searchParams])

  const defaultVariant = useMemo(() => {
    const targetProd = defaultEtalaseItem?.product || initialProduct
    if (!targetProd?.variants || targetProd.variants.length === 0) return null

    const requestedVariantId = searchParams?.get('variant')
    if (requestedVariantId) {
      const byReq = targetProd.variants.find(
        (v: any) => v.id === requestedVariantId
      )
      if (byReq) return byReq
    }

    const inStockVars = targetProd.variants.filter(
      (v: any) => (Number(v.stock) || 0) > 0
    )
    const candidates =
      inStockVars.length > 0 ? inStockVars : targetProd.variants
    const sorted = [...candidates].sort(
      (a: any, b: any) => (Number(a.price) || 0) - (Number(b.price) || 0)
    )
    return sorted[0] || targetProd.variants[0]
  }, [initialProduct, defaultEtalaseItem, searchParams])

  const defaultImage = useMemo(() => {
    if (initialProduct?.etalaseCustomCoverImage) {
      return initialProduct.etalaseCustomCoverImage
    }
    if (defaultVariant?.image) return defaultVariant.image
    const targetProd = defaultEtalaseItem?.product || initialProduct
    if (targetProd?.images && targetProd.images.length > 0)
      return targetProd.images[0]
    if (initialProduct?.images && initialProduct.images.length > 0)
      return initialProduct.images[0]
    return ''
  }, [initialProduct, defaultEtalaseItem, defaultVariant])

  const [product, setProduct] = useState<any>(() => initialProduct || null)
  const [loading, setLoading] = useState(() => !initialProduct)
  const [selectedEtalaseItem, setSelectedEtalaseItem] = useState<any>(
    () => defaultEtalaseItem
  )
  const [selectedVariant, setSelectedVariant] = useState<any>(
    () => defaultVariant
  )
  const [selectedImage, setSelectedImage] = useState<string>(() => defaultImage)
  const [quantity, setQuantity] = useState(1)
  const [isAddedToCart, setIsAddedToCart] = useState(false)
  const [isDesktopDescExpanded, setIsDesktopDescExpanded] = useState(false)
  const [activeDeal, setActiveDeal] = useState<any>(null)
  const [dealError, setDealError] = useState<string | null>(null)
  const [isLightboxOpen, setIsLightboxOpen] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  // Desktop Recommendations Lazy Loading
  const [desktopRecsVisible, setDesktopRecsVisible] = useState(8)
  const [isLoadingMoreDesktopRecs, setIsLoadingMoreDesktopRecs] =
    useState(false)
  const desktopRecsSentinelRef = useRef<HTMLDivElement | null>(null)

  const relatedList = product?.relatedProducts || []
  const hasMoreDesktopRecs = desktopRecsVisible < relatedList.length
  const displayedDesktopRecs = relatedList.slice(0, desktopRecsVisible)

  useEffect(() => {
    setDesktopRecsVisible(8)
  }, [product?.id])

  const loadMoreDesktopRecs = useCallback(() => {
    if (isLoadingMoreDesktopRecs || desktopRecsVisible >= relatedList.length)
      return
    setIsLoadingMoreDesktopRecs(true)
    setTimeout(() => {
      setDesktopRecsVisible((prev) => Math.min(prev + 8, relatedList.length))
      setIsLoadingMoreDesktopRecs(false)
    }, 250)
  }, [isLoadingMoreDesktopRecs, desktopRecsVisible, relatedList.length])

  useEffect(() => {
    if (!hasMoreDesktopRecs) return
    const el = desktopRecsSentinelRef.current
    if (!el) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          loadMoreDesktopRecs()
        }
      },
      { rootMargin: '300px' }
    )

    observer.observe(el)
    return () => observer.disconnect()
  }, [hasMoreDesktopRecs, loadMoreDesktopRecs])

  const { addItem, setBuyNowItem } = useCartStore()
  const { isInWishlist, toggleItem } = useWishlistSafe()
  const isWishlisted = isInWishlist(product?.id || '')

  const handleToggleWishlist = () => {
    if (!product?.id) return
    if (isNonCustomerRole) {
      toast.error('Silahkan login menggunakan akun customer')
      return
    }
    const priceToUse = selectedVariant ? selectedVariant.price : product.price
    const wasAdded = toggleItem({
      id: product.id,
      name: product.name,
      price: priceToUse,
      originalPrice: selectedVariant?.originalPrice || product.originalPrice,
      image: selectedImage || (product.images && product.images[0]) || '',
      href: `/gadget/${product.slug || product.id}`,
      rating: product.rating,
      reviewCount: product.totalReview,
      originCity: product.store?.city,
      storeName: product.store?.name,
    })
    if (wasAdded) {
      toast.success(`Ditambahkan ke Wishlist: ${product.name}`)
    } else {
      toast.info(`Dihapus dari Wishlist: ${product.name}`)
    }
  }

  const activeUnit = useMemo(() => {
    if (selectedEtalaseItem?.product) {
      return {
        ...product,
        ...selectedEtalaseItem.product,
        store: product?.store || selectedEtalaseItem.product?.store,
      }
    }
    return product
  }, [product, selectedEtalaseItem])

  // Aggregate all unique images from etalase, active product, and variants for thumbnails
  const allImages = useMemo(() => {
    if (!product) return []
    const list: string[] = []
    const pushImg = (url?: string | null) => {
      if (url && typeof url === 'string' && !list.includes(url)) {
        list.push(url)
      }
    }
    if (product.etalaseCustomCoverImage) {
      pushImg(product.etalaseCustomCoverImage)
    }
    if (Array.isArray(activeUnit?.images)) {
      activeUnit.images.forEach(pushImg)
    }
    if (Array.isArray(activeUnit?.variants)) {
      activeUnit.variants.forEach((v: any) => pushImg(v.image))
    }
    if (Array.isArray(product.images)) {
      product.images.forEach(pushImg)
    }
    if (Array.isArray(product.etalaseItems)) {
      product.etalaseItems.forEach((item: any) => {
        if (Array.isArray(item.product?.images)) {
          item.product.images.forEach(pushImg)
        }
        if (Array.isArray(item.product?.variants)) {
          item.product.variants.forEach((v: any) => pushImg(v.image))
        }
      })
    }
    return list
  }, [product, activeUnit])

  // Bangun metadata produk dan varian dinamis untuk setiap gambar di gallery lightbox
  const allImagesMeta = useMemo(() => {
    if (!allImages || allImages.length === 0) return []

    return allImages.map((imgUrl) => {
      const baseImg = imgUrl.split('?')[0]

      if (Array.isArray(activeUnit?.variants)) {
        const matchingVar = activeUnit.variants.find(
          (v: any) =>
            v.image && (v.image === imgUrl || v.image.split('?')[0] === baseImg)
        )
        if (matchingVar) {
          return {
            url: imgUrl,
            productName: activeUnit?.name || product?.name,
            variantName: matchingVar.name,
          }
        }
      }

      if (
        Array.isArray(product?.etalaseItems) &&
        product.etalaseItems.length > 0
      ) {
        for (const item of product.etalaseItems) {
          const p = item.product
          if (!p) continue

          if (Array.isArray(p.variants)) {
            const vMatch = p.variants.find(
              (v: any) =>
                v.image &&
                (v.image === imgUrl || v.image.split('?')[0] === baseImg)
            )
            if (vMatch) {
              return {
                url: imgUrl,
                productName: p.name,
                variantName: vMatch.name,
              }
            }
          }

          if (
            Array.isArray(p.images) &&
            p.images.some(
              (u: string) => u === imgUrl || u.split('?')[0] === baseImg
            )
          ) {
            return {
              url: imgUrl,
              productName: p.name,
              variantName: p.variants?.[0]?.name || undefined,
            }
          }
        }
      }

      return {
        url: imgUrl,
        productName: activeUnit?.name || product?.name,
        variantName: selectedVariant?.name,
      }
    })
  }, [allImages, product, activeUnit, selectedVariant])

  useEffect(() => {
    if (id && (!initialProduct || initialProduct.id !== id)) {
      fetchProductDetail()
    }
  }, [id, initialProduct])

  const fetchProductDetail = async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/gadgets/${id}?t=${Date.now()}`, {
        cache: 'no-store',
      })
      const data = await res.json()
      if (data.success && data.data) {
        const d = data.data
        setProduct(d)
        let chosenEtalaseItem: any = null
        if (Array.isArray(d.etalaseItems) && d.etalaseItems.length > 0) {
          const requestedVariantId =
            searchParams?.get('variant') || searchParams?.get('variantId')
          const byVariant = requestedVariantId
            ? d.etalaseItems.find((i: any) =>
                i.product?.variants?.some(
                  (v: any) => v.id === requestedVariantId
                )
              )
            : null

          const requestedProductId =
            searchParams?.get('product') || searchParams?.get('productId')
          const byProd = requestedProductId
            ? d.etalaseItems.find(
                (i: any) => i.productId === requestedProductId
              )
            : null

          chosenEtalaseItem =
            byVariant ||
            byProd ||
            d.etalaseItems.find(
              (i: any) =>
                i.productId === d.activeProductId &&
                (Number(i.totalStock) || 0) > 0
            ) ||
            d.etalaseItems.find((i: any) => (Number(i.totalStock) || 0) > 0) ||
            d.etalaseItems[0]
          setSelectedEtalaseItem(chosenEtalaseItem)
        } else {
          setSelectedEtalaseItem(null)
        }

        const targetProd = chosenEtalaseItem?.product || d
        let initialImage =
          d.etalaseCustomCoverImage ||
          (targetProd.images && targetProd.images.length > 0
            ? targetProd.images[0]
            : d.images?.[0] || '')

        if (targetProd.variants && targetProd.variants.length > 0) {
          const requestedVariantId =
            searchParams?.get('variant') || searchParams?.get('variantId')
          const byReq = requestedVariantId
            ? targetProd.variants.find((v: any) => v.id === requestedVariantId)
            : null

          const inStockVars = targetProd.variants.filter(
            (v: any) => (Number(v.stock) || 0) > 0
          )
          const candidates =
            inStockVars.length > 0 ? inStockVars : targetProd.variants
          const sorted = [...candidates].sort(
            (a: any, b: any) => (Number(a.price) || 0) - (Number(b.price) || 0)
          )
          const chosenVariant = byReq || sorted[0] || targetProd.variants[0]
          setSelectedVariant(chosenVariant)
          if (chosenVariant.image && !d.etalaseCustomCoverImage) {
            initialImage = chosenVariant.image
          }
        } else {
          setSelectedVariant(null)
        }
        if (initialImage) {
          setSelectedImage(initialImage)
        }
      }
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  // Verifikasi dealToken live streaming
  useEffect(() => {
    if (!dealToken) return
    const verifyDeal = async () => {
      try {
        const res = await fetch(`/api/live-deals/verify?token=${dealToken}`)
        const json = await res.json()
        if (json.valid && json.deal) {
          setActiveDeal(json.deal)

          // Otomatis kunci ke varian produk yang didiskon pada live stream
          const targetVarId =
            json.deal.variantId ||
            searchParams?.get('variantId') ||
            searchParams?.get('variant')
          if (targetVarId) {
            const allVariants = activeUnit?.variants || product?.variants || []
            const matchedVar = allVariants.find(
              (v: any) => v.id === targetVarId
            )
            if (matchedVar) {
              setSelectedVariant(matchedVar)
              if (matchedVar.image) {
                setSelectedImage(matchedVar.image)
              }
            }
          }

          toast.success('Diskon Spesial Siaran Langsung Diterapkan!', {
            description: json.deal.variantName
              ? `Terkunci khusus varian: ${json.deal.variantName} (Rp ${json.deal.discountPrice.toLocaleString('id-ID')}).`
              : `Harga live deal Rp ${json.deal.discountPrice.toLocaleString('id-ID')} (berlaku 1x checkout).`,
          })
        } else {
          setActiveDeal(null)
          if (json.reason === 'USED') {
            setDealError(
              'Diskon live deal ini telah digunakan untuk pesanan sebelumnya. Harga kembali ke normal.'
            )
            toast.error('Diskon live deal telah digunakan sebelumnya.')
          } else {
            setDealError(
              'Diskon live deal ini sudah berakhir. Harga kembali ke normal.'
            )
          }
        }
      } catch (err) {
        console.error('Error verifying deal:', err)
      }
    }
    verifyDeal()
  }, [dealToken])

  const handleAddToCart = () => {
    if (!product || !activeUnit) return

    if (isNonCustomerRole) {
      toast.error('Silahkan login menggunakan akun customer')
      return
    }

    if (status === 'unauthenticated') {
      toast.error(
        'Silakan masuk terlebih dahulu untuk menambahkan produk ke keranjang.'
      )
      router.push(`/login?callbackUrl=${encodeURIComponent(`/gadget/${id}`)}`)
      return
    }

    const priceToUse = selectedVariant
      ? selectedVariant.price
      : activeUnit.price
    const variantName = selectedVariant ? selectedVariant.name : undefined
    const variantId = selectedVariant ? selectedVariant.id : undefined
    const imageToUse =
      selectedVariant?.image ||
      (activeUnit.images && activeUnit.images[0]) ||
      selectedImage ||
      (product.images && product.images[0]) ||
      ''

    const storeInfo = product.store
      ? {
          id: product.store.id,
          name: product.store.name,
          city: product.store.city,
          province: product.store.province,
          address: product.store.address,
          postalCode: product.store.postalCode,
          latitude: product.store.latitude,
          longitude: product.store.longitude,
        }
      : null

    addItem({
      type: 'PRODUCT',
      productId: activeUnit.id,
      variantId: variantId,
      variantName: variantName,
      name: `${activeUnit.name} ${variantName ? `(${variantName})` : ''}`,
      price: priceToUse,
      image: imageToUse,
      quantity: quantity,
      stock: selectedVariant?.stock || activeUnit.stock,
      weightGram: activeUnit.weightGram ?? 500,
      pricePerKg: activeUnit.pricePerKg ?? 20000,
      notes: `${activeUnit.warrantyDays || 30} Hari Garansi Toko + Free Bonus 3-in-1`,
      storeId:
        activeUnit.storeId || product.storeId || product.store?.id || null,
      store: storeInfo,
    })

    setIsAddedToCart(true)
    toast.success('Produk berhasil ditambahkan ke keranjang!')
    setTimeout(() => setIsAddedToCart(false), 2500)
  }

  const handleBuyNow = () => {
    if (!product || !activeUnit) return

    if (isNonCustomerRole) {
      toast.error('Silahkan login menggunakan akun customer')
      return
    }

    const isDealVariantMatched =
      !activeDeal?.variantId || activeDeal.variantId === selectedVariant?.id
    const hasLiveDeal = Boolean(
      activeDeal &&
      (activeDeal.productId === activeUnit.id ||
        activeDeal.productId === product.id) &&
      isDealVariantMatched
    )
    const basePrice = selectedVariant ? selectedVariant.price : activeUnit.price
    const priceToUse = hasLiveDeal ? activeDeal.discountPrice : basePrice
    const variantName = selectedVariant ? selectedVariant.name : undefined
    const variantId = selectedVariant ? selectedVariant.id : undefined
    const imageToUse =
      selectedVariant?.image ||
      (activeUnit.images && activeUnit.images[0]) ||
      selectedImage ||
      (product.images && product.images[0]) ||
      ''

    const storeInfo = product.store
      ? {
          id: product.store.id,
          name: product.store.name,
          city: product.store.city,
          province: product.store.province,
          address: product.store.address,
          postalCode: product.store.postalCode,
          latitude: product.store.latitude,
          longitude: product.store.longitude,
        }
      : null

    const directItem = {
      id: `buynow-${activeUnit.id}-${variantId || 'base'}-${Date.now()}`,
      type: 'PRODUCT' as const,
      productId: activeUnit.id,
      variantId: variantId,
      variantName: variantName,
      name: `${activeUnit.name} ${variantName ? `(${variantName})` : ''}`,
      price: priceToUse,
      image: imageToUse,
      quantity: quantity,
      stock: selectedVariant?.stock || activeUnit.stock,
      weightGram: activeUnit.weightGram ?? 500,
      pricePerKg: activeUnit.pricePerKg ?? 20000,
      notes: `${activeUnit.warrantyDays || 30} Hari Garansi Toko + Free Bonus 3-in-1`,
      storeId:
        activeUnit.storeId || product.storeId || product.store?.id || null,
      store: storeInfo,
    }

    // Set Buy Now item langsung tanpa memasukkan ke keranjang belanja umum
    setBuyNowItem(directItem)
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem(
          'affiliate_gadget_buy_now',
          JSON.stringify(directItem)
        )
      } catch {}
    }

    if (status === 'unauthenticated') {
      toast.info(
        'Silakan masuk terlebih dahulu untuk melanjutkan pembelian langsung.'
      )
      const targetUrl =
        hasLiveDeal && activeDeal
          ? `/checkout?buyNow=1&dealToken=${activeDeal.dealToken}`
          : '/checkout?buyNow=1'
      router.push(`/login?callbackUrl=${encodeURIComponent(targetUrl)}`)
      return
    }

    // Langsung menuju ke checkout khusus item ini
    router.push(
      hasLiveDeal && activeDeal
        ? `/checkout?buyNow=1&dealToken=${activeDeal.dealToken}`
        : '/checkout?buyNow=1'
    )
  }

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col justify-between bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <Navbar variant="light" />
        <div className="flex h-96 items-center justify-center pt-28">
          <BrandLottieLoader
            size={84}
            label="Memuat spesifikasi unit gadget..."
          />
        </div>
        <Footer variant="light" />
      </div>
    )
  }

  if (!product) {
    return (
      <div className="flex min-h-screen flex-col justify-between bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <Navbar variant="light" />
        <div className="container mx-auto max-w-md px-4 py-36 text-center">
          <div className="shadow-xs space-y-4 rounded-3xl border border-slate-200/80 bg-white p-10 dark:border-slate-800 dark:bg-slate-900">
            <h1 className="text-lg font-bold text-slate-950 dark:text-white">
              Gadget Tidak Ditemukan
            </h1>
            <p className="text-xs text-slate-500">
              Unit mungkin sudah terjual habis atau tautan tidak valid.
            </p>
            <div className="pt-2">
              <Link
                href="/gadget"
                prefetch={false}
                className="inline-flex items-center gap-1.5 rounded-full bg-orange-500 px-6 py-2.5 text-xs font-bold text-white shadow-sm shadow-orange-500/25 transition hover:bg-orange-600"
              >
                Kembali ke Katalog Produk
              </Link>
            </div>
          </div>
        </div>
        <Footer variant="light" />
      </div>
    )
  }

  const unitVariants = activeUnit?.variants || product.variants || []

  const totalStock =
    unitVariants.length > 0
      ? unitVariants.reduce(
          (acc: number, v: any) => acc + (Number(v.stock) || 0),
          0
        )
      : Number(activeUnit?.stock ?? product.stock) || 0

  const availableStock = selectedVariant
    ? Number(selectedVariant.stock) || 0
    : totalStock
  const isOutOfStock = availableStock <= 0

  const handleSelectEtalaseItem = (item: any) => {
    setSelectedEtalaseItem(item)
    const targetProd = item?.product || product
    if (targetProd?.variants && targetProd.variants.length > 0) {
      const inStockVars = targetProd.variants.filter(
        (v: any) => (Number(v.stock) || 0) > 0
      )
      const candidates =
        inStockVars.length > 0 ? inStockVars : targetProd.variants
      const sorted = [...candidates].sort(
        (a: any, b: any) => (Number(a.price) || 0) - (Number(b.price) || 0)
      )
      const chosen = sorted[0] || targetProd.variants[0]
      setSelectedVariant(chosen)
      if (chosen?.image) {
        setSelectedImage(chosen.image)
      } else if (targetProd.images && targetProd.images.length > 0) {
        setSelectedImage(targetProd.images[0])
      }
      setQuantity((Number(chosen?.stock) || 0) > 0 ? 1 : 0)
    } else {
      setSelectedVariant(null)
      if (targetProd?.images && targetProd.images.length > 0) {
        setSelectedImage(targetProd.images[0])
      }
      setQuantity((Number(targetProd?.stock) || 0) > 0 ? 1 : 0)
    }
  }

  const handleSelectVariant = (variant: any) => {
    setSelectedVariant(variant)
    if (variant.image) {
      setSelectedImage(variant.image)
    } else if (activeUnit?.images && activeUnit.images.length > 0) {
      setSelectedImage(activeUnit.images[0])
    } else if (product?.images && product.images.length > 0) {
      setSelectedImage(product.images[0])
    }
    const variantStock = Number(variant.stock) || 0
    if (variantStock <= 0) {
      setQuantity(0)
    } else if (quantity > variantStock || quantity === 0) {
      setQuantity(1)
    }
  }

  // Find matching variant or etalase item that corresponds to the given image
  const findVariantForImage = (imgUrl: string) => {
    const baseImg = imgUrl.split('?')[0]
    if (unitVariants && unitVariants.length > 0) {
      const exactMatch = unitVariants.find(
        (v: any) =>
          v.image && (v.image === imgUrl || v.image.split('?')[0] === baseImg)
      )
      if (exactMatch) return exactMatch
    }
    if (Array.isArray(product?.etalaseItems)) {
      for (const item of product.etalaseItems) {
        const p = item.product
        if (!p) continue
        if (
          Array.isArray(p.images) &&
          p.images.some(
            (u: string) => u === imgUrl || u.split('?')[0] === baseImg
          )
        ) {
          if (selectedEtalaseItem?.id !== item.id) {
            handleSelectEtalaseItem(item)
          }
          return null
        }
        if (Array.isArray(p.variants)) {
          const matchedV = p.variants.find(
            (v: any) =>
              v.image &&
              (v.image === imgUrl || v.image.split('?')[0] === baseImg)
          )
          if (matchedV) {
            if (selectedEtalaseItem?.id !== item.id) {
              setSelectedEtalaseItem(item)
            }
            return matchedV
          }
        }
      }
    }
    return null
  }

  // Desktop handlers for next and previous images with instant variant sync
  const handleNextImageDesktop = () => {
    if (!allImages || allImages.length <= 1) return
    const currentIdx = allImages.indexOf(selectedImage)
    const nextIdx = currentIdx >= 0 ? (currentIdx + 1) % allImages.length : 0
    const nextImg = allImages[nextIdx]
    setSelectedImage(nextImg)

    const matchingVar = findVariantForImage(nextImg)
    if (matchingVar) {
      handleSelectVariant(matchingVar)
    }
  }

  const handlePrevImageDesktop = () => {
    if (!allImages || allImages.length <= 1) return
    const currentIdx = allImages.indexOf(selectedImage)
    const prevIdx =
      currentIdx >= 0
        ? (currentIdx - 1 + allImages.length) % allImages.length
        : allImages.length - 1
    const prevImg = allImages[prevIdx]
    setSelectedImage(prevImg)

    const matchingVar = findVariantForImage(prevImg)
    if (matchingVar) {
      handleSelectVariant(matchingVar)
    }
  }

  const handleSelectThumbnail = (img: string) => {
    setSelectedImage(img)
    const matchingVar = findVariantForImage(img)
    if (matchingVar) {
      handleSelectVariant(matchingVar)
    }
  }

  const rawCurrentPrice = selectedVariant
    ? selectedVariant.price
    : (activeUnit?.price ?? product.price)
  const isDealVariantMatched =
    !activeDeal?.variantId || activeDeal.variantId === selectedVariant?.id
  const hasLiveDeal = Boolean(
    activeDeal &&
    (activeDeal.productId === activeUnit?.id ||
      activeDeal.productId === product.id) &&
    isDealVariantMatched
  )
  const currentPrice = hasLiveDeal ? activeDeal.discountPrice : rawCurrentPrice
  const activeOriginalPrice = selectedVariant
    ? selectedVariant.originalPrice !== undefined &&
      selectedVariant.originalPrice !== null &&
      Number(selectedVariant.originalPrice) > 0
      ? Number(selectedVariant.originalPrice)
      : null
    : activeUnit?.originalPrice
      ? Number(activeUnit.originalPrice)
      : product.originalPrice
        ? Number(product.originalPrice)
        : null
  const discountAmount =
    activeOriginalPrice && activeOriginalPrice > currentPrice
      ? activeOriginalPrice - currentPrice
      : hasLiveDeal && rawCurrentPrice > currentPrice
        ? rawCurrentPrice - currentPrice
        : 0

  const handleChatStore = () => {
    if (!product?.store?.id) return

    if (isNonCustomerRole) {
      toast.error('Silahkan login menggunakan akun customer')
      return
    }

    const storeId = product.store.id
    const productId = activeUnit?.id || product.id
    const productName = encodeURIComponent(
      activeUnit?.name || product.name || ''
    )
    const productPrice = currentPrice || activeUnit?.price || product.price || 0
    const variantName = encodeURIComponent(selectedVariant?.name || '')
    const productImage = encodeURIComponent(
      selectedImage || (activeUnit?.images && activeUnit.images[0]) || ''
    )

    const chatUrl = `/dashboard/customer/chat?storeId=${storeId}&productId=${productId}&productName=${productName}&productPrice=${productPrice}&variantName=${variantName}&productImage=${productImage}`

    if (status === 'unauthenticated') {
      router.push(`/login?callbackUrl=${encodeURIComponent(chatUrl)}`)
      return
    }

    router.push(chatUrl)
  }

  return (
    <>
      {/* 1. Mobile View: Authentic Shopee Mobile Layout (block lg:hidden) */}
      {(!mounted || isMobile) && (
        <div
          className={`block lg:hidden ${mounted && !isMobile ? '!hidden' : ''}`}
        >
          <ShopeeMobileProductDetail
            product={activeUnit || product}
            etalaseId={
              product.etalaseId || (product.isEtalase ? product.id : undefined)
            }
            storeId={product.store?.id}
            etalaseTitle={product.etalaseName || product.name}
            etalaseItems={product.etalaseItems || []}
            selectedEtalaseItem={selectedEtalaseItem}
            onSelectEtalaseItem={handleSelectEtalaseItem}
            selectedVariant={selectedVariant}
            onSelectVariant={handleSelectVariant}
            selectedImage={selectedImage}
            onSelectImage={setSelectedImage}
            allImages={allImages}
            quantity={quantity}
            setQuantity={setQuantity}
            availableStock={availableStock}
            isOutOfStock={isOutOfStock}
            currentPrice={currentPrice}
            discountAmount={discountAmount}
            handleAddToCart={handleAddToCart}
            handleBuyNow={handleBuyNow}
            handleChatStore={handleChatStore}
            isAddedToCart={isAddedToCart}
          />
        </div>
      )}

      {/* 2. Desktop View: Rich Bento Layout (hidden lg:flex) */}
      {(!mounted || !isMobile) && (
        <div
          className={`hidden min-h-screen flex-col justify-between bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 lg:flex ${mounted && isMobile ? '!hidden' : ''}`}
        >
          <Navbar variant="light" />

          <main className="pb-20 pt-28">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              {/* Breadcrumb Navigation */}
              <nav
                className="mb-6 flex items-center gap-2 text-xs font-normal text-slate-500"
                aria-label="Breadcrumb"
              >
                <Link
                  href="/"
                  prefetch={false}
                  className="transition-colors hover:text-slate-900 dark:hover:text-white"
                >
                  Beranda
                </Link>
                <span className="text-slate-300 dark:text-slate-700">/</span>
                <Link
                  href="/gadget"
                  prefetch={false}
                  className="transition-colors hover:text-slate-900 dark:hover:text-white"
                >
                  Katalog Gadget
                </Link>
                <span className="text-slate-300 dark:text-slate-700">/</span>
                <span className="max-w-xs truncate font-medium text-slate-800 dark:text-slate-200">
                  {product.name}
                </span>
              </nav>

              {/* Main Layout Grid */}
              <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
                {/* Left Column: Media Gallery & Store Card (5 cols) */}
                <div className="space-y-4 lg:col-span-5">
                  {/* Main Image Container — Desktop only */}
                  <div className="shadow-xs group relative hidden aspect-square select-none overflow-hidden rounded-3xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900 lg:block">
                    {/* Image/Video clipped with padding effect via absolute inset */}
                    <div
                      onClick={() => setIsLightboxOpen(true)}
                      className="absolute inset-5 flex cursor-pointer items-center justify-center overflow-hidden rounded-2xl"
                    >
                      {isVideoMedia(selectedImage || product.images?.[0]) ? (
                        <video
                          key={selectedImage}
                          src={selectedImage || product.images?.[0]}
                          autoPlay
                          loop
                          muted
                          controls
                          playsInline
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <Image
                          key={selectedImage}
                          src={
                            selectedImage ||
                            product.images?.[0] ||
                            'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=900&q=80'
                          }
                          alt={product.name}
                          fill
                          sizes="500px"
                          priority
                          fetchPriority="high"
                          className="hover:scale-102 object-contain transition-all duration-300"
                        />
                      )}
                    </div>
                    {/* Warranty Stamp */}
                    <div className="pointer-events-none absolute left-4 top-4 z-10 flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/95 px-3 py-1 text-[10px] font-semibold text-slate-700 shadow-sm backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Garansi 30 Hari Ganti Baru</span>
                    </div>

                    {/* Desktop Floating Wishlist Button */}
                    <button
                      type="button"
                      onClick={handleToggleWishlist}
                      className="absolute right-4 top-4 z-20 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-slate-200/80 bg-white/95 text-slate-600 shadow-sm backdrop-blur-sm transition hover:scale-105 hover:text-rose-500 active:scale-95 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-300"
                      title={
                        isWishlisted
                          ? 'Hapus dari Wishlist'
                          : 'Tambah ke Wishlist'
                      }
                      aria-label="Wishlist"
                    >
                      <Heart
                        className={`h-5 w-5 transition-colors ${
                          isWishlisted
                            ? 'fill-rose-500 text-rose-500'
                            : 'text-slate-400 hover:text-rose-500'
                        }`}
                      />
                    </button>

                    {/* Desktop Prev & Next Arrows (Direct Variant Referencing) */}
                    {allImages && allImages.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={handlePrevImageDesktop}
                          className="absolute left-3.5 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/70 bg-white/85 text-slate-800 shadow-md backdrop-blur-md transition-all hover:scale-105 hover:bg-white active:scale-90 dark:border-slate-700/70 dark:bg-slate-900/85 dark:text-slate-100"
                          aria-label="Gambar Sebelumnya"
                        >
                          <ChevronLeft className="h-5 w-5" />
                        </button>
                        <button
                          type="button"
                          onClick={handleNextImageDesktop}
                          className="absolute right-3.5 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/70 bg-white/85 text-slate-800 shadow-md backdrop-blur-md transition-all hover:scale-105 hover:bg-white active:scale-90 dark:border-slate-700/70 dark:bg-slate-900/85 dark:text-slate-100"
                          aria-label="Gambar Selanjutnya"
                        >
                          <ChevronRight className="h-5 w-5" />
                        </button>
                      </>
                    )}
                  </div>

                  {/* Thumbnails */}
                  {allImages && allImages.length > 1 && (
                    <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
                      {allImages.map((img: string, i: number) => {
                        const isSelected = selectedImage === img
                        return (
                          <button
                            key={i}
                            type="button"
                            onClick={() => handleSelectThumbnail(img)}
                            className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl border transition-all duration-200 ${
                              isSelected
                                ? 'border-slate-950 ring-2 ring-slate-950/20 dark:border-white dark:ring-white/20'
                                : 'border-slate-200/80 opacity-70 hover:opacity-100 dark:border-slate-800'
                            }`}
                          >
                            {isVideoMedia(img) ? (
                              <div className="relative h-full w-full bg-slate-950">
                                <video
                                  src={img}
                                  className="h-full w-full object-cover"
                                  muted
                                  playsInline
                                />
                                <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                                  <Play className="h-4 w-4 fill-white text-white drop-shadow" />
                                </div>
                              </div>
                            ) : (
                              <Image
                                src={img}
                                alt="Thumbnail"
                                fill
                                sizes="64px"
                                className="object-cover"
                              />
                            )}
                          </button>
                        )
                      })}
                    </div>
                  )}

                  {/* Mobile-only: Large selected image preview below thumbnails */}
                  <div className="shadow-xs relative aspect-square w-full overflow-hidden rounded-3xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900 lg:hidden">
                    {/* Image clipped with padding effect via absolute inset — same as desktop */}
                    <div className="absolute inset-4 overflow-hidden rounded-2xl">
                      <Image
                        key={selectedImage}
                        src={
                          selectedImage ||
                          product.images?.[0] ||
                          'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=900&q=80'
                        }
                        alt={product.name}
                        fill
                        sizes="100vw"
                        priority
                        className="object-contain transition-all duration-300"
                      />
                    </div>
                    {/* Warranty stamp on mobile */}
                    <div className="absolute left-3 top-3 z-10 flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/95 px-2.5 py-1 text-[10px] font-semibold text-slate-700 shadow-sm backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200">
                      <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                      <span>Garansi 30 Hari Ganti Baru</span>
                    </div>
                  </div>

                  {/* Store Identity Mini-Bento */}
                  {product.store && (
                    <div className="shadow-xs space-y-3 rounded-3xl border border-slate-200/80 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                          {product.store.logo ? (
                            <Image
                              src={product.store.logo}
                              alt={product.store.name}
                              width={40}
                              height={40}
                              className="shadow-2xs h-10 w-10 shrink-0 rounded-2xl border border-slate-200/60 object-cover dark:border-slate-700"
                            />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              <Store className="h-5 w-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-slate-950 dark:text-white">
                              {product.store.name}
                            </p>
                            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {product.store.city}
                            </p>
                          </div>
                        </div>

                        <Link
                          href={`/toko/${product.store.slug}`}
                          prefetch={false}
                          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-slate-200/80 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 sm:px-3 sm:text-[11px]"
                        >
                          <span>
                            Profil
                            <span className="hidden sm:inline"> Toko</span>
                          </span>
                          <ArrowRight className="h-3 w-3 shrink-0" />
                        </Link>
                      </div>

                      <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          📍 {product.store.address}
                        </span>
                        <button
                          type="button"
                          onClick={handleChatStore}
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-orange-50 px-3 py-1 text-[11px] font-bold text-orange-700 transition-colors hover:bg-orange-100 dark:bg-orange-950/40 dark:text-orange-300"
                        >
                          <MessageSquare className="h-3 w-3 text-orange-500" />
                          <span>Chat Toko</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* 3-in-1 Bonus Package Reassurance Box (Desktop: Dipindahkan ke bawah info toko) */}
                  <div className="shadow-xs space-y-2.5 rounded-3xl border border-slate-200/80 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                        <Gift className="h-4 w-4 text-orange-500" /> Paket
                        Aksesoris 3-in-1 Otomatis Disertakan
                      </span>
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                        GRATIS (Rp 0)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-3">
                      <div className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span>Charger GaN 20W</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span>Antigores 9D HD</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span>Matte Case Presisi</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column: Unified Showcase Bento (7 cols) */}
                <div className="space-y-4 lg:col-span-7">
                  {/* Live Deal Special Banner */}
                  {hasLiveDeal && (
                    <div className="flex items-center justify-between rounded-3xl border border-orange-500/40 bg-orange-50/90 p-4 text-xs text-orange-950 shadow-sm backdrop-blur-sm animate-in fade-in dark:bg-orange-950/40 dark:text-orange-200">
                      <div className="flex items-center gap-3">
                        <Sparkles className="h-6 w-6 shrink-0 text-orange-600" />
                        <div>
                          <p className="text-sm font-extrabold text-orange-700 dark:text-orange-300">
                            Diskon Khusus Siaran Langsung Toko!
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300">
                            {activeDeal.variantName ? (
                              <span className="font-bold text-orange-800 dark:text-orange-200">
                                Terkunci khusus varian: {activeDeal.variantName}{' '}
                                •{' '}
                              </span>
                            ) : null}
                            Harga spesial Rp{' '}
                            {activeDeal.discountPrice.toLocaleString('id-ID')}{' '}
                            (Normal: Rp{' '}
                            {rawCurrentPrice.toLocaleString('id-ID')}
                            ). Diskon ini hanya berlaku 1x checkout.
                          </p>
                        </div>
                      </div>
                      <span className="rounded-xl bg-orange-600 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-white">
                        LIVE DEAL
                      </span>
                    </div>
                  )}

                  {activeDeal &&
                    activeDeal.variantId &&
                    selectedVariant?.id !== activeDeal.variantId && (
                      <div className="flex items-center justify-between rounded-3xl border border-blue-500/30 bg-blue-50/80 p-3.5 text-xs text-blue-950 dark:bg-blue-950/40 dark:text-blue-200">
                        <div className="flex items-center gap-2.5">
                          <Zap className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />
                          <div>
                            <p className="font-bold text-blue-900 dark:text-blue-100">
                              Diskon Live Deal Tersedia untuk Varian:{' '}
                              {activeDeal.variantName}
                            </p>
                            <p className="text-[11px] text-blue-700 dark:text-blue-300">
                              Varian yang dipilih saat ini (
                              {selectedVariant?.name || 'Lainnya'}) menggunakan
                              harga normal Rp{' '}
                              {rawCurrentPrice.toLocaleString('id-ID')}.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const allVars =
                              activeUnit?.variants || product?.variants || []
                            const matched = allVars.find(
                              (v: any) => v.id === activeDeal.variantId
                            )
                            if (matched) setSelectedVariant(matched)
                          }}
                          className="shrink-0 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-blue-700"
                        >
                          Pilih Varian Diskon →
                        </button>
                      </div>
                    )}

                  {dealError && (
                    <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                      ⚠️ {dealError}
                    </div>
                  )}

                  {/* Primary Bento Panel: Product Info, Variants, Bonus & Actions */}
                  <div className="shadow-xs space-y-6 rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 sm:p-7">
                    {/* 1. Header & Price */}
                    <div className="space-y-3 border-b border-slate-100 pb-5 dark:border-slate-800">
                      <h1 className="text-xl font-bold leading-snug tracking-tight text-slate-950 dark:text-white sm:text-2xl">
                        {product.etalaseName || product.name}
                      </h1>

                      <div className="flex flex-wrap items-baseline gap-3 pt-0.5">
                        <span className="text-2xl font-bold tabular-nums tracking-tight text-slate-950 dark:text-white sm:text-3xl">
                          Rp {currentPrice.toLocaleString('id-ID')}
                        </span>
                        {activeOriginalPrice &&
                          activeOriginalPrice > currentPrice && (
                            <span className="text-xs tabular-nums text-slate-500 line-through">
                              Rp {activeOriginalPrice.toLocaleString('id-ID')}
                            </span>
                          )}
                        {discountAmount > 0 && (
                          <span className="rounded-full border border-emerald-200/50 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                            Hemat Rp {discountAmount.toLocaleString('id-ID')}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 1B. Shopee-Style Etalase Selector (Cukup Nama Produk Simpel Saja bila ada > 1 produk) */}
                    {product.etalaseItems &&
                      product.etalaseItems.length > 1 && (
                        <div
                          id="etalase-product-selector"
                          className="space-y-2.5 border-b border-slate-100 pb-5 dark:border-slate-800"
                        >
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-semibold text-slate-500">
                              Produk
                            </label>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {product.etalaseItems.map((item: any) => {
                              const isSelected =
                                selectedEtalaseItem?.id === item.id ||
                                selectedEtalaseItem?.productId ===
                                  item.productId
                              const itemStock = Number(item.totalStock) || 0
                              const isItemOut = itemStock <= 0

                              return (
                                <button
                                  key={item.id || item.productId}
                                  type="button"
                                  onClick={() => handleSelectEtalaseItem(item)}
                                  className={`group relative flex items-center justify-center rounded-xl px-3.5 py-2 text-center text-xs font-semibold transition-all duration-150 ${
                                    isSelected
                                      ? 'shadow-xs border-2 border-orange-500 bg-orange-50 text-orange-600 dark:border-orange-500 dark:bg-orange-950/40 dark:text-orange-400'
                                      : isItemOut
                                        ? 'border border-slate-200 bg-slate-100/70 text-slate-400 opacity-60 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/50'
                                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-orange-400 hover:bg-orange-50/50 hover:text-orange-600 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-200'
                                  }`}
                                >
                                  <span>{item.label}</span>
                                  {isItemOut && (
                                    <span className="ml-1 text-[10px] font-normal text-slate-400">
                                      (Habis)
                                    </span>
                                  )}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )}

                    {/* 2. Hardware Variants Selector with Individual Variant Stock */}
                    {unitVariants && unitVariants.length > 0 && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-semibold text-slate-500">
                            Pilihan Varian
                          </label>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {unitVariants.map((variant: any) => {
                            const isSelected =
                              selectedVariant?.id === variant.id
                            const variantStock = Number(variant.stock) || 0
                            const isVarOutOfStock = variantStock <= 0

                            return (
                              <button
                                key={variant.id}
                                type="button"
                                onClick={() => handleSelectVariant(variant)}
                                disabled={isVarOutOfStock}
                                className={`relative flex items-center justify-center rounded-xl px-3.5 py-2 text-center text-xs font-semibold transition-all duration-150 ${
                                  isSelected
                                    ? 'shadow-xs border-2 border-orange-500 bg-orange-50 text-orange-600 dark:border-orange-500 dark:bg-orange-950/40 dark:text-orange-400'
                                    : isVarOutOfStock
                                      ? 'border border-slate-200 bg-slate-100/70 text-slate-400 opacity-50 dark:border-slate-800 dark:bg-slate-900/40'
                                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-orange-400 hover:bg-orange-50/50 hover:text-orange-600 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-300'
                                }`}
                              >
                                <span>{variant.name}</span>
                                {isVarOutOfStock && (
                                  <span className="ml-1 text-[10px] font-normal text-slate-400">
                                    (Habis)
                                  </span>
                                )}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    {/* 4. Purchase Action Row */}
                    <div className="space-y-3 pt-1">
                      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
                        {/* Quantity Stepper */}
                        <div className="flex w-32 shrink-0 items-center justify-between rounded-2xl border border-slate-200/80 bg-slate-50/50 p-1 dark:border-slate-800 dark:bg-slate-800/60">
                          <button
                            type="button"
                            onClick={() =>
                              setQuantity(Math.max(1, quantity - 1))
                            }
                            disabled={isOutOfStock || quantity <= 1}
                            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white disabled:opacity-40 disabled:hover:bg-transparent dark:text-slate-300 dark:hover:bg-slate-700"
                            aria-label="Kurangi jumlah"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                            {isOutOfStock ? 0 : quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setQuantity(
                                Math.min(availableStock, quantity + 1)
                              )
                            }
                            disabled={
                              isOutOfStock || quantity >= availableStock
                            }
                            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white disabled:opacity-40 disabled:hover:bg-transparent dark:text-slate-300 dark:hover:bg-slate-700"
                            aria-label="Tambah jumlah"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {/* Chat Store Button */}
                        <button
                          type="button"
                          onClick={handleChatStore}
                          className="shadow-2xs inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-orange-200 bg-orange-50/80 px-4 py-3.5 text-xs font-bold text-orange-700 transition hover:bg-orange-100 active:scale-[0.99] dark:border-orange-900/60 dark:bg-orange-950/40 dark:text-orange-300"
                          title="Tanya unit atau negosiasi ke toko"
                        >
                          <MessageSquare className="h-4 w-4 text-orange-500" />
                          <span>Chat Toko</span>
                        </button>

                        {/* Add to Cart Button */}
                        <button
                          type="button"
                          onClick={handleAddToCart}
                          disabled={isOutOfStock}
                          className="shadow-2xs flex-1 rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        >
                          {isAddedToCart ? (
                            <span className="flex items-center justify-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                              <Check className="h-4 w-4" /> Masuk Keranjang
                            </span>
                          ) : isOutOfStock ? (
                            'Stok Varian Habis'
                          ) : (
                            '+ Keranjang'
                          )}
                        </button>

                        {/* Buy Now Button */}
                        <button
                          type="button"
                          onClick={handleBuyNow}
                          disabled={isOutOfStock}
                          className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-orange-500 px-6 py-3.5 text-xs font-bold text-white shadow-sm shadow-orange-500/25 transition hover:bg-orange-600 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <span>
                            {isOutOfStock ? 'Stok Habis' : 'Beli Sekarang'}
                          </span>
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>

                      {/* Trust Micro-Badges */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="flex items-center gap-1.5">
                          <Truck className="h-3.5 w-3.5 text-blue-600" />{' '}
                          Logistik Wajib Asuransi 100% (JNE & Gojek)
                        </span>
                        <span className="flex items-center gap-1.5">
                          <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />{' '}
                          Garansi 30 Hari Tukar Unit Gadget Second
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Secondary Bento Panel: Description & Specifications Section */}
                  <div className="shadow-xs space-y-5 rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                    <div>
                      <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Deskripsi & Jaminan Unit
                      </h2>
                      <div className="relative mt-2">
                        <div
                          className={`text-xs leading-relaxed text-slate-600 transition-all duration-300 dark:text-slate-400 ${
                            !isDesktopDescExpanded
                              ? 'line-clamp-4 overflow-hidden'
                              : ''
                          }`}
                        >
                          <RichText
                            text={
                              activeUnit?.description ||
                              product.description ||
                              'Unit smartphone second original bergaransi toko fisik 30 hari tukar unit. Seluruh unit telah melalui uji fungsi komprehensif teknisi (layar, kamera, baterai, sinyal & IMEI bebas blokir), dan dilengkapi bonus aksesoris 3-in-1.'
                            }
                          />
                        </div>

                        {/* Subtle fade overlay when collapsed */}
                        {!isDesktopDescExpanded &&
                          ((
                            activeUnit?.description ||
                            product.description ||
                            ''
                          ).length > 200 ||
                            (
                              activeUnit?.description ||
                              product.description ||
                              ''
                            ).includes('\n')) && (
                            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-white via-white/80 to-transparent dark:from-slate-900 dark:via-slate-900/80" />
                          )}
                      </div>

                      {((activeUnit?.description || product.description || '')
                        .length > 200 ||
                        (
                          activeUnit?.description ||
                          product.description ||
                          ''
                        ).includes('\n')) && (
                        <button
                          type="button"
                          onClick={() =>
                            setIsDesktopDescExpanded(!isDesktopDescExpanded)
                          }
                          className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 text-xs font-bold text-blue-600 transition-colors hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
                        >
                          <span>
                            {isDesktopDescExpanded
                              ? 'Tampilkan Lebih Sedikit'
                              : 'Lihat Selengkapnya'}
                          </span>
                          {isDesktopDescExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                    </div>

                    {/* Spesifikasi Varian Dinamis */}
                    <div className="space-y-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                      <div className="flex items-center justify-between border-b border-slate-200/60 pb-2.5 dark:border-slate-700/60">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-2 rounded-full bg-orange-500" />
                          <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                            Spesifikasi Varian{' '}
                            {selectedVariant ? `: ${selectedVariant.name}` : ''}
                          </h3>
                        </div>
                        {selectedVariant?.sku && (
                          <span className="font-mono text-[10px] text-slate-500">
                            SKU: {selectedVariant.sku}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                        <div className="flex items-center justify-between rounded-xl border border-slate-200/60 bg-white px-3 py-2 dark:border-slate-700/60 dark:bg-slate-900/60">
                          <span className="text-slate-500">Storage :</span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            {selectedVariant?.storage ||
                              (product.specs as any)?.['Storage'] ||
                              (product.specs as any)?.['ROM'] ||
                              '-'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between rounded-xl border border-slate-200/60 bg-white px-3 py-2 dark:border-slate-700/60 dark:bg-slate-900/60">
                          <span className="text-slate-500">RAM :</span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            {selectedVariant?.ram ||
                              (product.specs as any)?.['RAM'] ||
                              '-'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between rounded-xl border border-slate-200/60 bg-white px-3 py-2 dark:border-slate-700/60 dark:bg-slate-900/60">
                          <span className="text-slate-500">Warna :</span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            {selectedVariant?.color ||
                              (product.specs as any)?.['Warna'] ||
                              '-'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between rounded-xl border border-slate-200/60 bg-white px-3 py-2 dark:border-slate-700/60 dark:bg-slate-900/60">
                          <span className="text-slate-500">
                            Kondisi Fisik :
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            {product.condition === 'SECOND_MULUS'
                              ? 'Second Mulus (95% - 98%)'
                              : product.condition === 'GRADE_A'
                                ? 'Second Grade A (Normal 100%)'
                                : product.condition === 'LIKE_NEW'
                                  ? 'Second Like New (Mulus 99%)'
                                  : product.condition || 'Second Teruji'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between rounded-xl border border-slate-200/60 bg-white px-3 py-2 dark:border-slate-700/60 dark:bg-slate-900/60">
                          <span className="text-slate-500">Garansi Unit :</span>
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            {product.warrantyDays || 30} Hari Tukar Unit
                          </span>
                        </div>

                        <div className="flex items-center justify-between rounded-xl border border-slate-200/60 bg-white px-3 py-2 dark:border-slate-700/60 dark:bg-slate-900/60">
                          <span className="text-slate-500">
                            Ketersediaan Stok :
                          </span>
                          <span
                            className={`font-bold ${
                              (selectedVariant?.stock ?? product.stock) > 0
                                ? 'text-slate-900 dark:text-white'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {(selectedVariant?.stock ?? product.stock) > 0
                              ? `${selectedVariant?.stock ?? product.stock} Unit Siap Kirim`
                              : 'Stok Habis'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Spesifikasi Tambahan Hardware (Jika ada) */}
                    {product.specs &&
                      Object.entries(product.specs).some(([key, value]) => {
                        const k = key.toLowerCase()
                        if (
                          [
                            'storage',
                            'rom',
                            'ram',
                            'warna',
                            'shopeeitemid',
                            'shopeevariationmap',
                            'shopeemodelid',
                            'shopeeparentsku',
                          ].includes(k) ||
                          k.startsWith('shopee') ||
                          k.startsWith('_')
                        ) {
                          return false
                        }
                        if (
                          value === null ||
                          value === undefined ||
                          typeof value === 'object'
                        ) {
                          return false
                        }
                        return String(value).trim().length > 0
                      }) && (
                        <div className="space-y-2.5 border-t border-slate-100 pt-2 dark:border-slate-800">
                          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            Spesifikasi Tambahan
                          </h3>
                          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                            {Object.entries(product.specs).map(
                              ([key, value]) => {
                                const k = key.toLowerCase()
                                if (
                                  [
                                    'storage',
                                    'rom',
                                    'ram',
                                    'warna',
                                    'shopeeitemid',
                                    'shopeevariationmap',
                                    'shopeemodelid',
                                    'shopeeparentsku',
                                  ].includes(k) ||
                                  k.startsWith('shopee') ||
                                  k.startsWith('_') ||
                                  value === null ||
                                  value === undefined ||
                                  typeof value === 'object' ||
                                  String(value).trim().length === 0
                                ) {
                                  return null
                                }
                                return (
                                  <div
                                    key={key}
                                    className="flex items-baseline justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/30"
                                  >
                                    <span className="shrink-0 text-slate-500">
                                      {key} :
                                    </span>
                                    <span className="truncate text-right font-medium text-slate-800 dark:text-slate-200">
                                      {String(value)}
                                    </span>
                                  </div>
                                )
                              }
                            )}
                          </div>
                        </div>
                      )}
                  </div>
                </div>
              </div>

              {/* Buyer Reviews & Testimonials Section */}
              <ProductReviewsSection
                productId={activeUnit?.id || product.id}
                productName={activeUnit?.name || product.name}
                storeName={product.store?.name}
                storeId={product.store?.id}
                etalaseId={
                  product.etalaseId ||
                  (product.isEtalase ? product.id : undefined)
                }
                etalaseName={product.etalaseName || product.name}
                isSingleProductView={
                  (!product.etalaseId && !product.isEtalase) ||
                  (product.etalaseItems?.length || 0) <= 1
                }
              />

              {/* Rekomendasi Gadget Lainnya (Desktop) */}
              {relatedList.length > 0 && (
                <section className="mt-14 border-t border-slate-200/80 pt-10 dark:border-slate-800">
                  <div className="mb-6 flex items-baseline justify-between">
                    <div>
                      <h2 className="text-xl font-black tracking-tight text-slate-950 dark:text-white sm:text-2xl">
                        Rekomendasi Gadget Lainnya
                      </h2>
                      <p className="mt-1 text-xs text-slate-500">
                        Pilihan gadget terpopuler dan paling relevan dengan
                        pilihan Anda
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-slate-500">
                      {relatedList.length} Pilihan
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                    {displayedDesktopRecs.map((item: any) => {
                      const badge = getDesktopConditionBadge(item)
                      const strikePrice =
                        item.originalPrice && item.originalPrice > item.price
                          ? item.originalPrice
                          : Math.round((item.price || 0) * 1.25)
                      const storeCleanName = (
                        item.store?.name ||
                        item.store?.city ||
                        'Toko Resmi PT'
                      )
                        .replace('Affiliate Gadget - ', '')
                        .replace('AffiliateGadget Store - ', '')

                      return (
                        <div
                          key={item.id}
                          className="shadow-xs group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-3 transition-all duration-300 hover:-translate-y-1 hover:border-slate-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
                        >
                          <Link
                            href={`/gadget/${item.slug || item.id}`}
                            prefetch={false}
                            className="block"
                          >
                            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-slate-50 dark:bg-slate-800">
                              <Image
                                src={
                                  (item.images && item.images[0]) ||
                                  'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=600&q=80'
                                }
                                alt={item.name}
                                fill
                                sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                                className="object-cover transition-transform duration-500 group-hover:scale-105"
                              />

                              <span
                                className={`backdrop-blur-xs shadow-2xs absolute left-2 top-2 flex items-center gap-1 rounded-md border px-2 py-0.5 text-[9px] font-bold ${badge.color}`}
                              >
                                <CheckCircle2 className="h-3 w-3 shrink-0" />
                                <span>{badge.label}</span>
                              </span>
                            </div>

                            <div className="mt-2.5 space-y-1.5">
                              <div className="flex items-center gap-1">
                                <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                                <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                                  {(Number(
                                    item.totalReview ?? item.reviewCount
                                  ) > 0
                                    ? Number(item.rating ?? 0)
                                    : 0
                                  ).toFixed(1)}
                                </span>
                                <span className="text-[10px] font-medium text-slate-500">
                                  ({item.totalReview ?? item.reviewCount ?? 0})
                                </span>
                              </div>

                              <h3 className="line-clamp-2 min-h-[32px] text-xs font-bold leading-snug text-slate-950 transition-colors group-hover:text-orange-600 dark:text-white">
                                {item.name}
                              </h3>

                              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                <span className="rounded bg-orange-50 px-1.5 py-0.5 text-[9px] font-bold text-orange-600 dark:bg-orange-950/40 dark:text-orange-400">
                                  Garansi 30 Hari
                                </span>
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                  Bonus 3-in-1
                                </span>
                              </div>

                              <div className="pt-0.5">
                                <span className="block text-sm font-black leading-tight text-orange-500">
                                  Rp {(item.price || 0).toLocaleString('id-ID')}
                                </span>
                                {strikePrice > (item.price || 0) && (
                                  <span className="mt-0.5 block text-[10px] leading-none text-slate-500 line-through">
                                    Rp {strikePrice.toLocaleString('id-ID')}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1 truncate pt-1 text-[10px] text-slate-500 dark:text-slate-400">
                                <Store className="h-3 w-3 shrink-0 text-slate-500" />
                                <span className="truncate">
                                  {storeCleanName}
                                </span>
                              </div>
                            </div>
                          </Link>
                        </div>
                      )
                    })}
                  </div>

                  {/* Desktop Lazy Loading Sentinel & Load More Indicator */}
                  {hasMoreDesktopRecs ? (
                    <div
                      ref={desktopRecsSentinelRef}
                      className="mt-8 flex flex-col items-center justify-center text-center"
                    >
                      {isLoadingMoreDesktopRecs ? (
                        <div className="shadow-2xs flex items-center gap-2 rounded-full border border-orange-200 bg-orange-50/80 px-4 py-2 text-xs font-semibold text-orange-600 dark:border-orange-900/50 dark:bg-orange-950/30 dark:text-orange-400">
                          <Loader2 className="h-4 w-4 animate-spin text-orange-500" />
                          <span>Memuat rekomendasi berikutnya...</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={loadMoreDesktopRecs}
                          className="shadow-2xs inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-5 py-2.5 text-xs font-bold text-slate-700 transition active:scale-95 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                        >
                          <span>Muat Rekomendasi Lainnya</span>
                          <span className="text-[10px] text-slate-500">
                            ({desktopRecsVisible} / {relatedList.length})
                          </span>
                        </button>
                      )}
                    </div>
                  ) : (
                    relatedList.length > 8 && (
                      <div className="mt-8 text-center">
                        <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/60 bg-slate-50 px-4 py-1.5 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                          <span>
                            Semua {relatedList.length} rekomendasi telah
                            ditampilkan
                          </span>
                        </div>
                      </div>
                    )
                  )}
                </section>
              )}
            </div>
          </main>

          <Footer variant="light" />

          {/* Fullscreen Product Gallery Lightbox Desktop */}
          <ProductGalleryLightbox
            isOpen={isLightboxOpen}
            onClose={() => setIsLightboxOpen(false)}
            images={
              allImages && allImages.length > 0 ? allImages : [selectedImage]
            }
            imagesMeta={allImagesMeta}
            initialIndex={Math.max(0, allImages.indexOf(selectedImage))}
            productName={activeUnit?.name || product?.name}
            variantName={selectedVariant?.name}
            onIndexChange={(nextIdx) => {
              if (!allImages || nextIdx < 0 || nextIdx >= allImages.length)
                return
              const nextImg = allImages[nextIdx]
              setSelectedImage(nextImg)

              const baseImg = nextImg.split('?')[0]
              const matchingVar = activeUnit?.variants?.find(
                (v: any) =>
                  v.image &&
                  (v.image === nextImg || v.image.split('?')[0] === baseImg)
              )
              if (matchingVar && matchingVar.id !== selectedVariant?.id) {
                setSelectedVariant(matchingVar)
              }
            }}
          />
        </div>
      )}
    </>
  )
}
