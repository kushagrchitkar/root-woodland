/**
 * The room rules, as pure functions over a Room. The local Node server
 * (server/local_rooms.mjs) runs exactly this code; server/modal_rooms.py is a
 * line-for-line port of it. Only type imports here, so Node can strip types
 * and load the file directly.
 */
import type { Faction } from '../engine'
import type { ClientMessage, HostSeatMode, Room, Seat, ServerMessage } from './types'

export const ROOM_FACTIONS: readonly Faction[] = ['marquise', 'eyrie', 'alliance', 'vagabond']
/** Letters that can't be mistaken for digits: no 0/O or 1/I. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
export const ROOM_TTL_MS = 48 * 60 * 60 * 1000
export const MAX_STATE_BYTES = 2_000_000
export const MAX_NAME_LENGTH = 16

export const SHORT_NAME: Record<Faction, string> = {
  marquise: 'Cats',
  eyrie: 'Eyrie',
  alliance: 'Alliance',
  vagabond: 'Vagabond',
}

/** Memorable codes first; none use O or I so nobody confuses them with 0 or 1. */
export const WOODLAND_WORDS: readonly string[] = [
  'FERN',
  'BARK',
  'DEER',
  'HAWK',
  'LEAF',
  'FAWN',
  'HARE',
  'WREN',
  'LARK',
  'BEAR',
  'DALE',
  'GLEN',
  'VALE',
  'TERN',
  'SWAN',
  'DUSK',
  'MUSK',
  'HUSK',
  'NEST',
  'FLAX',
  'BURR',
  'CUBS',
  'PAWS',
  'TUSK',
  'ELKS',
  'YEWS',
  'KELP',
  'SAGE',
  'RUSH',
  'REED',
  'SEED',
  'HERB',
  'BEAN',
  'PEAR',
  'PLUM',
  'MEAD',
  'HAZE',
  'GALE',
  'LYNX',
  'STAG',
  'BUCK',
  'DUCK',
  'TEAL',
  'WASP',
  'GNAT',
  'SLUG',
  'CRAG',
  'PEAK',
  'LAKE',
  'TREE',
  'PATH',
  'GRUB',
  'DEWY',
  'MULE',
  'RAMS',
  'BEES',
  'HEMP',
  'MAST',
  'PUCK',
  'SUNS',
]

export function normalizeCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 4)
}

export function isValidCode(code: string): boolean {
  return code.length === 4 && [...code].every((ch) => CODE_ALPHABET.includes(ch))
}

export function generateCode(
  taken: (code: string) => boolean,
  random: () => number = Math.random,
): string {
  const words = WOODLAND_WORDS.filter((w) => !taken(w))
  if (words.length) return words[Math.floor(random() * words.length)]!
  for (let i = 0; i < 10_000; i++) {
    let code = ''
    for (let j = 0; j < 4; j++) code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)]
    if (!taken(code)) return code
  }
  throw new Error('No free room codes')
}

export function cleanName(name: unknown, fallback = 'Player'): string {
  const n = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH) : ''
  return n || fallback
}

function emptySeat(mode: Seat['mode']): Seat {
  return { mode, name: '', clientId: null, connected: false }
}

export function createRoom(code: string, clientId: string, name: string, now = Date.now()): Room {
  const host = cleanName(name)
  return {
    code,
    hostClientId: clientId,
    hostName: host,
    hostConnected: false,
    status: 'lobby',
    revision: 0,
    openHand: false,
    quickSetup: true,
    seats: {
      marquise: { mode: 'human', name: host, clientId, connected: false },
      eyrie: emptySeat('open'),
      alliance: emptySeat('bot'),
      vagabond: emptySeat('bot'),
    },
    stateJson: null,
    lastAction: null,
    createdAt: now,
    updatedAt: now,
  }
}

export function seatOf(room: Pick<Room, 'seats'>, clientId: string | null): Faction | null {
  if (!clientId) return null
  return (
    ROOM_FACTIONS.find((f) => room.seats[f].mode === 'human' && room.seats[f].clientId === clientId) ??
    null
  )
}

export function seatDisplayName(room: Pick<Room, 'seats'>, f: Faction): string {
  const s = room.seats[f]
  if (s.mode === 'bot') return `${SHORT_NAME[f]} Bot`
  if (s.mode === 'human') return s.name || SHORT_NAME[f]
  return SHORT_NAME[f]
}

/** Recompute every seat's `connected` flag from the set of client ids with a live socket. */
export function refreshPresence(room: Room, live: ReadonlySet<string>): boolean {
  let changed = false
  for (const f of ROOM_FACTIONS) {
    const s = room.seats[f]
    const on = s.mode === 'human' && !!s.clientId && live.has(s.clientId)
    if (s.connected !== on) {
      s.connected = on
      changed = true
    }
  }
  const host = live.has(room.hostClientId)
  if (room.hostConnected !== host) {
    room.hostConnected = host
    changed = true
  }
  return changed
}

/** Who plays the bots: the host, or the first connected human while the host is away. */
export function botDriverClientId(
  room: Pick<Room, 'seats' | 'hostClientId' | 'hostConnected'>,
): string | null {
  if (room.hostConnected) return room.hostClientId
  for (const f of ROOM_FACTIONS) {
    const s = room.seats[f]
    if (s.mode === 'human' && s.connected && s.clientId) return s.clientId
  }
  return null
}

export function canCommitFor(room: Room, clientId: string, faction: Faction): boolean {
  const s = room.seats[faction]
  if (!s) return false
  if (s.mode === 'human') return s.clientId === clientId
  if (s.mode === 'bot') return botDriverClientId(room) === clientId
  return false
}

export function lobbyCounts(room: Pick<Room, 'seats'>): {
  active: number
  humans: number
  open: number
} {
  let active = 0
  let humans = 0
  let open = 0
  for (const f of ROOM_FACTIONS) {
    const m = room.seats[f].mode
    if (m === 'human' || m === 'bot') active++
    if (m === 'human') humans++
    if (m === 'open') open++
  }
  return { active, humans, open }
}

export function presenceView(room: Room): Omit<Room, 'stateJson'> {
  const { stateJson: _omit, ...rest } = room
  return rest
}

/**
 * What the server does with one message:
 * - `reply`: send only to the sender, room unchanged;
 * - `change`: the room was updated in place; broadcast a full snapshot (`full`) or a presence update.
 */
export type Outcome = { kind: 'reply'; message: ServerMessage } | { kind: 'change'; full: boolean }

const err = (code: 'forbidden' | 'invalid' | 'badRequest', message: string): Outcome => ({
  kind: 'reply',
  message: { type: 'error', code, message },
})

function isFaction(x: unknown): x is Faction {
  return typeof x === 'string' && (ROOM_FACTIONS as readonly string[]).includes(x)
}

function validState(x: unknown): x is string {
  return typeof x === 'string' && x.length > 2 && x.length <= MAX_STATE_BYTES
}

export function handleMessage(
  room: Room,
  clientId: string,
  msg: ClientMessage,
  now = Date.now(),
): Outcome {
  const isHost = clientId === room.hostClientId
  const touch = (full: boolean): Outcome => {
    room.updatedAt = now
    return { kind: 'change', full }
  }
  switch (msg?.type) {
    case 'ping':
      return { kind: 'reply', message: { type: 'pong', at: now } }

    case 'claimSeat': {
      if (!isFaction(msg.faction)) return err('badRequest', 'Unknown seat')
      const seat = room.seats[msg.faction]
      const mine = seatOf(room, clientId)
      if (seat.mode === 'human' && seat.clientId === clientId) {
        if (msg.name !== undefined) seat.name = cleanName(msg.name, seat.name || 'Player')
        return touch(false)
      }
      if (seat.mode !== 'open') return err('forbidden', 'That seat is not open')
      const name = cleanName(msg.name, mine ? room.seats[mine].name : isHost ? room.hostName : 'Player')
      if (mine) room.seats[mine] = emptySeat('open')
      room.seats[msg.faction] = { mode: 'human', name, clientId, connected: true }
      if (isHost) room.hostName = name
      return touch(false)
    }

    case 'releaseSeat': {
      if (!isFaction(msg.faction)) return err('badRequest', 'Unknown seat')
      const seat = room.seats[msg.faction]
      if (seat.mode !== 'human' || seat.clientId !== clientId) return err('forbidden', 'Not your seat')
      room.seats[msg.faction] = emptySeat('open')
      return touch(false)
    }

    case 'configureSeat': {
      if (!isHost) return err('forbidden', 'Only the host can change seats')
      if (!isFaction(msg.faction)) return err('badRequest', 'Unknown seat')
      const mode = msg.mode as HostSeatMode
      if (mode !== 'open' && mode !== 'bot' && mode !== 'off')
        return err('badRequest', 'Unknown seat mode')
      const seat = room.seats[msg.faction]
      if (room.status === 'playing' && (mode === 'off' || seat.mode === 'off'))
        return err('invalid', 'Factions can’t join or leave mid-game')
      if (seat.mode === 'human' && seat.connected && seat.clientId !== clientId)
        return err('forbidden', 'That player is still connected')
      if (seat.mode === mode) return touch(false)
      room.seats[msg.faction] = emptySeat(mode)
      return touch(false)
    }

    case 'updateOptions': {
      if (!isHost) return err('forbidden', 'Only the host can change options')
      if (room.status !== 'lobby') return err('invalid', 'Options are set in the lobby')
      if (typeof msg.openHand === 'boolean') room.openHand = msg.openHand
      if (typeof msg.quickSetup === 'boolean') room.quickSetup = msg.quickSetup
      return touch(false)
    }

    case 'updateName': {
      const f = seatOf(room, clientId)
      const name = cleanName(msg.name, f ? room.seats[f].name : 'Player')
      if (f) room.seats[f].name = name
      if (isHost) room.hostName = name
      return touch(false)
    }

    case 'startGame': {
      if (!isHost) return err('forbidden', 'Only the host can start')
      if (room.status !== 'lobby') return err('invalid', 'The game has already started')
      if (!validState(msg.stateJson)) return err('badRequest', 'Bad game state')
      const { active, humans } = lobbyCounts(room)
      if (active < 2) return err('invalid', 'Pick at least 2 factions')
      if (humans < 1) return err('invalid', 'At least one player needs a seat')
      for (const f of ROOM_FACTIONS) if (room.seats[f].mode === 'open') room.seats[f] = emptySeat('off')
      room.status = 'playing'
      room.revision = 1
      room.stateJson = msg.stateJson
      const hf = seatOf(room, clientId)
      room.lastAction = {
        actorFaction: hf,
        actorName: room.hostName,
        summary: 'Started the game',
        at: now,
      }
      return touch(true)
    }

    case 'commit': {
      if (room.status !== 'playing') return err('invalid', 'No game in progress')
      if (!validState(msg.stateJson) || !isFaction(msg.deciderFaction))
        return err('badRequest', 'Bad move')
      if (msg.expectedRevision !== room.revision)
        return { kind: 'reply', message: { type: 'conflict', room } }
      if (!canCommitFor(room, clientId, msg.deciderFaction))
        return err('forbidden', 'Not your turn to decide')
      room.revision += 1
      room.stateJson = msg.stateJson
      room.lastAction = {
        actorFaction: msg.deciderFaction,
        actorName: seatDisplayName(room, msg.deciderFaction),
        summary: typeof msg.summary === 'string' ? msg.summary.slice(0, 120) : '',
        at: now,
        commitId: typeof msg.commitId === 'string' ? msg.commitId.slice(0, 64) : null,
      }
      return touch(true)
    }

    case 'undo': {
      if (room.status !== 'playing') return err('invalid', 'No game in progress')
      if (!validState(msg.stateJson)) return err('badRequest', 'Bad undo')
      if (msg.expectedRevision !== room.revision)
        return { kind: 'reply', message: { type: 'conflict', room } }
      const f = seatOf(room, clientId)
      if (!isHost && !f) return err('forbidden', 'Only players can undo')
      room.revision += 1
      room.stateJson = msg.stateJson
      room.lastAction = {
        actorFaction: f,
        actorName: f ? seatDisplayName(room, f) : room.hostName,
        summary: 'Undo',
        at: now,
        commitId: typeof msg.commitId === 'string' ? msg.commitId.slice(0, 64) : null,
        undo: true,
      }
      return touch(true)
    }

    case 'returnToLobby': {
      if (!isHost) return err('forbidden', 'Only the host can do that')
      room.status = 'lobby'
      room.stateJson = null
      room.revision += 1
      room.lastAction = null
      return touch(true)
    }

    default:
      return err('badRequest', 'Unknown message')
  }
}
