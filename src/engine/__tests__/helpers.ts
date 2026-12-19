import { chooseBotAction } from '../ai'
import { applyAction, cardCount, getDecider } from '../game'
import type { Faction, GameState } from '../types'
import { createGame } from '../game'
import { totalWarriorsAccounted } from '../core'
import { WARRIOR_TOTAL } from '../factions/data'

export function botGame(seed: number, factions: Faction[]): GameState {
  return createGame({ seed, factions, bots: factions, quickSetup: true, undoLimit: 0 })
}

export interface SoakResult {
  state: GameState
  steps: number
  error?: string
}

export function playOut(s0: GameState, maxSteps = 20000, check?: (s: GameState) => void): SoakResult {
  let s = s0
  let steps = 0
  while (!s.winner && steps < maxSteps) {
    const f = getDecider(s)
    if (!f) return { state: s, steps, error: 'no decider' }
    const a = chooseBotAction(s)
    if (!a) return { state: s, steps, error: `no action for ${f}` }
    try {
      s = applyAction(s, a)
    } catch (e) {
      return { state: s, steps, error: `${(e as Error).message} on ${JSON.stringify(a)}` }
    }
    check?.(s)
    steps++
  }
  return { state: s, steps }
}

export function invariants(s: GameState): string[] {
  const errs: string[] = []
  if (cardCount(s) !== 54) errs.push(`card count ${cardCount(s)}`)
  for (const f of s.order) {
    if (f === 'vagabond') continue
    if (totalWarriorsAccounted(s, f) !== WARRIOR_TOTAL[f])
      errs.push(`${f} warriors ${totalWarriorsAccounted(s, f)}`)
  }
  if (s.marquise) {
    const wood = s.clearings.reduce((n, c) => n + c.tokens.filter((t) => t.type === 'wood').length, 0)
    if (wood + s.marquise.woodSupply !== 8) errs.push('wood')
    for (const t of ['sawmill', 'workshop', 'recruiter'] as const) {
      const n = s.clearings.reduce((k, c) => k + c.buildings.filter((b) => b.type === t).length, 0)
      if (n + s.marquise.buildingSupply[t] !== 6) errs.push(t)
    }
  }
  if (s.eyrie) {
    const n = s.clearings.reduce((k, c) => k + c.buildings.filter((b) => b.type === 'roost').length, 0)
    if (n + s.eyrie.roostSupply !== 7) errs.push('roosts')
  }
  if (s.alliance) {
    const n = s.clearings.reduce((k, c) => k + c.tokens.filter((t) => t.type === 'sympathy').length, 0)
    if (n + s.alliance.sympathySupply !== 10) errs.push('sympathy')
    if (s.alliance.officers < 0) errs.push('officers')
  }
  for (const c of s.clearings) {
    for (const f of s.order) if (c.warriors[f] < 0) errs.push(`neg warriors ${c.id}`)
  }
  for (const f of s.order) if (s.players[f]!.vp < 0) errs.push(`neg vp ${f}`)
  return errs
}
