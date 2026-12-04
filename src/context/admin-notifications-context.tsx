'use client'

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from 'react'
import { useSession } from 'next-auth/react'
import { usePathname } from 'next/navigation'
import { playChatNotificationSound } from '@/lib/chat-notification-sound'

export interface AdminNavCounts {
  orders: number
  ordersNeedProcessing: number
  ordersPendingPayment: number
  chat: number
  chatHelp: number
  finance: number
  complaints: number
  returns: number
  ads: number
  live: number
  mitras: number
  users: number
  total: number
}

const defaultCounts: AdminNavCounts = {
  orders: 0,
  ordersNeedProcessing: 0,
  ordersPendingPayment: 0,
  chat: 0,
  chatHelp: 0,
  finance: 0,
  complaints: 0,
  returns: 0,
  ads: 0,
  live: 0,
  mitras: 0,
  users: 0,
  total: 0,
}

export interface ActiveNavIds {
  orders: string[]
  complaints: string[]
  returns: string[]
  ads: string[]
  live: string[]
  mitras: string[]
  users: string[]
  finance: string[]
  chat: string[]
  chatHelp: string[]
}

const defaultActiveIds: ActiveNavIds = {
  orders: [],
  complaints: [],
  returns: [],
  ads: [],
  live: [],
  mitras: [],
  users: [],
  finance: [],
  chat: [],
  chatHelp: [],
}

export type SeenNavCategory = keyof Omit<ActiveNavIds, 'chat' | 'chatHelp'>

interface AdminNotificationsContextType {
  counts: AdminNavCounts
  rawCounts: AdminNavCounts
  activeIds: ActiveNavIds
  loading: boolean
  refresh: () => Promise<void>
  markAsRead: (key: string, customCount?: number) => void
  markItemAsRead: (key: SeenNavCategory, itemId: string) => void
  markAllAsRead: () => void
}

const AdminNotificationsContext = createContext<
  AdminNotificationsContextType | undefined
>(undefined)

export const getSectionKeyFromPath = (path: string): string | null => {
  if (
    path === '/dashboard/admin/orders' ||
    path.startsWith('/dashboard/admin/orders/')
  )
    return 'orders'
  if (
    path === '/dashboard/admin/chat' ||
    path.startsWith('/dashboard/admin/chat/')
  )
    return 'chat'
  if (
    path === '/dashboard/admin/finance' ||
    path.startsWith('/dashboard/admin/finance/')
  )
    return 'finance'
  if (
    path === '/dashboard/admin/complaints' ||
    path.startsWith('/dashboard/admin/complaints/')
  )
    return 'complaints'
  if (
    path === '/dashboard/admin/returns' ||
    path.startsWith('/dashboard/admin/returns/')
  )
    return 'returns'
  if (
    path === '/dashboard/admin/ads' ||
    path.startsWith('/dashboard/admin/ads/')
  )
    return 'ads'
  if (
    path === '/dashboard/admin/live' ||
    path.startsWith('/dashboard/admin/live/')
  )
    return 'live'
  if (
    path === '/dashboard/admin/mitras' ||
    path.startsWith('/dashboard/admin/mitras/')
  )
    return 'mitras'
  if (
    path === '/dashboard/admin/users' ||
    path.startsWith('/dashboard/admin/users/')
  )
    return 'users'
  return null
}

export function AdminNotificationsProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const { data: session, status } = useSession()
  const pathname = usePathname()

  const [rawCounts, setRawCounts] = useState<AdminNavCounts>(defaultCounts)
  const [activeIds, setActiveIds] = useState<ActiveNavIds>(defaultActiveIds)
  const [hasActiveIds, setHasActiveIds] = useState(false)
  const [readCounts, setReadCounts] = useState<Record<string, number>>({})
  const [seenIds, setSeenIds] = useState<Record<string, string[]>>({})
  const [mounted, setMounted] = useState(false)
  const [loading, setLoading] = useState(false)

  const storageKey = useMemo(() => {
    return session?.user?.id
      ? `affiliate_admin_read_notifications_${session.user.id}`
      : 'affiliate_admin_read_notifications_global'
  }, [session?.user?.id])

  const seenIdsStorageKey = useMemo(() => {
    return session?.user?.id
      ? `affiliate_admin_seen_ids_${session.user.id}`
      : 'affiliate_admin_seen_ids_global'
  }, [session?.user?.id])

  const prevChatCountRef = useRef<number | null>(null)
  const prevChatHelpCountRef = useRef<number | null>(null)

  // Load persisted read counts and seen item IDs on mount
  useEffect(() => {
    setMounted(true)
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(storageKey)
        if (stored) {
          setReadCounts(JSON.parse(stored))
        }
        const storedSeen = localStorage.getItem(seenIdsStorageKey)
        if (storedSeen) {
          setSeenIds(JSON.parse(storedSeen))
        }
      } catch {
        // Ignore
      }
    }
  }, [storageKey, seenIdsStorageKey])

  // Mark individual item (order, return, complaint, ad, live, mitra, finance) as opened/seen
  const markItemAsRead = useCallback(
    (key: SeenNavCategory, itemId: string) => {
      if (!itemId) return
      setSeenIds((prev) => {
        const existing = prev[key] || []
        if (existing.includes(itemId)) return prev
        const updated = {
          ...prev,
          [key]: [...existing, itemId],
        }
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem(seenIdsStorageKey, JSON.stringify(updated))
          } catch {
            // Ignore
          }
        }
        return updated
      })
    },
    [seenIdsStorageKey]
  )

  // Mark a specific section as read
  const markAsRead = useCallback(
    (key: string, customCount?: number) => {
      setReadCounts((prev) => {
        const currentRaw =
          customCount !== undefined
            ? customCount
            : (rawCounts[key as keyof AdminNavCounts] as number) || 0
        const updated = {
          ...prev,
          [key]: currentRaw,
        }
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem(storageKey, JSON.stringify(updated))
          } catch {
            // Ignore
          }
        }
        return updated
      })
    },
    [rawCounts, storageKey]
  )

  // Mark all active notification categories as read
  const markAllAsRead = useCallback(() => {
    setSeenIds(() => {
      const updated: Record<string, string[]> = {
        orders: [...(activeIds.orders || [])],
        complaints: [...(activeIds.complaints || [])],
        returns: [...(activeIds.returns || [])],
        ads: [...(activeIds.ads || [])],
        live: [...(activeIds.live || [])],
        mitras: [...(activeIds.mitras || [])],
        users: [...(activeIds.users || [])],
        finance: [...(activeIds.finance || [])],
      }
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(seenIdsStorageKey, JSON.stringify(updated))
        } catch {
          // Ignore
        }
      }
      return updated
    })
    setReadCounts(() => {
      const updated = {
        orders: rawCounts.orders,
        chat: rawCounts.chat,
        finance: rawCounts.finance,
        complaints: rawCounts.complaints,
        returns: rawCounts.returns,
        ads: rawCounts.ads,
        live: rawCounts.live,
        mitras: rawCounts.mitras,
        users: rawCounts.users,
      }
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(storageKey, JSON.stringify(updated))
        } catch {
          // Ignore
        }
      }
      return updated
    })
  }, [activeIds, rawCounts, seenIdsStorageKey, storageKey])

  const fetchCounts = useCallback(async () => {
    if (status !== 'authenticated' || !session?.user) return

    try {
      setLoading(true)
      const res = await fetch('/api/admin/nav-notifications', {
        headers: { 'Cache-Control': 'no-cache' },
      })
      if (res.ok) {
        const data = await res.json()
        if (data.counts) {
          // Trigger audio chime if incoming unread chat count increased
          const incomingChat = Number(data.counts.chat) || 0
          const incomingChatHelp = Number(data.counts.chatHelp) || 0
          if (
            (prevChatCountRef.current !== null &&
              incomingChat > prevChatCountRef.current) ||
            (prevChatHelpCountRef.current !== null &&
              incomingChatHelp > prevChatHelpCountRef.current)
          ) {
            playChatNotificationSound()
          }
          prevChatCountRef.current = incomingChat
          prevChatHelpCountRef.current = incomingChatHelp

          setRawCounts({
            ...defaultCounts,
            ...data.counts,
            chatHelp: incomingChatHelp,
          })

          if (data.activeIds) {
            const nextActiveIds: ActiveNavIds = {
              ...defaultActiveIds,
              ...data.activeIds,
            }
            setActiveIds(nextActiveIds)
            setHasActiveIds(true)

            // Auto-prune resolved IDs so seenIds never grows unbounded
            const categories: SeenNavCategory[] = [
              'orders',
              'complaints',
              'returns',
              'ads',
              'live',
              'mitras',
              'users',
              'finance',
            ]
            setSeenIds((prev) => {
              let changed = false
              const pruned: Record<string, string[]> = {}
              for (const cat of categories) {
                const activeSet = new Set(nextActiveIds[cat] || [])
                const prevList = prev[cat] || []
                const nextList = prevList.filter((id) => activeSet.has(id))
                if (nextList.length !== prevList.length) {
                  changed = true
                }
                if (nextList.length > 0) {
                  pruned[cat] = nextList
                }
              }
              if (
                !changed &&
                Object.keys(pruned).length === Object.keys(prev).length
              ) {
                return prev
              }
              if (typeof window !== 'undefined') {
                try {
                  localStorage.setItem(
                    seenIdsStorageKey,
                    JSON.stringify(pruned)
                  )
                } catch {
                  // Ignore
                }
              }
              return pruned
            })
          }

          // If user is currently on an active section, automatically sync and mark as read
          if (pathname) {
            const activeSection = getSectionKeyFromPath(pathname)
            if (activeSection) {
              const activeCount =
                (data.counts[
                  activeSection as keyof AdminNavCounts
                ] as number) || 0
              setReadCounts((prev) => {
                const updated = { ...prev, [activeSection]: activeCount }
                if (typeof window !== 'undefined') {
                  try {
                    localStorage.setItem(storageKey, JSON.stringify(updated))
                  } catch {
                    // Ignore
                  }
                }
                return updated
              })
            }
          }
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      // Ignore normal unmount / page navigation fetch cancellations
      if (!msg.includes('Failed to fetch') && !msg.includes('aborted')) {
        console.error('Failed to fetch admin nav notifications:', err)
      }
    } finally {
      setLoading(false)
    }
  }, [pathname, seenIdsStorageKey, session, status, storageKey])

  // Dynamic notification active items (hilang otomatis ketika aksi selesai diproses)
  useEffect(() => {
    // Tidak auto-dismiss saat navigasi halaman: badge berkurang per item yang dibuka/diproses!
  }, [pathname])

  // Initial fetch and fast polling every 2.5 seconds (reduced from 15s to minimize chat delay)
  useEffect(() => {
    if (status === 'authenticated') {
      fetchCounts()
      const interval = setInterval(fetchCounts, 2500)

      const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          fetchCounts()
        }
      }

      const handleCustomRefresh = () => {
        fetchCounts()
      }

      document.addEventListener('visibilitychange', handleVisibilityChange)
      window.addEventListener('focus', handleCustomRefresh)
      window.addEventListener(
        'admin-notifications-refresh',
        handleCustomRefresh
      )

      return () => {
        clearInterval(interval)
        document.removeEventListener('visibilitychange', handleVisibilityChange)
        window.removeEventListener('focus', handleCustomRefresh)
        window.removeEventListener(
          'admin-notifications-refresh',
          handleCustomRefresh
        )
      }
    }
  }, [fetchCounts, status])

  // Real-time actionable notifications (berkurang otomatis sesuai item yang dibuka atau diproses)
  const counts: AdminNavCounts = useMemo(() => {
    if (!mounted) {
      return defaultCounts
    }

    const countUnseen = (key: SeenNavCategory, fallback: number) => {
      if (!hasActiveIds) return fallback
      const seenSet = new Set(seenIds[key] || [])
      return (activeIds[key] || []).filter((id) => !seenSet.has(id)).length
    }

    const orders = countUnseen('orders', rawCounts.orders)
    const chat = rawCounts.chat
    const chatHelp = rawCounts.chatHelp || 0
    const finance = countUnseen('finance', rawCounts.finance)
    const complaints = countUnseen('complaints', rawCounts.complaints)
    const returns = countUnseen('returns', rawCounts.returns)
    const ads = countUnseen('ads', rawCounts.ads)
    const live = countUnseen('live', rawCounts.live)
    const mitras = countUnseen('mitras', rawCounts.mitras)
    const users = countUnseen('users', rawCounts.users)
    const total = hasActiveIds
      ? orders +
        chat +
        chatHelp +
        finance +
        complaints +
        returns +
        ads +
        live +
        mitras +
        users
      : rawCounts.total

    return {
      orders,
      ordersNeedProcessing: orders,
      ordersPendingPayment: rawCounts.ordersPendingPayment,
      chat,
      chatHelp,
      finance,
      complaints,
      returns,
      ads,
      live,
      mitras,
      users,
      total,
    }
  }, [activeIds, hasActiveIds, mounted, rawCounts, seenIds])

  return (
    <AdminNotificationsContext.Provider
      value={{
        counts,
        rawCounts,
        activeIds,
        loading,
        refresh: fetchCounts,
        markAsRead,
        markItemAsRead,
        markAllAsRead,
      }}
    >
      {children}
    </AdminNotificationsContext.Provider>
  )
}

export function useAdminNotifications() {
  const context = useContext(AdminNotificationsContext)
  if (!context) {
    return {
      counts: defaultCounts,
      rawCounts: defaultCounts,
      activeIds: defaultActiveIds,
      loading: false,
      refresh: async () => {},
      markAsRead: () => {},
      markItemAsRead: () => {},
      markAllAsRead: () => {},
    }
  }
  return context
}
