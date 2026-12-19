/**
 * Rules shared by several factions: movement, crafting, dominance and
 * persistent card effects.
 */
import { battleStrength, battleTargets, startBattle } from './battle'
import {
  addVp,
  canScore,
  declareWinner,
  discardCard,
  drawCards,
  emit,
  ensure,
  fail,
  inGame,
  logLine,
  onEnterClearing,
  player,
  removeAllEnemyPieces,
  removeWarriors,
  spendCard,
  takeFromHand,
} from './core'
import { card, cardMatches } from './deck'
import { FACTION_SHORT } from './factions/data'
import { readyCount } from './factions/vagabondItems'
import {
  CLEARING_IDS,
  FORESTS,
  OPPOSITE_CORNER,
  canMoveBetween,
  clearing,
  clearingDef,
  clearingsOfSuit,
  getClearingRule,
  isPresent,
  ruledClearings,
  rules,
  suitOf,
} from './map'
import { randomInt } from './rng'
import type { ClearingSuit, CraftCost, Faction, GameState, PersistentEffect } from './types'

// ---------------------------------------------------------------- Movement

/** Why a warrior move is illegal, or null if it's fine. */
export function moveProblem(
  s: GameState,
  f: Faction,
  from: number,
  to: number,
  count: number,
): string | null {
  if (!clearingDef(from).neighbors.includes(to)) return 'Clearings not connected'
  const have = clearing(s, from).warriors[f]
  if (have < 1) return 'No warriors to move'
  if (count < 1 || count > have) return `Only ${have} warriors there`
  if (!rules(s, f, from) && !rules(s, f, to)) return 'Must rule origin or target'
  return null
}

export function doMove(s: GameState, f: Faction, from: number, to: number, count: number): void {
  const problem = moveProblem(s, f, from, to, count)
  if (problem) fail('badMove', problem)
  clearing(s, from).warriors[f] -= count
  clearing(s, to).warriors[f] += count
  emit(s, {
    type: 'move',
    faction: f,
    from,
    to,
    clearingId: to,
    amount: count,
    label: `${count} moved`,
  })
  logLine(s, `${FACTION_SHORT[f]} move ${count} from ${from} to ${to}`)
  onEnterClearing(s, f, to)
}

/** All legal (from, to) pairs for a faction. */
export function movePairs(
  s: GameState,
  f: Faction,
  fromFilter?: (id: number) => boolean,
): [number, number][] {
  const out: [number, number][] = []
  for (const from of CLEARING_IDS) {
    if (fromFilter && !fromFilter(from)) continue
    if (clearing(s, from).warriors[f] < 1) continue
    for (const to of clearingDef(from).neighbors)
      if (canMoveBetween(s, f, from, to)) out.push([from, to])
  }
  return out
}

/** Clearings where the faction may start a battle, with defenders. */
export function battleOptions(
  s: GameState,
  f: Faction,
  filter?: (id: number) => boolean,
): { clearingId: number; defenders: Faction[] }[] {
  const out: { clearingId: number; defenders: Faction[] }[] = []
  for (const id of CLEARING_IDS) {
    if (filter && !filter(id)) continue
    if (f === 'vagabond' ? !isPresent(s, 'vagabond', id) : battleStrength(s, f, id) < 1) continue
    const defenders = battleTargets(s, f, id)
    if (defenders.length) out.push({ clearingId: id, defenders })
  }
  return out
}

// ---------------------------------------------------------------- Crafting

export interface CraftPiece {
  clearingId: number
  suit: ClearingSuit
  available: number
}

export function craftingPieces(s: GameState, f: Faction): CraftPiece[] {
  const used = s.turn.faction === f ? s.turn.craftingUsed : {}
  const pieces: CraftPiece[] = []
  if (f === 'vagabond') {
    const loc = s.vagabond?.location
    if (!loc || loc.kind !== 'clearing') return []
    const hammers = readyCount(s, 'hammer')
    return hammers > 0 ? [{ clearingId: loc.id, suit: suitOf(loc.id), available: hammers }] : []
  }
  for (const id of CLEARING_IDS) {
    const c = clearing(s, id)
    let n = 0
    if (f === 'marquise')
      n = c.buildings.filter((b) => b.faction === 'marquise' && b.type === 'workshop').length
    if (f === 'eyrie') n = c.buildings.filter((b) => b.faction === 'eyrie' && b.type === 'roost').length
    if (f === 'alliance')
      n = c.tokens.filter((t) => t.faction === 'alliance' && t.type === 'sympathy').length
    n -= used[id] ?? 0
    if (n > 0) pieces.push({ clearingId: id, suit: suitOf(id), available: n })
  }
  return pieces
}

/** Assign crafting pieces to a cost. Returns used clearing ids, or null if unpayable. */
export function payCraftCost(pieces: CraftPiece[], cost: CraftCost[]): number[] | null {
  const pool = pieces.map((p) => ({ ...p }))
  const used: number[] = []
  const specific = cost.filter((c) => c !== 'any') as ClearingSuit[]
  const anyCount = cost.length - specific.length
  for (const suit of specific) {
    const p = pool.find((x) => x.suit === suit && x.available > 0)
    if (!p) return null
    p.available--
    used.push(p.clearingId)
  }
  for (let i = 0; i < anyCount; i++) {
    const p = pool.filter((x) => x.available > 0).sort((a, b) => b.available - a.available)[0]
    if (!p) return null
    p.available--
    used.push(p.clearingId)
  }
  return used
}

export function craftTimingProblem(s: GameState, f: Faction): string | null {
  if (s.turn.faction !== f) return 'Not your turn'
  if (s.turn.phase !== 'daylight') return 'Craft in Daylight'
  if (f === 'marquise' && s.turn.actionsTaken > 0) return 'Craft before other actions'
  if (f === 'eyrie' && s.turn.decreeStarted) return 'Craft before the Decree'
  return null
}

export function craftProblem(s: GameState, f: Faction, cardId: number): string | null {
  const timing = craftTimingProblem(s, f)
  if (timing) return timing
  const p = player(s, f)
  if (!p.hand.includes(cardId)) return 'Card not in hand'
  const c = card(cardId)
  if (c.kind === 'ambush' || c.kind === 'dominance') return 'Card cannot be crafted'
  if (c.kind === 'item' && c.item && s.itemSupply[c.item] < 1) return `No ${c.item} left`
  if (c.kind === 'persistent' && p.crafted.some((id) => card(id).name === c.name))
    return 'Already crafted'
  if (f === 'vagabond' && c.kind === 'persistent' && c.effect === 'taxCollector')
    return 'No warriors to tax'
  const pieces = craftingPieces(s, f)
  if (!payCraftCost(pieces, c.cost)) {
    const need = c.cost.map((x) => (x === 'any' ? 'any' : x)).join('+')
    return f === 'vagabond'
      ? `Need ${c.cost.length} Ready Hammer${c.cost.length > 1 ? 's' : ''}`
      : `Need ${need} crafting`
  }
  return null
}

export function doCraft(s: GameState, f: Faction, cardId: number): void {
  const problem = craftProblem(s, f, cardId)
  if (problem) fail('badCraft', problem)
  const c = card(cardId)
  const pieces = craftingPieces(s, f)
  const used = payCraftCost(pieces, c.cost)!
  if (f === 'vagabond') {
    let left = used.length
    for (const it of s.vagabond!.items)
      if (left > 0 && it.type === 'hammer' && !it.exhausted && !it.damaged) {
        it.exhausted = true
        left--
      }
  } else for (const id of used) s.turn.craftingUsed[id] = (s.turn.craftingUsed[id] ?? 0) + 1
  takeFromHand(s, f, cardId)
  const p = player(s, f)
  emit(s, { type: 'craft', faction: f, clearingId: used[0], label: `Crafted ${c.name}` })
  logLine(s, `${FACTION_SHORT[f]} crafts ${c.name}`)
  if (c.kind === 'item' && c.item) {
    s.itemSupply[c.item]--
    if (f === 'vagabond') s.vagabond!.items.push({ type: c.item, exhausted: false, damaged: false })
    else p.craftedItems.push(c.item)
    emit(s, { type: 'item', faction: f, label: `+1 ${c.item}` })
    const vp = f === 'eyrie' && s.eyrie?.leader !== 'builder' ? 1 : (c.vp ?? 0)
    discardCard(s, cardId)
    addVp(s, f, vp, f === 'eyrie' && vp !== c.vp ? 'Disdain for Trade' : c.name, used[0])
    return
  }
  if (c.kind === 'persistent') {
    p.crafted.push(cardId)
    return
  }
  if (c.kind === 'favor' && c.favorSuit) {
    discardCard(s, cardId)
    let scored = 0
    for (const id of clearingsOfSuit(c.favorSuit)) scored += removeAllEnemyPieces(s, id, f)
    emit(s, { type: 'effect', faction: f, label: `${c.name}!`, amount: scored })
    return
  }
  fail('badCraft', 'Card cannot be crafted')
}

// ---------------------------------------------------------------- Dominance

export function dominanceProblem(s: GameState, f: Faction, cardId: number): string | null {
  if (s.turn.faction !== f || s.turn.phase !== 'daylight') return 'Only in your Daylight'
  const p = player(s, f)
  if (!p.hand.includes(cardId) || card(cardId).kind !== 'dominance') return 'Need a Dominance card'
  if (p.activeDominance !== null || p.coalitionWith !== null) return 'Already playing Dominance'
  if (p.vp < 10) return 'Need 10 VP first'
  if (f === 'vagabond' && s.order.length < 3) return 'No coalition in 2 players'
  return null
}

export function activateDominance(s: GameState, f: Faction, cardId: number): void {
  const problem = dominanceProblem(s, f, cardId)
  if (problem) fail('badDominance', problem)
  takeFromHand(s, f, cardId)
  const p = player(s, f)
  if (f === 'vagabond') {
    const others = s.order.filter((o) => o !== 'vagabond' && canScore(s, o))
    ensure(others.length, 'noPartner', 'No coalition partner')
    const partner = others.sort((a, b) => player(s, a).vp - player(s, b).vp)[0]!
    p.coalitionWith = partner
    p.activeDominance = cardId
    emit(s, {
      type: 'dominance',
      faction: f,
      target: partner,
      label: `Coalition with ${FACTION_SHORT[partner]}`,
    })
    logLine(s, `Vagabond forms a coalition with ${FACTION_SHORT[partner]}`)
    return
  }
  p.activeDominance = cardId
  emit(s, { type: 'dominance', faction: f, label: `${card(cardId).suit} Dominance!` })
  logLine(s, `${FACTION_SHORT[f]} activates ${card(cardId).name}`)
}

export function takeDominanceProblem(
  s: GameState,
  f: Faction,
  cardId: number,
  payCardId: number,
): string | null {
  if (s.turn.faction !== f || s.turn.phase !== 'daylight') return 'Only in your Daylight'
  if (!s.dominanceAvailable.includes(cardId)) return 'Dominance not available'
  const p = player(s, f)
  if (!p.hand.includes(payCardId)) return 'Card not in hand'
  const suit = card(cardId).suit
  if (card(payCardId).suit !== suit) return `Need matching ${suit} card`
  return null
}

export function takeDominance(s: GameState, f: Faction, cardId: number, payCardId: number): void {
  const problem = takeDominanceProblem(s, f, cardId, payCardId)
  if (problem) fail('badTakeDominance', problem)
  spendCard(s, f, payCardId)
  s.dominanceAvailable = s.dominanceAvailable.filter((id) => id !== cardId)
  player(s, f).hand.push(cardId)
  emit(s, { type: 'dominance', faction: f, label: 'Dominance taken' })
}

/** Dominance victory check at the start of Birdsong. */
export function dominanceAchieved(s: GameState, f: Faction): boolean {
  const id = s.players[f]?.activeDominance
  if (id === null || id === undefined || s.players[f]?.coalitionWith) return false
  const suit = card(id).suit
  if (suit === 'bird')
    return [1, 2].some((corner) => rules(s, f, corner) && rules(s, f, OPPOSITE_CORNER[corner]!))
  return clearingsOfSuit(suit).filter((c) => rules(s, f, c)).length >= 3
}

export function checkDominanceWin(s: GameState, f: Faction): void {
  if (!dominanceAchieved(s, f)) return
  const coalition = s.order.filter((o) => s.players[o]?.coalitionWith === f)
  declareWinner(s, [f, ...coalition], 'dominance')
}

// ---------------------------------------------------------------- Persistent effects

export const EFFECT_PHASE: Readonly<
  Partial<Record<PersistentEffect, 'birdsong' | 'daylight' | 'evening'>>
> = {
  royalClaim: 'birdsong',
  betterBurrowBank: 'birdsong',
  standAndDeliver: 'birdsong',
  commandWarren: 'daylight',
  taxCollector: 'daylight',
  codebreakers: 'daylight',
  cobbler: 'evening',
}

export function effectTimingProblem(s: GameState, f: Faction, cardId: number): string | null {
  const p = player(s, f)
  if (!p.crafted.includes(cardId)) return 'Card not crafted'
  const effect = card(cardId).effect
  const phase = effect ? EFFECT_PHASE[effect] : undefined
  if (!phase) return 'Used automatically'
  if (s.turn.faction !== f) return 'Not your turn'
  if (s.turn.phase !== phase) return `Use in ${phase[0]!.toUpperCase()}${phase.slice(1)}`
  if (s.turn.usedEffects.includes(cardId)) return 'Already used this turn'
  return null
}

export function useEffect(
  s: GameState,
  f: Faction,
  a: {
    cardId: number
    target?: Faction
    clearingId?: number
    from?: number
    to?: number
    count?: number
  },
): void {
  const timing = effectTimingProblem(s, f, a.cardId)
  if (timing) fail('badEffect', timing)
  const c = card(a.cardId)
  const p = player(s, f)
  switch (c.effect) {
    case 'royalClaim': {
      const ruled = ruledClearings(s, f).length
      p.crafted = p.crafted.filter((id) => id !== a.cardId)
      discardCard(s, a.cardId)
      addVp(s, f, ruled, 'Royal Claim')
      break
    }
    case 'betterBurrowBank': {
      ensure(a.target && a.target !== f && inGame(s, a.target), 'needTarget', 'Pick another player')
      drawCards(s, f, 1)
      drawCards(s, a.target, 1)
      break
    }
    case 'standAndDeliver': {
      ensure(a.target && a.target !== f && inGame(s, a.target), 'needTarget', 'Pick another player')
      const hand = player(s, a.target).hand
      ensure(hand.length > 0, 'emptyHand', 'Target has no cards')
      const [stolen] = hand.splice(randomInt(s, hand.length), 1)
      p.hand.push(stolen!)
      addVp(s, a.target, 1, 'Stand and Deliver')
      break
    }
    case 'commandWarren': {
      ensure(a.clearingId && a.target, 'needBattle', 'Pick a battle')
      s.turn.usedEffects.push(a.cardId)
      startBattle(s, f, a.target, a.clearingId, { free: true })
      emit(s, { type: 'effect', faction: f, label: 'Command Warren' })
      return
    }
    case 'taxCollector': {
      ensure(
        a.clearingId && clearing(s, a.clearingId).warriors[f] > 0,
        'needWarrior',
        'Need your warrior there',
      )
      removeWarriors(s, f, a.clearingId, 1, { remover: f })
      drawCards(s, f, 1)
      break
    }
    case 'codebreakers': {
      ensure(a.target && a.target !== f && inGame(s, a.target), 'needTarget', 'Pick another player')
      s.revealed = { viewer: f, owner: a.target, cards: [...player(s, a.target).hand] }
      break
    }
    case 'cobbler': {
      ensure(a.to !== undefined, 'needMove', 'Pick a move')
      s.turn.usedEffects.push(a.cardId)
      emit(s, { type: 'effect', faction: f, label: 'Cobbler move' })
      if (f === 'vagabond') moveVagabondPawn(s, a.to)
      else {
        ensure(a.from !== undefined, 'needMove', 'Pick a move')
        doMove(s, f, a.from, a.to, a.count ?? 1)
      }
      return
    }
    default:
      fail('badEffect', 'Not usable now')
  }
  s.turn.usedEffects.push(a.cardId)
  emit(s, { type: 'effect', faction: f, label: c.name })
}

/** Vagabond pawn moves into a clearing (Cobbler / Move / Slip). */
export function moveVagabondPawn(s: GameState, to: number): void {
  const v = s.vagabond
  ensure(v && v.location, 'noPawn', 'Vagabond not on map')
  const from = v.location
  const fromId = from.kind === 'clearing' ? from.id : undefined
  if (from.kind === 'clearing')
    ensure(clearingDef(from.id).neighbors.includes(to), 'notAdjacent', 'Clearings not connected')
  else ensure(clearingDef(to) && forestHas(from.id, to), 'notAdjacent', 'Forest does not touch it')
  v.location = { kind: 'clearing', id: to }
  emit(s, {
    type: 'move',
    faction: 'vagabond',
    from: fromId,
    to,
    clearingId: to,
    amount: 1,
    label: 'Vagabond moves',
  })
  onEnterClearing(s, 'vagabond', to)
}

function forestHas(forestId: string, clearingId: number): boolean {
  return forestId.length > 0 && FOREST_LOOKUP[forestId]?.includes(clearingId) === true
}

const FOREST_LOOKUP: Record<string, number[]> = Object.fromEntries(
  FORESTS.map((f) => [f.id, f.clearings]),
)

export function ruleSummary(s: GameState, id: number): string {
  const r = getClearingRule(s, id)
  return r.ruler ? `${FACTION_SHORT[r.ruler]} rule` : r.tied ? 'Tied: nobody rules' : 'Nobody rules'
}

export function cardsMatching(s: GameState, f: Faction, suit: ClearingSuit | 'bird'): number[] {
  return player(s, f).hand.filter((id) => cardMatches(id, suit))
}
