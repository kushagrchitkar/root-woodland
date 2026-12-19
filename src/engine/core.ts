/**
 * Shared mutable-draft helpers. Every function here mutates the draft state that
 * `applyAction` cloned, so callers never see partial updates.
 */
import { card, cardMatches } from './deck'
import { FACTION_SHORT, SUPPORTER_CAP_WITHOUT_BASE, WARRIOR_TOTAL } from './factions/data'
import { clearing, clearingDef, suitOf } from './map'
import { shuffled } from './rng'
import type {
  BuildingType,
  ClearingSuit,
  Faction,
  GameEvent,
  GameState,
  PlayerState,
  Prompt,
  Suit,
  TokenType,
} from './types'

export class RuleError extends Error {
  readonly code: string
  readonly shortText: string
  constructor(code: string, shortText: string) {
    super(shortText)
    this.code = code
    this.shortText = shortText
  }
}

export function fail(code: string, shortText: string): never {
  throw new RuleError(code, shortText)
}

export function ensure(cond: unknown, code: string, shortText: string): asserts cond {
  if (!cond) throw new RuleError(code, shortText)
}

export function inGame(s: GameState, f: Faction): boolean {
  return !!s.players[f]
}

export function player(s: GameState, f: Faction): PlayerState {
  const p = s.players[f]
  if (!p) throw new RuleError('notInGame', `${FACTION_SHORT[f]} not playing`)
  return p
}

export function emit(s: GameState, ev: GameEvent): void {
  s.lastEvents.push(ev)
}

export function logLine(s: GameState, text: string): void {
  s.log.push(text)
  if (s.log.length > 250) s.log.splice(0, s.log.length - 250)
}

export function enemies(s: GameState, f: Faction): Faction[] {
  return s.order.filter((o) => o !== f)
}

// ---------------------------------------------------------------- VP & winning

export function canScore(s: GameState, f: Faction): boolean {
  const p = player(s, f)
  return p.activeDominance === null && p.coalitionWith === null
}

export function addVp(
  s: GameState,
  f: Faction,
  amount: number,
  label: string,
  clearingId?: number,
): void {
  if (amount === 0 || !inGame(s, f) || !canScore(s, f)) return
  const p = player(s, f)
  const before = p.vp
  p.vp = Math.max(0, p.vp + amount)
  const delta = p.vp - before
  if (delta === 0) return
  emit(s, {
    type: 'vp',
    faction: f,
    amount: delta,
    clearingId,
    label: `${delta > 0 ? '+' : ''}${delta} ⭐ ${label}`.trim(),
  })
  logLine(s, `${FACTION_SHORT[f]} ${delta > 0 ? 'scores' : 'loses'} ${Math.abs(delta)} VP (${label})`)
  checkVpWin(s, f)
}

export function checkVpWin(s: GameState, f: Faction): void {
  if (s.winner) return
  const p = player(s, f)
  const target = s.config.winVp ?? 30
  if (p.activeDominance !== null || p.vp < target) return
  const coalition = s.order.filter((o) => s.players[o]?.coalitionWith === f)
  declareWinner(s, [f, ...coalition], coalition.length ? 'coalition' : 'vp')
}

export function declareWinner(
  s: GameState,
  factions: Faction[],
  reason: 'vp' | 'dominance' | 'coalition',
): void {
  if (s.winner) return
  s.winner = { factions, reason }
  s.phase = 'gameOver'
  s.prompts = []
  s.battle = null
  emit(s, {
    type: 'win',
    faction: factions[0],
    label: `${factions.map((f) => FACTION_SHORT[f]).join(' + ')} win!`,
    detail: reason,
  })
  logLine(s, `${factions.map((f) => FACTION_SHORT[f]).join(' & ')} win by ${reason}!`)
}

// ---------------------------------------------------------------- Cards

export function drawOne(s: GameState): number | null {
  if (s.deck.length === 0) {
    if (s.discard.length === 0) return null
    s.deck = shuffled(s, s.discard)
    s.discard = []
    logLine(s, 'Discard pile reshuffled into the deck')
  }
  return s.deck.shift() ?? null
}

export function drawCards(s: GameState, f: Faction, n: number): number {
  let drawn = 0
  for (let i = 0; i < n; i++) {
    const id = drawOne(s)
    if (id === null) break
    player(s, f).hand.push(id)
    drawn++
  }
  if (drawn > 0) emit(s, { type: 'draw', faction: f, amount: drawn, label: `+${drawn} 🂠 drawn` })
  return drawn
}

/** Put a spent card in the discard pile (Dominance cards go to the shared display). */
export function discardCard(s: GameState, id: number): void {
  if (card(id).kind === 'dominance') s.dominanceAvailable.push(id)
  else s.discard.push(id)
}

export function takeFromHand(s: GameState, f: Faction, id: number): void {
  const hand = player(s, f).hand
  const i = hand.indexOf(id)
  ensure(i >= 0, 'cardNotInHand', 'Card not in hand')
  hand.splice(i, 1)
}

export function spendCard(s: GameState, f: Faction, id: number): void {
  takeFromHand(s, f, id)
  discardCard(s, id)
}

export function matchingCards(s: GameState, f: Faction, suit: Suit): number[] {
  return player(s, f).hand.filter((id) => cardMatches(id, suit))
}

/** Pick a card to pay with: prefer exact-suit non-special cards, keep birds and ambushes. */
export function pickPayment(
  s: GameState,
  f: Faction,
  suit: Suit,
  exclude: number[] = [],
): number | null {
  const opts = matchingCards(s, f, suit).filter((id) => !exclude.includes(id))
  if (!opts.length) return null
  return opts.sort((a, b) => paymentCost(a, suit) - paymentCost(b, suit))[0]!
}

function paymentCost(id: number, suit: Suit): number {
  const c = card(id)
  let cost = c.suit === 'bird' && suit !== 'bird' ? 5 : 0
  if (c.kind === 'ambush') cost += 4
  if (c.kind === 'dominance') cost += 1
  if (c.kind === 'favor' || c.kind === 'persistent') cost += 2
  return cost
}

// ---------------------------------------------------------------- Supplies

export function warriorSupply(s: GameState, f: Faction): number {
  if (f === 'marquise') return s.marquise?.warriorSupply ?? 0
  if (f === 'eyrie') return s.eyrie?.warriorSupply ?? 0
  if (f === 'alliance') return s.alliance?.warriorSupply ?? 0
  return 0
}

function adjustWarriorSupply(s: GameState, f: Faction, delta: number): void {
  if (f === 'marquise' && s.marquise) s.marquise.warriorSupply += delta
  else if (f === 'eyrie' && s.eyrie) s.eyrie.warriorSupply += delta
  else if (f === 'alliance' && s.alliance) s.alliance.warriorSupply += delta
}

/** Place up to n warriors from supply; returns how many were placed. */
export function placeWarriors(
  s: GameState,
  f: Faction,
  clearingId: number,
  n: number,
  quiet = false,
): number {
  const placed = Math.min(n, warriorSupply(s, f))
  if (placed <= 0) return 0
  adjustWarriorSupply(s, f, -placed)
  clearing(s, clearingId).warriors[f] += placed
  if (!quiet)
    emit(s, {
      type: 'place',
      faction: f,
      clearingId,
      amount: placed,
      label: `+${placed} warrior${placed > 1 ? 's' : ''}`,
    })
  return placed
}

/** Take warriors from the map back to supply (no triggers). */
export function returnWarriors(s: GameState, f: Faction, clearingId: number, n: number): number {
  const c = clearing(s, clearingId)
  const removed = Math.min(n, c.warriors[f])
  c.warriors[f] -= removed
  adjustWarriorSupply(s, f, removed)
  return removed
}

/** Officers come from the warrior supply. */
export function takeOfficer(s: GameState): boolean {
  const a = s.alliance
  if (!a || a.warriorSupply < 1) return false
  a.warriorSupply--
  a.officers++
  return true
}

export function totalWarriorsAccounted(s: GameState, f: Faction): number {
  const onMap = s.clearings.reduce((sum, c) => sum + c.warriors[f], 0)
  return onMap + warriorSupply(s, f) + (f === 'alliance' ? (s.alliance?.officers ?? 0) : 0)
}

export const WARRIORS = WARRIOR_TOTAL

// ---------------------------------------------------------------- Prompts

export function queuePrompt(s: GameState, prompt: Prompt): void {
  if (s.winner) return
  if (prompt.kind === 'outrage') {
    if (resolveOutrageAuto(s, prompt.faction, prompt.clearingId)) return
  }
  if (prompt.kind === 'fieldHospitals') {
    const existing = s.prompts.find(
      (p) => p.kind === 'fieldHospitals' && p.clearingId === prompt.clearingId,
    )
    if (existing && existing.kind === 'fieldHospitals') {
      existing.count += prompt.count
      return
    }
    if (!fieldHospitalsPossible(s, prompt.clearingId)) return
  }
  if (
    prompt.kind === 'discardHand' &&
    s.prompts.some((p) => p.kind === 'discardHand' && p.faction === prompt.faction)
  )
    return
  s.prompts.push(prompt)
}

export function fieldHospitalsPossible(s: GameState, clearingId: number): boolean {
  const m = s.marquise
  if (!m || m.keepClearing === null || !inGame(s, 'marquise')) return false
  return matchingCards(s, 'marquise', suitOf(clearingId)).length > 0
}

// ---------------------------------------------------------------- Outrage & supporters

export function supporterCapReached(s: GameState): boolean {
  const a = s.alliance
  if (!a) return true
  const hasBase = Object.values(a.bases).some(Boolean)
  return !hasBase && a.supporters.length >= SUPPORTER_CAP_WITHOUT_BASE
}

export function addSupporter(s: GameState, id: number): boolean {
  if (supporterCapReached(s)) {
    discardCard(s, id)
    return false
  }
  s.alliance!.supporters.push(id)
  return true
}

/** Returns true when outrage needs no choice and was resolved right away. */
function resolveOutrageAuto(s: GameState, payer: Faction, clearingId: number): boolean {
  if (!s.alliance || payer === 'alliance') return true
  const suit = suitOf(clearingId)
  const opts = matchingCards(s, payer, suit)
  emit(s, { type: 'outrage', faction: payer, clearingId, target: 'alliance', label: 'Outrage!' })
  if (opts.length === 0) {
    s.revealed = { viewer: 'alliance', owner: payer, cards: [...player(s, payer).hand] }
    const drawn = drawOne(s)
    if (drawn !== null) addSupporter(s, drawn)
    logLine(
      s,
      `Outrage! ${FACTION_SHORT[payer]} has no ${suit} card: hand shown, Alliance draws a supporter`,
    )
    return true
  }
  if (opts.length === 1 || player(s, payer).isBot) {
    const pay = pickPayment(s, payer, suit)!
    takeFromHand(s, payer, pay)
    addSupporter(s, pay)
    logLine(s, `Outrage! ${FACTION_SHORT[payer]} gives a ${suit} card to the Alliance`)
    return true
  }
  return false
}

export function payOutrage(s: GameState, payer: Faction, clearingId: number, cardId: number): void {
  ensure(
    cardMatches(cardId, suitOf(clearingId)),
    'outrageSuit',
    `Need matching ${suitOf(clearingId)} card`,
  )
  takeFromHand(s, payer, cardId)
  addSupporter(s, cardId)
  logLine(s, `Outrage! ${FACTION_SHORT[payer]} gives a card to the Alliance`)
}

/** Called whenever a faction moves pieces into a clearing. */
export function onEnterClearing(s: GameState, mover: Faction, clearingId: number): void {
  if (mover === 'alliance' || !s.alliance) return
  if (clearing(s, clearingId).tokens.some((t) => t.type === 'sympathy'))
    queuePrompt(s, { kind: 'outrage', faction: mover, clearingId })
}

// ---------------------------------------------------------------- Removal

export interface RemovalContext {
  remover: Faction | null
  inBattle?: boolean
  /** Strike / battle: Vagabond hostility applies. */
  hostility?: boolean
}

export function removeWarriors(
  s: GameState,
  owner: Faction,
  clearingId: number,
  n: number,
  ctx: RemovalContext,
): number {
  const removed = returnWarriors(s, owner, clearingId, n)
  if (removed <= 0) return 0
  emit(s, {
    type: 'hit',
    faction: owner,
    clearingId,
    amount: removed,
    label: `-${removed} warrior${removed > 1 ? 's' : ''}`,
  })
  if (ctx.remover && ctx.remover !== owner) {
    if (owner === 'marquise')
      queuePrompt(s, { kind: 'fieldHospitals', faction: 'marquise', clearingId, count: removed })
    if (ctx.remover === 'vagabond' && ctx.hostility) makeHostile(s, owner)
  }
  return removed
}

export function makeHostile(s: GameState, f: Faction): void {
  const v = s.vagabond
  if (!v || f === 'vagabond' || v.relationships[f] === 'hostile') return
  v.relationships[f] = 'hostile'
  emit(s, { type: 'effect', faction: 'vagabond', target: f, label: `${FACTION_SHORT[f]} now Hostile` })
  logLine(s, `${FACTION_SHORT[f]} became Hostile to the Vagabond`)
}

export function removeBuilding(
  s: GameState,
  clearingId: number,
  owner: Faction,
  type: BuildingType,
  ctx: RemovalContext,
  suit?: ClearingSuit,
): void {
  const c = clearing(s, clearingId)
  const i = c.buildings.findIndex(
    (b) => b.faction === owner && b.type === type && (!suit || b.suit === suit),
  )
  ensure(i >= 0, 'noBuilding', 'No such building')
  const [b] = c.buildings.splice(i, 1)
  if (
    owner === 'marquise' &&
    s.marquise &&
    (type === 'sawmill' || type === 'workshop' || type === 'recruiter')
  )
    s.marquise.buildingSupply[type]++
  if (owner === 'eyrie' && s.eyrie && type === 'roost') s.eyrie.roostSupply++
  emit(s, { type: 'remove', faction: owner, clearingId, label: `${type} destroyed` })
  logLine(s, `${FACTION_SHORT[owner]} ${type} removed in clearing ${clearingId}`)
  if (owner === 'alliance' && type === 'base' && b?.suit) loseBase(s, b.suit)
  if (ctx.remover && ctx.remover !== owner) addVp(s, ctx.remover, 1, 'building', clearingId)
}

export function removeToken(
  s: GameState,
  clearingId: number,
  owner: Faction,
  type: TokenType,
  ctx: RemovalContext,
): void {
  const c = clearing(s, clearingId)
  const i = c.tokens.findIndex((t) => t.faction === owner && t.type === type)
  ensure(i >= 0, 'noToken', 'No such token')
  c.tokens.splice(i, 1)
  if (type === 'wood' && s.marquise) s.marquise.woodSupply++
  if (type === 'keep' && s.marquise) s.marquise.keepClearing = null
  if (type === 'sympathy' && s.alliance) s.alliance.sympathySupply++
  emit(s, { type: 'remove', faction: owner, clearingId, label: `${type} removed` })
  if (ctx.remover && ctx.remover !== owner) {
    addVp(s, ctx.remover, 1, 'token', clearingId)
    if (type === 'sympathy') queuePrompt(s, { kind: 'outrage', faction: ctx.remover, clearingId })
  }
}

/** Base removal: discard matching & bird supporters, lose half the officers (rounded up). */
export function loseBase(s: GameState, suit: ClearingSuit): void {
  const a = s.alliance
  if (!a) return
  a.bases[suit] = false
  const keep: number[] = []
  for (const id of a.supporters) {
    if (cardMatches(id, suit)) discardCard(s, id)
    else keep.push(id)
  }
  const lostSupporters = a.supporters.length - keep.length
  a.supporters = keep
  const lostOfficers = Math.ceil(a.officers / 2)
  a.officers -= lostOfficers
  a.warriorSupply += lostOfficers
  emit(s, {
    type: 'effect',
    faction: 'alliance',
    label: 'Base lost!',
    detail: `-${lostSupporters} supporters, -${lostOfficers} officers`,
  })
  logLine(
    s,
    `Alliance ${suit} base lost: ${lostSupporters} supporters and ${lostOfficers} officers gone`,
  )
}

/** Remove every enemy piece of a faction in a clearing (Revolt / Favor). Returns buildings+tokens removed. */
export function removeAllEnemyPieces(s: GameState, clearingId: number, remover: Faction): number {
  const c = clearing(s, clearingId)
  let scored = 0
  for (const f of s.order) {
    if (f === remover || f === 'vagabond') continue
    if (c.warriors[f] > 0) removeWarriors(s, f, clearingId, c.warriors[f], { remover })
    for (const b of c.buildings.filter((x) => x.faction === f)) {
      removeBuilding(s, clearingId, f, b.type, { remover }, b.suit)
      scored++
    }
    for (const t of c.tokens.filter((x) => x.faction === f)) {
      removeToken(s, clearingId, f, t.type, { remover })
      scored++
    }
  }
  return scored
}

export function describeClearing(id: number): string {
  const d = clearingDef(id)
  return `${d.suit} clearing ${id}`
}
