import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('Toaster Non-Stacking Configuration', () => {
  it('should configure SonnerToaster globally with visibleToasts={1} and expand={false}', () => {
    const layoutPath = path.join(process.cwd(), 'src', 'app', 'layout.tsx')
    const layoutContent = fs.readFileSync(layoutPath, 'utf-8')

    // Verify SonnerToaster has visibleToasts={1}
    expect(layoutContent).toContain('visibleToasts={1}')
    // Verify expand={false} to disable stacked deck expansion
    expect(layoutContent).toContain('expand={false}')
    // Verify SonnerToaster is positioned
    expect(layoutContent).toContain('position="top-right"')
  })

  it('should enforce single toast limit in use-toast.ts for Radix Toaster', () => {
    const useToastPath = path.join(
      process.cwd(),
      'src',
      'hooks',
      'use-toast.ts'
    )
    const useToastContent = fs.readFileSync(useToastPath, 'utf-8')

    // Verify TOAST_LIMIT is 1
    expect(useToastContent).toContain('const TOAST_LIMIT = 1')
  })
  it('should enforce single-line row layout without flex-col in Toaster component', () => {
    const toasterPath = path.join(
      process.cwd(),
      'src',
      'components',
      'ui',
      'toaster.tsx'
    )
    const toasterContent = fs.readFileSync(toasterPath, 'utf-8')

    // Verify absence of vertical stacking flex-col
    expect(toasterContent).not.toContain('flex flex-col')
    // Verify single-line row flex container
    expect(toasterContent).toContain('items-center')
    expect(toasterContent).toContain('min-w-0')
    expect(toasterContent).toContain('text-xs')
  })

  it('should format customer settings OTP verification toast as clean 1-line notification', () => {
    const settingsPath = path.join(
      process.cwd(),
      'src',
      'app',
      'dashboard',
      'customer',
      'settings',
      'page.tsx'
    )
    const settingsContent = fs.readFileSync(settingsPath, 'utf-8')

    // Verify OTP toasts use clean single-line title and no bulky description
    expect(settingsContent).toContain("title: 'Kode OTP WhatsApp dikirim'")
    expect(settingsContent).not.toContain("title: 'Verifikasi Diperlukan'")
  })

  it('should wire custom Affiliate Gadget brand animated toast icons & glass pill styling globally', () => {
    const layoutContent = fs.readFileSync(
      path.join(process.cwd(), 'src', 'app', 'layout.tsx'),
      'utf-8'
    )
    const brandSonnerContent = fs.readFileSync(
      path.join(
        process.cwd(),
        'src',
        'components',
        'ui',
        'brand-sonner-toaster.tsx'
      ),
      'utf-8'
    )
    const brandIconsContent = fs.readFileSync(
      path.join(
        process.cwd(),
        'src',
        'components',
        'ui',
        'brand-toast-icons.tsx'
      ),
      'utf-8'
    )
    const cssContent = fs.readFileSync(
      path.join(process.cwd(), 'src', 'styles', 'globals.css'),
      'utf-8'
    )

    expect(layoutContent).toContain('<BrandSonnerToaster')
    expect(brandSonnerContent).toContain('BrandToastSuccessIcon')
    expect(brandSonnerContent).toContain('BrandToastErrorIcon')
    expect(brandSonnerContent).toContain('BrandToastWarningIcon')
    expect(brandSonnerContent).toContain('BrandToastInfoIcon')
    expect(brandSonnerContent).toContain('BrandToastLoadingIcon')
    expect(brandSonnerContent).toContain('ag-brand-toast')
    expect(brandIconsContent).toContain('BrandLottieLoader')
    expect(brandIconsContent).toContain('ag-toast-check-draw')
    expect(cssContent).toContain('@keyframes ag-toast-enter')
    expect(cssContent).toContain('@keyframes ag-toast-check-draw')
    expect(cssContent).toContain('@keyframes ag-toast-progress')
  })

  it('should morph MobileTopNav into Dynamic Camera Island Toast with camera flash, typewriter, backspace, and sliding right icons', () => {
    const mobileTopNavContent = fs.readFileSync(
      path.join(
        process.cwd(),
        'src',
        'components',
        'layouts',
        'mobile-top-nav.tsx'
      ),
      'utf-8'
    )
    const hookContent = fs.readFileSync(
      path.join(process.cwd(), 'src', 'hooks', 'use-navbar-toast-island.ts'),
      'utf-8'
    )
    const cssContent = fs.readFileSync(
      path.join(process.cwd(), 'src', 'styles', 'globals.css'),
      'utf-8'
    )

    expect(mobileTopNavContent).toContain('useNavbarToastIsland')
    expect(mobileTopNavContent).toContain('ag-nav-flash-burst')
    expect(mobileTopNavContent).toContain('ag-nav-flash-sweep')
    expect(mobileTopNavContent).toContain('ag-typewriter-caret')
    expect(mobileTopNavContent).toContain('ag-nav-icons-hidden')
    expect(mobileTopNavContent).toContain('ag-nav-icons-visible')
    expect(hookContent).toContain('mobile-top-nav-mounted')
    expect(hookContent).toContain("setPhase('typing')")
    expect(hookContent).toContain("setPhase('backspacing')")
    // Instant replacement on spam: read newest non-dismissed prepended Sonner toast & dismiss older ones
    expect(hookContent).toContain('const newestSonner = sonnerToasts.find(')
    expect(hookContent).not.toContain('sonnerToasts[sonnerToasts.length - 1]')
    expect(hookContent).toContain('if (t.id !== latestPayload.rawId)')
    // Auto-dismiss all running toasts on route/page navigation (zero 1-frame leak)
    expect(hookContent).toContain('usePathname')
    expect(hookContent).toContain('dismissedOnNavigationIds')
    expect(hookContent).toContain('prevPathnameRef.current !== pathname')
    expect(cssContent).toContain(
      'body.mobile-top-nav-mounted [data-sonner-toaster]'
    )
    expect(cssContent).toContain('@keyframes ag-nav-flash-burst')
    expect(cssContent).toContain('@keyframes ag-nav-flash-sweep')

    // Seluruh floating header mobile lain (Wishlist, Subview Akun, Checkout, Detail Produk) + fallback global juga pakai Dynamic Camera Island
    const wishlistContent = fs.readFileSync(
      path.join(
        process.cwd(),
        'src/app/dashboard/customer/wishlist/wishlist-client.tsx'
      ),
      'utf-8'
    )
    const accountContent = fs.readFileSync(
      path.join(
        process.cwd(),
        'src/components/customer/mobile-customer-account-view.tsx'
      ),
      'utf-8'
    )
    const checkoutContent = fs.readFileSync(
      path.join(
        process.cwd(),
        'src/components/checkout/mobile-shopee-checkout-view.tsx'
      ),
      'utf-8'
    )
    const pdpContent = fs.readFileSync(
      path.join(
        process.cwd(),
        'src/components/gadget/shopee-mobile-product-detail.tsx'
      ),
      'utf-8'
    )
    const brandSonnerContent = fs.readFileSync(
      path.join(process.cwd(), 'src/components/ui/brand-sonner-toaster.tsx'),
      'utf-8'
    )

    expect(wishlistContent).toContain('<MobileToastIslandCapsule')
    expect(accountContent).toContain('<MobileToastIslandCapsule')
    expect(checkoutContent).toContain('<MobileToastIslandCapsule')
    expect(pdpContent).toContain('<MobileToastIslandCapsule')
    expect(brandSonnerContent).toContain('<GlobalMobileCameraToastFallback')
    expect(brandSonnerContent).toContain('usePathname')
    expect(brandSonnerContent).toContain('sonnerToast.dismiss()')
  })

  it('should replace native browser confirm() dialogs with themed BrandConfirmDialogHost across wishlist and app', () => {
    const layoutContent = fs.readFileSync(
      path.join(process.cwd(), 'src', 'app', 'layout.tsx'),
      'utf-8'
    )
    const wishlistViewContent = fs.readFileSync(
      path.join(
        process.cwd(),
        'src',
        'components',
        'customer',
        'customer-wishlist-view.tsx'
      ),
      'utf-8'
    )
    const wishlistClientContent = fs.readFileSync(
      path.join(
        process.cwd(),
        'src',
        'app',
        'dashboard',
        'customer',
        'wishlist',
        'wishlist-client.tsx'
      ),
      'utf-8'
    )
    const cssContent = fs.readFileSync(
      path.join(process.cwd(), 'src', 'styles', 'globals.css'),
      'utf-8'
    )

    expect(layoutContent).toContain('<BrandConfirmDialogHost />')
    expect(wishlistViewContent).toContain('confirmDialog(')
    expect(wishlistViewContent).not.toMatch(/\bconfirm\(/)
    expect(wishlistClientContent).toContain('confirmDialog(')
    expect(wishlistClientContent).not.toMatch(/\bconfirm\(/)
    expect(cssContent).toContain('@keyframes ag-confirm-card-in')
    expect(cssContent).toContain('@keyframes ag-confirm-card-out')
  })

  it('should portal mobile & desktop toast layers above all modal backdrops (z-[2147483647]) with crisp high-contrast surface', () => {
    const mobileIslandContent = fs.readFileSync(
      path.join(
        process.cwd(),
        'src/components/ui/mobile-toast-island-capsule.tsx'
      ),
      'utf-8'
    )
    const mobileTopNavContent = fs.readFileSync(
      path.join(process.cwd(), 'src/components/layouts/mobile-top-nav.tsx'),
      'utf-8'
    )
    const brandSonnerContent = fs.readFileSync(
      path.join(process.cwd(), 'src/components/ui/brand-sonner-toaster.tsx'),
      'utf-8'
    )
    const toastContent = fs.readFileSync(
      path.join(process.cwd(), 'src/components/ui/toast.tsx'),
      'utf-8'
    )
    const cssContent = fs.readFileSync(
      path.join(process.cwd(), 'src/styles/globals.css'),
      'utf-8'
    )

    expect(mobileIslandContent).toContain('createPortal(')
    expect(mobileIslandContent).toContain('z-[2147483647]')
    expect(mobileIslandContent).toContain('bg-white/[0.98]')

    expect(mobileTopNavContent).toContain('createPortal(')
    expect(mobileTopNavContent).toContain('z-[2147483647]')
    expect(mobileTopNavContent).toContain('bg-white/[0.98]')

    expect(brandSonnerContent).toContain('zIndex: 2147483647')
    expect(toastContent).toContain('z-[2147483647]')
    expect(cssContent).toContain('z-index: 2147483647 !important;')
    expect(cssContent).toContain('rgba(255, 255, 255, 0.98) !important;')
  })
})
