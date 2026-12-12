'use client'

import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { X, ChevronLeft, ChevronRight, Play } from 'lucide-react'

export interface GalleryImageMeta {
  url: string
  productName?: string
  variantName?: string
}

export interface ProductGalleryLightboxProps {
  isOpen: boolean
  onClose: () => void
  images: string[]
  videoUrls?: string[]
  imagesMeta?: GalleryImageMeta[]
  initialIndex?: number
  productName?: string
  variantName?: string
  onIndexChange?: (newIndex: number) => void
}

export function ProductGalleryLightbox({
  isOpen,
  onClose,
  images,
  videoUrls,
  imagesMeta,
  initialIndex = 0,
  productName,
  variantName,
  onIndexChange,
}: ProductGalleryLightboxProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(initialIndex)
    }
  }, [isOpen, initialIndex])

  // Keyboard navigation & ESC
  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      } else if (e.key === 'ArrowLeft') {
        setCurrentIndex((prev) => {
          const nextIdx = prev > 0 ? prev - 1 : images.length - 1
          onIndexChange?.(nextIdx)
          return nextIdx
        })
      } else if (e.key === 'ArrowRight') {
        setCurrentIndex((prev) => {
          const nextIdx = prev < images.length - 1 ? prev + 1 : 0
          onIndexChange?.(nextIdx)
          return nextIdx
        })
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, images.length, onClose, onIndexChange])

  if (!mounted || !isOpen || images.length === 0) return null

  const currentImg = images[currentIndex] || images[0]
  const isCurrentVideo =
    Boolean(videoUrls?.includes(currentImg)) ||
    /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(currentImg || '')
  const currentMeta = imagesMeta?.[currentIndex]
  const currentProductName = currentMeta?.productName || productName
  const currentVariantName = currentMeta?.variantName || variantName

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation()
    const nextIdx = currentIndex > 0 ? currentIndex - 1 : images.length - 1
    setCurrentIndex(nextIdx)
    onIndexChange?.(nextIdx)
  }

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation()
    const nextIdx = currentIndex < images.length - 1 ? currentIndex + 1 : 0
    setCurrentIndex(nextIdx)
    onIndexChange?.(nextIdx)
  }

  const handleSelectThumbnail = (i: number) => {
    setCurrentIndex(i)
    onIndexChange?.(i)
  }

  return createPortal(
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[99999] flex cursor-pointer select-none flex-col items-center justify-between overflow-hidden bg-slate-900/60 p-4 backdrop-blur-2xl sm:p-6"
        onClick={onClose}
      >
        {/* Soft Colorful Ambient Radial Glows (Simple, modern, not pitch-black) */}
        <div className="pointer-events-none absolute -left-20 -top-20 h-96 w-96 rounded-full bg-orange-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 -right-20 h-96 w-96 rounded-full bg-blue-500/20 blur-3xl" />
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-[500px] w-[500px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-400/10 blur-[100px]" />

        {/* Ambient Blurred Companion Layer matching image colors */}
        {!isCurrentVideo && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-30">
            <img
              src={currentImg}
              alt=""
              aria-hidden="true"
              className="h-full w-full scale-125 object-cover blur-3xl brightness-110 transition-all duration-700 ease-out"
            />
          </div>
        )}

        {/* Top Header Controls */}
        <div
          className="relative z-20 flex w-full max-w-4xl cursor-default items-center justify-between"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Centered Image Counter, Product Name & Variant Name Pill */}
          <div className="flex items-center gap-3 rounded-2xl border border-white/20 bg-white/75 px-3.5 py-1.5 text-xs text-slate-800 shadow-lg backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/75 dark:text-white">
            <div className="flex min-w-0 flex-col">
              {currentProductName && (
                <span className="max-w-[190px] truncate text-[11.5px] font-bold leading-tight text-slate-950 dark:text-white sm:max-w-xs sm:text-xs">
                  {currentProductName}
                </span>
              )}
              {currentVariantName ? (
                <span className="mt-0.5 max-w-[190px] truncate text-[10px] font-medium leading-tight text-slate-600 dark:text-slate-300 sm:max-w-xs sm:text-[10.5px]">
                  {currentVariantName}
                </span>
              ) : null}
            </div>
            <span className="shrink-0 font-mono text-xs font-semibold text-orange-600 dark:text-orange-400">
              {currentIndex + 1} / {images.length}
            </span>
          </div>

          {/* Close Button */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Layar Penuh"
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-white/80 text-slate-700 shadow-md backdrop-blur-xl transition hover:scale-105 hover:bg-white active:scale-95 dark:border-white/10 dark:bg-slate-900/80 dark:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Middle Main Image Stage */}
        <div className="relative z-10 flex w-full flex-1 items-center justify-center px-2 py-4 sm:px-14">
          {/* Prev Button */}
          {images.length > 1 && (
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Sebelumnya"
              className="absolute left-2 z-30 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-white/85 text-slate-800 shadow-xl backdrop-blur-xl transition hover:scale-110 hover:bg-white active:scale-95 dark:border-white/15 dark:bg-slate-900/85 dark:text-white sm:left-6 sm:h-12 sm:w-12"
            >
              <ChevronLeft className="h-6 w-6 stroke-[2]" />
            </button>
          )}

          {/* Main Image Container */}
          <AnimatePresence mode="wait">
            <motion.div
              key={currentIndex}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="relative flex max-h-[72vh] max-w-[92vw] items-center justify-center overflow-hidden rounded-3xl border border-white/30 bg-white/40 p-2 shadow-2xl backdrop-blur-md dark:border-white/10 dark:bg-slate-900/40 sm:max-h-[76vh] sm:max-w-[80vw]"
            >
              {isCurrentVideo ? (
                <video
                  src={currentImg}
                  controls
                  autoPlay
                  playsInline
                  className="max-h-[70vh] w-auto max-w-full rounded-2xl bg-black object-contain shadow-lg sm:max-h-[74vh]"
                />
              ) : (
                <img
                  src={currentImg}
                  alt={`${productName || 'Gadget'} - ${currentIndex + 1}`}
                  className="max-h-[70vh] w-auto max-w-full select-none rounded-2xl object-contain shadow-lg sm:max-h-[74vh]"
                />
              )}
            </motion.div>
          </AnimatePresence>

          {/* Next Button */}
          {images.length > 1 && (
            <button
              type="button"
              onClick={handleNext}
              aria-label="Berikutnya"
              className="absolute right-2 z-30 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-white/85 text-slate-800 shadow-xl backdrop-blur-xl transition hover:scale-110 hover:bg-white active:scale-95 dark:border-white/15 dark:bg-slate-900/85 dark:text-white sm:right-6 sm:h-12 sm:w-12"
            >
              <ChevronRight className="h-6 w-6 stroke-[2]" />
            </button>
          )}
        </div>

        {/* Bottom Filmstrip Thumbnails */}
        {images.length > 1 && (
          <div
            className="no-scrollbar relative z-20 flex max-w-full cursor-default items-center gap-2 overflow-x-auto rounded-2xl border border-white/20 bg-white/60 p-2 backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/60"
            onClick={(e) => e.stopPropagation()}
          >
            {images.map((img, i) => {
              const isThumbVideo =
                Boolean(videoUrls?.includes(img)) ||
                /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(img)
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleSelectThumbnail(i)}
                  className={`relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 bg-slate-900/80 transition-all sm:h-14 sm:w-14 ${
                    i === currentIndex
                      ? 'scale-105 border-orange-500 shadow-md ring-2 ring-orange-400/50'
                      : 'border-transparent opacity-60 hover:opacity-100'
                  }`}
                >
                  {isThumbVideo ? (
                    <Play className="h-4 w-4 text-white" />
                  ) : (
                    <img
                      src={img}
                      alt={`Thumbnail ${i + 1}`}
                      className="h-full w-full object-cover"
                    />
                  )}
                </button>
              )
            })}
          </div>
        )}
      </motion.div>
    </AnimatePresence>,
    document.body
  )
}
