/**
 * Heuristic bots. `chooseBotAction` answers every decision the engine can ask:
 * setup, main turns, battle windows, prompts, discards and Dominance.
 * Scoring is deterministic; the engine never depends on this module.
 */
import { battleModifierOptions, battleStrength, hitOptions } from './battle'
import { card, cardMatches, quest } from './deck'
import { FACTION_SHORT, LEADER_VIZIERS, RELATIONSHIP_NEXT, TRACK_ITEMS } from './factions/data'
import * as alliance from './factions/alliance'
import * as eyrie from './factions/eyrie'
import * as marquise from './factions/marquise'
import * as vagabond from './factions/vagabond'
import { satchelCapacity, satchelCount, undamagedCount, vbItems } from './factions/vagabondItems'
import { applyAction, defaultSetupAction, getDecider, getLegalActions } from './game'
import {
  CLEARING_IDS,
  clearing,
  clearingDef,
  canPlaceIn,
  clearingsOfSuit,
  distance,
  getClearingRule,
  openSlots,
  rules,
  ruledClearings,
  suitOf,
} from './map'
import type {
  Action,
  ClearingSuit,
  DecreeColumn,
  EyrieLeader,
  Faction,
  GameState,
  HitPick,
  ItemType,
  Prompt,
} from './types'
import { DECREE_COLUMNS } from './types'

// ---------------------------------------------------------------- Card values

export function cardValue(s: GameState, f: Faction, id: number): number {
  const c = card(id)
  let v = 1
  if (c.kind === 'ambush') v = 5
  if (c.kind === 'dominance') v = (s.players[f]?.vp ?? 0) >= 8 ? 4 : 1.5
  if (c.kind === 'item') v = 1 + (c.vp ?? 0) * 0.8 + (c.item && s.itemSupply[c.item] > 0 ? 0.5 : -0.5)
  if (c.kind === 'persistent' || c.kind === 'favor') v = 2
  if (c.suit === 'bird') v += 1
  if (f === 'alliance') v += 0.5
  return v
}

function cheapest(s: GameState, f: Faction, ids: number[]): number[] {
  return ids.slice().sort((a, b) => cardValue(s, f, a) - cardValue(s, f, b) || a - b)
}

// ---------------------------------------------------------------- Public API

export function chooseBotAction(s: GameState, lookahead = true): Action | null {
  const f = getDecider(s)
  if (!f) return null
  if (s.battle) return chooseBattle(s, f)
  if (s.prompts.length) return choosePrompt(s, s.prompts[0]!)
  const legal = getLegalActions(s)
  if (!legal.length) return null
  if (f === 'eyrie' && s.turn.phase === 'birdsong') {
    const add = chooseDecreeAddition(s)
    if (add) return add
  }
  if (f === 'eyrie' && s.turn.phase === 'daylight' && lookahead) return chooseEyrieDaylight(s, legal)
  let best: Action = legal[0]!
  let bestScore = -Infinity
  for (const a of legal) {
    const sc = scoreAction(s, f, a)
    if (sc > bestScore) {
      bestScore = sc
      best = a
    }
  }
  return best
}

/** Run bots until a human must decide (or the game ends). */
export function runBots(
  s: GameState,
  apply: (s: GameState, a: Action) => GameState,
  maxSteps = 5000,
): GameState {
  let cur = s
  for (let i = 0; i < maxSteps; i++) {
    const f = getDecider(cur)
    if (!f || !cur.players[f]?.isBot) return cur
    const a = chooseBotAction(cur)
    if (!a) return cur
    cur = apply(cur, a)
  }
  return cur
}

// ---------------------------------------------------------------- Prompts

function choosePrompt(s: GameState, p: Prompt): Action {
  switch (p.kind) {
    case 'setupKeep':
    case 'setupBuilding':
    case 'setupEyrieCorner':
    case 'setupCharacter':
    case 'setupForest':
      return defaultSetupAction(s, p)
    case 'chooseLeader':
      return { type: 'chooseLeader', leader: bestLeader(s) }
    case 'discardHand': {
      const hand = s.players[p.faction]!.hand
      return { type: 'discardCards', cardIds: cheapest(s, p.faction, hand).slice(0, hand.length - 5) }
    }
    case 'discardItems': {
      const order: ItemType[] = ['bag', 'coin', 'tea', 'hammer', 'crossbow', 'torch', 'sword', 'boot']
      const idx = vbItems(s)
        .map((it, i) => ({ it, i }))
        .filter(({ it }) => it.damaged || !TRACK_ITEMS.includes(it.type))
        .sort(
          (a, b) =>
            Number(b.it.damaged) - Number(a.it.damaged) ||
            order.indexOf(a.it.type) - order.indexOf(b.it.type),
        )
        .map(({ i }) => i)
      return { type: 'discardItems', itemIndices: idx.slice(0, satchelCount(s) - satchelCapacity(s)) }
    }
    case 'outrage': {
      const opts = s.players[p.faction]!.hand.filter((id) => cardMatches(id, suitOf(p.clearingId)))
      return { type: 'outragePay', cardId: cheapest(s, p.faction, opts)[0]! }
    }
    case 'fieldHospitals': {
      const opts = s.players.marquise!.hand.filter((id) => cardMatches(id, suitOf(p.clearingId)))
      const pay = cheapest(s, 'marquise', opts)[0]
      return {
        type: 'fieldHospitals',
        cardId: p.count >= 2 && pay !== undefined && cardValue(s, 'marquise', pay) < 4 ? pay : null,
      }
    }
    case 'emergencyRoost':
    case 'woodPlacement':
      return { type: 'chooseClearing', clearingId: p.options[0]! }
  }
}

/** Leader whose Loyal Viziers are least likely to cause Turmoil right now. */
export function bestLeader(s: GameState): EyrieLeader {
  const opts = eyrie.leaderOptions(s)
  const pref: EyrieLeader[] = ['builder', 'charismatic', 'commander', 'despot']
  let best = opts[0]!
  let bestRisk = Infinity
  for (const l of pref) {
    if (!opts.includes(l)) continue
    const cols = LEADER_VIZIERS[l]
    let risk = 0
    for (const col of cols) {
      if (
        col === 'battle' &&
        !CLEARING_IDS.some((id) => clearing(s, id).warriors.eyrie > 0 && battleTargetsFor(s, id))
      )
        risk++
      if (
        col === 'build' &&
        !CLEARING_IDS.some(
          (id) =>
            rules(s, 'eyrie', id) &&
            openSlots(s, id) > 0 &&
            !eyrie.roostClearings(s).includes(id) &&
            canPlaceIn(s, 'eyrie', id),
        )
      )
        risk++
    }
    if (risk < bestRisk) {
      bestRisk = risk
      best = l
    }
  }
  return best
}

function battleTargetsFor(s: GameState, id: number): boolean {
  const c = clearing(s, id)
  return s.order.some(
    (o) => o !== 'eyrie' && (c.warriors[o] > 0 || c.buildings.some((b) => b.faction === o)),
  )
}

function outragePenalty(s: GameState, f: Faction, to: number): number {
  if (f === 'alliance' || !s.alliance) return 0
  return clearing(s, to).tokens.some((t) => t.type === 'sympathy') ? 1.5 : 0
}

// ---------------------------------------------------------------- Battle

const HIT_ORDER: Record<string, number> = {
  'token:wood': 0,
  'token:sympathy': 1,
  'building:recruiter': 2,
  'building:workshop': 3,
  'building:sawmill': 4,
  'building:roost': 5,
  'building:base': 6,
  'token:keep': 7,
}
const ITEM_HIT_ORDER: ItemType[] = [
  'bag',
  'coin',
  'tea',
  'hammer',
  'crossbow',
  'torch',
  'boot',
  'sword',
]

function chooseBattle(s: GameState, f: Faction): Action {
  const b = s.battle!
  const legal = getLegalActions(s)
  switch (b.step) {
    case 'ambush': {
      const play = legal.find((a) => a.type === 'ambush' && a.cardId !== null)
      return play ?? { type: 'ambush', cardId: null }
    }
    case 'counterAmbush': {
      const play = legal.find((a) => a.type === 'counterAmbush' && a.cardId !== null)
      return play ?? { type: 'counterAmbush', cardId: null }
    }
    case 'attackerModifiers':
    case 'defenderModifiers': {
      const o = battleModifierOptions(s)
      const incoming = b.step === 'attackerModifiers' ? b.defenderRolled : b.attackerRolled
      const defPieces = hitOptions(s, b.defender, b.clearingId).length
      return {
        type: 'battleModifiers',
        armorers: o.armorers && incoming >= 2,
        sappers: o.sappers,
        brutalTactics:
          o.brutalTactics &&
          defPieces > 0 &&
          battleStrength(s, b.defender, b.clearingId) <= b.attackerRolled,
      }
    }
    case 'assignHits': {
      const ph = b.pendingHits[0]!
      const opts = hitOptions(s, f, b.clearingId)
      const need = Math.min(ph.count, opts.length)
      const rank = (p: HitPick) => {
        if (p.kind === 'item') {
          const it = vbItems(s)[p.index]!
          return ITEM_HIT_ORDER.indexOf(it.type) * 2 + (it.exhausted ? 0 : 1)
        }
        return HIT_ORDER[p.kind === 'building' ? `building:${p.building}` : `token:${p.token}`] ?? 9
      }
      return {
        type: 'assignHits',
        picks: opts
          .slice()
          .sort((x, y) => rank(x) - rank(y))
          .slice(0, need),
      }
    }
    default:
      return legal[0]!
  }
}

// ---------------------------------------------------------------- Scoring

function scoreAction(s: GameState, f: Faction, a: Action): number {
  switch (a.type) {
    case 'endPhase':
      return 0
    case 'craft':
      return craftScore(s, f, a.cardId)
    case 'activateDominance': {
      const p = s.players[f]!
      if (f === 'vagabond') return -5
      const suit = card(a.cardId).suit
      const othersMax = Math.max(0, ...s.order.filter((o) => o !== f).map((o) => s.players[o]!.vp))
      const late = othersMax >= 18 || s.turnNumber >= s.order.length * 8
      return wouldDominate(s, f, suit) && late && p.vp < 24 ? 12 : -5
    }
    case 'takeDominance':
      return wouldDominate(s, f, card(a.cardId).suit) && s.players[f]!.vp >= 10 ? 6 : -5
    case 'useEffect':
      return effectScore(s, f, a)
    case 'battle':
      return battleScore(s, f, a.clearingId, a.defender)
    default:
      break
  }
  if (f === 'marquise') return marquiseScore(s, a)
  if (f === 'eyrie') return eyrieScore(s, a)
  if (f === 'alliance') return allianceScore(s, a)
  return vagabondScore(s, a)
}

function wouldDominate(s: GameState, f: Faction, suit: ClearingSuit | 'bird'): boolean {
  if (suit === 'bird') return (rules(s, f, 1) && rules(s, f, 3)) || (rules(s, f, 2) && rules(s, f, 4))
  return clearingsOfSuit(suit).filter((c) => rules(s, f, c)).length >= 3
}

function enemyPiecesValue(s: GameState, f: Faction, suit: ClearingSuit): number {
  let v = 0
  for (const id of clearingsOfSuit(suit)) {
    const c = clearing(s, id)
    for (const o of s.order) if (o !== f && o !== 'vagabond') v += c.warriors[o] * 0.4
    v += c.buildings.filter((b) => b.faction !== f).length * 1.5
    v += c.tokens.filter((t) => t.faction !== f).length * 1.5
    v -= (c.warriors[f] + c.buildings.filter((b) => b.faction === f).length) * 1.5
  }
  return v
}

function craftScore(s: GameState, f: Faction, id: number): number {
  const c = card(id)
  if (c.kind === 'item') {
    const vp = f === 'eyrie' && s.eyrie?.leader !== 'builder' ? 1 : (c.vp ?? 0)
    return 2 + vp * 2.5
  }
  if (c.kind === 'favor' && c.favorSuit) return enemyPiecesValue(s, f, c.favorSuit) - 2
  switch (c.effect) {
    case 'royalClaim':
      return 3
    case 'commandWarren':
      return f === 'vagabond' ? 0.5 : 3
    case 'betterBurrowBank':
    case 'standAndDeliver':
      return 3
    case 'armorers':
    case 'sappers':
    case 'scoutingParty':
      return 2
    case 'cobbler':
      return 1.5
    case 'taxCollector':
      return f === 'vagabond' ? -1 : 2
    case 'brutalTactics':
      return 1
    case 'codebreakers':
      return 0.3
    default:
      return 0.5
  }
}

function leader(s: GameState, exclude: Faction): Faction | null {
  const others = s.order.filter((o) => o !== exclude && s.players[o]!.activeDominance === null)
  return others.sort((a, b) => s.players[b]!.vp - s.players[a]!.vp)[0] ?? null
}

function effectScore(s: GameState, f: Faction, a: Action & { type: 'useEffect' }): number {
  const c = card(a.cardId)
  switch (c.effect) {
    case 'royalClaim':
      return ruledClearings(s, f).length >= 4 ? ruledClearings(s, f).length : -1
    case 'betterBurrowBank': {
      const others = s.order.filter((o) => o !== f).sort((x, y) => s.players[x]!.vp - s.players[y]!.vp)
      return a.target === others[0] ? 3 : 1
    }
    case 'standAndDeliver':
      return a.target === leader(s, f) ? 2.5 : 0.5
    case 'commandWarren':
      return battleScore(s, f, a.clearingId!, a.target!)
    case 'taxCollector':
      return clearing(s, a.clearingId!).warriors[f] >= 3 && s.players[f]!.hand.length < 5 ? 1.5 : -1
    case 'codebreakers':
      return -1
    case 'cobbler':
      if (f === 'vagabond') return a.to !== undefined ? vbMoveScore(s, a.to) - 1 : -1
      return moveScore(s, f, a.from!, a.to!, a.count ?? 1) - 0.5
    default:
      return -1
  }
}

function battleScore(s: GameState, f: Faction, clearingId: number, defender: Faction): number {
  const mine = battleStrength(s, f, clearingId)
  const theirs = battleStrength(s, defender, clearingId)
  const c = clearing(s, clearingId)
  const targets =
    defender === 'vagabond'
      ? 0
      : c.buildings.filter((b) => b.faction === defender).length +
        c.tokens.filter((t) => t.faction === defender).length
  if (defender === 'vagabond') return -2
  if (f === 'vagabond') {
    if (theirs === 0 && targets > 0) return 5
    const rel = s.vagabond!.relationships[defender]
    return rel === 'hostile' && mine >= theirs + 1 ? 2 : -3
  }
  if (theirs === 0 && targets > 0) return 6 + targets
  if (mine >= theirs + 2) return 2 + targets * 1.5 + theirs * 0.5
  if (mine >= theirs && theirs > 0) return 0.5 + targets
  return -2
}

/** Value of a warrior move for rule-based factions. */
function moveScore(s: GameState, f: Faction, from: number, to: number, count: number): number {
  const cf = clearing(s, from)
  const ct = clearing(s, to)
  const ruleFrom = getClearingRule(s, from)
  const ruleTo = getClearingRule(s, to)
  const myFrom = (ruleFrom.countsByFaction[f] ?? 0) - count
  const myTo = (ruleTo.countsByFaction[f] ?? 0) + count
  const bestOther = (r: typeof ruleFrom) =>
    Math.max(
      0,
      ...Object.entries(r.countsByFaction)
        .filter(([k]) => k !== f)
        .map(([, v]) => v ?? 0),
    )
  const tie = f === 'eyrie'
  const rulesAfter = (mine: number, other: number) =>
    mine > other || (tie && mine === other && mine > 0)
  let score = -0.6
  const gainTo = !ruleTo.ruler || ruleTo.ruler !== f ? rulesAfter(myTo, bestOther(ruleTo)) : false
  const loseFrom = ruleFrom.ruler === f && !rulesAfter(myFrom, bestOther(ruleFrom))
  if (gainTo) score += 3 + Math.min(openSlots(s, to), 2) * 0.7
  if (loseFrom) score -= 3 + cf.buildings.filter((b) => b.faction === f).length
  const enemyTargets =
    ct.buildings.filter((b) => b.faction !== f).length + ct.tokens.filter((t) => t.faction !== f).length
  if (enemyTargets > 0) score += 1
  // Prefer minimal sufficient groups, but keep a garrison.
  if (cf.warriors[f] - count === 0 && cf.buildings.some((b) => b.faction === f)) score -= 1.5
  score -= count * 0.05
  return score - outragePenalty(s, f, to)
}

// ---------------------------------------------------------------- Marquise

function marquiseScore(s: GameState, a: Action): number {
  switch (a.type) {
    case 'build': {
      const type = a.building!
      const vp = marquise.nextBuildVp(s, type)
      const cost = marquise.nextBuildCost(s, type)
      const onMap = marquise.buildingsOnMap(s, type)
      let sc = 4 + vp * 2.5 - cost * 0.4
      if (type === 'sawmill' && onMap < 3) sc += 2
      if (type === 'recruiter' && onMap < 2) sc += 1
      return sc
    }
    case 'recruit':
      return 2.5 + marquise.buildingClearings(s, 'recruiter').length * 0.8
    case 'overwork':
      return s.players.marquise!.hand.length > 2 ? 1.6 : 0.6
    case 'move':
      return moveScore(s, 'marquise', a.from, a.to, a.count)
    case 'spendBird': {
      const c = card(a.cardId)
      if (c.kind === 'ambush' || s.turn.actionsLeft > 0) return -1
      const canBuild = (['sawmill', 'workshop', 'recruiter'] as const).some((t) =>
        CLEARING_IDS.some(
          (id) => !marquise.buildProblem({ ...s, turn: { ...s.turn, actionsLeft: 1 } }, t, id),
        ),
      )
      return canBuild ? 1.5 : -1
    }
    default:
      return -1
  }
}

// ---------------------------------------------------------------- Eyrie

const DECREE_VALUE: Record<DecreeColumn, number> = { recruit: 4, move: 3, battle: 2, build: 5 }

function chooseDecreeAddition(s: GameState): Action | null {
  const hand = s.players.eyrie!.hand
  if (!hand.length || s.turn.decreeAdded >= 2) return null
  const singles: { column: DecreeColumn; cardId: number }[] = []
  for (const id of hand)
    for (const column of DECREE_COLUMNS)
      if (!eyrie.addToDecreeProblem(s, column, id)) singles.push({ column, cardId: id })
  const staticScore = (cards: { column: DecreeColumn; cardId: number }[]) => {
    const risks = eyrie.decreeRisks(s, cards)
    let score = -risks.filter((r) => !r.ok).length * 20
    for (const c of cards) {
      score += DECREE_VALUE[c.column] - cardValue(s, 'eyrie', c.cardId) * 0.4
      if (card(c.cardId).suit === 'bird') score -= 1.5
      const sameCol = s.eyrie!.decree[c.column].length
      if ((c.column === 'build' || c.column === 'battle') && sameCol >= 2) score -= 2
    }
    return score + (cards.length - 1) * 1.5
  }
  const plans: { cards: { column: DecreeColumn; cardId: number }[]; score: number }[] = []
  for (const c of singles) plans.push({ cards: [c], score: staticScore([c]) })
  if (s.turn.decreeAdded === 0)
    for (let i = 0; i < singles.length; i++)
      for (let j = i + 1; j < singles.length; j++) {
        const a = singles[i]!
        const b = singles[j]!
        if (a.cardId === b.cardId) continue
        if (card(a.cardId).suit === 'bird' && card(b.cardId).suit === 'bird') continue
        plans.push({ cards: [a, b], score: staticScore([a, b]) })
      }
  plans.sort((x, y) => y.score - x.score)
  // Confirm the best candidates by simulating the Daylight with perturbed dice.
  let best: (typeof plans)[number] | null = null
  let bestScore = -Infinity
  for (const plan of plans.slice(0, 6)) {
    const ok = simulateDecree(s, plan.cards)
    const score = plan.score + (ok ? 0 : -30)
    if (score > bestScore) {
      bestScore = score
      best = plan
    }
  }
  if (!best) return null
  if (s.turn.decreeAdded === 1 && bestScore < 1) return null
  const first = best.cards[0]!
  return { type: 'addToDecree', column: first.column, cardId: first.cardId }
}

/** Simulate adding cards and resolving the Decree; true if no Turmoil happened. */
export function simulateDecree(
  s: GameState,
  cards: { column: DecreeColumn; cardId: number }[],
): boolean {
  try {
    let sim: GameState = {
      ...s,
      config: { ...s.config, undoLimit: 0 },
      history: [],
      rng: (s.rng ^ 0x5bd1e995) | 1,
    }
    for (const c of cards)
      sim = applyAction(sim, { type: 'addToDecree', column: c.column, cardId: c.cardId })
    sim = applyAction(sim, { type: 'endPhase' })
    for (let i = 0; i < 80; i++) {
      if (sim.lastEvents.some((e) => e.type === 'turmoil')) return false
      if (sim.winner || sim.turn.faction !== 'eyrie' || sim.turn.phase !== 'daylight') return true
      if (!sim.battle && !sim.prompts.length && eyrie.currentDecree(sim) === null) return true
      const a = chooseBotAction(sim, false)
      if (!a) return true
      sim = applyAction(sim, a)
    }
    return !sim.lastEvents.some((e) => e.type === 'turmoil')
  } catch {
    return false
  }
}

/** Eyrie Daylight: pick the decree action that keeps the rest of the Decree feasible. */
function chooseEyrieDaylight(s: GameState, legal: Action[]): Action {
  let best: Action = legal[0]!
  let bestScore = -Infinity
  for (const a of legal) {
    let sc = scoreAction(s, 'eyrie', a)
    if (a.type === 'recruit' || a.type === 'move' || a.type === 'build' || a.type === 'battle') {
      try {
        const sim = applyAction(
          { ...s, config: { ...s.config, undoLimit: 0 }, history: [], rng: (s.rng ^ 0x27d4eb2f) | 1 },
          a,
        )
        if (sim.lastEvents.some((e) => e.type === 'turmoil')) sc -= 40
        else if (!sim.battle) sc -= eyrie.decreeRisks(sim).filter((r) => !r.ok).length * 15
      } catch {
        sc -= 100
      }
    }
    if (sc > bestScore) {
      bestScore = sc
      best = a
    }
  }
  return best
}

function pendingDecreeSuits(s: GameState, column: DecreeColumn): Set<string> {
  const e = s.eyrie!
  const resolved = s.turn.decreeResolved[column]
  const out = new Set<string>()
  e.decree[column].forEach((dc, i) => {
    if (!resolved.includes(i)) out.add(eyrie.decreeCardSuit(dc))
  })
  return out
}

function eyrieScore(s: GameState, a: Action): number {
  switch (a.type) {
    case 'addToDecree':
      return -1
    case 'recruit': {
      const neighborsOpen = clearingDef(a.clearingId!).neighbors.filter(
        (n) => openSlots(s, n) > 0,
      ).length
      return 5 + neighborsOpen * 0.1 - clearing(s, a.clearingId!).warriors.eyrie * 0.05
    }
    case 'build':
      return 8 + openSlots(s, a.clearingId) * 0.1
    case 'move': {
      let sc = moveScore(s, 'eyrie', a.from, a.to, a.count)
      const buildSuits = pendingDecreeSuits(s, 'build')
      const battleSuits = pendingDecreeSuits(s, 'battle')
      const toSuit = suitOf(a.to)
      const ct = clearing(s, a.to)
      const roostHere = ct.buildings.some((b) => b.type === 'roost')
      if ((buildSuits.has(toSuit) || buildSuits.has('bird')) && openSlots(s, a.to) > 0 && !roostHere)
        sc += 3
      const enemyHere = s.order.some(
        (o) => o !== 'eyrie' && (ct.warriors[o] > 0 || ct.buildings.some((b) => b.faction === o)),
      )
      if ((battleSuits.has(toSuit) || battleSuits.has('bird')) && enemyHere) sc += 2
      return sc
    }
    default:
      return -1
  }
}

// ---------------------------------------------------------------- Alliance

function allianceScore(s: GameState, a: Action): number {
  const al = s.alliance!
  switch (a.type) {
    case 'revolt': {
      const c = clearing(s, a.clearingId)
      return 12 + c.buildings.length * 2 + c.tokens.filter((t) => t.faction !== 'alliance').length * 2
    }
    case 'spreadSympathy': {
      const cost = alliance.sympathyCostAt(s, a.clearingId)
      const vp = alliance.nextSympathyVp(s)
      const noBase = alliance.baseCount(s) === 0
      const reserve =
        noBase && al.supporters.length - cost < 2 && alliance.sympatheticClearings(s).length >= 2
          ? 2
          : 0
      return 5 + vp * 2.5 - cost * 1.2 - reserve
    }
    case 'mobilize': {
      const c = card(a.cardId)
      if (c.kind === 'ambush' && s.players.alliance!.hand.length <= 2) return 0.2
      return 2 + (al.supporters.length < 3 ? 1 : 0)
    }
    case 'train':
      return al.officers < 4 ? 3.5 : 1
    case 'organize':
      return 6 + alliance.nextSympathyVp(s) * 2.5
    case 'recruit':
      return al.warriorSupply > 1 ? 3 : 1
    case 'move': {
      const ct = clearing(s, a.to)
      const cf = clearing(s, a.from)
      if (cf.buildings.some((b) => b.type === 'base') && cf.warriors.alliance - a.count < 1) return -2
      const organizeTarget = !alliance.hasSympathy(s, a.to) && !ct.tokens.some((t) => t.type === 'keep')
      return (organizeTarget ? 2.5 : -1) - (a.count - 1) * 0.6
    }
    default:
      return -1
  }
}

// ---------------------------------------------------------------- Vagabond

function vbGoals(s: GameState): { id: number; weight: number }[] {
  const v = s.vagabond!
  const goals: { id: number; weight: number }[] = []
  if (undamagedCount(s, 'torch') > 0)
    for (const id of CLEARING_IDS) if (clearing(s, id).ruin) goals.push({ id, weight: 9 })
  for (const q of v.questsActive) {
    const qd = quest(q)
    const [x, y] = qd.items
    const have =
      x === y ? undamagedCount(s, x) >= 2 : undamagedCount(s, x) >= 1 && undamagedCount(s, y) >= 1
    if (have) for (const id of clearingsOfSuit(qd.suit)) goals.push({ id, weight: 6 })
  }
  const hand = s.players.vagabond!.hand
  for (const id of CLEARING_IDS) {
    const suit = suitOf(id)
    const present = s.order.some(
      (o) =>
        o !== 'vagabond' &&
        v.relationships[o] !== 'hostile' &&
        clearing(s, id).warriors[o] + clearing(s, id).buildings.filter((b) => b.faction === o).length >
          0,
    )
    if (present && hand.some((c) => cardMatches(c, suit))) goals.push({ id, weight: 3 })
  }
  return goals
}

function goalValue(s: GameState, from: number): number {
  let best = 0
  for (const g of vbGoals(s)) best = Math.max(best, g.weight / (1 + distance(from, g.id)))
  return best
}

function vbMoveScore(s: GameState, to: number): number {
  const here = vagabond.vbClearing(s)
  const now = here === null ? 0 : goalValue(s, here)
  const next = goalValue(s, to)
  return (next > now ? 1 + (next - now) * 1.5 : -1) - outragePenalty(s, 'vagabond', to)
}

function vagabondScore(s: GameState, a: Action): number {
  const v = s.vagabond!
  switch (a.type) {
    case 'slip': {
      if (a.to.kind === 'forest') return -1
      const here = vagabond.vbClearing(s)
      const now = here === null ? -0.5 : goalValue(s, here)
      const next = goalValue(s, a.to.id)
      return (
        (here === null ? 1 + next : next > now ? next - now : -1) -
        outragePenalty(s, 'vagabond', a.to.id)
      )
    }
    case 'move':
      return vbMoveScore(s, a.to)
    case 'explore':
      return 9
    case 'quest': {
      const n = vagabond.completedOfSuit(s, quest(a.questId).suit) + 1
      return a.reward === 'vp' ? 4 + n * 2 : 5
    }
    case 'aid': {
      const rel = v.relationships[a.target] ?? 'indifferent'
      let sc = 1.5
      if (rel === 'hostile') sc = -2
      else if (rel === 'allied') sc = 5
      else {
        const step = RELATIONSHIP_NEXT[rel]
        if (step && (v.aidsThisTurn[a.target] ?? 0) + 1 >= step.aids) sc = 4 + step.vp * 2
        else if (step && readyItems(s) >= step.aids - (v.aidsThisTurn[a.target] ?? 0)) sc = 3
      }
      if (a.takeItem) sc += ['boot', 'sword', 'torch', 'hammer'].includes(a.takeItem) ? 2.5 : 1.2
      return sc - cardValue(s, 'vagabond', a.cardId) * 0.4
    }
    case 'strike': {
      const here = vagabond.vbClearing(s)!
      const c = clearing(s, here)
      if (c.warriors[a.target] === 0) return 5
      return v.relationships[a.target] === 'hostile' ? 0.5 : -2
    }
    case 'repair': {
      const it = v.items[a.itemIndex]!
      return ['boot', 'torch', 'sword', 'crossbow', 'hammer'].includes(it.type) ? 3.5 : 1.2
    }
    case 'special':
      if (v.character === 'ranger') return v.items.filter((i) => i.damaged).length >= 2 ? 4 : -1
      if (v.character === 'thief') return a.target === leader(s, 'vagabond') ? 2.5 : 1
      return 2.5
    default:
      return -1
  }
}

function readyItems(s: GameState): number {
  return vbItems(s).filter((i) => !i.exhausted && !i.damaged).length
}

/** Short human-readable description of a bot's choice (for logs / UI). */
export function describeAction(s: GameState, a: Action): string {
  const f = getDecider(s)
  const who = f ? FACTION_SHORT[f] : 'Game'
  switch (a.type) {
    case 'move':
      return `${who}: move ${a.count} ${a.from}→${a.to}`
    case 'battle':
      return `${who}: battle ${FACTION_SHORT[a.defender]} in ${a.clearingId}`
    case 'craft':
      return `${who}: craft ${card(a.cardId).name}`
    case 'build':
      return `${who}: build ${a.building ?? 'roost'} in ${a.clearingId}`
    default:
      return `${who}: ${a.type}`
  }
}
