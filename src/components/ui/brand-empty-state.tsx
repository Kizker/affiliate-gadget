'use client'

import React from 'react'

export type BrandEmptyIllustration =
  | 'cart'
  | 'orders'
  | 'chat'
  | 'search'
  | '404'
  | 'error'

const ILLUSTRATION_MAP: Record<BrandEmptyIllustration, string> = {
  cart: '/brand/v4/illustrations/v4-empty-cart.svg',
  orders: '/brand/v4/illustrations/v4-empty-orders.svg',
  chat: '/brand/v4/illustrations/v4-empty-chat.svg',
  search: '/brand/v4/illustrations/v4-empty-search.svg',
  '404': '/brand/v4/illustrations/v4-state-404.svg',
  error: '/brand/v4/illustrations/v4-state-error.svg',
}

export interface BrandEmptyStateProps {
  illustration: BrandEmptyIllustration
  title: string
  description?: string
  action?: React.ReactNode
  size?: number
  className?: string
}

export function BrandEmptyState({
  illustration,
  title,
  description,
  action,
  size = 156,
  className = '',
}: BrandEmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${className}`}
    >
      <img
        src={ILLUSTRATION_MAP[illustration]}
        alt={title}
        width={size}
        height={Math.round(size * 0.85)}
        decoding="async"
        className="mx-auto mb-3 object-contain"
        style={{ width: size, height: 'auto' }}
      />
      <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
        {title}
      </h2>
      {description && (
        <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {description}
        </p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
