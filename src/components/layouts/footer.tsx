'use client'

import Link from 'next/link'
import { Building2 } from 'lucide-react'

interface FooterProps {
  variant?: 'light' | 'dark'
  className?: string
}

export function Footer({ variant = 'light', className = '' }: FooterProps) {
  return (
    <footer
      className={`hidden bg-white text-xs text-slate-600 dark:bg-slate-950 dark:text-slate-400 md:block ${className}`}
    >
      {/* Main Footer Links */}
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {/* Main Footer Links: Justified Left & Right */}
        <div className="flex flex-col gap-10 lg:flex-row lg:items-start lg:justify-between lg:gap-16">
          {/* Left Anchor: Brand Info */}
          <div className="max-w-sm space-y-3.5">
            <Link href="/" className="inline-flex items-center">
              <img
                src="/brand/logo-navbar-light.svg"
                alt="Affiliate Gadget"
                width={154}
                height={32}
                decoding="async"
                className="h-8 w-auto object-contain dark:hidden"
              />
              <img
                src="/brand/logo-navbar-dark.svg"
                alt="Affiliate Gadget"
                width={154}
                height={32}
                decoding="async"
                className="hidden h-8 w-auto object-contain dark:block"
              />
            </Link>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Platform marketplace gadget second / bekas berkualitas terpercaya
              di Indonesia. Menyediakan smartphone second original bergaransi
              toko 30 hari tukar unit dengan paket bonus lengkap 3-in-1.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-0.5 text-slate-500">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-orange-500/20 bg-orange-50/70 px-2.5 py-1 dark:border-orange-500/25 dark:bg-orange-950/30">
                <img
                  src="/brand/v4/emblem/v4-emblem-camera-crest-light.svg"
                  alt=""
                  width={18}
                  height={18}
                  decoding="async"
                  className="h-[18px] w-[18px] shrink-0 object-contain dark:hidden"
                />
                <img
                  src="/brand/v4/emblem/v4-emblem-camera-crest-dark.svg"
                  alt=""
                  width={18}
                  height={18}
                  decoding="async"
                  className="hidden h-[18px] w-[18px] shrink-0 object-contain dark:block"
                />
                <span className="text-[11px] font-semibold text-orange-700 dark:text-orange-400">
                  Garansi 30 Hari Tukar Unit
                </span>
              </div>
              <div className="inline-flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />
                <span className="text-[11px] font-medium">
                  Jaringan Toko Resmi
                </span>
              </div>
            </div>
          </div>

          {/* Right Anchor: Nav Columns */}
          <div className="flex flex-wrap gap-12 sm:flex-nowrap sm:gap-20 md:gap-28 lg:gap-32">
            {/* Quick Links */}
            <div>
              <h3 className="mb-3 font-bold text-slate-950 dark:text-white">
                Menu Utama
              </h3>
              <ul className="space-y-2 text-slate-500 dark:text-slate-400">
                <li>
                  <Link
                    href="/"
                    className="transition-colors hover:text-orange-500"
                  >
                    Beranda
                  </Link>
                </li>
                <li>
                  <Link
                    href="/gadget"
                    className="transition-colors hover:text-orange-500"
                  >
                    Katalog Produk
                  </Link>
                </li>
                <li>
                  <Link
                    href="/toko"
                    className="transition-colors hover:text-orange-500"
                  >
                    Jaringan Toko
                  </Link>
                </li>
                <li>
                  <Link
                    href="/servis"
                    className="transition-colors hover:text-orange-500"
                  >
                    Layanan Servis
                  </Link>
                </li>
                <li>
                  <Link
                    href="/hubungi-kami"
                    className="transition-colors hover:text-orange-500"
                  >
                    Pusat Bantuan
                  </Link>
                </li>
              </ul>
            </div>

            {/* Categories */}
            <div>
              <h3 className="mb-3 font-bold text-slate-950 dark:text-white">
                Merek Populer
              </h3>
              <ul className="space-y-2 text-slate-500 dark:text-slate-400">
                <li>
                  <Link
                    href="/gadget?brand=Apple"
                    className="transition-colors hover:text-orange-500"
                  >
                    Apple iPhone
                  </Link>
                </li>
                <li>
                  <Link
                    href="/gadget?brand=Samsung"
                    className="transition-colors hover:text-orange-500"
                  >
                    Samsung Galaxy
                  </Link>
                </li>
                <li>
                  <Link
                    href="/gadget?brand=Xiaomi"
                    className="transition-colors hover:text-orange-500"
                  >
                    Xiaomi Series
                  </Link>
                </li>
                <li>
                  <Link
                    href="/gadget?brand=ASUS"
                    className="transition-colors hover:text-orange-500"
                  >
                    ASUS ROG Phone
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-8 flex flex-col items-center justify-between gap-3 border-t border-slate-100 pt-6 text-[11px] text-slate-600 dark:border-slate-800/80 dark:text-slate-400 sm:flex-row">
          <p suppressHydrationWarning>
            © {new Date().getFullYear()} Affiliate Gadget. All rights reserved.
            Platform Marketplace Gadget Terpercaya Indonesia.
          </p>
          <div className="flex items-center gap-4">
            <Link
              href="/garansi"
              className="text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            >
              Ketentuan Garansi
            </Link>
            <Link
              href="/hubungi-kami"
              className="text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            >
              Kontak Toko
            </Link>
          </div>
        </div>
      </div>
    </footer>
  )
}

export default Footer
