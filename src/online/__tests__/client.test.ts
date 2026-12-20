// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_ROOMS_URL,
  PUBLIC_APP_URL,
  RoomConnection,
  backoffDelay,
  clearActiveRoom,
  getClientId,
  inviteUrl,
  loadActiveRoom,
  resolveServerUrl,
  roomFromSearch,
  saveActiveRoom,
  shareRoomInvite,
  socketUrl,
  type ConnStatus,
} from '../client'
import type { ServerMessage } from '../types'

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('urls & identity', () => {
  it('picks the server from ?server=, else the deployed default', () => {
    expect(resolveServerUrl('')).toBe(DEFAULT_ROOMS_URL)
    expect(resolveServerUrl('?server=http://127.0.0.1:8787/')).toBe('http://127.0.0.1:8787')
    expect(resolveServerUrl('?server=javascript:alert(1)')).toBe(DEFAULT_ROOMS_URL)
    expect(DEFAULT_ROOMS_URL).toMatch(/^https:\/\/.+\.modal\.run$/)
  })

  it('reads ?room= invite codes', () => {
    expect(roomFromSearch('?room=fern')).toBe('FERN')
    expect(roomFromSearch('?room=F0RN')).toBeNull()
    expect(roomFromSearch('')).toBeNull()
  })

  it('builds invite links for the current page, the public site from a file, and keeps a custom server', () => {
    const pages = {
      protocol: 'https:',
      origin: 'https://kushagrchitkar.github.io',
      pathname: '/root-woodland/',
    }
    expect(inviteUrl('FERN', DEFAULT_ROOMS_URL, pages)).toBe(
      'https://kushagrchitkar.github.io/root-woodland/?room=FERN',
    )
    expect(
      inviteUrl('FERN', DEFAULT_ROOMS_URL, {
        protocol: 'file:',
        origin: 'null',
        pathname: '/x/Root-Woodland.html',
      }),
    ).toBe(`${PUBLIC_APP_URL}?room=FERN`)
    expect(inviteUrl('FERN', 'http://192.168.1.4:8787', pages)).toBe(
      'https://kushagrchitkar.github.io/root-woodland/?room=FERN&server=http%3A%2F%2F192.168.1.4%3A8787',
    )
    expect(socketUrl('https://x.modal.run/', 'FERN', 'id-1', 'Mom')).toBe(
      'wss://x.modal.run/ws/FERN?clientId=id-1&name=Mom',
    )
  })

  it('keeps a stable client id and the active room across reloads (48h)', () => {
    const id = getClientId()
    expect(id).toMatch(/^[\w-]{20,}$/)
    expect(getClientId()).toBe(id)
    saveActiveRoom({ code: 'FERN', serverUrl: DEFAULT_ROOMS_URL, inRoom: true })
    expect(loadActiveRoom()).toMatchObject({ code: 'FERN', inRoom: true })
    expect(loadActiveRoom(Date.now() + 49 * 3600_000)).toBeNull()
    clearActiveRoom()
    expect(loadActiveRoom()).toBeNull()
  })

  it('backs off 0.5s → 5s', () => {
    expect([0, 1, 2, 3, 4, 9].map(backoffDelay)).toEqual([500, 1000, 2000, 4000, 5000, 5000])
  })

  it('shares with the iPhone share sheet, else copies the link', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const share = vi.fn(async () => {})
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    expect(await shareRoomInvite('FERN', DEFAULT_ROOMS_URL)).toBe('shared')
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({ url: expect.stringContaining('?room=FERN') }),
    )
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    expect(await shareRoomInvite('FERN', DEFAULT_ROOMS_URL, false)).toBe('copied')
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('?room=FERN'))
    Reflect.deleteProperty(navigator, 'share')
  })
})

class FakeSocket {
  static all: FakeSocket[] = []
  readyState = 0
  sent: string[] = []
  onopen: (() => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(readonly url: string) {
    FakeSocket.all.push(this)
  }
  send(t: string) {
    this.sent.push(t)
  }
  close() {
    this.readyState = 3
  }
  open() {
    this.readyState = 1
    this.onopen?.()
  }
  receive(m: ServerMessage) {
    this.onmessage?.({ data: JSON.stringify(m) })
  }
  drop() {
    this.readyState = 3
    this.onclose?.()
  }
}

describe('RoomConnection', () => {
  function connect() {
    FakeSocket.all = []
    const statuses: ConnStatus[] = []
    const got: { msg: ServerMessage; initial: boolean }[] = []
    const c = new RoomConnection({
      serverUrl: 'https://rooms.test',
      code: 'FERN',
      clientId: 'me',
      name: 'Kush',
      onMessage: (msg, { initial }) => got.push({ msg, initial }),
      onStatus: (s) => statuses.push(s),
      WebSocketImpl: FakeSocket as unknown as typeof WebSocket,
    })
    c.start()
    return { c, statuses, got }
  }

  it('reconnects with backoff, flags the first snapshot of each connection and pings every 20s', () => {
    vi.useFakeTimers()
    const { c, statuses, got } = connect()
    const ws = FakeSocket.all[0]!
    expect(ws.url).toBe('wss://rooms.test/ws/FERN?clientId=me&name=Kush')
    ws.open()
    expect(c.status).toBe('connected')
    ws.receive({ type: 'pong', at: 1 })
    ws.receive({ type: 'conflict', room: {} as never })
    expect(got.map((g) => g.initial)).toEqual([false, false])
    vi.advanceTimersByTime(20_000)
    expect(ws.sent).toContain('{"type":"ping"}')
    ws.drop()
    expect(c.status).toBe('reconnecting')
    vi.advanceTimersByTime(499)
    expect(FakeSocket.all).toHaveLength(1)
    vi.advanceTimersByTime(1)
    const ws2 = FakeSocket.all[1]!
    ws2.drop()
    vi.advanceTimersByTime(999)
    expect(FakeSocket.all).toHaveLength(2)
    vi.advanceTimersByTime(1)
    const ws3 = FakeSocket.all[2]!
    ws3.open()
    ws3.receive({ type: 'snapshot', room: {} as never })
    expect(got.at(-1)!.initial).toBe(true)
    expect(statuses).toEqual(['connected', 'reconnecting', 'connected'])
    expect(c.send({ type: 'ping' })).toBe(true)
    c.close()
    expect(c.status).toBe('closed')
    expect(c.send({ type: 'ping' })).toBe(false)
  })

  it('reconnects at once when the iPhone wakes, and replaces a silent zombie socket', () => {
    vi.useFakeTimers()
    const { c } = connect()
    FakeSocket.all[0]!.open()
    // Woken from the lock screen: probe with a ping; no answer → new socket.
    document.dispatchEvent(new Event('visibilitychange'))
    expect(FakeSocket.all[0]!.sent).toContain('{"type":"ping"}')
    vi.advanceTimersByTime(3600)
    expect(FakeSocket.all).toHaveLength(2)
    // A dead socket + network back: reconnect immediately, no backoff wait.
    FakeSocket.all[1]!.drop()
    window.dispatchEvent(new Event('online'))
    expect(FakeSocket.all).toHaveLength(3)
    c.close()
  })

  it('stops for good when the room does not exist', () => {
    vi.useFakeTimers()
    const { c, got } = connect()
    const ws = FakeSocket.all[0]!
    ws.open()
    ws.receive({ type: 'error', code: 'notFound', message: 'Room not found' })
    expect(c.status).toBe('error')
    expect(got[0]!.msg.type).toBe('error')
    vi.advanceTimersByTime(30_000)
    expect(FakeSocket.all).toHaveLength(1)
  })
})
