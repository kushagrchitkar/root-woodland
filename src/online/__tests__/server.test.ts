/**
 * The local room server (server/local_rooms.mjs) over real HTTP + WebSockets:
 * the same protocol the Modal deployment speaks.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error -- plain ESM server module without type declarations
import { startRoomsServer } from '../../../server/local_rooms.mjs'
import type { Room, ServerMessage } from '../types'

let server: { url: string; close: () => Promise<void> }

beforeAll(async () => {
  server = await startRoomsServer({ port: 0 })
})
afterAll(async () => {
  await server?.close()
})

function client(code: string, clientId: string) {
  const ws = new WebSocket(`${server.url.replace('http', 'ws')}/ws/${code}?clientId=${clientId}&name=x`)
  const inbox: ServerMessage[] = []
  const waiters: { test: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void }[] = []
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data)) as ServerMessage
    const w = waiters.find((x) => x.test(m))
    if (w) {
      waiters.splice(waiters.indexOf(w), 1)
      w.resolve(m)
    } else inbox.push(m)
  })
  return {
    ws,
    send: (m: object) => ws.send(JSON.stringify(m)),
    next(test: (m: ServerMessage) => boolean): Promise<ServerMessage> {
      const i = inbox.findIndex(test)
      if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]!)
      return new Promise((resolve) => waiters.push({ test, resolve }))
    },
    opened: new Promise((r) => ws.addEventListener('open', r)),
  }
}

describe('local rooms server', () => {
  it('serves health, creates and fetches rooms, 404s unknown ones', async () => {
    expect(await (await fetch(`${server.url}/health`)).json()).toEqual({ ok: true })
    const res = await fetch(`${server.url}/api/rooms`, {
      method: 'POST',
      body: JSON.stringify({ clientId: 'h', name: 'Kush' }),
    })
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
    const { code, room } = (await res.json()) as { code: string; room: Room }
    expect(code).toMatch(/^[A-HJ-NP-Z]{4}$/)
    expect(room.seats.marquise.name).toBe('Kush')
    expect((await fetch(`${server.url}/api/rooms/${code}`)).status).toBe(200)
    expect((await fetch(`${server.url}/api/rooms/QQQQ`)).status).toBe(404)
  })

  it('syncs two phones: claim, start, commit fan-out, conflict, offline + rejoin', async () => {
    const { code } = (await (
      await fetch(`${server.url}/api/rooms`, {
        method: 'POST',
        body: JSON.stringify({ clientId: 'host', name: 'Kush' }),
      })
    ).json()) as { code: string }
    const host = client(code, 'host')
    const first = await host.next((m) => m.type === 'snapshot')
    expect(first.type === 'snapshot' && first.room.seats.marquise.connected).toBe(true)

    const mom = client(code, 'mom')
    await mom.next((m) => m.type === 'snapshot')
    mom.send({ type: 'claimSeat', faction: 'eyrie', name: 'Mom' })
    await host.next((m) => m.type === 'presence' && m.room.seats.eyrie.name === 'Mom')

    host.send({ type: 'startGame', stateJson: '{"v":1}' })
    const started = await mom.next((m) => m.type === 'snapshot' && m.room.status === 'playing')
    expect(started.type === 'snapshot' && started.room.revision).toBe(1)

    mom.send({
      type: 'commit',
      expectedRevision: 1,
      stateJson: '{"v":2}',
      deciderFaction: 'eyrie',
      commitId: 'm1',
    })
    const fanned = await host.next((m) => m.type === 'snapshot' && m.room.revision === 2)
    expect(fanned.type === 'snapshot' && fanned.room.lastAction?.commitId).toBe('m1')

    host.send({ type: 'commit', expectedRevision: 1, stateJson: '{"v":3}', deciderFaction: 'marquise' })
    const conflict = await host.next((m) => m.type === 'conflict')
    expect(conflict.type === 'conflict' && conflict.room.stateJson).toBe('{"v":2}')

    mom.ws.close()
    const away = await host.next(
      (m) =>
        m.type === 'presence' && m.room.seats.eyrie.mode === 'human' && !m.room.seats.eyrie.connected,
    )
    expect(away.type).toBe('presence')

    const mom2 = client(code, 'mom')
    const back = await mom2.next((m) => m.type === 'snapshot')
    expect(back.type === 'snapshot' && back.room.revision).toBe(2)
    expect(back.type === 'snapshot' && back.room.seats.eyrie.connected).toBe(true)
    host.ws.close()
    mom2.ws.close()
  })

  it('rejects sockets for unknown rooms', async () => {
    const c = client('QQQQ', 'x')
    const m = await c.next((x) => x.type === 'error')
    expect(m).toMatchObject({ type: 'error', code: 'notFound' })
  })
})
