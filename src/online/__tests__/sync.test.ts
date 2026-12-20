import { describe, expect, it } from 'vitest'
import {
  chooseBotAction,
  createGame,
  serializeGame,
  tryApplyAction,
  undoLastAction,
  type GameState,
} from '../../engine'
import { createRoom } from '../protocol'
import {
  actionSummary,
  adoptSnapshot,
  canSeeHand,
  isBotSeat,
  revealedCards,
  roomNames,
  vacantFactions,
} from '../sync'
import type { Room } from '../types'

function game(): GameState {
  return createGame({
    seed: 11,
    factions: ['marquise', 'eyrie', 'alliance', 'vagabond'],
    bots: [],
    quickSetup: true,
  })
}

function step(s: GameState): GameState {
  const a = chooseBotAction(s, false)!
  const r = tryApplyAction(s, a)
  if (!r.ok) throw new Error(r.reason)
  return r.state
}

function snap(state: GameState, revision: number, extra: Partial<Room> = {}): Room {
  return {
    ...createRoom('FERN', 'h', 'Kush'),
    status: 'playing',
    stateJson: serializeGame(state),
    revision,
    ...extra,
  }
}

describe('adoptSnapshot', () => {
  it('adopts the first snapshot and returns null in the lobby', () => {
    const s0 = game()
    const r = adoptSnapshot(null, snap(s0, 1), { pendingCommitId: null, initial: true })
    expect(r.changed).toBe(true)
    expect(r.game!.rev).toBe(1)
    expect(r.game!.state.history).toEqual([])
    expect(
      adoptSnapshot(
        r.game,
        { ...snap(s0, 2), status: 'lobby', stateJson: null },
        { pendingCommitId: null },
      ),
    ).toEqual({
      game: null,
      changed: true,
      settled: true,
    })
  })

  it('keeps our optimistic state on our own echo (no replayed animations)', () => {
    const s0 = game()
    const s1 = step(s0)
    const local = { state: s1, rev: 2 }
    const r = adoptSnapshot(
      local,
      snap(s1, 2, {
        lastAction: { actorFaction: 'marquise', actorName: 'K', summary: '', at: 0, commitId: 'c9' },
      }),
      {
        pendingCommitId: 'c9',
      },
    )
    expect(r).toEqual({ game: local, changed: false, settled: true })
  })

  it('ignores older broadcasts while a write is in flight', () => {
    const s0 = game()
    const local = { state: step(s0), rev: 3 }
    expect(adoptSnapshot(local, snap(s0, 2), { pendingCommitId: 'c1' })).toEqual({
      game: local,
      changed: false,
      settled: false,
    })
    // ...but a fresh snapshot after reconnecting is the truth.
    expect(adoptSnapshot(local, snap(s0, 2), { pendingCommitId: 'c1', initial: true }).game!.rev).toBe(
      2,
    )
  })

  it('builds undo history from consecutive remote moves', () => {
    const s0 = game()
    const s1 = step(s0)
    const s2 = step(s1)
    let local = adoptSnapshot(null, snap(s0, 1), { pendingCommitId: null }).game!
    local = adoptSnapshot(local, snap(s1, 2), { pendingCommitId: null }).game!
    local = adoptSnapshot(local, snap(s2, 3), { pendingCommitId: null }).game!
    expect(local.state.history).toHaveLength(2)
    expect(local.state.lastEvents.length).toBeGreaterThan(0)
    // Remote undo back to s1: history is cut back to match.
    const undone = undoLastAction(s2)
    const r = adoptSnapshot(
      local,
      snap(undone, 4, {
        lastAction: { actorFaction: null, actorName: 'K', summary: 'Undo', at: 0, undo: true },
      }),
      {
        pendingCommitId: null,
      },
    )
    expect(r.game!.state.history).toHaveLength(1)
    expect(r.game!.rev).toBe(4)
  })

  it('takes the server state on conflict, even at the same revision', () => {
    const s0 = game()
    const mine = { state: step(s0), rev: 2 }
    const theirs = snap(s0, 2)
    const r = adoptSnapshot(mine, theirs, { pendingCommitId: 'c1', conflict: true })
    expect(r.changed).toBe(true)
    expect(serializeGame(r.game!.state)).toBe(theirs.stateJson)
  })

  it('a different write landing at our revision replaces our optimistic one', () => {
    const s0 = game()
    const mine = { state: step(s0), rev: 2 }
    const r = adoptSnapshot(
      mine,
      snap(s0, 2, {
        lastAction: { actorFaction: 'eyrie', actorName: 'Mom', summary: '', at: 0, commitId: 'other' },
      }),
      {
        pendingCommitId: 'mine',
      },
    )
    expect(r.changed).toBe(true)
    expect(r.game!.state.turnNumber).toBe(s0.turnNumber)
  })
})

describe('privacy', () => {
  const s = game()
  it('private hands: each iPhone sees only its own hand', () => {
    expect(canSeeHand(s, 'eyrie', 'eyrie', false)).toBe(true)
    expect(canSeeHand(s, 'marquise', 'eyrie', false)).toBe(false)
    expect(canSeeHand(s, 'marquise', null, false)).toBe(false)
  })
  it('open-hand mode and the end of the game show everything', () => {
    expect(canSeeHand(s, 'marquise', 'eyrie', true)).toBe(true)
    expect(
      canSeeHand(
        { winner: { factions: ['eyrie'], reason: 'vp' } } as never,
        'marquise',
        'eyrie',
        false,
      ),
    ).toBe(true)
  })
  it('Codebreakers reveals a hand only to its viewer', () => {
    const r = { revealed: { viewer: 'eyrie' as const, owner: 'marquise' as const, cards: [3, 4] } }
    expect(revealedCards(r, 'marquise', 'eyrie')).toEqual([3, 4])
    expect(revealedCards(r, 'marquise', 'alliance')).toBeNull()
    expect(revealedCards(r, 'alliance', 'eyrie')).toBeNull()
    expect(revealedCards({ revealed: { ...r.revealed, viewer: 'all' } }, 'marquise', null)).toEqual([
      3, 4,
    ])
    expect(revealedCards({ revealed: null }, 'marquise', 'eyrie')).toBeNull()
  })
})

describe('seat helpers', () => {
  it('names seats, spots bots and vacant seats', () => {
    const room = createRoom('FERN', 'h', 'Kush')
    room.seats.eyrie = { mode: 'human', name: 'Mom', clientId: 'm', connected: false }
    expect(roomNames(room)).toEqual({
      marquise: 'Kush',
      eyrie: 'Mom',
      alliance: 'Alliance Bot',
      vagabond: 'Vagabond Bot',
    })
    expect(isBotSeat(room, 'alliance')).toBe(true)
    expect(isBotSeat(room, 'eyrie')).toBe(false)
    room.seats.eyrie = { mode: 'open', name: '', clientId: null, connected: false }
    expect(vacantFactions(room, ['marquise', 'eyrie'])).toEqual(['eyrie'])
    expect(actionSummary({ type: 'build', building: 'sawmill', clearingId: 1 }, 'marquise')).toBe(
      'Cats: Built',
    )
    expect(actionSummary({ type: 'spendBird', cardId: 1 }, 'eyrie')).toBe('Eyrie: Spend Bird')
  })
})
