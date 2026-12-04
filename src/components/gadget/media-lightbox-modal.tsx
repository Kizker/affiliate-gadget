'use client'

import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronLeft, ChevronRight, Play, Star } from 'lucide-react'

export interface MediaItem {
  url: string
  type: 'image' | 'video'
  reviewId?: string
  authorName?: string
  rating?: number
  date?: string
}

interface MediaLightboxModalProps {
  isOpen: boolean
  onClose: () => void
  mediaList: MediaItem[]
  initialIndex?: number
}

const isVideoUrl = (url: string) => {
  if (!url) return false
  return (
    url.endsWith('.mp4') ||
    url.endsWith('.webm') ||
    url.endsWith('.mov') ||
    url.includes('/video/') ||
    url.includes('.mp4?') ||
    url.includes('.webm?')
  )
}

export function MediaLightboxModal({
  isOpen,
  onClose,
  mediaList,
  initialIndex = 0,
}: MediaLightboxModalProps) {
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

  // Keyboard navigation & ESC handler
  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      } else if (e.key === 'ArrowLeft') {
        setCurrentIndex((prev) => (prev > 0 ? prev - 1 : mediaList.length - 1))
      } else if (e.key === 'ArrowRight') {
        setCurrentIndex((prev) => (prev < mediaList.length - 1 ? prev + 1 : 0))
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, mediaList.length, onClose])

  if (!mounted || !isOpen || mediaList.length === 0) return null

  const currentMedia = mediaList[currentIndex] || mediaList[0]
  const isVideo = currentMedia.type === 'video' || isVideoUrl(currentMedia.url)

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation()
    setCurrentIndex((prev) => (prev > 0 ? prev - 1 : mediaList.length - 1))
  }

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation()
    setCurrentIndex((prev) => (prev < mediaList.length - 1 ? prev + 1 : 0))
  }

  return createPortal(
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[99999] flex cursor-pointer select-none flex-col items-center justify-between bg-white/45 p-4 backdrop-blur-xl sm:p-6"
        onClick={onClose}
      >
        {/* Top Floating Info Bar (Centered) */}
        <div
          className="z-20 flex w-full cursor-default items-center justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-3 rounded-full border border-slate-200/80 bg-white/80 px-4 py-2 text-xs text-slate-800 shadow-md backdrop-blur-xl">
            <span className="font-bold text-slate-950">
              {currentMedia.authorName || 'Foto Pembeli'}
            </span>
            {currentMedia.rating && (
              <div className="flex items-center gap-1 font-bold text-amber-500">
                <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                <span>{currentMedia.rating}.0</span>
              </div>
            )}
            <span className="text-[11px] text-slate-400">
              {currentIndex + 1} / {mediaList.length}
            </span>
          </div>
        </div>

        {/* Middle Main Media Stage (Clicking outside the image directly closes the modal) */}
        <div className="relative my-auto flex w-full flex-1 items-center justify-center px-2 sm:px-14">
          {/* Prev Button (Minimalist Clean Black Circle) */}
          {mediaList.length > 1 && (
            <button
              onClick={handlePrev}
              title="Sebelumnya (◄)"
              className="absolute left-2 z-30 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-black/80 text-white shadow-md backdrop-blur-md transition hover:scale-105 hover:bg-black active:scale-95 sm:left-6 sm:h-11 sm:w-11"
            >
              <ChevronLeft className="h-5 w-5 stroke-[2] text-white" />
            </button>
          )}

          {/* Main Media (Image/Video) Viewport */}
          <AnimatePresence mode="wait">
            <motion.div
              key={currentIndex}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="relative flex max-h-[68vh] max-w-[90vw] cursor-default items-center justify-center overflow-hidden rounded-2xl border border-slate-200/80 bg-black/90 shadow-2xl ring-1 ring-black/5 sm:max-h-[72vh] sm:max-w-[80vw] sm:rounded-3xl"
            >
              {isVideo ? (
                <video
                  src={currentMedia.url}
                  controls
                  autoPlay
                  playsInline
                  className="max-h-[68vh] w-auto max-w-full rounded-2xl object-contain shadow-2xl sm:max-h-[72vh] sm:rounded-3xl"
                />
              ) : (
                <img
                  src={currentMedia.url}
                  alt={
                    currentMedia.authorName || `Foto Ulasan ${currentIndex + 1}`
                  }
                  className="max-h-[68vh] w-auto max-w-full select-none rounded-2xl object-contain sm:max-h-[72vh] sm:rounded-3xl"
                />
              )}
            </motion.div>
          </AnimatePresence>

          {/* Next Button (Minimalist Clean Black Circle) */}
          {mediaList.length > 1 && (
            <button
              onClick={handleNext}
              title="Selanjutnya (►)"
              className="absolute right-2 z-30 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-black/80 text-white shadow-md backdrop-blur-md transition hover:scale-105 hover:bg-black active:scale-95 sm:right-6 sm:h-11 sm:w-11"
            >
              <ChevronRight className="h-5 w-5 stroke-[2] text-white" />
            </button>
          )}
        </div>

        {/* Bottom Bar: Filmstrip Thumbnails & Keyboard Helper */}
        <div
          className="z-20 flex w-full max-w-2xl cursor-default flex-col items-center gap-2.5"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Filmstrip Carousel if multiple media */}
          {mediaList.length > 1 && (
            <div className="no-scrollbar flex items-center gap-2.5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/80 p-1.5 shadow-lg backdrop-blur-xl">
              {mediaList.map((item, idx) => {
                const isItemVideo =
                  item.type === 'video' || isVideoUrl(item.url)
                return (
                  <button
                    key={idx}
                    onClick={() => setCurrentIndex(idx)}
                    className={`relative h-12 w-12 shrink-0 cursor-pointer overflow-hidden rounded-xl transition-all duration-200 sm:h-14 sm:w-14 ${
                      currentIndex === idx
                        ? 'scale-105 opacity-100 shadow-md ring-2 ring-orange-500'
                        : 'opacity-50 ring-1 ring-slate-200 hover:opacity-100'
                    }`}
                  >
                    {isItemVideo ? (
                      <div className="relative flex h-full w-full items-center justify-center bg-black">
                        <video
                          src={item.url}
                          className="h-full w-full object-cover opacity-70"
                        />
                        <Play className="absolute h-3 w-3 fill-white text-white" />
                      </div>
                    ) : (
                      <img
                        src={item.url}
                        alt={`Thumb ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </button>
                )
              })}
            </div>
          )}

          {/* Keyboard Helper Text (Desktop only) */}
          <p className="hidden text-center text-[11px] font-medium tracking-wide text-slate-500 md:block">
            Klik di luar gambar atau tekan{' '}
            <span className="font-bold text-slate-900">ESC</span> untuk menutup
            • Gunakan panah{' '}
            <span className="font-bold text-slate-900">◄ ►</span> untuk beralih
          </p>
        </div>
      </motion.div>
    </AnimatePresence>,
    document.body
  )
}
