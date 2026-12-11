import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { MEDIA_LIMITS } from '@/lib/media-upload-client'
import {
  calculateRejectedReturnShareRatio,
  getRemainingReturnableQuantityForItem,
} from '@/lib/order-return-utils'

function read(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

describe('Media Upload 10MB Auto-Compress & Review Relocation Rules', () => {
  it('1. Enforces 10 MB max video target, no min duration, 60s max duration, 1280px recommended resolution', () => {
    expect(MEDIA_LIMITS.VIDEO.MAX_SIZE_BYTES).toBe(10 * 1024 * 1024)
    expect(MEDIA_LIMITS.CHAT_VIDEO.MAX_SIZE_BYTES).toBe(10 * 1024 * 1024)
    expect(MEDIA_LIMITS.VIDEO.MIN_DURATION_SECONDS).toBe(0)
    expect(MEDIA_LIMITS.VIDEO.MAX_DURATION_SECONDS).toBe(60)
    expect(MEDIA_LIMITS.VIDEO.MAX_RESOLUTION).toBe(1280)
  })

  it('2. Removes media spec description text from rating, review, complaint, and ad modals', () => {
    const files = [
      'src/components/modals/rating-modal.tsx',
      'src/components/gadget/product-review-modal.tsx',
      'src/components/reviews/review-modal.tsx',
      'src/components/reviews/review-form.tsx',
      'src/components/customer/complaint-modal.tsx',
      'src/components/admin/ads/modals/create-ad-modal.tsx',
      'src/components/admin/ads/modals/change-media-modal.tsx',
    ]
    for (const file of files) {
      const content = read(file)
      expect(content).not.toContain('maks 1280x1280px')
      expect(content).not.toContain('10–60 dtk')
      expect(content).not.toContain('30 MB')
      expect(content).not.toContain('30MB')
    }
  })

  it('3. Removes Ulasan button from Rincian Pesanan and places it outside on Pesanan Saya', () => {
    const mobileDetail = read(
      'src/components/customer/order-detail/order-mobile-view.tsx'
    )
    expect(mobileDetail).not.toContain('<span>Ulasan</span>')
    expect(mobileDetail).not.toContain('Beri Ulasan Produk')

    const desktopItems = read(
      'src/components/customer/order-detail/order-desktop-items-card.tsx'
    )
    expect(desktopItems).not.toContain('Beri Ulasan')

    const desktopPayment = read(
      'src/components/customer/order-detail/order-desktop-payment-card.tsx'
    )
    expect(desktopPayment).not.toContain('Beri Ulasan Produk')

    const mobileOrders = read('src/components/customer/mobile-orders-view.tsx')
    expect(mobileOrders).toContain('onOpenRatingModal')
    expect(mobileOrders).toContain('<span>Ulasan</span>')

    const desktopOrders = read(
      'src/app/dashboard/customer/orders/orders-client.tsx'
    )
    expect(desktopOrders).toContain('<RatingModal')
    expect(desktopOrders).toContain('openRatingModalForOrder')
    expect(desktopOrders).toContain('<span>Ulasan</span>')
  })

  it('4. Renders Etalase, Produk, and Varian 1 line each with context-aware hiding', () => {
    const reviewCard = read('src/components/reviews/review-card.tsx')
    expect(reviewCard).toContain("displayContext === 'store'")
    expect(reviewCard).toContain("displayContext === 'etalase'")
    expect(reviewCard).toContain('Etalase:')
    expect(reviewCard).toContain('Produk:')
    expect(reviewCard).toContain('Varian:')

    const storeReviews = read('src/components/store/store-reviews-section.tsx')
    expect(storeReviews).toContain('displayContext="store"')
    expect(storeReviews).toContain('etalaseName: rev.etalaseName')
    expect(storeReviews).toContain('productName: rev.productName')
    expect(storeReviews).toContain('variantName: rev.variantName')

    const productReviews = read(
      'src/components/gadget/product-reviews-section.tsx'
    )
    expect(productReviews).toContain('isSingleProductView')
    expect(productReviews).toContain('showEtalase')
    expect(productReviews).toContain('showProduct')
    expect(productReviews).toContain('showVariant')
  })

  it('5. Shows Batalkan Retur instead of Selesaikan Pesanan when return is active, and reverts to Sedang Dikirim after Superadmin replacement AWB drops', () => {
    const detailClient = read(
      'src/app/dashboard/customer/orders/[orderId]/order-detail-client.tsx'
    )
    expect(detailClient).toContain('!hasActiveClaim')
    expect(detailClient).toContain('!replacementInTransit')
    expect(detailClient).toContain("latestReturnRequest.status === 'PENDING'")
    expect(detailClient).toContain('canCancelReturn')
    expect(detailClient).toContain('handleCancelReturn')

    const dropdownView = read(
      'src/components/customer/order-detail/order-item-return-tracking-dropdown.tsx'
    )
    expect(dropdownView).toContain('Batalkan Refund')
    expect(dropdownView).toContain('Batalkan Retur')
    expect(dropdownView).toContain('onCancelReturn(matchedReturn.id)')
    expect(dropdownView).toContain(
      'Cetak AWB (${matchedReturn.returnTrackingNumber})'
    )
    expect(dropdownView).toContain('<InlinePackageTimeline')

    const mobileView = read(
      'src/components/customer/order-detail/order-mobile-view.tsx'
    )
    expect(mobileView).not.toContain(
      '<span>\n              {isCancellingReturn'
    )
    expect(mobileView).toContain('onCancelReturn={onCancelReturn}')
    expect(mobileView).toContain('Cetak AWB')
    expect(mobileView).toContain('<InlinePackageTimeline')

    const desktopItems = read(
      'src/components/customer/order-detail/order-desktop-items-card.tsx'
    )
    expect(desktopItems).toContain('onCancelReturn={onCancelReturn}')

    const desktopPayment = read(
      'src/components/customer/order-detail/order-desktop-payment-card.tsx'
    )
    expect(desktopPayment).not.toContain('Batalkan Retur')
    expect(desktopPayment).toContain('Cetak AWB')
    expect(desktopPayment).toContain('<InlinePackageTimeline')

    const returnsApi = read('src/app/api/returns/[id]/route.ts')
    expect(returnsApi).toContain('export async function DELETE')
    expect(returnsApi).toContain("if (existing.status !== 'PENDING')")

    const dateUtils = read('src/lib/order-date-utils.ts')
    expect(dateUtils).toContain('isReplacementInTransitOrReceived')
  })

  it('6. Shows Ditolak instead of Selesaikan Pesanan when rejected, releases rejected share from escrow, and keeps other cart items/variants returnable', () => {
    const mobileView = read(
      'src/components/customer/order-detail/order-mobile-view.tsx'
    )
    expect(mobileView).toContain('isWholeOrderReturnRejected')
    expect(mobileView).toContain('<span>Ditolak</span>')

    const desktopPayment = read(
      'src/components/customer/order-detail/order-desktop-payment-card.tsx'
    )
    expect(desktopPayment).toContain('isWholeOrderReturnRejected')
    expect(desktopPayment).toContain('<span>Ditolak</span>')

    const returnsApi = read('src/app/api/returns/[id]/route.ts')
    expect(returnsApi).toContain('releaseOrderFromEscrowIfRejectedFinal')

    const financeApi = read('src/app/api/admin/finance/route.ts')
    expect(financeApi).toContain('calculateRejectedReturnShareRatio')
    expect(financeApi).toContain('allTimeRejectedReleasedNetStore')

    const withdrawApi = read('src/app/api/admin/finance/withdraw/route.ts')
    expect(withdrawApi).toContain('calculateRejectedReturnShareRatio')

    // Unit math check: multi-item cart with 1 rejected item & 1 unreturned item
    const itemA = {
      id: 'item-a',
      quantity: 1,
      price: 10000000,
      productId: 'prod-a',
      product: { id: 'prod-a', name: 'Galaxy S24' },
    }
    const itemB = {
      id: 'item-b',
      quantity: 1,
      price: 5000000,
      productId: 'prod-b',
      product: { id: 'prod-b', name: 'Galaxy Buds' },
    }
    const returns = [
      {
        status: 'REJECTED',
        description:
          '[Unit yang Diretur: Galaxy S24 - 1 unit @ Rp 10.000.000 | ItemID:item-a | Qty:1]\n\nLayar retak',
      },
    ]

    const share = calculateRejectedReturnShareRatio({
      subtotal: 15000000,
      items: [itemA, itemB],
      returnRequests: returns,
    })
    expect(share.rejectedGrossSubtotal).toBe(10000000)
    expect(share.ratio).toBeCloseTo(10 / 15, 5)

    // Item A tidak bisa diretur lagi, tapi Item B masih 100% bisa diretur
    expect(
      getRemainingReturnableQuantityForItem(itemA, returns, {
        items: [itemA, itemB],
        customerConfirmedAt: new Date(),
      })
    ).toBe(0)
    expect(
      getRemainingReturnableQuantityForItem(itemB, returns, {
        items: [itemA, itemB],
        customerConfirmedAt: new Date(),
      })
    ).toBe(1)
  })
})
