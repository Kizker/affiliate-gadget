'use client'

import { useState, useRef, useEffect } from 'react'
import {
  X,
  ChevronDown,
  Check,
  Loader2,
  Upload,
  Play,
  Trash2,
  Image as ImageIcon,
  ShieldCheck,
  Video,
} from 'lucide-react'
import { toast } from 'sonner'
import { processMediaUploadFile, MEDIA_LIMITS } from '@/lib/media-upload-client'
import { calculateNetRefundAmount } from '@/lib/returns/refund-calculator'
import {
  OrderDetailItem,
  DEFAULT_GADGET_IMAGE,
  formatPrice,
} from '@/components/customer/order-detail/order-detail-types'

interface ReturnModalProps {
  isOpen: boolean
  onClose: () => void
  orderId: string
  orderNumber: string
  totalAmount?: number
  subtotal?: number
  shippingCost?: number
  tax?: number
  insuranceFee?: number
  items?: OrderDetailItem[]
  initialSelectedItemId?: string | null
  onSuccess?: () => void
}

const COMMON_REASONS = [
  {
    id: 'CACAT_FISIK',
    label: 'Cacat Fisik',
    fullText:
      'Unit mengalami cacat fisik, baret dalam, atau layar retak saat unboxing',
  },
  {
    id: 'MATI_TOTAL',
    label: 'Mati Total (DOA)',
    fullText:
      'Unit mati total dan tidak bisa dinyalakan atau tidak mengisi daya',
  },
  {
    id: 'SALAH_VARIAN',
    label: 'Salah Varian',
    fullText:
      'Varian warna, kapasitas RAM, atau memori penyimpanan tidak sesuai pesanan',
  },
  {
    id: 'FUNGSI_RUSAK',
    label: 'Fungsi Rusak',
    fullText:
      'Kendala fungsi kamera, speaker, wifi, sinyal, atau touchscreen error',
  },
  {
    id: 'AKSESORIS_KURANG',
    label: 'Bonus Kurang',
    fullText: 'Aksesoris kelengkapan atau paket bonus 3-in-1 tidak lengkap',
  },
  {
    id: 'LAINNYA',
    label: 'Lainnya',
    fullText: 'Ada kendala spesifik lainnya pada unit gadget yang diterima',
  },
]

const POPULAR_BANKS = [
  { id: 'BCA', name: 'BCA (Bank Central Asia)' },
  { id: 'Bank Mandiri', name: 'Bank Mandiri' },
  { id: 'BRI', name: 'BRI (Bank Rakyat Indonesia)' },
  { id: 'BNI', name: 'BNI (Bank Negara Indonesia)' },
  { id: 'BSI (Bank Syariah Indonesia)', name: 'BSI (Bank Syariah Indonesia)' },
  { id: 'CIMB Niaga', name: 'CIMB Niaga' },
  { id: 'Permata Bank', name: 'Permata Bank' },
  { id: 'Bank Jago', name: 'Bank Jago' },
  { id: 'SeaBank', name: 'SeaBank' },
]

export function ReturnModal({
  isOpen,
  onClose,
  orderId,
  orderNumber,
  totalAmount,
  subtotal,
  shippingCost,
  tax,
  insuranceFee,
  items,
  initialSelectedItemId,
  onSuccess,
}: ReturnModalProps) {
  const [returnType, setReturnType] = useState<'REFUND' | 'REPLACEMENT'>(
    'REFUND'
  )
  const [selectedItemId, setSelectedItemId] = useState<string>(
    initialSelectedItemId || (items && items.length > 0 ? items[0].id : '')
  )

  useEffect(() => {
    if (initialSelectedItemId) {
      setSelectedItemId(initialSelectedItemId)
    } else if (items && items.length > 0 && !selectedItemId) {
      setSelectedItemId(items[0].id)
    }
  }, [initialSelectedItemId, items])

  const selectedItem =
    items?.find((it) => it.id === selectedItemId) || items?.[0] || null

  const [returnQuantity, setReturnQuantity] = useState<number>(1)

  useEffect(() => {
    setReturnQuantity(1)
  }, [selectedItemId])

  const maxItemQty = selectedItem ? Math.max(1, selectedItem.quantity || 1) : 1
  const safeReturnQty = Math.min(Math.max(1, returnQuantity), maxItemQty)

  const [selectedPreset, setSelectedPreset] = useState<string>('CACAT_FISIK')
  const [reasonLabel, setReasonLabel] = useState(COMMON_REASONS[0].label)
  const [description, setDescription] = useState(COMMON_REASONS[0].fullText)

  // Media proof state (Photos & Video)
  const [images, setImages] = useState<string[]>([])
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Bank details for REFUND
  const [bankName, setBankName] = useState('BCA')
  const [bankAccountNumber, setBankAccountNumber] = useState('')
  const [bankAccountName, setBankAccountName] = useState('')
  const [isBankDropdownOpen, setIsBankDropdownOpen] = useState(false)
  const bankDropdownRef = useRef<HTMLDivElement>(null)

  const [submitting, setSubmitting] = useState(false)

  // Estimasi pengembalian dana berdasarkan produk dan jumlah unit terpilih
  const effectiveProductTotal = selectedItem
    ? selectedItem.price * safeReturnQty
    : totalAmount || 0

  const isPartialReturn = Boolean(
    selectedItem &&
    (safeReturnQty < maxItemQty ||
      (items && items.length > 1) ||
      (totalAmount && totalAmount > effectiveProductTotal))
  )

  const refundCalc = effectiveProductTotal
    ? isPartialReturn
      ? {
          originalTotal: effectiveProductTotal,
          subtotal: effectiveProductTotal,
          shippingCost: 0,
          taxDeduction: 0,
          insuranceFee: 0,
          operationalFee: 0,
          totalDeductions: 0,
          netRefundAmount: effectiveProductTotal,
          deductionBreakdown: {
            shippingCost: 0,
            tax: 0,
            insurance: 0,
            operational: 0,
          },
        }
      : calculateNetRefundAmount({
          total: effectiveProductTotal,
          subtotal: selectedItem ? effectiveProductTotal : subtotal,
          shippingCost,
          tax,
          insuranceFee,
        })
    : null

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        bankDropdownRef.current &&
        !bankDropdownRef.current.contains(e.target as Node)
      ) {
        setIsBankDropdownOpen(false)
      }
    }
    if (isBankDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isBankDropdownOpen])

  if (!isOpen) return null

  const handleSelectPreset = (preset: (typeof COMMON_REASONS)[0]) => {
    setSelectedPreset(preset.id)
    setReasonLabel(preset.label)
    setDescription(preset.fullText)
  }

  // Handle media file upload
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files
    if (!fileList || fileList.length === 0) return

    const allFiles = Array.from(fileList)
    const isVideoFile = (f: File) =>
      f.type.startsWith('video/') || f.name.toLowerCase().endsWith('.mp4')

    const selectedImages = allFiles.filter((f) => !isVideoFile(f))
    const selectedVideos = allFiles.filter((f) => isVideoFile(f))

    const remainingPhotoSlots = Math.max(0, 5 - images.length)
    const allowedImages = selectedImages.slice(0, remainingPhotoSlots)
    const allowedVideo = !videoUrl ? selectedVideos[0] : undefined

    if (selectedImages.length > remainingPhotoSlots) {
      if (remainingPhotoSlots === 0) {
        toast.error('Maksimal 5 foto bukti sudah tercapai.')
      } else {
        toast.info(
          `Maksimal 5 foto bukti. Hanya ${remainingPhotoSlots} foto pertama yang diunggah.`
        )
      }
    }

    if (selectedVideos.length > 1 || (videoUrl && selectedVideos.length > 0)) {
      toast.info('Maksimal 1 video bukti yang dapat diunggah.')
    }

    const filesToProcess: File[] = [
      ...allowedImages,
      ...(allowedVideo ? [allowedVideo] : []),
    ]

    if (filesToProcess.length === 0) {
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }

    setUploading(true)
    try {
      for (const file of filesToProcess) {
        const isVideo = isVideoFile(file)

        // Validasi dan kompresi otomatis
        let fileToUpload = file
        try {
          fileToUpload = await processMediaUploadFile(file)
          if (!isVideo && file.size > MEDIA_LIMITS.IMAGE.MAX_SIZE_BYTES) {
            toast.info(
              `Foto "${file.name}" otomatis dikompres ke ukuran optimal (< 2 MB).`
            )
          } else if (isVideo && file.size > MEDIA_LIMITS.VIDEO.MAX_SIZE_BYTES) {
            toast.info(
              `Video "${file.name}" sedang dikompres otomatis ke bawah 10 MB, mohon tunggu...`
            )
          }
        } catch (validationErr: any) {
          toast.error(
            validationErr.message || `File "${file.name}" tidak valid`
          )
          continue
        }

        const formData = new FormData()
        formData.append('file', fileToUpload)

        const res = await fetch('/api/upload', {
          method: 'POST',
          body: formData,
        })

        if (!res.ok) {
          const err = await res.json()
          throw new Error(err.error || 'Upload gagal')
        }

        const data = await res.json()
        if (isVideo) {
          setVideoUrl(data.url)
          toast.success('Video unboxing berhasil diunggah')
        } else {
          setImages((prev) => (prev.length < 5 ? [...prev, data.url] : prev))
          toast.success('Foto bukti cacat berhasil diunggah')
        }
      }
    } catch (error: any) {
      toast.error(error.message || 'Gagal upload media bukti')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index))
  }

  const removeVideo = () => {
    setVideoUrl(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!description.trim()) {
      toast.error(
        'Harap berikan penjelasan detail mengenai kendala unit yang dialami.'
      )
      return
    }

    if (returnType === 'REFUND') {
      if (
        !bankName.trim() ||
        !bankAccountNumber.trim() ||
        !bankAccountName.trim()
      ) {
        toast.error(
          'Harap lengkapi nama bank, nomor rekening, dan atas nama untuk pengembalian dana.'
        )
        return
      }
    }

    setSubmitting(true)
    try {
      const itemPrefix = selectedItem
        ? `[Unit yang Diretur: ${selectedItem.product?.name || selectedItem.rentalItem?.name || selectedItem.service?.name || 'Gadget'}${selectedItem.variantName ? ` - Varian: ${selectedItem.variantName}` : ''} - ${safeReturnQty} unit @ Rp ${selectedItem.price.toLocaleString('id-ID')} | ItemID:${selectedItem.id} | Qty:${safeReturnQty}]\n\n`
        : ''

      const finalDescription = `${itemPrefix}${description}`.trim()

      const res = await fetch('/api/returns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          orderItemId: selectedItem?.id || null,
          returnQuantity: safeReturnQty,
          itemTotalAmount: effectiveProductTotal,
          type: returnType,
          reason: selectedPreset,
          reasonLabel,
          description: finalDescription,
          images,
          videoUrl,
          bankName: returnType === 'REFUND' ? bankName : null,
          bankAccountNumber: returnType === 'REFUND' ? bankAccountNumber : null,
          bankAccountName: returnType === 'REFUND' ? bankAccountName : null,
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(
          data.error || 'Gagal mengirimkan pengajuan komplain & klaim garansi'
        )
      }

      toast.success(
        'Pengajuan komplain & klaim garansi berhasil dikirim ke Admin After Sales Terpusat!'
      )
      if (onSuccess) onSuccess()
      onClose()
    } catch (error: any) {
      toast.error(error.message || 'Terjadi kesalahan sistem')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="backdrop-blur-xs fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/60 p-4 duration-200 animate-in fade-in">
      <div
        className="relative flex max-h-[92dvh] w-full max-w-sm flex-col overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:max-w-md"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-orange-500" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Ajukan Komplain
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-slate-100 text-slate-400 transition hover:bg-slate-200 hover:text-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="flex flex-1 flex-col overflow-hidden"
        >
          <div className="no-scrollbar flex-1 space-y-4 overflow-y-auto px-5 py-4 pb-16 text-xs">
            {/* 0. Unit Produk yang Diajukan Retur */}
            {items && items.length > 0 && (
              <div className="space-y-2 rounded-2xl border border-slate-200/90 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/60">
                <label className="block text-[11px] font-bold text-slate-800 dark:text-slate-200">
                  Unit Produk yang Ingin Diretur / Diklaim Garansi *
                </label>
                {!initialSelectedItemId && items.length > 1 && (
                  <div className="relative">
                    <select
                      value={selectedItemId}
                      onChange={(e) => setSelectedItemId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none transition focus:border-orange-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      {items.map((it) => {
                        const name =
                          it.product?.name ||
                          it.rentalItem?.name ||
                          it.service?.name ||
                          'Unit Gadget'
                        const variant = it.variantName
                          ? ` - ${it.variantName}`
                          : ''
                        return (
                          <option key={it.id} value={it.id}>
                            {name}
                            {variant} ({it.quantity}x @ Rp{' '}
                            {it.price.toLocaleString('id-ID')})
                          </option>
                        )
                      })}
                    </select>
                  </div>
                )}

                {/* Selected Item Card Preview */}
                {selectedItem && (
                  <div className="flex items-center gap-2.5 rounded-xl border border-slate-200/70 bg-white p-2 dark:border-slate-800 dark:bg-slate-800">
                    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-100 bg-slate-50 dark:border-slate-700 dark:bg-slate-700">
                      <img
                        src={
                          selectedItem.product?.images?.[0] ||
                          selectedItem.rentalItem?.images?.[0] ||
                          DEFAULT_GADGET_IMAGE
                        }
                        alt="Unit Retur"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {selectedItem.product?.name ||
                          selectedItem.rentalItem?.name ||
                          selectedItem.service?.name ||
                          'Unit Gadget'}
                      </p>
                      <div className="flex items-center gap-1.5 text-[10.5px] text-slate-500">
                        {selectedItem.variantName && (
                          <span className="min-w-0 truncate">
                            Varian: {selectedItem.variantName}
                          </span>
                        )}
                        <span className="shrink-0">•</span>
                        <span className="shrink-0 whitespace-nowrap font-mono font-bold text-orange-600 dark:text-orange-400">
                          {formatPrice(selectedItem.price * safeReturnQty)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Pemilih Jumlah Unit yang Diretur jika beli > 1 unit barang yang sama */}
                {selectedItem && maxItemQty > 1 && (
                  <div className="rounded-xl border border-slate-200/90 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="whitespace-nowrap text-[11px] font-bold text-slate-800 dark:text-slate-100">
                        Jumlah Unit Diretur:
                      </span>

                      {/* Stepper Manual */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setReturnQuantity((q) => Math.max(1, q - 1))
                          }
                          disabled={safeReturnQty <= 1}
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-700 dark:text-white"
                        >
                          -
                        </button>
                        <span className="min-w-[2.25rem] text-center font-mono text-xs font-black text-slate-900 dark:text-white">
                          {safeReturnQty}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setReturnQuantity((q) =>
                              Math.min(maxItemQty, q + 1)
                            )
                          }
                          disabled={safeReturnQty >= maxItemQty}
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-700 dark:text-white"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 1. Bentuk Resolusi Akhir */}
            <div>
              <label className="mb-2 block text-xs font-bold text-slate-800 dark:text-white">
                Bentuk Resolusi Garansi yang Diinginkan
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setReturnType('REFUND')}
                  className={`cursor-pointer rounded-xl p-2.5 text-left text-[11px] font-semibold transition sm:text-xs ${
                    returnType === 'REFUND'
                      ? 'border-2 border-orange-500 bg-orange-50/40 font-bold text-orange-600 dark:bg-orange-950/20 dark:text-orange-400'
                      : 'border border-slate-200 bg-white font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  <p className="text-center font-bold">1. Refund</p>
                </button>
                <button
                  type="button"
                  onClick={() => setReturnType('REPLACEMENT')}
                  className={`cursor-pointer rounded-xl p-2.5 text-left text-[11px] font-semibold transition sm:text-xs ${
                    returnType === 'REPLACEMENT'
                      ? 'border-2 border-orange-500 bg-orange-50/40 font-bold text-orange-600 dark:bg-orange-950/20 dark:text-orange-400'
                      : 'border border-slate-200 bg-white font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  <p className="text-center font-bold">2. Tukar Unit Baru</p>
                </button>
              </div>
            </div>

            {/* 2. Kategori Alasan */}
            <div>
              <label className="mb-2 block text-xs font-bold text-slate-800 dark:text-white">
                Kategori Kendala Unit
              </label>
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-1.5">
                  {COMMON_REASONS.slice(0, 4).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={`cursor-pointer truncate whitespace-nowrap rounded-xl px-2.5 py-2 text-center text-[11px] font-semibold transition ${
                        selectedPreset === preset.id
                          ? 'border-2 border-orange-500 bg-orange-50 font-bold text-orange-600 dark:bg-orange-950/30 dark:text-orange-400'
                          : 'border border-slate-200 bg-white font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {COMMON_REASONS.slice(4).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={`cursor-pointer truncate whitespace-nowrap rounded-xl px-2.5 py-2 text-center text-[11px] font-semibold transition ${
                        selectedPreset === preset.id
                          ? 'border-2 border-orange-500 bg-orange-50 font-bold text-orange-600 dark:bg-orange-950/30 dark:text-orange-400'
                          : 'border border-slate-200 bg-white font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 3. Rincian Penjelasan */}
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-800 dark:text-white">
                Penjelasan Detail Kendala
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Jelaskan secara rinci kendala unit cacat fisik, layar, atau fungsi yang terjadi..."
                className="h-20 w-full resize-none rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-800 outline-none transition focus:border-orange-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                required
              />
            </div>

            {/* 4. Unggah Bukti Cacat Produk (Foto & Video) */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="truncate whitespace-nowrap text-xs font-bold text-slate-800 dark:text-white">
                  Bukti Foto / Video
                </label>
                <span className="shrink-0 whitespace-nowrap text-[10px] text-slate-400">
                  Maks. 5 Foto &bull; 1 Video
                </span>
              </div>

              {/* Upload Trigger Button */}
              <div className="space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,video/mp4"
                  multiple
                  onChange={handleFileUpload}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={
                    uploading || (images.length >= 5 && Boolean(videoUrl))
                  }
                  onClick={() => fileInputRef.current?.click()}
                  className="active:scale-98 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-orange-300 bg-orange-50/50 py-3 text-xs font-semibold text-orange-600 transition hover:bg-orange-100/60 disabled:opacity-50 dark:border-orange-500/30 dark:bg-orange-950/20 dark:text-orange-400"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Mengunggah bukti cacat...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4" />
                      <span>Pilih Foto atau Video Bukti Unboxing</span>
                    </>
                  )}
                </button>

                {/* Media Previews Grid */}
                {(images.length > 0 || videoUrl) && (
                  <div
                    className={`grid gap-1.5 pt-1 ${
                      images.length + (videoUrl ? 1 : 0) > 5
                        ? 'grid-cols-6'
                        : 'grid-cols-5'
                    }`}
                  >
                    {/* Images Previews */}
                    {images.map((imgUrl, idx) => (
                      <div
                        key={idx}
                        className="group relative aspect-square w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800"
                      >
                        <img
                          src={imgUrl}
                          alt={`Bukti ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => removeImage(idx)}
                          className="absolute right-0.5 top-0.5 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full bg-slate-900/80 text-white transition hover:bg-rose-600"
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    ))}

                    {/* Video Preview */}
                    {videoUrl && (
                      <div className="group relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg border border-orange-300 bg-slate-900 text-white">
                        <Video className="h-4 w-4 text-orange-400" />
                        <span className="absolute bottom-0.5 left-1 font-mono text-[8px] text-slate-300">
                          MP4
                        </span>
                        <button
                          type="button"
                          onClick={removeVideo}
                          className="absolute right-0.5 top-0.5 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full bg-slate-900/80 text-white transition hover:bg-rose-600"
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* 5. Rekening Refund (Jika REFUND) */}
            {returnType === 'REFUND' && (
              <div className="pt-1">
                {refundCalc && (
                  <div className="mb-3 rounded-2xl border border-slate-100 bg-[#F8FAFC] p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="font-bold text-slate-800 dark:text-white">
                      Estimasi Pengembalian Dana:
                    </p>
                    <div className="mt-1 flex items-baseline justify-between">
                      <span className="text-[11px] text-slate-500">
                        Total Dana Bersih (Escrow):
                      </span>
                      <p className="font-mono text-sm font-bold text-orange-600">
                        Rp{' '}
                        {Math.round(refundCalc.netRefundAmount).toLocaleString(
                          'id-ID'
                        )}
                      </p>
                    </div>
                  </div>
                )}

                <label className="mb-2 block text-xs font-bold text-slate-800 dark:text-white">
                  Rekening Tujuan Pengembalian Dana
                </label>

                <div className="space-y-3 rounded-2xl border border-slate-100 bg-[#F8FAFC] p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                  {/* Nama Bank */}
                  <div className="relative space-y-1" ref={bankDropdownRef}>
                    <label className="text-[11px] font-medium text-slate-500">
                      Nama Bank
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsBankDropdownOpen((prev) => !prev)}
                      className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 transition dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      <span className="truncate">
                        {POPULAR_BANKS.find((b) => b.id === bankName)?.name ||
                          bankName}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                          isBankDropdownOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {isBankDropdownOpen && (
                      <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-36 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                        {POPULAR_BANKS.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => {
                              setBankName(b.id)
                              setIsBankDropdownOpen(false)
                            }}
                            className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition ${
                              bankName === b.id
                                ? 'bg-orange-50 font-bold text-orange-600 dark:bg-orange-950/50 dark:text-orange-400'
                                : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span>{b.name}</span>
                            {bankName === b.id && (
                              <Check className="h-3.5 w-3.5 text-orange-500" />
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Nomor Rekening */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-500">
                      Nomor Rekening
                    </label>
                    <input
                      type="text"
                      value={bankAccountNumber}
                      onChange={(e) => setBankAccountNumber(e.target.value)}
                      placeholder="Contoh: 1234567890"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none transition focus:border-orange-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      required
                    />
                  </div>

                  {/* Atas Nama Rekening */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-500">
                      Atas Nama Rekening
                    </label>
                    <input
                      type="text"
                      value={bankAccountName}
                      onChange={(e) => setBankAccountName(e.target.value)}
                      placeholder="Sesuai nama di buku tabungan"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none transition focus:border-orange-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      required
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="flex shrink-0 items-center justify-between border-t border-slate-100 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer px-4 py-2 text-xs font-bold text-slate-600 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting || uploading}
              className="cursor-pointer rounded-xl bg-orange-600 px-6 py-2.5 text-xs font-bold text-white transition hover:bg-orange-700 active:scale-95 disabled:opacity-50"
            >
              {submitting ? (
                <span className="flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Mengirim Pengajuan...
                </span>
              ) : (
                'Kirim Pengajuan Klaim Garansi'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default ReturnModal
