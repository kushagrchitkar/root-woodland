/**
 * Online-room client: server URL, the persistent player identity, the saved
 * active room (so Safari reloads and lock-screen wakes rejoin on their own),
 * REST calls, invite links and a self-healing WebSocket connection.
 */
import { cleanName, isValidCode, normalizeCode } from './protocol'
import type { ClientMessage, Room, ServerMessage } from './types'

/** The deployed Modal room server. Override with VITE_ROOMS_URL or `?server=`. */
export const DEFAULT_ROOMS_URL = 'https://reveriedev-one--root-woodland-rooms-web.us-east.modal.run'
/** Where invites point when the app runs from a file (the offline HTML). */
export const PUBLIC_APP_URL = 'https://kushagrchitkar.github.io/root-woodland/'

const CLIENT_KEY = 'root-woodland:client-id:v1'
const NAME_KEY = 'root-woodland:player-name:v1'
const ROOM_KEY = 'root-woodland:room:v1'
const ACTIVE_MAX_AGE = 48 * 60 * 60 * 1000

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function trimUrl(u: string): string {
  return u.trim().replace(/\/+$/, '')
}

export function resolveServerUrl(
  search: string = typeof location === 'undefined' ? '' : location.search,
): string {
  const q = new URLSearchParams(search).get('server')
  if (q && /^https?:\/\//i.test(q)) return trimUrl(q)
  const env = (import.meta.env?.VITE_ROOMS_URL as string | undefined) ?? ''
  return trimUrl(env || DEFAULT_ROOMS_URL)
}

/** The `?room=` code in a URL, if it is a well-formed room code. */
export function roomFromSearch(search: string): string | null {
  const raw = new URLSearchParams(search).get('room')
  if (!raw) return null
  const code = normalizeCode(raw)
  return isValidCode(code) ? code : null
}

export function randomId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
      return crypto.randomUUID()
  } catch {
    /* insecure context (plain http on a LAN) */
  }
  const hex = (n: number) =>
    Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('')
  return `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`
}

export function getClientId(): string {
  const s = storage()
  const existing = s?.getItem(CLIENT_KEY)
  if (existing) return existing
  const id = randomId()
  try {
    s?.setItem(CLIENT_KEY, id)
  } catch {
    /* private mode: a fresh id per visit is fine */
  }
  return id
}

export function loadPlayerName(): string {
  return storage()?.getItem(NAME_KEY) ?? ''
}

export function savePlayerName(name: string): void {
  try {
    storage()?.setItem(NAME_KEY, name.slice(0, 16))
  } catch {
    /* ignore */
  }
}

export interface ActiveRoom {
  code: string
  serverUrl: string
  /** False after "Home (stay in room)": the home screen offers Rejoin instead of jumping back in. */
  inRoom: boolean
  savedAt: number
}

export function saveActiveRoom(room: Omit<ActiveRoom, 'savedAt'>): void {
  try {
    storage()?.setItem(ROOM_KEY, JSON.stringify({ ...room, savedAt: Date.now() }))
  } catch {
    /* ignore */
  }
}

export function loadActiveRoom(now = Date.now()): ActiveRoom | null {
  try {
    const raw = storage()?.getItem(ROOM_KEY)
    if (!raw) return null
    const r = JSON.parse(raw) as ActiveRoom
    if (!r || !isValidCode(r.code) || typeof r.serverUrl !== 'string') return null
    if (now - (r.savedAt ?? 0) > ACTIVE_MAX_AGE) return null
    return r
  } catch {
    return null
  }
}

export function clearActiveRoom(): void {
  try {
    storage()?.removeItem(ROOM_KEY)
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------- REST

export class RoomsHttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

async function request<T>(url: string, init?: RequestInit, timeoutMs = 15_000): Promise<T> {
  const ctl = typeof AbortController === 'undefined' ? null : new AbortController()
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : undefined
  let res: Response
  try {
    res = await fetch(url, { ...init, signal: ctl?.signal })
  } catch {
    throw new RoomsHttpError('Can’t reach the room server. Check your connection and try again.', 0)
  } finally {
    clearTimeout(timer)
  }
  if (res.status === 404)
    throw new RoomsHttpError('No room with that code. Check the letters and try again.', 404)
  if (!res.ok) throw new RoomsHttpError('The room server had a problem. Please try again.', res.status)
  return (await res.json()) as T
}

export function createRoomRequest(
  serverUrl: string,
  clientId: string,
  name: string,
): Promise<{ code: string; room: Room }> {
  return request(`${serverUrl}/api/rooms`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ clientId, name: cleanName(name) }),
  })
}

export function fetchRoom(serverUrl: string, code: string): Promise<{ room: Room }> {
  return request(`${serverUrl}/api/rooms/${encodeURIComponent(code)}`)
}

// ---------------------------------------------------------------- invites

export function inviteUrl(
  code: string,
  serverUrl: string,
  loc: Pick<Location, 'protocol' | 'origin' | 'pathname'> | null = typeof location === 'undefined'
    ? null
    : location,
): string {
  const base = loc && /^https?:$/.test(loc.protocol) ? loc.origin + loc.pathname : PUBLIC_APP_URL
  const params = new URLSearchParams({ room: code })
  if (trimUrl(serverUrl) !== DEFAULT_ROOMS_URL) params.set('server', serverUrl)
  return `${base}?${params.toString()}`
}

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed'

function legacyCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* fall through */
  }
  return legacyCopy(text)
}

/** iPhone: the native share sheet (Messages, WhatsApp…). Elsewhere: copy the link. */
export async function shareRoomInvite(
  code: string,
  serverUrl: string,
  preferShare = true,
): Promise<ShareResult> {
  const url = inviteUrl(code, serverUrl)
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
  if (
    preferShare &&
    touch &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    try {
      await navigator.share({
        title: 'Root Woodland',
        text: `Join my Root Woodland game! Room ${code}`,
        url,
      })
      return 'shared'
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return 'cancelled'
    }
  }
  return (await copyText(url)) ? 'copied' : 'failed'
}

// ---------------------------------------------------------------- live connection

export type ConnStatus = 'connecting' | 'connected' | 'reconnecting' | 'error' | 'closed'

export function backoffDelay(attempt: number): number {
  return Math.min(5000, 500 * 2 ** Math.max(0, attempt))
}

export function socketUrl(serverUrl: string, code: string, clientId: string, name: string): string {
  const base = trimUrl(serverUrl).replace(/^http/i, 'ws')
  const q = new URLSearchParams({ clientId, name: cleanName(name) })
  return `${base}/ws/${encodeURIComponent(code)}?${q.toString()}`
}

export interface RoomConnectionOptions {
  serverUrl: string
  code: string
  clientId: string
  name: string
  /** `initial` is true for the first message after each (re)connect: the server's fresh snapshot. */
  onMessage: (msg: ServerMessage, info: { initial: boolean }) => void
  onStatus: (status: ConnStatus) => void
  WebSocketImpl?: typeof WebSocket
  heartbeatMs?: number
}

/**
 * One room socket that keeps itself alive on iPhone Safari: exponential
 * backoff (0.5 s → 5 s), an immediate retry when the page becomes visible or
 * the network returns, a 20 s ping so mobile NATs keep the socket open, and a
 * watchdog that replaces "zombie" sockets left behind by the lock screen.
 */
export class RoomConnection {
  status: ConnStatus = 'connecting'
  private ws: WebSocket | null = null
  private attempt = 0
  private retryTimer: ReturnType<typeof setTimeout> | undefined
  private beat: ReturnType<typeof setInterval> | undefined
  private watchdog: ReturnType<typeof setTimeout> | undefined
  private lastSeen = 0
  private fresh = false
  private stopped = false
  private everConnected = false
  private readonly opts: Required<Pick<RoomConnectionOptions, 'heartbeatMs'>> & RoomConnectionOptions

  constructor(opts: RoomConnectionOptions) {
    this.opts = { heartbeatMs: 20_000, ...opts }
  }

  private onVisible = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') this.reconnectNow()
  }
  private onOnline = () => this.reconnectNow()

  start(): void {
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisible)
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.onOnline)
      window.addEventListener('pageshow', this.onVisible)
    }
    this.open()
  }

  private setStatus(s: ConnStatus) {
    if (this.status === s) return
    this.status = s
    this.opts.onStatus(s)
  }

  private open() {
    if (this.stopped) return
    clearTimeout(this.retryTimer)
    this.setStatus(this.everConnected ? 'reconnecting' : 'connecting')
    const WS = this.opts.WebSocketImpl ?? WebSocket
    let ws: WebSocket
    try {
      ws = new WS(socketUrl(this.opts.serverUrl, this.opts.code, this.opts.clientId, this.opts.name))
    } catch {
      this.scheduleRetry()
      return
    }
    this.ws = ws
    ws.onopen = () => {
      if (this.ws !== ws) return
      this.attempt = 0
      this.everConnected = true
      this.fresh = true
      this.lastSeen = Date.now()
      this.setStatus('connected')
      this.startHeartbeat()
    }
    ws.onmessage = (e) => {
      if (this.ws !== ws) return
      this.lastSeen = Date.now()
      clearTimeout(this.watchdog)
      let msg: ServerMessage
      try {
        msg = JSON.parse(String(e.data)) as ServerMessage
      } catch {
        return
      }
      if (msg.type === 'error' && msg.code === 'notFound') {
        this.fail()
      }
      const initial = this.fresh && (msg.type === 'snapshot' || msg.type === 'error')
      if (initial) this.fresh = false
      this.opts.onMessage(msg, { initial })
    }
    ws.onclose = () => {
      if (this.ws !== ws) return
      this.ws = null
      this.stopHeartbeat()
      if (!this.stopped) this.scheduleRetry()
    }
    ws.onerror = () => {
      /* onclose follows */
    }
  }

  private fail() {
    this.stopped = true
    this.teardown()
    this.setStatus('error')
  }

  private scheduleRetry() {
    if (this.stopped) return
    this.setStatus(this.everConnected ? 'reconnecting' : 'connecting')
    clearTimeout(this.retryTimer)
    this.retryTimer = setTimeout(() => this.open(), backoffDelay(this.attempt++))
  }

  private startHeartbeat() {
    this.stopHeartbeat()
    this.beat = setInterval(() => {
      if (Date.now() - this.lastSeen > this.opts.heartbeatMs * 2.25) return this.replaceSocket()
      this.send({ type: 'ping' })
    }, this.opts.heartbeatMs)
  }

  private stopHeartbeat() {
    clearInterval(this.beat)
    clearTimeout(this.watchdog)
  }

  private teardown() {
    clearTimeout(this.retryTimer)
    this.stopHeartbeat()
    const ws = this.ws
    this.ws = null
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null
      try {
        ws.close(1000)
      } catch {
        /* already gone */
      }
    }
  }

  private replaceSocket() {
    if (this.stopped) return
    this.teardown()
    this.attempt = 0
    this.open()
  }

  /** Drop the current socket and connect afresh (the server answers with a full snapshot). */
  restart(): void {
    this.replaceSocket()
  }

  /** Wake-up path (tab visible / network back): verify the socket at once, replace it if it's dead. */
  reconnectNow(): void {
    if (this.stopped) return
    const ws = this.ws
    if (ws && ws.readyState === 1) {
      this.send({ type: 'ping' })
      clearTimeout(this.watchdog)
      this.watchdog = setTimeout(() => this.replaceSocket(), 3500)
      return
    }
    if (ws && ws.readyState === 0) return
    this.replaceSocket()
  }

  /** Returns false when the socket isn't open (the caller should not assume it was delivered). */
  send(msg: ClientMessage): boolean {
    const ws = this.ws
    if (!ws || ws.readyState !== 1) return false
    try {
      ws.send(JSON.stringify(msg))
      return true
    } catch {
      return false
    }
  }

  close(): void {
    this.stopped = true
    if (typeof document !== 'undefined')
      document.removeEventListener('visibilitychange', this.onVisible)
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.onOnline)
      window.removeEventListener('pageshow', this.onVisible)
    }
    this.teardown()
    this.setStatus('closed')
  }
}
