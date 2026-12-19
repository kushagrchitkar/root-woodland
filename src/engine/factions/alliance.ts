/** Woodland Alliance: supporters, sympathy, revolt, officers and operations. */
import { startBattle } from '../battle'
import {
  addSupporter,
  addVp,
  discardCard,
  emit,
  fail,
  logLine,
  placeWarriors,
  player,
  removeAllEnemyPieces,
  returnWarriors,
  supporterCapReached,
  takeFromHand,
  takeOfficer,
} from '../core'
import { card, cardMatches } from '../deck'
import {
  CLEARING_IDS,
  areAdjacent,
  canPlaceIn,
  clearing,
  clearingsOfSuit,
  openSlots,
  suitOf,
} from '../map'
import { battleOptions, craftProblem, doMove, moveProblem, movePairs } from '../shared'
import type { Action, ClearingSuit, Faction, GameState } from '../types'
import { CLEARING_SUITS } from '../types'
import { SYMPATHY_TOTAL, SYMPATHY_VP, sympathyCost } from './data'

export function hasSympathy(s: GameState, id: number): boolean {
  return clearing(s, id).tokens.some((t) => t.type === 'sympathy')
}

export function sympatheticClearings(s: GameState): number[] {
  return CLEARING_IDS.filter((id) => hasSympathy(s, id))
}

export function sympathyPlaced(s: GameState): number {
  return SYMPATHY_TOTAL - (s.alliance?.sympathySupply ?? SYMPATHY_TOTAL)
}

export function baseClearing(s: GameState, suit: ClearingSuit): number | null {
  return (
    CLEARING_IDS.find((id) =>
      clearing(s, id).buildings.some(
        (b) => b.faction === 'alliance' && b.type === 'base' && b.suit === suit,
      ),
    ) ?? null
  )
}

export function baseCount(s: GameState): number {
  const a = s.alliance
  return a ? CLEARING_SUITS.filter((x) => a.bases[x]).length : 0
}

/** Martial Law: another faction has 3+ warriors in the clearing. */
export function martialLaw(s: GameState, id: number): boolean {
  const c = clearing(s, id)
  return s.order.some((f) => f !== 'alliance' && c.warriors[f] >= 3)
}

export function sympathyCostAt(s: GameState, id: number): number {
  return sympathyCost(sympathyPlaced(s)) + (martialLaw(s, id) ? 1 : 0)
}

export function nextSympathyVp(s: GameState): number {
  return SYMPATHY_VP[sympathyPlaced(s)] ?? 0
}

function matchingSupporters(s: GameState, suit: ClearingSuit): number[] {
  return s.alliance!.supporters.filter((id) => cardMatches(id, suit))
}

function chooseSupporters(
  s: GameState,
  suit: ClearingSuit,
  n: number,
  given?: number[],
): number[] | null {
  const pool = matchingSupporters(s, suit)
  if (given && given.length) {
    if (given.length !== n) return null
    const left = pool.slice()
    for (const id of given) {
      const i = left.indexOf(id)
      if (i < 0) return null
      left.splice(i, 1)
    }
    return given
  }
  if (pool.length < n) return null
  return pool
    .sort((a, b) => (card(a).suit === 'bird' ? 1 : 0) - (card(b).suit === 'bird' ? 1 : 0))
    .slice(0, n)
}

function spendSupporters(s: GameState, ids: number[]): void {
  const a = s.alliance!
  for (const id of ids) {
    a.supporters.splice(a.supporters.indexOf(id), 1)
    discardCard(s, id)
  }
}

// ---------------------------------------------------------------- Birdsong

export function spreadTargets(s: GameState): number[] {
  const symp = sympatheticClearings(s)
  return CLEARING_IDS.filter(
    (id) =>
      !hasSympathy(s, id) &&
      canPlaceIn(s, 'alliance', id) &&
      (symp.length === 0 || symp.some((x) => areAdjacent(x, id))),
  )
}

export function spreadProblem(s: GameState, clearingId: number, cardIds?: number[]): string | null {
  if (s.turn.faction !== 'alliance' || s.turn.phase !== 'birdsong') return 'Only in Alliance Birdsong'
  if (s.alliance!.sympathySupply < 1) return 'All Sympathy placed'
  if (hasSympathy(s, clearingId)) return 'Already sympathetic'
  if (!canPlaceIn(s, 'alliance', clearingId)) return 'Keep blocks placement'
  const symp = sympatheticClearings(s)
  if (symp.length && !symp.some((x) => areAdjacent(x, clearingId))) return 'Must touch Sympathy'
  const cost = sympathyCostAt(s, clearingId)
  const suit = suitOf(clearingId)
  if (!chooseSupporters(s, suit, cost, cardIds))
    return martialLaw(s, clearingId)
      ? `Martial Law: need ${cost}`
      : `Need ${cost} ${suit} Supporter${cost > 1 ? 's' : ''}`
  return null
}

export function placeSympathy(s: GameState, clearingId: number): void {
  const vp = nextSympathyVp(s)
  s.alliance!.sympathySupply--
  clearing(s, clearingId).tokens.push({ type: 'sympathy', faction: 'alliance' })
  emit(s, { type: 'sympathy', faction: 'alliance', clearingId, label: 'Sympathy spreads' })
  addVp(s, 'alliance', vp, 'Sympathy', clearingId)
}

export function spreadSympathy(s: GameState, clearingId: number, cardIds?: number[]): void {
  const p = spreadProblem(s, clearingId, cardIds)
  if (p) fail('badSympathy', p)
  const cost = sympathyCostAt(s, clearingId)
  spendSupporters(s, chooseSupporters(s, suitOf(clearingId), cost, cardIds)!)
  placeSympathy(s, clearingId)
  logLine(s, `Alliance spread sympathy to clearing ${clearingId}`)
}

export function revoltProblem(s: GameState, clearingId: number, cardIds?: number[]): string | null {
  if (s.turn.faction !== 'alliance' || s.turn.phase !== 'birdsong') return 'Only in Alliance Birdsong'
  if (!hasSympathy(s, clearingId)) return 'Needs a Sympathy token'
  const suit = suitOf(clearingId)
  if (s.alliance!.bases[suit]) return `${suit[0]!.toUpperCase()}${suit.slice(1)} Base already built`
  const c = clearing(s, clearingId)
  const enemyBuildings = c.buildings.filter((b) => b.faction !== 'alliance').length
  if (openSlots(s, clearingId) + enemyBuildings < 1) return 'No room for a Base'
  if (!chooseSupporters(s, suit, 2, cardIds)) return `Need 2 ${suit} Supporters`
  return null
}

export function revolt(s: GameState, clearingId: number, cardIds?: number[]): void {
  const p = revoltProblem(s, clearingId, cardIds)
  if (p) fail('badRevolt', p)
  const suit = suitOf(clearingId)
  spendSupporters(s, chooseSupporters(s, suit, 2, cardIds)!)
  emit(s, { type: 'revolt', faction: 'alliance', clearingId, label: 'Revolt!' })
  logLine(s, `Revolt in clearing ${clearingId}!`)
  removeAllEnemyPieces(s, clearingId, 'alliance')
  clearing(s, clearingId).buildings.push({ type: 'base', faction: 'alliance', suit })
  s.alliance!.bases[suit] = true
  const n = clearingsOfSuit(suit).filter((id) => hasSympathy(s, id)).length
  placeWarriors(s, 'alliance', clearingId, n)
  if (takeOfficer(s)) emit(s, { type: 'effect', faction: 'alliance', label: '+1 Officer' })
}

// ---------------------------------------------------------------- Daylight

export function mobilizeProblem(s: GameState, cardId: number): string | null {
  if (s.turn.faction !== 'alliance' || s.turn.phase !== 'daylight') return 'Only in Alliance Daylight'
  if (!player(s, 'alliance').hand.includes(cardId)) return 'Card not in hand'
  if (supporterCapReached(s)) return 'Supporters full (5, no Base)'
  return null
}

export function mobilize(s: GameState, cardId: number): void {
  const p = mobilizeProblem(s, cardId)
  if (p) fail('badMobilize', p)
  takeFromHand(s, 'alliance', cardId)
  addSupporter(s, cardId)
  emit(s, { type: 'effect', faction: 'alliance', label: '+1 Supporter' })
}

export function trainProblem(s: GameState, cardId: number): string | null {
  if (s.turn.faction !== 'alliance' || s.turn.phase !== 'daylight') return 'Only in Alliance Daylight'
  if (!player(s, 'alliance').hand.includes(cardId)) return 'Card not in hand'
  if (baseCount(s) === 0) return 'Need a Base first'
  const a = s.alliance!
  if (!CLEARING_SUITS.some((x) => a.bases[x] && cardMatches(cardId, x))) return 'Card must match a Base'
  if (a.warriorSupply < 1) return 'No warriors in supply'
  return null
}

export function train(s: GameState, cardId: number): void {
  const p = trainProblem(s, cardId)
  if (p) fail('badTrain', p)
  takeFromHand(s, 'alliance', cardId)
  discardCard(s, cardId)
  takeOfficer(s)
  emit(s, { type: 'effect', faction: 'alliance', label: '+1 Officer' })
}

// ---------------------------------------------------------------- Evening operations

function opsProblem(s: GameState): string | null {
  if (s.turn.faction !== 'alliance' || s.turn.phase !== 'evening') return 'Only in Alliance Evening'
  if (s.turn.opsLeft < 1) return s.alliance!.officers ? 'No operations left' : 'Need an Officer'
  return null
}

function useOp(s: GameState): void {
  s.turn.opsLeft--
  s.turn.actionsTaken++
}

export function allianceMoveProblem(
  s: GameState,
  from: number,
  to: number,
  count: number,
): string | null {
  return opsProblem(s) ?? moveProblem(s, 'alliance', from, to, count)
}

export function allianceMove(s: GameState, from: number, to: number, count: number): void {
  const p = allianceMoveProblem(s, from, to, count)
  if (p) fail('badMove', p)
  useOp(s)
  doMove(s, 'alliance', from, to, count)
}

export function allianceBattle(s: GameState, clearingId: number, defender: Faction): void {
  const p = opsProblem(s)
  if (p) fail('badBattle', p)
  useOp(s)
  startBattle(s, 'alliance', defender, clearingId)
}

export function allianceRecruitProblem(s: GameState, clearingId: number): string | null {
  const p = opsProblem(s)
  if (p) return p
  if (!clearing(s, clearingId).buildings.some((b) => b.faction === 'alliance' && b.type === 'base'))
    return 'Need a Base here'
  if (s.alliance!.warriorSupply < 1) return 'No warriors in supply'
  return null
}

export function allianceRecruit(s: GameState, clearingId: number): void {
  const p = allianceRecruitProblem(s, clearingId)
  if (p) fail('badRecruit', p)
  useOp(s)
  placeWarriors(s, 'alliance', clearingId, 1)
}

export function organizeProblem(s: GameState, clearingId: number): string | null {
  const p = opsProblem(s)
  if (p) return p
  if (clearing(s, clearingId).warriors.alliance < 1) return 'Need an Alliance warrior'
  if (hasSympathy(s, clearingId)) return 'Already sympathetic'
  if (!canPlaceIn(s, 'alliance', clearingId)) return 'Keep blocks placement'
  if (s.alliance!.sympathySupply < 1) return 'All Sympathy placed'
  return null
}

export function organize(s: GameState, clearingId: number): void {
  const p = organizeProblem(s, clearingId)
  if (p) fail('badOrganize', p)
  useOp(s)
  returnWarriors(s, 'alliance', clearingId, 1)
  placeSympathy(s, clearingId)
  logLine(s, `Alliance organize in clearing ${clearingId}`)
}

// ---------------------------------------------------------------- Legal actions

export function allianceLegal(s: GameState): Action[] {
  const out: Action[] = []
  const t = s.turn
  const p = player(s, 'alliance')
  if (t.phase === 'birdsong') {
    for (const id of CLEARING_IDS) {
      if (!revoltProblem(s, id)) out.push({ type: 'revolt', clearingId: id })
      if (!spreadProblem(s, id)) out.push({ type: 'spreadSympathy', clearingId: id })
    }
  }
  if (t.phase === 'daylight') {
    for (const id of p.hand) {
      if (!craftProblem(s, 'alliance', id)) out.push({ type: 'craft', cardId: id })
      if (!mobilizeProblem(s, id)) out.push({ type: 'mobilize', cardId: id })
      if (!trainProblem(s, id)) out.push({ type: 'train', cardId: id })
    }
  }
  if (t.phase === 'evening' && t.opsLeft > 0) {
    for (const [from, to] of movePairs(s, 'alliance')) {
      const n = clearing(s, from).warriors.alliance
      for (let count = 1; count <= n; count++) out.push({ type: 'move', from, to, count })
    }
    for (const b of battleOptions(s, 'alliance'))
      for (const defender of b.defenders)
        out.push({ type: 'battle', clearingId: b.clearingId, defender })
    for (const id of CLEARING_IDS) {
      if (!allianceRecruitProblem(s, id)) out.push({ type: 'recruit', clearingId: id })
      if (!organizeProblem(s, id)) out.push({ type: 'organize', clearingId: id })
    }
  }
  return out
}
