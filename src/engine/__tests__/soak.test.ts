import { describe, expect, it } from 'vitest'
import { ITEM_SUPPLY } from '../deck'
import { getLegalActions, tryApplyAction } from '../game'
import { chooseBotAction } from '../ai'
import { applyAction } from '../game'
import { dominanceAchieved } from '../shared'
import type { Faction, GameState } from '../types'
import { botGame, invariants, playOut } from './helpers'

function checkVictory(s: GameState): void {
  expect(s.winner, 'game must finish').not.toBeNull()
  const w = s.winner!
  const lead = s.players[w.factions[0]!]!
  if (w.reason === 'dominance') expect(dominanceAchieved(s, w.factions[0]!)).toBe(true)
  else expect(lead.vp).toBeGreaterThanOrEqual(30)
  if (w.reason === 'coalition') expect(s.players[w.factions[1]!]!.coalitionWith).toBe(w.factions[0])
  expect(s.phase).toBe('gameOver')
}

function soak(seed: number, factions: Faction[]): GameState {
  let firstError: string | null = null
  const r = playOut(botGame(seed, factions), 20000, (s) => {
    if (firstError) return
    const errs = invariants(s)
    for (const [item, n] of Object.entries(s.itemSupply))
      if (n < 0 || n > ITEM_SUPPLY[item as keyof typeof ITEM_SUPPLY]) errs.push(`item ${item}`)
    if (errs.length) firstError = `${errs.join(', ')} @turn ${s.turnNumber}`
  })
  expect(r.error, `seed ${seed} ${factions.join('/')}`).toBeUndefined()
  expect(firstError, `seed ${seed} ${factions.join('/')}`).toBeNull()
  checkVictory(r.state)
  return r.state
}

const FOUR: Faction[] = ['marquise', 'eyrie', 'alliance', 'vagabond']

describe('Full-game AI soak', () => {
  it('plays 25 seeded 4-player games to a valid finish', () => {
    const reasons: Record<string, number> = {}
    for (let seed = 1; seed <= 25; seed++) {
      const order = [...FOUR.slice(seed % 4), ...FOUR.slice(0, seed % 4)]
      const s = soak(seed * 101, order)
      reasons[s.winner!.reason] = (reasons[s.winner!.reason] ?? 0) + 1
    }
    expect(Object.values(reasons).reduce((a, b) => a + b, 0)).toBe(25)
  }, 240_000)

  it('plays every 2-player pairing', () => {
    const pairs: Faction[][] = []
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) pairs.push([FOUR[i]!, FOUR[j]!])
    for (const [k, p] of pairs.entries()) for (const seed of [1, 2, 3]) soak(500 + seed * 7 + k, p)
  }, 240_000)

  it('plays every 3-player combination', () => {
    const triples: Faction[][] = FOUR.map((skip) => FOUR.filter((f) => f !== skip))
    for (const [k, t] of triples.entries()) for (const seed of [1, 2, 3]) soak(900 + seed * 13 + k, t)
  }, 240_000)

  it('only ever generates legal actions', () => {
    for (const seed of [4, 5]) {
      let s = botGame(seed, FOUR)
      for (let i = 0; i < 1500 && !s.winner; i++) {
        if (i % 4 === 0) {
          const legal = getLegalActions(s)
          expect(legal.length).toBeGreaterThan(0)
          for (const a of legal.slice(0, 40)) {
            const r = tryApplyAction(s, a)
            expect(r.ok, `${JSON.stringify(a)} → ${r.ok ? '' : r.reason}`).toBe(true)
          }
        }
        s = applyAction(s, chooseBotAction(s)!)
      }
    }
  }, 240_000)
})
