'use client'

import { useState, useEffect, useRef, useCallback } from 'react'

export interface LiveChatMessage {
  id: string
  userId?: string
  userName: string
  userAvatar?: string
  message: string
  createdAt?: string
  isPinned?: boolean
}

export interface PinnedProduct {
  productId: string
  variantId?: string
  variantName?: string
  productTitle?: string
  productPrice?: number
  productImage?: string
  productSlug?: string
  originalPrice?: number
  discountPrice?: number
  dealToken?: string
}

export interface UseLiveChatOptions {
  streamId: string
  userName?: string
  userAvatar?: string
  token?: string
  initialViewerCount?: number
  isBroadcaster?: boolean
  enabled?: boolean
}

export function useLiveChat({
  streamId,
  userName = 'Anonymous',
  userAvatar,
  token,
  initialViewerCount = 0,
  isBroadcaster = false,
  enabled = true,
}: UseLiveChatOptions) {
  const [messages, setMessages] = useState<LiveChatMessage[]>([])
  const [viewerCount, setViewerCount] = useState<number>(initialViewerCount)
  const [pinnedProduct, setPinnedProduct] = useState<PinnedProduct | null>(null)
  const [isConnected, setIsConnected] = useState<boolean>(false)
  const [isStreamEnded, setIsStreamEnded] = useState<boolean>(false)
  const [likeCount, setLikeCount] = useState<number>(0)
  const [isMirrored, setIsMirrored] = useState<boolean>(false)

  const socketRef = useRef<WebSocket | null>(null)
  const reconnectAttemptsRef = useRef<number>(0)
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const pingIntervalRef = useRef<NodeJS.Timeout | null>(null)

  // Persistent client viewer ID (deduplicates device/browser sessions)
  const getViewerId = useCallback(() => {
    if (typeof window === 'undefined') return 'guest-ssr'
    try {
      let vid = localStorage.getItem('affiliate_gadget_viewer_id')
      if (!vid) {
        vid =
          'v_' +
          Math.random().toString(36).substring(2, 9) +
          Date.now().toString(36)
        localStorage.setItem('affiliate_gadget_viewer_id', vid)
      }
      return vid
    } catch {
      return 'guest-anon'
    }
  }, [])

  // 1. Fetch initial chat history from REST API
  useEffect(() => {
    if (!streamId || !enabled) return

    let cancelled = false
    async function loadHistory() {
      try {
        const res = await fetch(`/api/live-streams/${streamId}/chat?limit=50`)
        const json = await res.json()
        if (!cancelled && json.success && Array.isArray(json.data)) {
          setMessages(json.data)
        }
      } catch {
        // Fallback silently if history load fails
      }
    }

    loadHistory()

    // 1b. Fetch active deal / pinned product from REST API
    async function loadActiveDeal() {
      try {
        const res = await fetch(`/api/live-streams/${streamId}/deals`)
        const json = await res.json()
        if (!cancelled && json.success && json.activeDeal) {
          const deal = json.activeDeal
          setPinnedProduct({
            productId: deal.productId,
            productTitle: deal.productTitle,
            productPrice: deal.originalPrice,
            productImage: deal.productImage,
            productSlug: deal.productSlug,
            originalPrice: deal.originalPrice,
            discountPrice: deal.discountPrice,
            dealToken: deal.dealToken,
          })
        }
      } catch {
        // Fallback silently if active deal fetch fails
      }
    }

    loadActiveDeal()

    return () => {
      cancelled = true
    }
  }, [streamId, enabled])

  // 2. Resolve WebSocket Server URL dynamically based on active browser host
  const getWsUrl = useCallback(() => {
    const configuredUrl = process.env.NEXT_PUBLIC_WS_URL
    const viewerId = getViewerId()

    let base = ''
    if (typeof window !== 'undefined') {
      const isHttps = window.location.protocol === 'https:'
      const currentHost = window.location.host
      const isLocalhost =
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1'

      if (isLocalhost) {
        base = `ws://${window.location.hostname}:3001`
      } else {
        // Di production browser (apapun domainnya, misal affiliategadget.id),
        // selalu gunakan reverse proxy Nginx pada host yang sama: wss://currentHost/ws
        base = `${isHttps ? 'wss' : 'ws'}://${currentHost}/ws`
      }
    } else {
      base = configuredUrl || 'ws://localhost:3001'
    }

    const effectiveName =
      userName && userName.trim() !== '' && userName !== 'Penonton'
        ? userName.trim()
        : 'Anonymous'

    const params = new URLSearchParams()
    if (streamId) params.set('streamId', streamId)
    params.set('name', effectiveName)
    if (userAvatar) params.set('avatar', userAvatar)
    if (token) params.set('token', token)
    if (viewerId) params.set('viewerId', viewerId)
    if (isBroadcaster) params.set('isBroadcaster', 'true')

    return `${base}?${params.toString()}`
  }, [streamId, userName, userAvatar, token, isBroadcaster, getViewerId])

  // 3. Connect to WebSocket
  const connectWs = useCallback(() => {
    if (!streamId) return

    try {
      const wsUrl = getWsUrl()
      const viewerId = getViewerId()
      const ws = new WebSocket(wsUrl)
      socketRef.current = ws

      ws.onopen = () => {
        setIsConnected(true)
        reconnectAttemptsRef.current = 0

        const activeJoinName =
          userName && userName.trim() !== '' && userName !== 'Penonton'
            ? userName.trim()
            : 'Anonymous'

        // Send initial join message
        ws.send(
          JSON.stringify({
            type: 'join',
            streamId,
            payload: {
              userName: activeJoinName,
              userAvatar,
              isBroadcaster,
              viewerId,
            },
          })
        )

        // Ping heartbeat every 20 seconds
        if (pingIntervalRef.current) clearInterval(pingIntervalRef.current)
        pingIntervalRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping', streamId }))
          }
        }, 20000)
      }

      ws.onmessage = (event) => {
        // Abaikan pesan dari socket lama/stale (mencegah chat ganda)
        if (socketRef.current !== ws) return
        try {
          const data = JSON.parse(event.data)
          switch (data.type) {
            case 'chat': {
              const newMsg: LiveChatMessage = {
                id: data.payload?.id || `msg-${Date.now()}`,
                userId: data.payload?.userId,
                userName: data.payload?.userName || 'Anonymous',
                userAvatar: data.payload?.userAvatar,
                message: data.payload?.message || '',
                createdAt: data.payload?.createdAt || new Date().toISOString(),
                isPinned: data.payload?.isPinned,
                type: data.payload?.type || 'CHAT',
              } as any
              setMessages((prev) => {
                if (prev.some((m) => m.id === newMsg.id)) return prev
                return [...prev.slice(-100), newMsg]
              })
              break
            }

            case 'viewer_count': {
              if (typeof data.payload?.count === 'number') {
                setViewerCount(data.payload.count)
              }
              break
            }

            case 'like': {
              const burst = data.payload?.count || 1
              setLikeCount((prev) => prev + burst)
              break
            }

            case 'pin_product': {
              if (data.payload?.productId) {
                setPinnedProduct(data.payload)
              }
              break
            }

            case 'unpin_product': {
              setPinnedProduct(null)
              break
            }

            case 'stream_ended': {
              setIsStreamEnded(true)
              break
            }

            case 'mirror': {
              if (typeof data.payload?.isMirrored === 'boolean') {
                setIsMirrored(data.payload.isMirrored)
              }
              break
            }

            default:
              break
          }
        } catch {
          // Ignore unparseable message
        }
      }

      ws.onclose = () => {
        // Socket ini sudah digantikan/ditutup sengaja saat cleanup: jangan reconnect
        if (socketRef.current !== ws) return
        setIsConnected(false)
        if (pingIntervalRef.current) {
          clearInterval(pingIntervalRef.current)
          pingIntervalRef.current = null
        }

        // Unlimited auto-reconnect dengan exponential backoff (maks 5 detik) selama siaran belum berakhir
        if (!isStreamEnded && enabled) {
          const timeout = Math.min(
            1000 * Math.pow(1.6, reconnectAttemptsRef.current),
            5000
          )
          reconnectAttemptsRef.current += 1
          reconnectTimeoutRef.current = setTimeout(connectWs, timeout)
        }
      }

      ws.onerror = () => {
        // Abaikan error connection refused ketika WS server tidak aktif di lingkungan tertentu
        try {
          ws.close()
        } catch {}
      }
    } catch {
      // Ignore initial connection failure
    }
  }, [streamId, getWsUrl, userName, userAvatar, isBroadcaster, isStreamEnded])

  useEffect(() => {
    if (!enabled) return
    connectWs()
    return () => {
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current)
      if (pingIntervalRef.current) clearInterval(pingIntervalRef.current)
      const current = socketRef.current
      // Lepas referensi lebih dulu agar handler onclose/onmessage socket lama diabaikan
      socketRef.current = null
      if (current) {
        try {
          if (current.readyState === WebSocket.OPEN) {
            current.send(JSON.stringify({ type: 'leave', streamId }))
          }
        } catch {
          // Ignore
        }
        current.close()
      }
    }
  }, [connectWs])

  // 4. Send Message function
  const sendMessage = useCallback(
    (msgText: string, customUserName?: string) => {
      const trimmed = msgText.trim().slice(0, 300)
      if (
        !trimmed ||
        !socketRef.current ||
        socketRef.current.readyState !== WebSocket.OPEN
      ) {
        return false
      }

      const activeSender =
        (customUserName &&
        customUserName.trim() !== '' &&
        customUserName !== 'Penonton'
          ? customUserName.trim()
          : null) ||
        (userName && userName.trim() !== '' && userName !== 'Penonton'
          ? userName.trim()
          : 'Anonymous')

      socketRef.current.send(
        JSON.stringify({
          type: 'chat',
          streamId,
          payload: {
            message: trimmed,
            userName: activeSender,
            userAvatar,
          },
        })
      )
      return true
    },
    [streamId, userName, userAvatar]
  )

  // 5. Send Like function
  const sendLike = useCallback(
    (count = 1) => {
      if (socketRef.current?.readyState === WebSocket.OPEN) {
        socketRef.current.send(
          JSON.stringify({
            type: 'like',
            streamId,
            payload: { count },
          })
        )
      }
      setLikeCount((prev) => prev + count)
    },
    [streamId]
  )

  // 6. Pin / Unpin Product (Broadcaster)
  const pinProduct = useCallback(
    (product: PinnedProduct) => {
      const payload = { ...product, isBroadcaster: true }
      if (socketRef.current?.readyState === WebSocket.OPEN) {
        socketRef.current.send(
          JSON.stringify({
            type: 'pin_product',
            streamId,
            payload,
          })
        )
      }
      setPinnedProduct(product)
    },
    [streamId]
  )

  const unpinProduct = useCallback(() => {
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(
        JSON.stringify({
          type: 'unpin_product',
          streamId,
        })
      )
    }
    setPinnedProduct(null)
  }, [streamId])

  // 7. End Stream (Broadcaster)
  const endStream = useCallback(() => {
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(
        JSON.stringify({
          type: 'stream_ended',
          streamId,
        })
      )
    }
    setIsStreamEnded(true)
  }, [streamId])

  // 8. Mirror state sync (Broadcaster broadcasts mirror state to all viewers)
  const setMirror = useCallback(
    (mirrored: boolean) => {
      setIsMirrored(mirrored)
      if (socketRef.current?.readyState === WebSocket.OPEN) {
        socketRef.current.send(
          JSON.stringify({
            type: 'mirror',
            streamId,
            payload: { isMirrored: mirrored },
          })
        )
      }
    },
    [streamId]
  )

  return {
    messages,
    viewerCount,
    pinnedProduct,
    isConnected,
    isStreamEnded,
    likeCount,
    isMirrored,
    sendMessage,
    sendLike,
    pinProduct,
    unpinProduct,
    endStream,
    setMirror,
  }
}
