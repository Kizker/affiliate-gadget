'use client'

import { useToast } from '@/hooks/use-toast'
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from '@/components/ui/toast'
import {
  BrandToastSuccessIcon,
  BrandToastErrorIcon,
} from '@/components/ui/brand-toast-icons'

export function Toaster() {
  const { toasts } = useToast()

  return (
    <ToastProvider duration={2600}>
      {toasts.map(function ({
        id,
        title,
        description,
        action,
        variant,
        ...props
      }) {
        const isDestructive = variant === 'destructive'

        return (
          <Toast key={id} variant={variant} {...props}>
            <div className="flex min-w-0 max-w-full items-center gap-2.5">
              {isDestructive ? (
                <BrandToastErrorIcon />
              ) : (
                <BrandToastSuccessIcon />
              )}
              <div className="flex min-w-0 items-center gap-1.5 text-xs">
                {title && (
                  <ToastTitle className="truncate font-semibold text-slate-900 dark:text-white">
                    {title}
                  </ToastTitle>
                )}
                {description && !title && (
                  <ToastDescription className="truncate text-slate-600 dark:text-slate-300">
                    {description}
                  </ToastDescription>
                )}
                {title && description && (
                  <ToastDescription className="hidden truncate text-slate-500 dark:text-slate-400 sm:inline">
                    · {description}
                  </ToastDescription>
                )}
              </div>
            </div>
            {action}
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}
