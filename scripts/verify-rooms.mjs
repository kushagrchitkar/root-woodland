#!/usr/bin/env node
/**
 * End-to-end check of a running room server with two "iPhones":
 *
 *   node scripts/verify-rooms.mjs https://reveriedev-one--root-woodland-rooms-web.us-east.modal.run
 *   node scripts/verify-rooms.mjs            # starts the local server on a free port
 *
 * Creates a room, joins a second client, claims seats, starts, commits a move,
 * checks the conflict path and presence on disconnect, then reconnects.
 */
import assert from 'node:assert/strict'

let url = process.argv[2]
let local = null
if (!url) {
  const { startRoomsServer } = await import('../server/local_rooms.mjs')
  local = await startRoomsServer({ port: 0 })
  url = local.url
}
url = url.replace(/\/+$/, '')
const wsBase = url.replace(/^http/, 'ws')
const t0 = Date.now()
const log = (...a) => console.log(`[${String(Date.now() - t0).padStart(5)}ms]`, ...a)

function client(code, clientId, name) {
  const ws = new WebSocket(`${wsBase}/ws/${code}?clientId=${clientId}&name=${encodeURIComponent(name)}`)
  const inbox = []
  const waiters = []
  ws.addEventListener('message', (e) => {
    const msg = JSON.parse(String(e.data))
    inbox.push(msg)
    for (const w of [...waiters])
      if (w.test(msg)) (waiters.splice(waiters.indexOf(w), 1), w.resolve(msg))
  })
  const next = (test, label, ms = 10_000) => {
    const hit = inbox.find(test)
    if (hit) {
      inbox.splice(inbox.indexOf(hit), 1)
      return Promise.resolve(hit)
    }
    return new Promise((resolve, reject) => {
      const w = {
        test,
        resolve: (m) => (clearTimeout(timer), inbox.splice(inbox.indexOf(m), 1), resolve(m)),
      }
      const timer = setTimeout(() => reject(new Error(`timeout waiting for ${label}`)), ms)
      waiters.push(w)
    })
  }
  const send = (m) => ws.send(JSON.stringify(m))
  const opened = new Promise(
    (r, j) => (ws.addEventListener('open', r), ws.addEventListener('error', j)),
  )
  return { ws, next, send, opened, clear: () => inbox.splice(0) }
}

const health = await fetch(`${url}/health`)
assert.equal(health.status, 200)
assert.deepEqual(await health.json(), { ok: true })
log('GET /health 200')

const res = await fetch(`${url}/api/rooms`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ clientId: 'verify-host', name: 'Kush' }),
})
assert.equal(res.status, 200)
const { code, room } = await res.json()
assert.match(code, /^[A-HJ-NP-Z]{4}$/)
assert.equal(room.seats.marquise.clientId, 'verify-host')
assert.equal(room.openHand, false)
log('POST /api/rooms ->', code)

const got = await fetch(`${url}/api/rooms/${code.toLowerCase()}`)
assert.equal(got.status, 200)
assert.equal((await fetch(`${url}/api/rooms/QQQQ`)).status, 404)

const host = client(code, 'verify-host', 'Kush')
await host.opened
let m = await host.next((x) => x.type === 'snapshot', 'host snapshot')
assert.equal(m.room.seats.marquise.connected, true)
log('host connected, snapshot received')

const mom = client(code, 'verify-mom', 'Mom')
await mom.opened
await mom.next((x) => x.type === 'snapshot', 'mom snapshot')
mom.send({ type: 'claimSeat', faction: 'eyrie', name: 'Mom' })
m = await host.next(
  (x) => x.type === 'presence' && x.room.seats.eyrie.mode === 'human',
  'eyrie claimed',
)
assert.equal(m.room.seats.eyrie.name, 'Mom')
assert.equal(m.room.seats.eyrie.connected, true)
assert.equal(m.room.stateJson, undefined)
log('mom claimed Eyrie; host saw presence')

mom.send({ type: 'configureSeat', faction: 'alliance', mode: 'off' })
m = await mom.next((x) => x.type === 'error', 'host-only error')
assert.equal(m.code, 'forbidden')
host.send({ type: 'configureSeat', faction: 'vagabond', mode: 'off' })
await mom.next((x) => x.type === 'presence' && x.room.seats.vagabond.mode === 'off', 'vagabond off')
log('host-only seat config enforced')

const fakeState = JSON.stringify({ version: 1, note: 'verify', n: 0 })
host.send({ type: 'startGame', stateJson: fakeState })
m = await mom.next((x) => x.type === 'snapshot' && x.room.status === 'playing', 'game start')
assert.equal(m.room.revision, 1)
assert.equal(m.room.stateJson, fakeState)
log('game started (revision 1) and broadcast to mom')

const tSend = Date.now()
mom.send({ type: 'commit', expectedRevision: 1, stateJson: fakeState, deciderFaction: 'marquise' })
m = await mom.next((x) => x.type === 'error', 'not your faction')
assert.equal(m.code, 'forbidden')
host.send({
  type: 'commit',
  expectedRevision: 1,
  stateJson: '{"n":1}',
  deciderFaction: 'marquise',
  summary: 'Build',
  commitId: 'c1',
})
m = await mom.next((x) => x.type === 'snapshot' && x.room.revision === 2, 'commit broadcast')
log(`host commit fanned out to mom in ${Date.now() - tSend}ms (incl. a rejected commit round-trip)`)
assert.equal(m.room.lastAction.commitId, 'c1')
assert.equal(m.room.lastAction.actorName, 'Kush')

const t2 = Date.now()
host.send({
  type: 'commit',
  expectedRevision: 2,
  stateJson: '{"n":2}',
  deciderFaction: 'alliance',
  summary: 'bot',
})
await mom.next((x) => x.type === 'snapshot' && x.room.revision === 3, 'bot commit')
log(`bot commit by host fanned out in ${Date.now() - t2}ms`)

mom.send({ type: 'commit', expectedRevision: 2, stateJson: '{"n":9}', deciderFaction: 'eyrie' })
m = await mom.next((x) => x.type === 'conflict', 'conflict')
assert.equal(m.room.revision, 3)
log('stale commit -> conflict with current room')

const tp = Date.now()
host.send({ type: 'ping' })
await host.next((x) => x.type === 'pong', 'pong')
log(`ping round-trip ${Date.now() - tp}ms (network baseline)`)

host.clear()
mom.ws.close()
m = await host.next(
  (x) => x.type === 'presence' && x.room.seats.eyrie.mode === 'human' && !x.room.seats.eyrie.connected,
  'mom offline',
)
assert.equal(m.room.seats.eyrie.mode, 'human')
log('mom disconnected -> seat kept, marked offline')

const mom2 = client(code, 'verify-mom', 'Mom')
await mom2.opened
m = await mom2.next((x) => x.type === 'snapshot', 'rejoin snapshot')
assert.equal(m.room.revision, 3)
assert.equal(m.room.seats.eyrie.connected, true)
log('mom rejoined -> full snapshot at revision 3')

host.send({ type: 'returnToLobby' })
await mom2.next((x) => x.type === 'snapshot' && x.room.status === 'lobby', 'back to lobby')
log('host returned everyone to the lobby')

const bad = client('QQQQ', 'verify-x', 'X')
m = await bad.next((x) => x.type === 'error', 'not found')
assert.equal(m.code, 'notFound')
log('unknown room -> notFound')

host.ws.close()
mom2.ws.close()
bad.ws.close()
await local?.close()
console.log(`\nAll room checks passed against ${url}`)
