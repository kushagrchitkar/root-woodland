/** Test fixtures: build exact board positions while keeping supplies consistent. */
import { placeWarriors } from '../core'
import { CARDS, card } from '../deck'
import { placeRoost } from '../factions/eyrie'
import { placeBuilding, placeWood } from '../factions/marquise'
import { createGame, freshTurn } from '../game'
import { clearing } from '../map'
import type { CardDef, ClearingSuit, Faction, GameConfig, GameState, MarquiseBuilding } from '../types'

export function game(factions: Faction[], extra: Partial<GameConfig> = {}): GameState {
  return createGame({ seed: 7, factions, quickSetup: true, undoLimit: 20, ...extra })
}

/** Quick-setup game with every piece returned to supply (ruins stay). */
export function emptyGame(factions: Faction[], extra: Partial<GameConfig> = {}): GameState {
  const s = game(factions, extra)
  for (const c of s.clearings) {
    for (const f of factions) {
      if (f === 'marquise' && s.marquise) s.marquise.warriorSupply += c.warriors[f]
      if (f === 'eyrie' && s.eyrie) s.eyrie.warriorSupply += c.warriors[f]
      if (f === 'alliance' && s.alliance) s.alliance.warriorSupply += c.warriors[f]
      c.warriors[f] = 0
    }
    for (const b of c.buildings) {
      if (b.faction === 'marquise' && s.marquise)
        s.marquise.buildingSupply[b.type as MarquiseBuilding]++
      if (b.faction === 'eyrie' && s.eyrie) s.eyrie.roostSupply++
      if (b.faction === 'alliance' && s.alliance && b.suit) s.alliance.bases[b.suit] = false
    }
    for (const t of c.tokens) {
      if (t.type === 'wood' && s.marquise) s.marquise.woodSupply++
      if (t.type === 'sympathy' && s.alliance) s.alliance.sympathySupply++
    }
    c.buildings = []
    c.tokens = []
  }
  if (s.marquise) s.marquise.keepClearing = null
  if (s.vagabond) s.vagabond.location = { kind: 'forest', id: 'F1' }
  s.prompts = []
  s.battle = null
  s.history = []
  return s
}

export function setTurn(
  s: GameState,
  faction: Faction,
  phase: 'birdsong' | 'daylight' | 'evening',
): GameState {
  s.turn = freshTurn(faction)
  s.turn.phase = phase
  s.phase = phase
  if (faction === 'marquise' && phase === 'daylight') s.turn.actionsLeft = 3
  if (faction === 'alliance' && phase === 'evening') s.turn.opsLeft = s.alliance!.officers
  s.lastEvents = []
  return s
}

export function warriors(s: GameState, id: number, counts: Partial<Record<Faction, number>>): void {
  for (const [f, n] of Object.entries(counts)) placeWarriors(s, f as Faction, id, n!, true)
}

export function building(
  s: GameState,
  id: number,
  f: Faction,
  type: MarquiseBuilding | 'roost' | 'base',
  suit?: ClearingSuit,
): void {
  if (f === 'marquise') placeBuilding(s, type as MarquiseBuilding, id)
  else if (f === 'eyrie') placeRoost(s, id)
  else {
    clearing(s, id).buildings.push({ type: 'base', faction: 'alliance', suit })
    s.alliance!.bases[suit!] = true
  }
}

export function wood(s: GameState, id: number, n = 1): void {
  for (let i = 0; i < n; i++) placeWood(s, id)
}

export function keep(s: GameState, id: number): void {
  clearing(s, id).tokens.push({ type: 'keep', faction: 'marquise' })
  s.marquise!.keepClearing = id
}

export function sympathy(s: GameState, id: number): void {
  clearing(s, id).tokens.push({ type: 'sympathy', faction: 'alliance' })
  s.alliance!.sympathySupply--
}

/** Remove a card from wherever it is (deck, discard, any hand, supporters). */
function take(s: GameState, id: number): void {
  const pull = (arr: number[]) => {
    const i = arr.indexOf(id)
    if (i >= 0) {
      arr.splice(i, 1)
      return true
    }
    return false
  }
  if (pull(s.deck) || pull(s.discard) || pull(s.dominanceAvailable)) return
  if (s.alliance && pull(s.alliance.supporters)) return
  for (const f of s.order) if (pull(s.players[f]!.hand) || pull(s.players[f]!.crafted)) return
  throw new Error(`card ${id} not found`)
}

/** Replace a faction's hand with exactly these cards (old hand goes to the deck). */
export function setHand(s: GameState, f: Faction, ids: number[]): void {
  for (const id of ids) take(s, id)
  const p = s.players[f]!
  s.deck.push(...p.hand)
  p.hand = [...ids]
}

export function giveCrafted(s: GameState, f: Faction, ids: number[]): void {
  for (const id of ids) {
    take(s, id)
    s.players[f]!.crafted.push(id)
  }
}

export function setSupporters(s: GameState, ids: number[]): void {
  for (const id of ids) take(s, id)
  s.deck.push(...s.alliance!.supporters)
  s.alliance!.supporters = [...ids]
}

/** Find card ids matching a predicate (in deck order of definition). */
export function cards(pred: (c: CardDef) => boolean, n = 1): number[] {
  const out = CARDS.filter(pred).map((c) => c.id)
  if (out.length < n) throw new Error('not enough cards')
  return out.slice(0, n)
}

export function named(name: string, suit?: string): number {
  return cards((c) => c.name === name && (!suit || c.suit === suit))[0]!
}

export function plain(suit: string, n = 1): number[] {
  return cards((c) => c.suit === suit && c.kind !== 'ambush' && c.kind !== 'dominance', n)
}

export { card }

import { randomInt } from '../rng'
/** An rng seed whose next two d4 rolls are exactly (d1, d2) – values 0..3. */
export function diceSeed(d1: number, d2: number): number {
  for (let r = 1; r < 1_000_000; r++) {
    const h = { rng: r }
    if (randomInt(h, 4) === d1 && randomInt(h, 4) === d2) return r
  }
  throw new Error('no seed')
}
