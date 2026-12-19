/** Eyrie Dynasties: setup, Decree, Turmoil, roost scoring. */
import { startBattle } from '../battle'
import {
  addVp,
  discardCard,
  drawCards,
  emit,
  ensure,
  fail,
  logLine,
  placeWarriors,
  player,
  queuePrompt,
  takeFromHand,
} from '../core'
import { card } from '../deck'
import {
  CLEARING_IDS,
  CORNERS,
  OPPOSITE_CORNER,
  canPlaceIn,
  clearing,
  openSlots,
  rules,
  suitOf,
  totalPieces,
} from '../map'
import { battleOptions, craftProblem, doMove, moveProblem, movePairs } from '../shared'
import type { Action, DecreeCard, DecreeColumn, EyrieLeader, Faction, GameState, Suit } from '../types'
import { DECREE_COLUMNS } from '../types'
import { LEADERS, LEADER_VIZIERS, ROOST_TOTAL, ROOST_VP } from './data'

export function decreeCardSuit(dc: DecreeCard): Suit {
  return 'vizier' in dc ? 'bird' : card(dc.cardId).suit
}

export function roostsOnMap(s: GameState): number {
  return ROOST_TOTAL - (s.eyrie?.roostSupply ?? ROOST_TOTAL)
}

export function roostClearings(s: GameState): number[] {
  return CLEARING_IDS.filter((id) =>
    clearing(s, id).buildings.some((b) => b.faction === 'eyrie' && b.type === 'roost'),
  )
}

export function eyrieDrawCount(s: GameState): number {
  const r = roostsOnMap(s)
  return 1 + (r >= 3 ? 1 : 0) + (r >= 6 ? 1 : 0)
}

// ---------------------------------------------------------------- Setup

export function eyrieCornerOptions(s: GameState): number[] {
  const keep = s.marquise?.keepClearing
  if (keep !== null && keep !== undefined) return [OPPOSITE_CORNER[keep]!]
  return [...CORNERS]
}

export function placeRoost(s: GameState, clearingId: number): void {
  const e = s.eyrie!
  ensure(e.roostSupply > 0, 'noRoost', 'No Roosts left')
  ensure(openSlots(s, clearingId) > 0, 'noSlot', 'No open building slot')
  ensure(canPlaceIn(s, 'eyrie', clearingId), 'keep', 'Keep blocks placement')
  e.roostSupply--
  clearing(s, clearingId).buildings.push({ type: 'roost', faction: 'eyrie' })
  emit(s, { type: 'place', faction: 'eyrie', clearingId, label: 'Roost built' })
}

export function setupEyrieCorner(s: GameState, clearingId: number): void {
  ensure(eyrieCornerOptions(s).includes(clearingId), 'eyrieCorner', 'Pick the opposite corner')
  placeRoost(s, clearingId)
  placeWarriors(s, 'eyrie', clearingId, 6, true)
  logLine(s, `Eyrie nest in clearing ${clearingId}`)
}

export function leaderOptions(s: GameState): EyrieLeader[] {
  const e = s.eyrie!
  const fresh = LEADERS.filter((l) => !e.usedLeaders.includes(l) && l !== e.leader)
  if (fresh.length) return fresh
  return LEADERS.filter((l) => l !== e.leader)
}

export function chooseLeader(s: GameState, leader: EyrieLeader): void {
  const e = s.eyrie!
  ensure(leaderOptions(s).includes(leader), 'badLeader', 'Leader not available')
  if (!LEADERS.some((l) => !e.usedLeaders.includes(l) && l !== e.leader)) e.usedLeaders = []
  for (const col of DECREE_COLUMNS) e.decree[col] = e.decree[col].filter((dc) => !('vizier' in dc))
  e.leader = leader
  e.usedLeaders.push(leader)
  for (const col of LEADER_VIZIERS[leader]) e.decree[col].push({ vizier: true })
  emit(s, { type: 'effect', faction: 'eyrie', label: `New leader: ${leader}` })
  logLine(s, `Eyrie crown a new leader: ${leader}`)
}

// ---------------------------------------------------------------- Birdsong

export function startEyrieBirdsong(s: GameState): void {
  if (player(s, 'eyrie').hand.length === 0) drawCards(s, 'eyrie', 1)
}

export function addToDecreeProblem(s: GameState, column: DecreeColumn, cardId: number): string | null {
  if (s.turn.faction !== 'eyrie' || s.turn.phase !== 'birdsong') return 'Only in Eyrie Birdsong'
  if (!DECREE_COLUMNS.includes(column)) return 'Unknown Decree column'
  if (!player(s, 'eyrie').hand.includes(cardId)) return 'Card not in hand'
  if (s.turn.decreeAdded >= 2) return 'Decree takes 2 cards max'
  if (card(cardId).suit === 'bird' && s.turn.decreeBirdAdded) return 'Only 1 Bird card per turn'
  return null
}

export function addToDecree(s: GameState, column: DecreeColumn, cardId: number): void {
  const p = addToDecreeProblem(s, column, cardId)
  if (p) fail('badDecree', p)
  takeFromHand(s, 'eyrie', cardId)
  s.eyrie!.decree[column].push({ cardId })
  s.turn.decreeAdded++
  if (card(cardId).suit === 'bird') s.turn.decreeBirdAdded = true
  emit(s, { type: 'effect', faction: 'eyrie', label: `Decree +${column}` })
  logLine(s, `Eyrie add a ${card(cardId).suit} card to ${column}`)
}

export function canEndEyrieBirdsong(s: GameState): boolean {
  return s.turn.decreeAdded > 0 || player(s, 'eyrie').hand.length === 0
}

export function emergencyRoostOptions(s: GameState): number[] {
  const valid = CLEARING_IDS.filter((id) => openSlots(s, id) > 0 && canPlaceIn(s, 'eyrie', id))
  if (!valid.length) return []
  const fewest = Math.min(...valid.map((id) => totalPieces(s, id)))
  return valid.filter((id) => totalPieces(s, id) === fewest)
}

export function emergencyRoostCheck(s: GameState): void {
  if (roostsOnMap(s) > 0 || s.eyrie!.roostSupply === 0) return
  const opts = emergencyRoostOptions(s)
  if (opts.length === 1) placeEmergencyRoost(s, opts[0]!)
  else if (opts.length > 1) queuePrompt(s, { kind: 'emergencyRoost', faction: 'eyrie', options: opts })
}

export function placeEmergencyRoost(s: GameState, clearingId: number): void {
  placeRoost(s, clearingId)
  placeWarriors(s, 'eyrie', clearingId, 3)
  logLine(s, `Eyrie build a new roost in clearing ${clearingId}`)
}

// ---------------------------------------------------------------- Decree resolution

export interface DecreeSlot {
  column: DecreeColumn
  index: number
  suit: Suit
}

/** Unresolved cards in the current (leftmost unfinished) Decree column. */
export function currentDecree(s: GameState): { column: DecreeColumn; slots: DecreeSlot[] } | null {
  const e = s.eyrie
  if (!e) return null
  for (const column of DECREE_COLUMNS) {
    const resolved = s.turn.decreeResolved[column]
    const slots = e.decree[column]
      .map((dc, index) => ({ column, index, suit: decreeCardSuit(dc) }))
      .filter((x) => !resolved.includes(x.index))
    if (slots.length) return { column, slots }
  }
  return null
}

function slotFor(s: GameState, column: DecreeColumn, clearingId: number): DecreeSlot | null {
  const cur = currentDecree(s)
  if (!cur || cur.column !== column) return null
  const suit = suitOf(clearingId)
  return cur.slots.find((x) => x.suit === suit) ?? cur.slots.find((x) => x.suit === 'bird') ?? null
}

function decreeTiming(s: GameState, column: DecreeColumn): string | null {
  if (s.turn.faction !== 'eyrie' || s.turn.phase !== 'daylight') return 'Only in Eyrie Daylight'
  const cur = currentDecree(s)
  if (!cur) return 'Decree complete'
  if (cur.column !== column) return `Resolve ${cur.column} first`
  return null
}

function resolveSlot(s: GameState, slot: DecreeSlot): void {
  s.turn.decreeResolved[slot.column].push(slot.index)
  s.turn.decreeStarted = true
}

export function decreeRecruitProblem(s: GameState, clearingId: number): string | null {
  const t = decreeTiming(s, 'recruit')
  if (t) return t
  if (!slotFor(s, 'recruit', clearingId)) return 'Card suit does not match'
  if (!roostClearings(s).includes(clearingId)) return 'Need a Roost here'
  if (s.eyrie!.warriorSupply < 1) return 'No warriors in supply'
  return null
}

export function decreeRecruit(s: GameState, clearingId: number): void {
  const p = decreeRecruitProblem(s, clearingId)
  if (p) fail('badRecruit', p)
  resolveSlot(s, slotFor(s, 'recruit', clearingId)!)
  const n = s.eyrie!.leader === 'charismatic' ? 2 : 1
  placeWarriors(s, 'eyrie', clearingId, n)
  logLine(s, `Eyrie recruit in clearing ${clearingId}`)
}

export function decreeMoveProblem(
  s: GameState,
  from: number,
  to: number,
  count: number,
): string | null {
  const t = decreeTiming(s, 'move')
  if (t) return t
  if (!slotFor(s, 'move', from)) return 'Card suit does not match'
  return moveProblem(s, 'eyrie', from, to, count)
}

export function decreeMove(s: GameState, from: number, to: number, count: number): void {
  const p = decreeMoveProblem(s, from, to, count)
  if (p) fail('badMove', p)
  resolveSlot(s, slotFor(s, 'move', from)!)
  doMove(s, 'eyrie', from, to, count)
}

export function decreeBattleProblem(
  s: GameState,
  clearingId: number,
  defender: Faction,
): string | null {
  const t = decreeTiming(s, 'battle')
  if (t) return t
  if (!slotFor(s, 'battle', clearingId)) return 'Card suit does not match'
  const opt = battleOptions(s, 'eyrie', (id) => id === clearingId)[0]
  if (!opt) return 'No battle possible here'
  if (!opt.defenders.includes(defender)) return 'No enemy pieces there'
  return null
}

export function decreeBattle(s: GameState, clearingId: number, defender: Faction): void {
  const p = decreeBattleProblem(s, clearingId, defender)
  if (p) fail('badBattle', p)
  resolveSlot(s, slotFor(s, 'battle', clearingId)!)
  startBattle(s, 'eyrie', defender, clearingId)
}

export function decreeBuildProblem(s: GameState, clearingId: number): string | null {
  const t = decreeTiming(s, 'build')
  if (t) return t
  if (!slotFor(s, 'build', clearingId)) return 'Card suit does not match'
  if (s.eyrie!.roostSupply < 1) return 'No Roosts left'
  if (!rules(s, 'eyrie', clearingId)) return 'Must rule this clearing'
  if (roostClearings(s).includes(clearingId)) return 'Already has a Roost'
  if (!canPlaceIn(s, 'eyrie', clearingId)) return 'Keep blocks placement'
  if (openSlots(s, clearingId) < 1) return 'No open building slot'
  return null
}

export function decreeBuild(s: GameState, clearingId: number): void {
  const p = decreeBuildProblem(s, clearingId)
  if (p) fail('badBuild', p)
  resolveSlot(s, slotFor(s, 'build', clearingId)!)
  placeRoost(s, clearingId)
  logLine(s, `Eyrie build a roost in clearing ${clearingId}`)
}

/** Every legal Decree action for the current column. */
export function decreeActions(s: GameState): Action[] {
  const cur = currentDecree(s)
  if (!cur || s.turn.phase !== 'daylight') return []
  const out: Action[] = []
  switch (cur.column) {
    case 'recruit':
      for (const id of roostClearings(s))
        if (!decreeRecruitProblem(s, id)) out.push({ type: 'recruit', clearingId: id })
      break
    case 'move':
      for (const [from, to] of movePairs(s, 'eyrie', (id) => !!slotFor(s, 'move', id))) {
        const n = clearing(s, from).warriors.eyrie
        for (let count = 1; count <= n; count++) out.push({ type: 'move', from, to, count })
      }
      break
    case 'battle':
      for (const b of battleOptions(s, 'eyrie', (id) => !!slotFor(s, 'battle', id)))
        for (const defender of b.defenders)
          out.push({ type: 'battle', clearingId: b.clearingId, defender })
      break
    case 'build':
      for (const id of CLEARING_IDS)
        if (!decreeBuildProblem(s, id)) out.push({ type: 'build', clearingId: id })
      break
  }
  return out
}

export function decreeStuck(s: GameState): boolean {
  return currentDecree(s) !== null && decreeActions(s).length === 0
}

export function decreeBirdCount(s: GameState): number {
  const e = s.eyrie!
  return DECREE_COLUMNS.reduce(
    (n, col) => n + e.decree[col].filter((dc) => decreeCardSuit(dc) === 'bird').length,
    0,
  )
}

export function turmoil(s: GameState): void {
  const e = s.eyrie!
  const birds = decreeBirdCount(s)
  emit(s, { type: 'turmoil', faction: 'eyrie', amount: birds, label: 'Turmoil!' })
  logLine(s, `Turmoil! The Eyrie lose ${birds} VP and their leader`)
  addVp(s, 'eyrie', -birds, 'Humiliated')
  for (const col of DECREE_COLUMNS) {
    for (const dc of e.decree[col]) if (!('vizier' in dc)) discardCard(s, dc.cardId)
    e.decree[col] = e.decree[col].filter((dc) => 'vizier' in dc)
  }
  queuePrompt(s, { kind: 'chooseLeader', faction: 'eyrie', reason: 'turmoil' })
}

/** Evening start: score Roost track. */
export function eyrieEveningScore(s: GameState): void {
  const vp = ROOST_VP[roostsOnMap(s)] ?? 0
  addVp(s, 'eyrie', vp, 'Roosts')
}

// ---------------------------------------------------------------- Legal actions

export function eyrieLegal(s: GameState): Action[] {
  const out: Action[] = []
  const p = player(s, 'eyrie')
  if (s.turn.phase === 'birdsong') {
    for (const id of p.hand)
      for (const column of DECREE_COLUMNS)
        if (!addToDecreeProblem(s, column, id)) out.push({ type: 'addToDecree', column, cardId: id })
  }
  if (s.turn.phase === 'daylight') {
    if (!s.turn.decreeStarted)
      for (const id of p.hand)
        if (!craftProblem(s, 'eyrie', id)) out.push({ type: 'craft', cardId: id })
    out.push(...decreeActions(s))
  }
  return out
}

// ---------------------------------------------------------------- Turmoil risk

export interface DecreeRisk {
  column: DecreeColumn
  suit: Suit
  /** Card id, or null for a Vizier. */
  cardId: number | null
  ok: boolean
  reason: string
}

function capacityBySuit(s: GameState, column: DecreeColumn): Record<string, number> {
  const cap: Record<string, number> = { fox: 0, rabbit: 0, mouse: 0 }
  const roosts = roostClearings(s)
  for (const id of CLEARING_IDS) {
    const suit = suitOf(id)
    const c = clearing(s, id)
    switch (column) {
      case 'recruit':
        if (roosts.includes(id) && s.eyrie!.warriorSupply > 0) cap[suit] = 99
        break
      case 'move':
        if (c.warriors.eyrie > 0 && movePairs(s, 'eyrie', (x) => x === id).length)
          cap[suit]! += c.warriors.eyrie
        break
      case 'battle':
        if (c.warriors.eyrie > 0 && battleOptions(s, 'eyrie', (x) => x === id).length)
          cap[suit]! += c.warriors.eyrie
        break
      case 'build':
        if (
          rules(s, 'eyrie', id) &&
          !roosts.includes(id) &&
          openSlots(s, id) > 0 &&
          canPlaceIn(s, 'eyrie', id) &&
          s.eyrie!.roostSupply > 0
        )
          cap[suit]!++
        break
    }
  }
  return cap
}

const RISK_TEXT: Record<DecreeColumn, string> = {
  recruit: 'No matching Roost',
  move: 'No matching warriors',
  battle: 'No matching battle',
  build: 'No matching build spot',
}

/** Estimate which Decree cards could not be fulfilled right now (Turmoil risk). */
export function decreeRisks(
  s: GameState,
  extra: { column: DecreeColumn; cardId: number }[] = [],
): DecreeRisk[] {
  const e = s.eyrie
  if (!e) return []
  const out: DecreeRisk[] = []
  const recruitSuits = new Set<string>()
  for (const column of DECREE_COLUMNS) {
    const resolving = s.turn.faction === 'eyrie' && s.turn.phase === 'daylight'
    const done = resolving ? s.turn.decreeResolved[column] : []
    const cards: { suit: Suit; cardId: number | null }[] = e.decree[column]
      .map((dc, i) => ({ suit: decreeCardSuit(dc), cardId: 'vizier' in dc ? null : dc.cardId, i }))
      .filter((x) => !done.includes(x.i))
      .map(({ suit, cardId }) => ({ suit, cardId }))
    for (const x of extra)
      if (x.column === column) cards.push({ suit: card(x.cardId).suit, cardId: x.cardId })
    const cap = capacityBySuit(s, column)
    if (column === 'move' || column === 'battle')
      for (const suit of recruitSuits) cap[suit] = Math.max(cap[suit]!, 1) + 1
    const ordered = [
      ...cards.filter((c) => c.suit !== 'bird'),
      ...cards.filter((c) => c.suit === 'bird'),
    ]
    for (const c of ordered) {
      let ok = false
      if (c.suit === 'bird') {
        const best = (Object.keys(cap) as string[]).sort((a, b) => cap[b]! - cap[a]!)[0]!
        if (cap[best]! > 0) {
          ok = true
          cap[best]!--
        }
      } else if (cap[c.suit]! > 0) {
        ok = true
        cap[c.suit]!--
      }
      if (column === 'recruit' && ok) {
        if (c.suit === 'bird') for (const id of roostClearings(s)) recruitSuits.add(suitOf(id))
        else recruitSuits.add(c.suit)
      }
      out.push({
        column,
        suit: c.suit,
        cardId: c.cardId,
        ok,
        reason: ok ? 'Looks doable' : RISK_TEXT[column],
      })
    }
  }
  return out
}
