#!/usr/bin/env node
/**
 * Local Root Woodland room server: the same REST + WebSocket protocol as the
 * Modal deployment (server/modal_rooms.py), running the shared room rules in
 * src/online/protocol.ts. Used for local development and by the tests.
 *
 *   node server/local_rooms.mjs [port]      # default 8787
 *   open http://localhost:5173/?server=http://localhost:8787
 *
 * `createRoomsHub()` is transport-free so browser tests can drive it through
 * Playwright's request / WebSocket routing with no real network at all.
 */
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { WebSocketServer } from 'ws'
import {
  ROOM_TTL_MS,
  createRoom,
  generateCode,
  handleMessage,
  isValidCode,
  normalizeCode,
  presenceView,
  refreshPresence,
} from '../src/online/protocol.ts'

export function createRoomsHub({ now = () => Date.now() } = {}) {
  /** @type {Map<string, import('../src/online/types.ts').Room>} */
  const rooms = new Map()
  /** @type {Map<string, Set<{ clientId: string, send: (text: string) => void, close: (code?: number) => void }>>} */
  const conns = new Map()

  const liveIds = (code) => new Set([...(conns.get(code) ?? [])].map((c) => c.clientId))
  const broadcast = (code, msg) => {
    const text = JSON.stringify(msg)
    for (const c of conns.get(code) ?? []) c.send(text)
  }
  const prune = () => {
    const t = now()
    for (const [code, room] of rooms)
      if (t - room.updatedAt > ROOM_TTL_MS && !conns.get(code)?.size) rooms.delete(code)
  }

  function http(method, path, body) {
    const url = new URL(path, 'http://rooms.local')
    if (method === 'GET' && url.pathname === '/health') return { status: 200, json: { ok: true } }
    if (method === 'POST' && url.pathname === '/api/rooms') {
      prune()
      const clientId = typeof body?.clientId === 'string' ? body.clientId.slice(0, 64) : ''
      if (!clientId) return { status: 400, json: { error: 'clientId required' } }
      const code = generateCode((c) => rooms.has(c))
      const room = createRoom(code, clientId, body?.name ?? 'Player', now())
      rooms.set(code, room)
      return { status: 200, json: { code, room } }
    }
    const m = url.pathname.match(/^\/api\/rooms\/([A-Za-z]{4})$/)
    if (method === 'GET' && m) {
      const room = rooms.get(normalizeCode(m[1]))
      return room ? { status: 200, json: { room } } : { status: 404, json: { error: 'Room not found' } }
    }
    return { status: 404, json: { error: 'Not found' } }
  }

  /** Attach one socket. Returns handlers for its incoming messages and its close. */
  function connect(rawCode, clientId, send, close) {
    const code = normalizeCode(rawCode)
    const room = isValidCode(code) ? rooms.get(code) : undefined
    if (!room || !clientId) {
      send(JSON.stringify({ type: 'error', code: 'notFound', message: 'Room not found' }))
      close(4404)
      return { message() {}, close() {} }
    }
    const conn = { clientId, send, close }
    if (!conns.has(code)) conns.set(code, new Set())
    conns.get(code).add(conn)
    const changed = refreshPresence(room, liveIds(code))
    send(JSON.stringify({ type: 'snapshot', room }))
    if (changed) broadcast(code, { type: 'presence', room: presenceView(room) })
    let open = true
    return {
      message(text) {
        if (!open) return
        let msg
        try {
          msg = JSON.parse(String(text))
        } catch {
          return send(JSON.stringify({ type: 'error', code: 'badRequest', message: 'Bad JSON' }))
        }
        const out = handleMessage(room, clientId, msg, now())
        if (out.kind === 'reply') return send(JSON.stringify(out.message))
        refreshPresence(room, liveIds(code))
        broadcast(
          code,
          out.full ? { type: 'snapshot', room } : { type: 'presence', room: presenceView(room) },
        )
      },
      close() {
        if (!open) return
        open = false
        conns.get(code)?.delete(conn)
        if (refreshPresence(room, liveIds(code)))
          broadcast(code, { type: 'presence', room: presenceView(room) })
      },
    }
  }

  return { rooms, http, connect }
}

export function startRoomsServer({ port = 8787, host = '127.0.0.1', hub = createRoomsHub() } = {}) {
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
  }
  const server = createServer((req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors)
      return res.end()
    }
    let raw = ''
    req.on('data', (d) => (raw += d))
    req.on('end', () => {
      let body = null
      try {
        body = raw ? JSON.parse(raw) : null
      } catch {
        /* treated as empty */
      }
      const out = hub.http(req.method, req.url, body)
      res.writeHead(out.status, { ...cors, 'content-type': 'application/json' })
      res.end(JSON.stringify(out.json))
    })
  })
  const wss = new WebSocketServer({ noServer: true })
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://rooms.local')
    const m = url.pathname.match(/^\/ws\/([A-Za-z]+)$/)
    if (!m) return socket.destroy()
    wss.handleUpgrade(req, socket, head, (ws) => {
      const h = hub.connect(
        m[1],
        url.searchParams.get('clientId') ?? '',
        (text) => ws.readyState === ws.OPEN && ws.send(text),
        (code) => ws.close(code),
      )
      ws.on('message', (data) => h.message(data))
      ws.on('close', () => h.close())
      ws.on('error', () => h.close())
    })
  })
  return new Promise((resolveStart) => {
    server.listen(port, host, () => {
      const addr = server.address()
      resolveStart({
        url: `http://${host}:${addr.port}`,
        hub,
        close: () =>
          new Promise((r) => {
            for (const c of wss.clients) c.terminate()
            server.close(() => r())
          }),
      })
    })
  })
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.argv[2] ?? process.env.PORT ?? 8787)
  const s = await startRoomsServer({ port, host: '0.0.0.0' })
  console.log(`Root Woodland rooms listening on ${s.url.replace('0.0.0.0', 'localhost')}`)
}
