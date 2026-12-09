'use client'

import React, { useEffect, useState } from 'react'
import { Loader2, MapPin } from 'lucide-react'

interface CheckpointItem {
  id?: string
  status: string
  description: string
  location: string
  timestamp: string
}

const STATUS_ICON: Record<string, string> = {
  DRIVER_ALLOCATED: '🏍️',
  MANIFEST_GENERATED: '📋',
  PICKED_UP: '📦',
  ON_TRANSIT: '🏭',
  ON_THE_WAY: '🏎️',
  WITH_COURIER: '🚚',
  DELIVERED: '✅',
  RETURNED_TO_SENDER: '↩️',
  EXCEPTION: '⚠️',
}

function formatCheckpointDate(iso: string) {
  try {
    const d = new Date(iso)
    return d.toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

interface InlinePackageTimelineProps {
  trackingNumber: string
  className?: string
}

export function InlinePackageTimeline({
  trackingNumber,
  className = '',
}: InlinePackageTimelineProps) {
  const [checkpoints, setCheckpoints] = useState<CheckpointItem[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const clean = (trackingNumber || '').trim().toUpperCase().replace(/^#/, '')
    if (!clean) {
      setCheckpoints([])
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)

    fetch(`/api/shipping/tracking/awb-lookup?awb=${encodeURIComponent(clean)}`)
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return
        if (json?.success && Array.isArray(json?.data?.checkpoints)) {
          setCheckpoints(json.data.checkpoints)
        } else {
          setCheckpoints([])
        }
      })
      .catch(() => {
        if (!cancelled) setCheckpoints([])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [trackingNumber])

  return (
    <div
      className={`rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      <h4 className="mb-3.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        Riwayat Perjalanan Paket
      </h4>

      {loading ? (
        <div className="flex items-center gap-2 py-2 text-xs text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>Memuat riwayat perjalanan paket...</span>
        </div>
      ) : checkpoints.length > 0 ? (
        <div className="space-y-0">
          {[...checkpoints].reverse().map((cp, idx) => (
            <div key={cp.id || idx} className="flex gap-3">
              <div className="flex flex-col items-center">
                <div
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs ${
                    idx === 0
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'border border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {STATUS_ICON[cp.status] || '📍'}
                </div>
                {idx < checkpoints.length - 1 && (
                  <div className="my-1 min-h-[1.75rem] w-0.5 flex-1 bg-slate-200 dark:bg-slate-800" />
                )}
              </div>
              <div className="min-w-0 pb-3.5 last:pb-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  {cp.description}
                </p>
                <p className="mt-0.5 flex items-center gap-1 text-[10.5px] text-slate-400">
                  <MapPin className="h-3 w-3 shrink-0" />
                  <span>
                    {cp.location} • {formatCheckpointDate(cp.timestamp)}
                  </span>
                </p>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-200 p-3 text-center text-xs text-slate-400 dark:border-slate-800">
          Belum ada riwayat checkpoint yang dicatat kurir.
        </div>
      )}
    </div>
  )
}
