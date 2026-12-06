'use client'

import dynamic from 'next/dynamic'
import { BrandLottieLoader } from '@/components/ui/brand-lottie-loader'

const LiveStreamBroadcaster = dynamic(
  () =>
    import('@/components/live/live-stream-broadcaster').then(
      (m) => m.LiveStreamBroadcaster
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-64 items-center justify-center rounded-3xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900">
        <BrandLottieLoader
          size={76}
          variant="ag"
          label="Memuat Studio Siaran Langsung..."
        />
      </div>
    ),
  }
)

export default function AdminLiveStreamingPage() {
  return (
    <div className="space-y-6">
      <LiveStreamBroadcaster />
    </div>
  )
}
