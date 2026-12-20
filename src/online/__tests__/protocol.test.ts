import { describe, expect, it } from 'vitest'
import {
  CODE_ALPHABET,
  WOODLAND_WORDS,
  botDriverClientId,
  canCommitFor,
  cleanName,
  createRoom,
  generateCode,
  handleMessage,
  isValidCode,
  normalizeCode,
  presenceView,
  refreshPresence,
  seatDisplayName,
} from '../protocol'
import type { Room } from '../types'

const HOST = 'host-1'
const MOM = 'mom-2'
const DAD = 'dad-3'
const STATE = '{"version":1}'

function lobby(): Room {
  const r = createRoom('FERN', HOST, 'Kush', 1000)
  refreshPresence(r, new Set([HOST]))
  return r
}

function playing(): Room {
  const r = lobby()
  handleMessage(r, MOM, { type: 'claimSeat', faction: 'eyrie', name: 'Mom' })
  refreshPresence(r, new Set([HOST, MOM]))
  expect(handleMessage(r, HOST, { type: 'startGame', stateJson: STATE })).toEqual({
    kind: 'change',
    full: true,
  })
  return r
}

describe('room codes and names', () => {
  it('uses 4 unambiguous letters (no O/0, I/1)', () => {
    expect(CODE_ALPHABET).not.toMatch(/[OI01]/)
    for (const w of WOODLAND_WORDS) expect(isValidCode(w), w).toBe(true)
    expect(new Set(WOODLAND_WORDS).size).toBe(WOODLAND_WORDS.length)
    expect(normalizeCode(' fe-rn! ')).toBe('FERN')
    expect(isValidCode('FORT')).toBe(false)
    expect(isValidCode('FER')).toBe(false)
  })

  it('prefers woodland words and falls back to random letters when they are taken', () => {
    expect(WOODLAND_WORDS).toContain(generateCode(() => false))
    const code = generateCode((c) => WOODLAND_WORDS.includes(c))
    expect(isValidCode(code)).toBe(true)
    expect(WOODLAND_WORDS).not.toContain(code)
  })

  it('cleans names', () => {
    expect(cleanName('  Grand   Ma  ')).toBe('Grand Ma')
    expect(cleanName('')).toBe('Player')
    expect(cleanName(42 as unknown as string, 'X')).toBe('X')
    expect(cleanName('a'.repeat(40))).toHaveLength(16)
  })
})

describe('lobby', () => {
  it('creates a room with the host on the Marquise, Eyrie open and two bots, private hands', () => {
    const r = createRoom('FERN', HOST, 'Kush', 5)
    expect(r.status).toBe('lobby')
    expect(r.revision).toBe(0)
    expect(r.openHand).toBe(false)
    expect(r.quickSetup).toBe(true)
    expect(r.seats.marquise).toMatchObject({ mode: 'human', name: 'Kush', clientId: HOST })
    expect(r.seats.eyrie.mode).toBe('open')
    expect(r.seats.alliance.mode).toBe('bot')
    expect(r.seats.vagabond.mode).toBe('bot')
    expect(r.stateJson).toBeNull()
  })

  it('claims, switches and releases seats', () => {
    const r = lobby()
    expect(handleMessage(r, MOM, { type: 'claimSeat', faction: 'eyrie', name: 'Mom' })).toEqual({
      kind: 'change',
      full: false,
    })
    expect(r.seats.eyrie).toMatchObject({ mode: 'human', name: 'Mom', clientId: MOM, connected: true })
    // Taken seats can't be stolen.
    const steal = handleMessage(r, DAD, { type: 'claimSeat', faction: 'eyrie', name: 'Dad' })
    expect(steal).toMatchObject({ kind: 'reply', message: { type: 'error', code: 'forbidden' } })
    // Mom switches to a freed seat, leaving Eyrie open again.
    handleMessage(r, HOST, { type: 'configureSeat', faction: 'alliance', mode: 'open' })
    handleMessage(r, MOM, { type: 'claimSeat', faction: 'alliance' })
    expect(r.seats.alliance).toMatchObject({ mode: 'human', name: 'Mom', clientId: MOM })
    expect(r.seats.eyrie.mode).toBe('open')
    expect(handleMessage(r, DAD, { type: 'releaseSeat', faction: 'alliance' })).toMatchObject({
      kind: 'reply',
    })
    handleMessage(r, MOM, { type: 'releaseSeat', faction: 'alliance' })
    expect(r.seats.alliance).toEqual({ mode: 'open', name: '', clientId: null, connected: false })
  })

  it('lets only the host configure seats and options, and protects connected players', () => {
    const r = lobby()
    handleMessage(r, MOM, { type: 'claimSeat', faction: 'eyrie', name: 'Mom' })
    refreshPresence(r, new Set([HOST, MOM]))
    expect(
      handleMessage(r, MOM, { type: 'configureSeat', faction: 'vagabond', mode: 'off' }),
    ).toMatchObject({
      message: { code: 'forbidden' },
    })
    expect(handleMessage(r, MOM, { type: 'updateOptions', openHand: true })).toMatchObject({
      message: { code: 'forbidden' },
    })
    expect(
      handleMessage(r, HOST, { type: 'configureSeat', faction: 'eyrie', mode: 'bot' }),
    ).toMatchObject({
      message: { code: 'forbidden' },
    })
    handleMessage(r, HOST, { type: 'updateOptions', openHand: true, quickSetup: false })
    expect(r.openHand).toBe(true)
    expect(r.quickSetup).toBe(false)
    // Mom's phone dies: the host can free her seat so she can claim it from another phone.
    refreshPresence(r, new Set([HOST]))
    expect(r.seats.eyrie.connected).toBe(false)
    expect(handleMessage(r, HOST, { type: 'configureSeat', faction: 'eyrie', mode: 'open' }).kind).toBe(
      'change',
    )
    expect(r.seats.eyrie.mode).toBe('open')
  })

  it('updates names on the claimed seat (and the host name)', () => {
    const r = lobby()
    handleMessage(r, HOST, { type: 'updateName', name: 'Dad' })
    expect(r.seats.marquise.name).toBe('Dad')
    expect(r.hostName).toBe('Dad')
  })

  it('needs 2 active factions and 1 seated player to start, and seats nobody claimed sit out', () => {
    const r = lobby()
    expect(handleMessage(r, MOM, { type: 'startGame', stateJson: STATE })).toMatchObject({
      message: { code: 'forbidden' },
    })
    handleMessage(r, HOST, { type: 'configureSeat', faction: 'alliance', mode: 'off' })
    handleMessage(r, HOST, { type: 'configureSeat', faction: 'vagabond', mode: 'off' })
    expect(handleMessage(r, HOST, { type: 'startGame', stateJson: STATE })).toMatchObject({
      message: { code: 'invalid' },
    })
    handleMessage(r, HOST, { type: 'releaseSeat', faction: 'marquise' })
    handleMessage(r, HOST, { type: 'configureSeat', faction: 'alliance', mode: 'bot' })
    handleMessage(r, HOST, { type: 'configureSeat', faction: 'vagabond', mode: 'bot' })
    expect(handleMessage(r, HOST, { type: 'startGame', stateJson: STATE })).toMatchObject({
      message: { message: 'At least one player needs a seat' },
    })
    handleMessage(r, HOST, { type: 'claimSeat', faction: 'marquise' })
    expect(handleMessage(r, HOST, { type: 'startGame', stateJson: STATE })).toEqual({
      kind: 'change',
      full: true,
    })
    expect(r.status).toBe('playing')
    expect(r.revision).toBe(1)
    expect(r.stateJson).toBe(STATE)
    expect(r.seats.eyrie.mode).toBe('off')
    expect(handleMessage(r, HOST, { type: 'updateOptions', openHand: true })).toMatchObject({
      message: { code: 'invalid' },
    })
  })
})

describe('playing', () => {
  it('commits from the seat owner, bumps the revision and records the last action', () => {
    const r = playing()
    const out = handleMessage(
      r,
      MOM,
      {
        type: 'commit',
        expectedRevision: 1,
        stateJson: '{"n":2}',
        deciderFaction: 'eyrie',
        summary: 'Eyrie: Built',
        commitId: 'c-1',
      },
      77,
    )
    expect(out).toEqual({ kind: 'change', full: true })
    expect(r.revision).toBe(2)
    expect(r.lastAction).toEqual({
      actorFaction: 'eyrie',
      actorName: 'Mom',
      summary: 'Eyrie: Built',
      at: 77,
      commitId: 'c-1',
    })
  })

  it('answers a stale write with a conflict carrying the current room', () => {
    const r = playing()
    handleMessage(r, HOST, {
      type: 'commit',
      expectedRevision: 1,
      stateJson: '{"n":2}',
      deciderFaction: 'marquise',
    })
    const out = handleMessage(r, MOM, {
      type: 'commit',
      expectedRevision: 1,
      stateJson: '{"n":9}',
      deciderFaction: 'eyrie',
    })
    expect(out).toEqual({ kind: 'reply', message: { type: 'conflict', room: r } })
    expect(r.stateJson).toBe('{"n":2}')
  })

  it('only lets you decide for your own seat; bots are played by the host, else the first connected human', () => {
    const r = playing()
    expect(canCommitFor(r, MOM, 'marquise')).toBe(false)
    expect(canCommitFor(r, MOM, 'eyrie')).toBe(true)
    expect(canCommitFor(r, HOST, 'alliance')).toBe(true)
    expect(canCommitFor(r, MOM, 'alliance')).toBe(false)
    expect(
      handleMessage(r, MOM, {
        type: 'commit',
        expectedRevision: 1,
        stateJson: STATE,
        deciderFaction: 'alliance',
      }),
    ).toMatchObject({
      message: { code: 'forbidden' },
    })
    // Host's phone locks: Mom takes over the bots until the host is back.
    refreshPresence(r, new Set([MOM]))
    expect(botDriverClientId(r)).toBe(MOM)
    expect(canCommitFor(r, MOM, 'alliance')).toBe(true)
    expect(canCommitFor(r, HOST, 'alliance')).toBe(false)
    refreshPresence(r, new Set([MOM, HOST]))
    expect(botDriverClientId(r)).toBe(HOST)
    refreshPresence(r, new Set())
    expect(botDriverClientId(r)).toBeNull()
  })

  it('undoes for any seated player at the current revision', () => {
    const r = playing()
    expect(
      handleMessage(r, DAD, { type: 'undo', expectedRevision: 1, stateJson: STATE }),
    ).toMatchObject({ message: { code: 'forbidden' } })
    expect(
      handleMessage(r, MOM, { type: 'undo', expectedRevision: 0, stateJson: STATE }),
    ).toMatchObject({ message: { type: 'conflict' } })
    expect(
      handleMessage(r, MOM, { type: 'undo', expectedRevision: 1, stateJson: '{"u":1}', commitId: 'u1' })
        .kind,
    ).toBe('change')
    expect(r.revision).toBe(2)
    expect(r.lastAction).toMatchObject({ undo: true, actorName: 'Mom', commitId: 'u1' })
  })

  it('keeps factions fixed mid-game but lets the host hand a vacant seat to a bot', () => {
    const r = playing()
    expect(
      handleMessage(r, HOST, { type: 'configureSeat', faction: 'eyrie', mode: 'off' }),
    ).toMatchObject({ message: { code: 'invalid' } })
    refreshPresence(r, new Set([HOST]))
    handleMessage(r, HOST, { type: 'configureSeat', faction: 'eyrie', mode: 'open' })
    expect(r.seats.eyrie.mode).toBe('open')
    // Mom rejoins from her new phone and takes her seat back.
    handleMessage(r, 'mom-new-phone', { type: 'claimSeat', faction: 'eyrie', name: 'Mom' })
    expect(r.seats.eyrie.clientId).toBe('mom-new-phone')
    expect(
      handleMessage(r, HOST, { type: 'configureSeat', faction: 'vagabond', mode: 'bot' }).kind,
    ).toBe('change')
  })

  it('returns everyone to the lobby (host only)', () => {
    const r = playing()
    expect(handleMessage(r, MOM, { type: 'returnToLobby' })).toMatchObject({
      message: { code: 'forbidden' },
    })
    handleMessage(r, HOST, { type: 'returnToLobby' })
    expect(r).toMatchObject({ status: 'lobby', stateJson: null, revision: 2, lastAction: null })
  })
})

describe('presence', () => {
  it('marks seats online/offline from live sockets and never deletes a seat', () => {
    const r = playing()
    expect(refreshPresence(r, new Set([HOST]))).toBe(true)
    expect(r.seats.eyrie).toMatchObject({ mode: 'human', clientId: MOM, connected: false })
    expect(refreshPresence(r, new Set([HOST]))).toBe(false)
    expect(seatDisplayName(r, 'eyrie')).toBe('Mom')
    expect(seatDisplayName(r, 'alliance')).toBe('Alliance Bot')
    expect('stateJson' in presenceView(r)).toBe(false)
  })

  it('answers ping with pong and rejects junk', () => {
    const r = lobby()
    expect(handleMessage(r, HOST, { type: 'ping' }, 9)).toEqual({
      kind: 'reply',
      message: { type: 'pong', at: 9 },
    })
    expect(handleMessage(r, HOST, { type: 'nope' } as never)).toMatchObject({
      message: { code: 'badRequest' },
    })
    expect(handleMessage(r, HOST, { type: 'claimSeat', faction: 'dragons' } as never)).toMatchObject({
      message: { code: 'badRequest' },
    })
  })
})
