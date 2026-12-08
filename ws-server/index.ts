import http from 'http'
import { parse as parseUrl } from 'url'
import { WebSocketServer, WebSocket } from 'ws'
import dotenv from 'dotenv'
import { parseAuthSession } from './auth'
import { roomManager, prisma } from './room-manager'
import type { WsClientSession, WsMessage } from './types'

// Load environment variables from .env in project root
dotenv.config()

const PORT = parseInt(process.env.WS_PORT || '3001', 10)
const ALLOWED_ORIGIN =
  process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

function isAllowedWsOrigin(origin?: string): boolean {
  const isProd = process.env.NODE_ENV === 'production'
  if (!origin) {
    return !isProd
  }
  try {
    const parsed = new URL(origin)
    if (isProd && parsed.protocol !== 'https:') {
      return false
    }
    const hostname = parsed.hostname.toLowerCase()
    const allowedHostnames = new Set([
      'affiliategadget.id',
      'www.affiliategadget.id',
      'affiliategadget.tech',
      'www.affiliategadget.tech',
    ])
    if (!isProd) {
      allowedHostnames.add('localhost')
      allowedHostnames.add('127.0.0.1')
    }
    try {
      allowedHostnames.add(new URL(ALLOWED_ORIGIN).hostname.toLowerCase())
    } catch {}
    return allowedHostnames.has(hostname)
  } catch {
    return false
  }
}

async function verifyBroadcasterAuth(
  authSession: Awaited<ReturnType<typeof parseAuthSession>>,
  streamId?: string
): Promise<boolean> {
  if (!authSession?.id || !streamId) return false
  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: authSession.id },
      select: { id: true, role: true, storeId: true, isActive: true },
    })
    if (!dbUser || dbUser.isActive === false) return false
    if (dbUser.role === 'SUPER_ADMIN' || dbUser.role === 'ADMIN') {
      return true
    }
    if (dbUser.role === 'STORE_ADMIN' && dbUser.storeId) {
      const stream = await prisma.liveStream.findUnique({
        where: { id: streamId },
        select: { storeId: true },
      })
      return Boolean(stream && stream.storeId === dbUser.storeId)
    }
    return false
  } catch {
    return false
  }
}

// 1. Create HTTP server for health check and WebSocket upgrade
const server = http.createServer((req, res) => {
  const reqOrigin = req.headers.origin
  if (reqOrigin && isAllowedWsOrigin(reqOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', reqOrigin)
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')

  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  if (
    req.url === '/health' ||
    req.url === '/ws/health' ||
    req.url?.startsWith('/health')
  ) {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({
        status: 'ok',
        service: 'affiliate-gadget-ws-server',
        port: PORT,
        uptime: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      })
    )
    return
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' })
  res.end('Not Found')
})

// 2. Initialize WebSocket Server (with strict 16KB payload cap against DoS)
const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 })

// Per-IP concurrent connection cap against connection & DB flood DoS
const MAX_WS_CONNS_PER_IP = 15
const activeConnectionsByIp = new Map<string, number>()

function extractWsClientIp(req: http.IncomingMessage): string {
  const realIp = req.headers['x-real-ip']
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim()
  const xff = req.headers['x-forwarded-for']
  if (typeof xff === 'string' && xff.trim()) {
    const parts = xff.split(',').map((s) => s.trim())
    return parts[parts.length - 1] || '127.0.0.1'
  }
  return req.socket.remoteAddress || '127.0.0.1'
}

// Short TTL cache (15s) of valid LIVE stream IDs to prevent arbitrary streamId DB write flooding
const liveStreamValidityCache = new Map<
  string,
  { valid: boolean; expiresAt: number }
>()

async function isValidLiveStreamId(streamId: string): Promise<boolean> {
  if (!/^[a-zA-Z0-9_-]{3,64}$/.test(streamId)) return false
  const now = Date.now()
  const cached = liveStreamValidityCache.get(streamId)
  if (cached && cached.expiresAt > now) return cached.valid
  try {
    const stream = await prisma.liveStream.findUnique({
      where: { id: streamId },
      select: { id: true, status: true },
    })
    const valid = Boolean(stream && stream.status !== 'ENDED')
    if (liveStreamValidityCache.size >= 500) {
      const oldestKey = liveStreamValidityCache.keys().next().value
      if (oldestKey) liveStreamValidityCache.delete(oldestKey)
    }
    liveStreamValidityCache.set(streamId, { valid, expiresAt: now + 15_000 })
    return valid
  } catch {
    return false
  }
}

server.on('upgrade', (request, socket, head) => {
  const origin = request.headers.origin

  // Strict hostname-based Origin check (prevents evil-affiliategadget.com bypass)
  if (!isAllowedWsOrigin(origin)) {
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n')
    socket.destroy()
    return
  }

  // Per-IP concurrent socket cap
  const clientIp = extractWsClientIp(request)
  const currentIpCount = activeConnectionsByIp.get(clientIp) || 0
  if (currentIpCount >= MAX_WS_CONNS_PER_IP) {
    socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n')
    socket.destroy()
    return
  }

  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit('connection', ws, request)
  })
})

// Helper to sanitize chat messages (anti-XSS & length limit)
function sanitizeText(input: string): string {
  if (!input) return ''
  return input
    .replace(/<[^>]*>?/gm, '') // Strip HTML tags
    .replace(/javascript:/gi, '') // Strip JS protocol
    .trim()
    .slice(0, 300) // Maximum 300 characters
}

// 3. Handle incoming WebSocket connections
wss.on('connection', async (ws: WebSocket, req: http.IncomingMessage) => {
  const clientIp = extractWsClientIp(req)
  activeConnectionsByIp.set(
    clientIp,
    (activeConnectionsByIp.get(clientIp) || 0) + 1
  )
  let ipReleased = false
  const releaseIpSlot = () => {
    if (ipReleased) return
    ipReleased = true
    const count = (activeConnectionsByIp.get(clientIp) || 1) - 1
    if (count <= 0) {
      activeConnectionsByIp.delete(clientIp)
    } else {
      activeConnectionsByIp.set(clientIp, count)
    }
  }
  let hasRecordedJoin = false

  const parsed = parseUrl(req.url || '', true)
  const query = parsed.query

  const tokenParam = typeof query.token === 'string' ? query.token : undefined
  const initialStreamId =
    typeof query.streamId === 'string' ? query.streamId : undefined
  const queryName =
    typeof query.name === 'string' ? query.name.slice(0, 50) : undefined
  const queryAvatar =
    typeof query.avatar === 'string' ? query.avatar : undefined
  const queryViewerId =
    typeof query.viewerId === 'string' ? query.viewerId : undefined
  const queryBroadcaster =
    query.broadcaster === 'true' || query.isBroadcaster === 'true'

  // Attempt to authenticate from session cookie or explicit token (wrapped safely against malformed cookies)
  let authSession: Awaited<ReturnType<typeof parseAuthSession>> = null
  try {
    authSession = await parseAuthSession(req.headers.cookie, tokenParam)
  } catch {
    authSession = null
  }

  // Security (HIGH-05): Validate initialStreamId before verifying broadcaster or joining room
  const safeInitialStreamId =
    initialStreamId && (await isValidLiveStreamId(initialStreamId))
      ? initialStreamId
      : undefined

  // Security: NEVER trust ?broadcaster=true query param alone — verify against DB session & stream ownership
  const isBroadcaster =
    queryBroadcaster && safeInitialStreamId
      ? await verifyBroadcasterAuth(authSession, safeInitialStreamId)
      : false
  const resolvedUserName =
    authSession?.name ||
    (queryName && queryName !== 'Penonton'
      ? sanitizeText(queryName).slice(0, 50)
      : 'Anonymous')

  const safeAvatar =
    authSession?.image ||
    (queryAvatar &&
    (queryAvatar.startsWith('/uploads/') || queryAvatar.startsWith('https://'))
      ? queryAvatar.slice(0, 500)
      : undefined)

  ;(ws as WebSocket & { isAlive?: boolean }).isAlive = true

  const session: WsClientSession = {
    ws,
    streamId: safeInitialStreamId,
    userId: authSession?.id,
    viewerId: queryViewerId,
    userName: resolvedUserName,
    userAvatar: safeAvatar,
    isBroadcaster,
    authorizedStreamId: isBroadcaster ? safeInitialStreamId : undefined,
    isAlive: true,
    joinedAt: Date.now(),
    lastMessageTime: 0,
    messageCountWindow: 0,
    lastLikeTime: 0,
    likeCountWindow: 0,
  }

  // Auto-join room only if initialStreamId is a valid non-ended live stream
  if (safeInitialStreamId) {
    roomManager.joinRoom(safeInitialStreamId, session)
  }

  // Handle heartbeats (pong reply)
  ws.on('pong', () => {
    session.isAlive = true
    ;(ws as WebSocket & { isAlive?: boolean }).isAlive = true
  })

  // Handle incoming client messages
  ws.on('message', async (data: Buffer | string) => {
    try {
      const rawText = data.toString()
      const msg: WsMessage = JSON.parse(rawText)

      const targetStreamId = msg.streamId || session.streamId
      if (!targetStreamId || !/^[a-zA-Z0-9_-]{3,64}$/.test(targetStreamId)) {
        return
      }

      switch (msg.type) {
        case 'join': {
          if (
            msg.payload?.viewerId &&
            typeof msg.payload.viewerId === 'string'
          ) {
            session.viewerId = msg.payload.viewerId.slice(0, 64)
          }
          // Security: Authenticated userName/userId are authoritative from JWT session.
          // Only allow guest display name customization if unauthenticated.
          if (!authSession?.id && typeof msg.payload?.userName === 'string') {
            const cleanedGuestName = sanitizeText(msg.payload.userName).slice(
              0,
              50
            )
            session.userName =
              cleanedGuestName && cleanedGuestName !== 'Penonton'
                ? cleanedGuestName
                : 'Anonymous'
          }
          if (
            !authSession?.id &&
            typeof msg.payload?.userAvatar === 'string' &&
            (msg.payload.userAvatar.startsWith('/uploads/') ||
              msg.payload.userAvatar.startsWith('https://'))
          ) {
            session.userAvatar = msg.payload.userAvatar.slice(0, 500)
          }
          // Security (HIGH-05): Validate stream existence BEFORE joining room (prevents unbounded room memory leak / DB flood)
          const validStream = await isValidLiveStreamId(targetStreamId)
          if (!validStream) {
            return
          }

          // Security: Reset broadcaster privilege when switching streams; bind authorizedStreamId strictly
          if (msg.payload?.isBroadcaster === true) {
            const verified = await verifyBroadcasterAuth(
              authSession,
              targetStreamId
            )
            session.isBroadcaster = verified
            session.authorizedStreamId = verified ? targetStreamId : undefined
          } else {
            session.isBroadcaster = false
            session.authorizedStreamId = undefined
          }

          if (!session.userName || session.userName === 'Penonton') {
            session.userName = 'Anonymous'
          }

          roomManager.joinRoom(targetStreamId, session)

          // Security: Record join comment & DB update at most ONCE per socket and ONLY for valid live streams (prevents DB flood DoS)
          if (!session.isBroadcaster && !hasRecordedJoin) {
            hasRecordedJoin = true
            {
              const joinName = session.userName || 'Anonymous'
              try {
                prisma.liveStreamComment
                  .create({
                    data: {
                      streamId: targetStreamId,
                      userName: joinName,
                      userAvatar: session.userAvatar || null,
                      message: 'bergabung ke siaran',
                      type: 'JOIN',
                      ...(session.userId ? { userId: session.userId } : {}),
                    },
                  })
                  .catch(() => {})
              } catch {}

              roomManager.broadcastToRoom(targetStreamId, {
                type: 'chat',
                streamId: targetStreamId,
                payload: {
                  id: `join-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
                  userId: session.userId,
                  userName: joinName,
                  userAvatar: session.userAvatar,
                  message: 'bergabung ke siaran',
                  type: 'JOIN',
                  createdAt: new Date().toISOString(),
                },
              })

              // Segera sinkronkan viewerCount ke PostgreSQL
              const liveViewerCount = roomManager.getViewerCount(targetStreamId)
              prisma.liveStream
                .update({
                  where: { id: targetStreamId },
                  data: { viewerCount: liveViewerCount },
                })
                .catch(() => {})
            }
          }
          break
        }

        case 'leave': {
          roomManager.leaveRoom(session)
          break
        }

        case 'chat': {
          // Security (MED-04): Require active room membership in targetStreamId before chatting
          if (session.streamId !== targetStreamId) return

          const rawMessage = msg.payload?.message || ''
          const sanitized = sanitizeText(rawMessage)
          if (!sanitized) return

          const chatSenderName =
            session.userName && session.userName !== 'Penonton'
              ? session.userName
              : 'Anonymous'
          session.userName = chatSenderName

          // Rate Limiter: Max 5 messages per 2 seconds
          const now = Date.now()
          if (now - session.lastMessageTime < 2000) {
            session.messageCountWindow += 1
            if (session.messageCountWindow > 5) {
              // Rate limit exceeded - drop message
              roomManager.sendToClient(ws, {
                type: 'system',
                streamId: targetStreamId,
                payload: {
                  error: 'RATE_LIMITED',
                  message: 'Kirim pesan terlalu cepat. Harap tunggu sebentar.',
                },
              })
              return
            }
          } else {
            session.lastMessageTime = now
            session.messageCountWindow = 1
          }

          // Persist comment to PostgreSQL
          let savedComment: any = null
          try {
            const commentPayload: any = {
              streamId: targetStreamId,
              userName: session.userName,
              userAvatar: session.userAvatar || null,
              message: sanitized,
              type: 'CHAT',
            }
            if (session.userId) {
              commentPayload.userId = session.userId
            }
            savedComment = await prisma.liveStreamComment.create({
              data: commentPayload,
            })
          } catch {
            // Fallback object if database insert temporarily fails
            savedComment = {
              id: `temp-${Date.now()}`,
              userName: session.userName,
              userAvatar: session.userAvatar,
              message: sanitized,
              createdAt: new Date().toISOString(),
            }
          }

          // Broadcast to everyone in the room
          roomManager.broadcastToRoom(targetStreamId, {
            type: 'chat',
            streamId: targetStreamId,
            payload: {
              id: savedComment.id,
              userId: session.userId,
              userName: session.userName,
              userAvatar: session.userAvatar,
              message: sanitized,
              createdAt: savedComment.createdAt,
            },
          })
          break
        }

        case 'like': {
          // Security (MED-04): Require active room membership & isolated like rate-limit counter
          if (session.streamId !== targetStreamId) return

          // Security: Clamp like count (1..10) & throttle bursts
          const rawCount =
            typeof msg.payload?.count === 'number' &&
            Number.isFinite(msg.payload.count)
              ? Math.floor(msg.payload.count)
              : 1
          const count = Math.max(1, Math.min(10, rawCount))

          const now = Date.now()
          const lastLike = session.lastLikeTime || 0
          if (now - lastLike < 1000) {
            session.likeCountWindow = (session.likeCountWindow || 0) + 1
            if (session.likeCountWindow > 10) return
          } else {
            session.lastLikeTime = now
            session.likeCountWindow = 1
          }

          roomManager.recordLike(targetStreamId, count)

          // Broadcast like animation to all viewers
          roomManager.broadcastToRoom(targetStreamId, {
            type: 'like',
            streamId: targetStreamId,
            payload: { count, userId: session.userId },
          })
          break
        }

        case 'mirror': {
          // Security (HIGH-05): Strictly bind broadcaster authorization to targetStreamId
          if (
            !session.isBroadcaster ||
            session.authorizedStreamId !== targetStreamId
          )
            return
          const isMirrored = Boolean(msg.payload?.isMirrored)
          roomManager.setMirrorState(targetStreamId, isMirrored)
          break
        }

        case 'pin_product': {
          // Security (HIGH-05): Strictly server-verified broadcaster bound to targetStreamId
          if (
            !session.isBroadcaster ||
            session.authorizedStreamId !== targetStreamId
          ) {
            roomManager.sendToClient(ws, {
              type: 'system',
              streamId: targetStreamId,
              payload: {
                error: 'UNAUTHORIZED',
                message: 'Hanya host yang dapat menyematkan produk.',
              },
            })
            return
          }

          roomManager.setPinnedProduct(targetStreamId, msg.payload)
          break
        }

        case 'unpin_product': {
          // Security (HIGH-05): Strictly server-verified broadcaster bound to targetStreamId
          if (
            !session.isBroadcaster ||
            session.authorizedStreamId !== targetStreamId
          )
            return
          roomManager.setPinnedProduct(targetStreamId, null)
          break
        }

        case 'stream_ended': {
          // Security (HIGH-05): Broadcaster / Admin strictly bound to targetStreamId
          if (
            !session.isBroadcaster ||
            session.authorizedStreamId !== targetStreamId
          )
            return

          roomManager.broadcastToRoom(targetStreamId, {
            type: 'stream_ended',
            streamId: targetStreamId,
          })

          try {
            await prisma.liveStream.update({
              where: { id: targetStreamId },
              data: {
                status: 'ENDED',
                endedAt: new Date(),
              },
            })
          } catch {
            // Stream record may already be updated
          }
          break
        }

        case 'ping': {
          roomManager.sendToClient(ws, {
            type: 'pong',
            streamId: targetStreamId,
          })
          break
        }

        default:
          break
      }
    } catch (err) {
      // Invalid JSON payload received
    }
  })

  // Handle client disconnect
  ws.on('close', () => {
    releaseIpSlot()
    roomManager.leaveRoom(session)
  })

  ws.on('error', () => {
    releaseIpSlot()
    roomManager.leaveRoom(session)
  })
})

// 4. Heartbeat interval to terminate stale or zombie connections
const heartbeatInterval = setInterval(() => {
  wss.clients.forEach((ws) => {
    const client = ws as WebSocket & { isAlive?: boolean }
    if (client.isAlive === false) {
      return ws.terminate()
    }
    client.isAlive = false
    ws.ping()
  })
}, 30000)

wss.on('close', () => {
  clearInterval(heartbeatInterval)
  roomManager.destroy()
})

// Start standalone server
server.listen(PORT, () => {
  console.log(
    `🚀 Standalone Live Stream WebSocket Server running on port ${PORT}`
  )
  console.log(`🔗 WS endpoint: ws://localhost:${PORT}`)
  console.log(`🩺 Health check: http://localhost:${PORT}/health`)
})

export default server
