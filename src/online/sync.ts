/**
 * Turning room snapshots into the local game: optimistic writes, echo
 * detection, rebuilding a local undo history, plus the privacy and naming
 * rules each iPhone applies to the shared state.
 */
import { deserializeGame, type Action, type Faction, type GameState } from '../engine'
import { ROOM_FACTIONS, SHORT_NAME, seatDisplayName } from './protocol'
import type { Room } from './types'

export interface LocalGame {
  state: GameState
  /** The room revision `state` corresponds to (one ahead of the server while a write is in flight). */
  rev: number
}

export interface AdoptResult {
  game: LocalGame | null
  /** Whether `game` is a new value the UI should show. */
  changed: boolean
  /** Whether the in-flight write (if any) is settled: confirmed or superseded. */
  settled: boolean
}

const HISTORY_LIMIT = 60

function fingerprint(s: GameState): string {
  return JSON.stringify({ ...s, history: [], lastEvents: [] })
}

/**
 * Decide what a snapshot means for the local game.
 * - our own echo (same revision + our commit id): keep the local object (no replayed animations);
 * - an older revision while our write is in flight: keep the optimistic state;
 * - otherwise adopt the server state, rebuilding undo history when it follows on from ours.
 */
export function adoptSnapshot(
  cur: LocalGame | null,
  room: Pick<Room, 'status' | 'stateJson' | 'revision' | 'lastAction'>,
  opts: { pendingCommitId: string | null; initial?: boolean; conflict?: boolean },
): AdoptResult {
  if (room.status !== 'playing' || !room.stateJson)
    return { game: null, changed: cur !== null, settled: true }
  const pending = opts.pendingCommitId
  if (cur && !opts.conflict) {
    if (room.revision === cur.rev) {
      if (!pending) return { game: cur, changed: false, settled: true }
      if (room.lastAction?.commitId === pending) return { game: cur, changed: false, settled: true }
    } else if (room.revision < cur.rev && pending && !opts.initial) {
      return { game: cur, changed: false, settled: false }
    }
  }
  let state: GameState
  try {
    state = deserializeGame(room.stateJson)
  } catch {
    return { game: cur, changed: false, settled: true }
  }
  let history: GameState[] = []
  if (cur) {
    if (room.revision === cur.rev + 1 && !pending) {
      if (room.lastAction?.undo) {
        const fp = fingerprint(state)
        const i = cur.state.history.map(fingerprint).lastIndexOf(fp)
        history = i >= 0 ? cur.state.history.slice(0, i) : []
      } else {
        history = [...cur.state.history, { ...cur.state, history: [] }].slice(-HISTORY_LIMIT)
      }
    } else if (room.revision === cur.rev && pending && !room.lastAction?.undo) {
      // Someone else's move landed first; both started from the state at the end of our history.
      history = cur.state.history
    }
  }
  state.history = history
  return { game: { state, rev: room.revision }, changed: true, settled: true }
}

// ---------------------------------------------------------------- privacy

/** Can `viewer`'s iPhone see `owner`'s hand face up? */
export function canSeeHand(
  state: Pick<GameState, 'winner'>,
  owner: Faction,
  viewer: Faction | null,
  openHand: boolean,
): boolean {
  if (state.winner || openHand) return true
  return viewer !== null && owner === viewer
}

/** Cards of `owner` revealed to `viewer` (Codebreakers / Outrage), else null. */
export function revealedCards(
  state: Pick<GameState, 'revealed'>,
  owner: Faction,
  viewer: Faction | null,
): number[] | null {
  const r = state.revealed
  if (!r || r.owner !== owner) return null
  if (r.viewer === 'all' || (viewer !== null && r.viewer === viewer)) return r.cards
  return null
}

// ---------------------------------------------------------------- seats & names

export function roomNames(room: Pick<Room, 'seats'>): Record<Faction, string> {
  return Object.fromEntries(ROOM_FACTIONS.map((f) => [f, seatDisplayName(room, f)])) as Record<
    Faction,
    string
  >
}

export function isBotSeat(room: Pick<Room, 'seats'>, f: Faction): boolean {
  return room.seats[f]?.mode === 'bot'
}

/** In-game factions nobody controls right now (freed after a phone change). */
export function vacantFactions(room: Pick<Room, 'seats'>, order: readonly Faction[]): Faction[] {
  return order.filter((f) => room.seats[f]?.mode === 'open')
}

const VERB: Partial<Record<Action['type'], string>> = {
  move: 'Moved',
  battle: 'Battled',
  recruit: 'Recruited',
  build: 'Built',
  overwork: 'Overworked',
  craft: 'Crafted',
  endPhase: 'Ended the phase',
  addToDecree: 'Added to the Decree',
  revolt: 'Revolted',
  spreadSympathy: 'Spread Sympathy',
  mobilize: 'Mobilized',
  train: 'Trained',
  organize: 'Organized',
  explore: 'Explored',
  aid: 'Aided',
  quest: 'Quested',
  strike: 'Struck',
  repair: 'Repaired',
  slip: 'Slipped',
  ambush: 'Ambush choice',
  assignHits: 'Took hits',
  outragePay: 'Paid Outrage',
  discardCards: 'Discarded',
}

export function actionSummary(a: Action, f: Faction): string {
  const verb = VERB[a.type] ?? a.type.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())
  return `${SHORT_NAME[f]}: ${verb}`
}
