/** Vagabond: items, slip, explore, aid, quests, strike, repair, specials. */
import { battleTargets, startBattle } from '../battle'
import {
  addVp,
  drawCards,
  emit,
  ensure,
  fail,
  logLine,
  makeHostile,
  onEnterClearing,
  player,
  removeBuilding,
  removeToken,
  removeWarriors,
  takeFromHand,
} from '../core'
import { cardMatches, quest } from '../deck'
import { adjacentLocations, clearing, clearingDef, forestDef, isPresent, suitOf } from '../map'
import { randomInt } from '../rng'
import { craftProblem, moveVagabondPawn } from '../shared'
import type {
  Action,
  BuildingType,
  ClearingSuit,
  Faction,
  GameState,
  ItemType,
  PawnLocation,
  TokenType,
} from '../types'
import { ALLIED_AID_VP, CHARACTERS, RELATIONSHIP_NEXT, VAGABOND_START_ITEMS } from './data'
import {
  anyReadyItem,
  exhaustAnyItem,
  exhaustItems,
  readyCount,
  undamagedCount,
  vbItems,
} from './vagabondItems'

export function vbClearing(s: GameState): number | null {
  const loc = s.vagabond?.location
  return loc && loc.kind === 'clearing' ? loc.id : null
}

export function sameLocation(a: PawnLocation, b: PawnLocation): boolean {
  return a.kind === b.kind && a.id === b.id
}

// ---------------------------------------------------------------- Setup

export function setupCharacter(s: GameState, character: (typeof CHARACTERS)[number]): void {
  ensure(CHARACTERS.includes(character), 'badCharacter', 'Unknown character')
  const v = s.vagabond!
  v.character = character
  v.items = VAGABOND_START_ITEMS[character].map((type) => ({ type, exhausted: false, damaged: false }))
  logLine(s, `Vagabond plays the ${character}`)
}

export function setupForest(s: GameState, forestId: string): void {
  forestDef(forestId)
  s.vagabond!.location = { kind: 'forest', id: forestId }
  emit(s, { type: 'place', faction: 'vagabond', label: 'Vagabond arrives' })
}

// ---------------------------------------------------------------- Birdsong

export function refreshCount(s: GameState): number {
  return 3 + 2 * undamagedCount(s, 'tea')
}

const REFRESH_ORDER: ItemType[] = ['boot', 'sword', 'torch', 'crossbow', 'hammer', 'tea', 'coin', 'bag']

export function refreshItems(s: GameState): number {
  let left = refreshCount(s)
  const items = vbItems(s)
  let refreshed = 0
  for (const damagedPass of [false, true])
    for (const type of REFRESH_ORDER)
      for (const it of items)
        if (left > 0 && it.exhausted && it.type === type && it.damaged === damagedPass) {
          it.exhausted = false
          left--
          refreshed++
        }
  if (refreshed)
    emit(s, {
      type: 'effect',
      faction: 'vagabond',
      amount: refreshed,
      label: `${refreshed} items refreshed`,
    })
  return refreshed
}

export function slipProblem(s: GameState, to: PawnLocation): string | null {
  if (s.turn.faction !== 'vagabond' || s.turn.phase !== 'birdsong') return 'Slip only in Birdsong'
  if (s.turn.slipped) return 'Already slipped this turn'
  const loc = s.vagabond!.location
  if (!loc) return 'Vagabond not on map'
  if (!adjacentLocations(loc).some((l) => sameLocation(l, to))) return 'Not adjacent'
  return null
}

export function slip(s: GameState, to: PawnLocation): void {
  const p = slipProblem(s, to)
  if (p) fail('badSlip', p)
  const v = s.vagabond!
  const from = v.location!
  s.turn.slipped = true
  v.location = to
  emit(s, {
    type: 'move',
    faction: 'vagabond',
    from: from.kind === 'clearing' ? from.id : undefined,
    to: to.kind === 'clearing' ? to.id : undefined,
    clearingId: to.kind === 'clearing' ? to.id : undefined,
    label: 'Slip!',
  })
  logLine(s, `Vagabond slips to ${to.kind === 'clearing' ? `clearing ${to.id}` : `forest ${to.id}`}`)
  if (to.kind === 'clearing') onEnterClearing(s, 'vagabond', to.id)
}

// ---------------------------------------------------------------- Daylight

function daylight(s: GameState): string | null {
  if (s.turn.faction !== 'vagabond' || s.turn.phase !== 'daylight') return 'Only in Vagabond Daylight'
  return null
}

function hostileWarriorsIn(s: GameState, id: number): boolean {
  const v = s.vagabond!
  const c = clearing(s, id)
  return s.order.some((f) => v.relationships[f] === 'hostile' && c.warriors[f] > 0)
}

export function vbMoveCost(s: GameState, to: number): number {
  return 1 + (hostileWarriorsIn(s, to) ? 1 : 0)
}

export function vbMoveProblem(s: GameState, to: number): string | null {
  const d = daylight(s)
  if (d) return d
  const loc = s.vagabond!.location
  if (!loc) return 'Vagabond not on map'
  const adjacent =
    loc.kind === 'clearing'
      ? clearingDef(loc.id).neighbors.includes(to)
      : forestDef(loc.id).clearings.includes(to)
  if (!adjacent) return 'Clearings not connected'
  const cost = vbMoveCost(s, to)
  if (readyCount(s, 'boot') < cost)
    return cost > 1 ? 'Need 2 Ready Boots (Hostile)' : 'Need 1 Ready Boot'
  return null
}

export function vbMove(s: GameState, to: number): void {
  const p = vbMoveProblem(s, to)
  if (p) fail('badMove', p)
  exhaustItems(s, 'boot', vbMoveCost(s, to))
  s.turn.actionsTaken++
  moveVagabondPawn(s, to)
}

export function vbBattleProblem(s: GameState, clearingId: number, defender: Faction): string | null {
  const d = daylight(s)
  if (d) return d
  if (vbClearing(s) !== clearingId) return 'Vagabond must be there'
  if (readyCount(s, 'sword') < 1) return 'Need 1 Ready Sword'
  if (!battleTargets(s, 'vagabond', clearingId).includes(defender)) return 'No enemy pieces there'
  return null
}

export function vbBattle(s: GameState, clearingId: number, defender: Faction): void {
  const p = vbBattleProblem(s, clearingId, defender)
  if (p) fail('badBattle', p)
  exhaustItems(s, 'sword')
  s.turn.actionsTaken++
  startBattle(s, 'vagabond', defender, clearingId)
}

export function exploreProblem(s: GameState): string | null {
  const d = daylight(s)
  if (d) return d
  const id = vbClearing(s)
  if (id === null) return 'Must be in a clearing'
  if (!clearing(s, id).ruin) return 'No Ruin here'
  if (readyCount(s, 'torch') < 1) return 'Need 1 Ready Torch'
  return null
}

export function explore(s: GameState): void {
  const p = exploreProblem(s)
  if (p) fail('badExplore', p)
  const id = vbClearing(s)!
  exhaustItems(s, 'torch')
  s.turn.actionsTaken++
  const c = clearing(s, id)
  const found = c.ruin!
  c.ruin = null
  s.vagabond!.items.push({ type: found, exhausted: false, damaged: false })
  emit(s, { type: 'explore', faction: 'vagabond', clearingId: id, label: `Ruins! Found ${found}` })
  logLine(s, `Vagabond explores the ruins in clearing ${id} and finds a ${found}`)
  addVp(s, 'vagabond', 1, 'Ruins', id)
}

export function aidProblem(
  s: GameState,
  target: Faction,
  cardId: number,
  takeItem?: ItemType,
): string | null {
  const d = daylight(s)
  if (d) return d
  const id = vbClearing(s)
  if (id === null) return 'Must be in a clearing'
  if (target === 'vagabond' || !s.players[target]) return 'Pick another faction'
  if (!isPresent(s, target, id)) return 'They need pieces here'
  if (!anyReadyItem(s)) return 'Need 1 Ready item'
  if (!player(s, 'vagabond').hand.includes(cardId)) return 'Card not in hand'
  const suit = suitOf(id)
  if (!cardMatches(cardId, suit)) return `Need matching ${suit} card`
  if (takeItem && !player(s, target).craftedItems.includes(takeItem)) return 'They lack that item'
  return null
}

export function aid(s: GameState, target: Faction, cardId: number, takeItem?: ItemType): void {
  const p = aidProblem(s, target, cardId, takeItem)
  if (p) fail('badAid', p)
  const v = s.vagabond!
  const id = vbClearing(s)!
  exhaustAnyItem(s)
  s.turn.actionsTaken++
  takeFromHand(s, 'vagabond', cardId)
  player(s, target).hand.push(cardId)
  emit(s, { type: 'aid', faction: 'vagabond', target, clearingId: id, label: 'Aid given' })
  if (takeItem) {
    const items = player(s, target).craftedItems
    items.splice(items.indexOf(takeItem), 1)
    v.items.push({ type: takeItem, exhausted: false, damaged: false })
    emit(s, { type: 'item', faction: 'vagabond', clearingId: id, label: `Took ${takeItem}` })
  }
  const rel = v.relationships[target] ?? 'indifferent'
  if (rel === 'hostile') return
  if (rel === 'allied') {
    addVp(s, 'vagabond', ALLIED_AID_VP, 'Allied aid', id)
    return
  }
  const step = RELATIONSHIP_NEXT[rel]
  if (!step) return
  const aids = (v.aidsThisTurn[target] ?? 0) + 1
  v.aidsThisTurn[target] = aids
  if (aids >= step.aids) {
    v.relationships[target] = step.next
    v.aidsThisTurn[target] = 0
    emit(s, {
      type: 'effect',
      faction: 'vagabond',
      target,
      label: step.next === 'allied' ? 'Allied!' : 'Friendship grows',
    })
    addVp(s, 'vagabond', step.vp, 'Relationship', id)
  }
}

export function questProblem(s: GameState, questId: number): string | null {
  const d = daylight(s)
  if (d) return d
  const v = s.vagabond!
  if (!v.questsActive.includes(questId)) return 'Quest not available'
  const q = quest(questId)
  const id = vbClearing(s)
  if (id === null || suitOf(id) !== q.suit) return `Go to a ${q.suit} clearing`
  const [a, b] = q.items
  if (a === b ? readyCount(s, a) < 2 : readyCount(s, a) < 1 || readyCount(s, b) < 1)
    return a === b ? `Need 2 Ready ${a}s` : `Need Ready ${a} + ${b}`
  return null
}

export function completedOfSuit(s: GameState, suit: ClearingSuit): number {
  return s.vagabond!.questsCompleted.filter((q) => quest(q).suit === suit).length
}

export function doQuest(s: GameState, questId: number, reward: 'vp' | 'draw'): void {
  const p = questProblem(s, questId)
  if (p) fail('badQuest', p)
  const v = s.vagabond!
  const q = quest(questId)
  for (const it of q.items) exhaustItems(s, it)
  s.turn.actionsTaken++
  v.questsActive = v.questsActive.filter((x) => x !== questId)
  v.questsCompleted.push(questId)
  const next = v.questDeck.shift()
  if (next !== undefined) v.questsActive.push(next)
  const id = vbClearing(s)!
  emit(s, { type: 'quest', faction: 'vagabond', clearingId: id, label: `Quest: ${q.name}` })
  logLine(s, `Vagabond completes quest ${q.name}`)
  if (reward === 'vp') addVp(s, 'vagabond', completedOfSuit(s, q.suit), 'Quest', id)
  else drawCards(s, 'vagabond', 2)
}

export function strikeProblem(
  s: GameState,
  target: Faction,
  piece?: BuildingType | TokenType | 'warrior',
): string | null {
  const d = daylight(s)
  if (d) return d
  const id = vbClearing(s)
  if (id === null) return 'Must be in a clearing'
  if (readyCount(s, 'crossbow') < 1) return 'Need 1 Ready Crossbow'
  if (target === 'vagabond' || !s.players[target]) return 'Pick another faction'
  const c = clearing(s, id)
  const hasWarriors = c.warriors[target] > 0
  const others = [
    ...c.buildings.filter((b) => b.faction === target).map((b) => b.type),
    ...c.tokens.filter((t) => t.faction === target).map((t) => t.type),
  ]
  if (!hasWarriors && !others.length) return 'No target pieces here'
  if (piece && piece !== 'warrior' && hasWarriors) return 'Must strike warriors first'
  if (piece && piece !== 'warrior' && !others.includes(piece)) return 'Piece not here'
  if (piece === 'warrior' && !hasWarriors) return 'No warriors here'
  return null
}

export function strike(
  s: GameState,
  target: Faction,
  piece?: BuildingType | TokenType | 'warrior',
): void {
  const p = strikeProblem(s, target, piece)
  if (p) fail('badStrike', p)
  const id = vbClearing(s)!
  exhaustItems(s, 'crossbow')
  s.turn.actionsTaken++
  const c = clearing(s, id)
  emit(s, { type: 'effect', faction: 'vagabond', target, clearingId: id, label: 'Strike!' })
  if (c.warriors[target] > 0) {
    removeWarriors(s, target, id, 1, { remover: 'vagabond', hostility: true })
    makeHostile(s, target)
    return
  }
  const b = c.buildings.find((x) => x.faction === target && (!piece || x.type === piece))
  if (b) {
    removeBuilding(s, id, target, b.type, { remover: 'vagabond' }, b.suit)
    return
  }
  const t = c.tokens.find((x) => x.faction === target && (!piece || x.type === piece))
  if (t) removeToken(s, id, target, t.type, { remover: 'vagabond' })
}

export function repairProblem(s: GameState, itemIndex: number): string | null {
  const d = daylight(s)
  if (d) return d
  const it = vbItems(s)[itemIndex]
  if (!it || !it.damaged) return 'Pick a damaged item'
  if (readyCount(s, 'hammer') < 1) return 'Need 1 Ready Hammer'
  return null
}

export function repair(s: GameState, itemIndex: number): void {
  const p = repairProblem(s, itemIndex)
  if (p) fail('badRepair', p)
  exhaustItems(s, 'hammer')
  s.turn.actionsTaken++
  const it = vbItems(s)[itemIndex]!
  it.damaged = false
  emit(s, { type: 'item', faction: 'vagabond', label: `${it.type} repaired` })
}

export function specialProblem(s: GameState, target?: Faction, cardId?: number): string | null {
  const d = daylight(s)
  if (d) return d
  if (readyCount(s, 'torch') < 1) return 'Need 1 Ready Torch'
  const v = s.vagabond!
  const id = vbClearing(s)
  switch (v.character) {
    case 'thief':
      if (id === null) return 'Must be in a clearing'
      if (!target || target === 'vagabond' || !s.players[target]) return 'Pick a faction here'
      if (!isPresent(s, target, id)) return 'They need pieces here'
      if (!player(s, target).hand.length) return 'They have no cards'
      return null
    case 'tinker': {
      if (id === null) return 'Must be in a clearing'
      const suit = suitOf(id)
      const opts = s.discard.filter((c) => cardMatches(c, suit))
      if (!opts.length) return `No ${suit} card in discard`
      if (cardId !== undefined && !opts.includes(cardId)) return 'Card not in discard'
      return null
    }
    case 'ranger':
      if (!vbItems(s).some((i) => i.damaged)) return 'No damaged items'
      return null
    default:
      return 'No character chosen'
  }
}

export function special(s: GameState, target?: Faction, cardId?: number): void {
  const p = specialProblem(s, target, cardId)
  if (p) fail('badSpecial', p)
  const v = s.vagabond!
  exhaustItems(s, 'torch')
  s.turn.actionsTaken++
  if (v.character === 'thief') {
    const hand = player(s, target!).hand
    const [stolen] = hand.splice(randomInt(s, hand.length), 1)
    player(s, 'vagabond').hand.push(stolen!)
    emit(s, { type: 'effect', faction: 'vagabond', target, label: 'Steal!' })
  } else if (v.character === 'tinker') {
    const suit = suitOf(vbClearing(s)!)
    const pick = cardId ?? s.discard.filter((c) => cardMatches(c, suit)).pop()!
    s.discard.splice(s.discard.lastIndexOf(pick), 1)
    player(s, 'vagabond').hand.push(pick)
    emit(s, { type: 'effect', faction: 'vagabond', label: 'Day Labor' })
  } else {
    let n = 3
    for (const it of v.items)
      if (n > 0 && it.damaged) {
        it.damaged = false
        n--
      }
    emit(s, { type: 'effect', faction: 'vagabond', label: 'Hideout repairs' })
  }
}

// ---------------------------------------------------------------- Evening

export function vagabondEveningStart(s: GameState): void {
  const loc = s.vagabond?.location
  if (loc?.kind === 'forest') {
    let n = 0
    for (const it of s.vagabond!.items)
      if (it.damaged) {
        it.damaged = false
        n++
      }
    if (n) emit(s, { type: 'item', faction: 'vagabond', amount: n, label: `Rested: ${n} repaired` })
  }
}

export function vagabondDrawCount(s: GameState): number {
  return 1 + undamagedCount(s, 'coin')
}

// ---------------------------------------------------------------- Legal actions

export function vagabondLegal(s: GameState): Action[] {
  const out: Action[] = []
  const v = s.vagabond!
  const t = s.turn
  if (!v.location) return out
  if (t.phase === 'birdsong' && !t.slipped)
    for (const to of adjacentLocations(v.location)) out.push({ type: 'slip', to })
  if (t.phase !== 'daylight') return out
  const here = vbClearing(s)
  const neighbors =
    v.location.kind === 'clearing'
      ? clearingDef(v.location.id).neighbors
      : forestDef(v.location.id).clearings
  for (const to of neighbors)
    if (!vbMoveProblem(s, to)) out.push({ type: 'move', from: here ?? 0, to, count: 1 })
  const hand = player(s, 'vagabond').hand
  for (const id of hand) if (!craftProblem(s, 'vagabond', id)) out.push({ type: 'craft', cardId: id })
  if (here !== null) {
    for (const f of battleTargets(s, 'vagabond', here))
      if (!vbBattleProblem(s, here, f)) out.push({ type: 'battle', clearingId: here, defender: f })
    if (!exploreProblem(s)) out.push({ type: 'explore' })
    for (const f of s.order) {
      if (f === 'vagabond') continue
      for (const id of hand) {
        if (aidProblem(s, f, id)) continue
        out.push({ type: 'aid', target: f, cardId: id })
        for (const item of new Set(player(s, f).craftedItems))
          out.push({ type: 'aid', target: f, cardId: id, takeItem: item })
      }
      if (!strikeProblem(s, f)) out.push({ type: 'strike', target: f })
      if (!specialProblem(s, f) && v.character === 'thief') out.push({ type: 'special', target: f })
    }
    for (const q of v.questsActive)
      if (!questProblem(s, q)) {
        out.push({ type: 'quest', questId: q, reward: 'vp' })
        out.push({ type: 'quest', questId: q, reward: 'draw' })
      }
  }
  v.items.forEach((it, i) => {
    if (it.damaged && !repairProblem(s, i)) out.push({ type: 'repair', itemIndex: i })
  })
  if (v.character !== 'thief' && !specialProblem(s)) out.push({ type: 'special' })
  return out
}
