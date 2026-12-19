/** Marquise de Cat: setup, Birdsong wood, Daylight actions, Evening draw. */
import { startBattle } from '../battle'
import {
  addVp,
  emit,
  ensure,
  fail,
  logLine,
  pickPayment,
  placeWarriors,
  player,
  queuePrompt,
  spendCard,
} from '../core'
import { card, cardMatches } from '../deck'
import {
  CLEARING_IDS,
  OPPOSITE_CORNER,
  clearing,
  clearingDef,
  getConnectedWood,
  openSlots,
  rules,
  suitOf,
} from '../map'
import { battleOptions, craftProblem, doMove, moveProblem, movePairs } from '../shared'
import type { Action, Faction, GameState, MarquiseBuilding } from '../types'
import {
  MARQUISE_BUILDINGS,
  MARQUISE_BUILDING_TOTAL,
  MARQUISE_BUILD_COST,
  MARQUISE_BUILD_VP,
} from './data'

// ---------------------------------------------------------------- Queries

export function buildingsOnMap(s: GameState, type: MarquiseBuilding): number {
  return MARQUISE_BUILDING_TOTAL - (s.marquise?.buildingSupply[type] ?? MARQUISE_BUILDING_TOTAL)
}

export function buildingClearings(s: GameState, type: MarquiseBuilding): number[] {
  const out: number[] = []
  for (const id of CLEARING_IDS)
    for (const b of clearing(s, id).buildings)
      if (b.faction === 'marquise' && b.type === type) out.push(id)
  return out
}

export function nextBuildCost(s: GameState, type: MarquiseBuilding): number {
  return MARQUISE_BUILD_COST[buildingsOnMap(s, type)] ?? Infinity
}

export function nextBuildVp(s: GameState, type: MarquiseBuilding): number {
  return MARQUISE_BUILD_VP[type][buildingsOnMap(s, type)] ?? 0
}

export function marquiseDrawCount(s: GameState): number {
  const r = buildingsOnMap(s, 'recruiter')
  return 1 + (r >= 3 ? 1 : 0) + (r >= 5 ? 1 : 0)
}

// ---------------------------------------------------------------- Setup

export function keepCandidates(): number[] {
  return [1, 2, 3, 4]
}

export function setupKeep(s: GameState, clearingId: number): void {
  const m = s.marquise!
  ensure([1, 2, 3, 4].includes(clearingId), 'keepCorner', 'Keep goes in a corner')
  m.keepClearing = clearingId
  clearing(s, clearingId).tokens.push({ type: 'keep', faction: 'marquise' })
  const opposite = OPPOSITE_CORNER[clearingId]
  for (const id of CLEARING_IDS) if (id !== opposite) placeWarriors(s, 'marquise', id, 1, true)
  emit(s, { type: 'place', faction: 'marquise', clearingId, label: 'Keep placed' })
  logLine(s, `Marquise places the Keep in clearing ${clearingId}`)
}

export function setupBuildingOptions(s: GameState): number[] {
  const keep = s.marquise?.keepClearing
  if (keep === null || keep === undefined) return []
  return [keep, ...clearingDef(keep).neighbors].filter((id) => openSlots(s, id) > 0)
}

export function placeBuilding(s: GameState, type: MarquiseBuilding, clearingId: number): void {
  const m = s.marquise!
  ensure(m.buildingSupply[type] > 0, 'noBuilding', `No ${type}s left`)
  ensure(openSlots(s, clearingId) > 0, 'noSlot', 'No open building slot')
  m.buildingSupply[type]--
  clearing(s, clearingId).buildings.push({ type, faction: 'marquise' })
  emit(s, { type: 'place', faction: 'marquise', clearingId, label: `${type} built` })
}

export function setupBuilding(s: GameState, type: MarquiseBuilding, clearingId: number): void {
  ensure(setupBuildingOptions(s).includes(clearingId), 'setupBuilding', 'Keep clearing or next to it')
  placeBuilding(s, type, clearingId)
}

export function defaultSetupBuilding(s: GameState, type: MarquiseBuilding): number {
  const opts = setupBuildingOptions(s)
  const keep = s.marquise!.keepClearing!
  if (type === 'sawmill' && opts.includes(keep)) return keep
  return (
    opts.filter((id) => id !== keep).sort((a, b) => openSlots(s, b) - openSlots(s, a))[0] ?? opts[0]!
  )
}

// ---------------------------------------------------------------- Birdsong

export function startMarquiseBirdsong(s: GameState): void {
  const m = s.marquise!
  const sawmills = buildingClearings(s, 'sawmill')
  if (sawmills.length === 0 || m.woodSupply === 0) return
  if (m.woodSupply >= sawmills.length) {
    for (const id of sawmills) placeWood(s, id)
    return
  }
  queuePrompt(s, { kind: 'woodPlacement', faction: 'marquise', options: sawmills })
}

export function placeWood(s: GameState, clearingId: number): void {
  const m = s.marquise!
  ensure(m.woodSupply > 0, 'noWood', 'No Wood left in supply')
  m.woodSupply--
  clearing(s, clearingId).tokens.push({ type: 'wood', faction: 'marquise' })
  emit(s, { type: 'wood', faction: 'marquise', clearingId, amount: 1, label: '+1 🪵' })
}

/** Resolve one step of a wood-shortage prompt. */
export function chooseWood(s: GameState, options: number[], clearingId: number): number[] {
  const i = options.indexOf(clearingId)
  ensure(i >= 0, 'badWood', 'Pick a Sawmill clearing')
  placeWood(s, clearingId)
  const rest = options.slice()
  rest.splice(i, 1)
  return s.marquise!.woodSupply > 0 ? rest : []
}

// ---------------------------------------------------------------- Daylight actions

function useAction(s: GameState): void {
  ensure(s.turn.actionsLeft > 0, 'noActions', 'No actions left')
  s.turn.actionsLeft--
  s.turn.actionsTaken++
  s.turn.marchMovesLeft = 0
}

export function daylightProblem(s: GameState): string | null {
  if (s.turn.faction !== 'marquise') return 'Not your turn'
  if (s.turn.phase !== 'daylight') return 'Only in Daylight'
  return null
}

export function marquiseMoveProblem(
  s: GameState,
  from: number,
  to: number,
  count: number,
): string | null {
  const d = daylightProblem(s)
  if (d) return d
  if (s.turn.marchMovesLeft < 1 && s.turn.actionsLeft < 1) return 'No actions left'
  return moveProblem(s, 'marquise', from, to, count)
}

export function marquiseMove(s: GameState, from: number, to: number, count: number): void {
  const p = marquiseMoveProblem(s, from, to, count)
  if (p) fail('badMove', p)
  if (s.turn.marchMovesLeft > 0) s.turn.marchMovesLeft--
  else {
    useAction(s)
    s.turn.marchMovesLeft = 1
  }
  doMove(s, 'marquise', from, to, count)
}

export function marquiseBattle(s: GameState, clearingId: number, defender: Faction): void {
  const d = daylightProblem(s)
  if (d) fail('badBattle', d)
  useAction(s)
  startBattle(s, 'marquise', defender, clearingId)
}

export function recruitProblem(s: GameState): string | null {
  const d = daylightProblem(s)
  if (d) return d
  if (s.turn.actionsLeft < 1) return 'No actions left'
  if (s.turn.recruited) return 'Already Recruited this turn'
  if (buildingClearings(s, 'recruiter').length === 0) return 'Need a Recruiter on map'
  if (s.marquise!.warriorSupply < 1) return 'No warriors in supply'
  return null
}

export function marquiseRecruit(s: GameState, clearingIds?: number[]): void {
  const p = recruitProblem(s)
  if (p) fail('badRecruit', p)
  const recruiters = buildingClearings(s, 'recruiter')
  const supply = s.marquise!.warriorSupply
  let targets = recruiters
  if (supply < recruiters.length) {
    targets =
      clearingIds && clearingIds.length ? clearingIds.slice(0, supply) : recruiters.slice(0, supply)
    const pool = recruiters.slice()
    for (const t of targets) {
      const i = pool.indexOf(t)
      ensure(i >= 0, 'badRecruit', 'Pick Recruiter clearings')
      pool.splice(i, 1)
    }
  }
  useAction(s)
  s.turn.recruited = true
  for (const id of targets) placeWarriors(s, 'marquise', id, 1)
  logLine(s, `Marquise recruits ${targets.length} warriors`)
}

export function buildProblem(s: GameState, type: MarquiseBuilding, clearingId: number): string | null {
  const d = daylightProblem(s)
  if (d) return d
  if (s.turn.actionsLeft < 1) return 'No actions left'
  if (s.marquise!.buildingSupply[type] < 1) return `All ${type}s built`
  if (!rules(s, 'marquise', clearingId)) return 'Must rule this clearing'
  if (openSlots(s, clearingId) < 1) return 'No open building slot'
  const cost = nextBuildCost(s, type)
  const wood = getConnectedWood(s, clearingId).woodCount
  if (wood < cost) return `Need ${cost} connected Wood`
  return null
}

export function marquiseBuild(
  s: GameState,
  type: MarquiseBuilding,
  clearingId: number,
  woodFrom?: number[],
): void {
  const p = buildProblem(s, type, clearingId)
  if (p) fail('badBuild', p)
  const cost = nextBuildCost(s, type)
  const vp = nextBuildVp(s, type)
  const connected = getConnectedWood(s, clearingId)
  let sources: number[] = []
  if (woodFrom && woodFrom.length) {
    ensure(woodFrom.length === cost, 'woodCount', `Pay exactly ${cost} Wood`)
    const avail = new Map(connected.woodSources.map((w) => [w.clearingId, w.count]))
    for (const id of woodFrom) {
      const n = avail.get(id) ?? 0
      ensure(n > 0, 'woodNotConnected', 'Wood must be connected')
      avail.set(id, n - 1)
    }
    sources = woodFrom
  } else {
    for (const w of connected.woodSources)
      for (let i = 0; i < w.count && sources.length < cost; i++) sources.push(w.clearingId)
  }
  useAction(s)
  for (const id of sources) {
    const c = clearing(s, id)
    const i = c.tokens.findIndex((t) => t.type === 'wood')
    c.tokens.splice(i, 1)
    s.marquise!.woodSupply++
  }
  if (cost > 0)
    emit(s, {
      type: 'wood',
      faction: 'marquise',
      clearingId,
      amount: -cost,
      label: `-${cost} 🪵 spent`,
    })
  placeBuilding(s, type, clearingId)
  logLine(s, `Marquise builds a ${type} in clearing ${clearingId}`)
  addVp(s, 'marquise', vp, type, clearingId)
}

export function overworkProblem(s: GameState, clearingId: number, cardId?: number): string | null {
  const d = daylightProblem(s)
  if (d) return d
  if (s.turn.actionsLeft < 1) return 'No actions left'
  if (!buildingClearings(s, 'sawmill').includes(clearingId)) return 'Need a Sawmill here'
  if (s.marquise!.woodSupply < 1) return 'No Wood left in supply'
  const suit = suitOf(clearingId)
  if (cardId !== undefined) {
    if (!player(s, 'marquise').hand.includes(cardId)) return 'Card not in hand'
    if (!cardMatches(cardId, suit)) return `Need matching ${suit} card`
  } else if (pickPayment(s, 'marquise', suit) === null)
    return `Need matching ${suit[0]!.toUpperCase()}${suit.slice(1)} card`
  return null
}

export function overwork(s: GameState, clearingId: number, cardId?: number): void {
  const p = overworkProblem(s, clearingId, cardId)
  if (p) fail('badOverwork', p)
  const pay = cardId ?? pickPayment(s, 'marquise', suitOf(clearingId))!
  useAction(s)
  spendCard(s, 'marquise', pay)
  placeWood(s, clearingId)
}

export function spendBirdProblem(s: GameState, cardId: number): string | null {
  const d = daylightProblem(s)
  if (d) return d
  if (!player(s, 'marquise').hand.includes(cardId) || card(cardId).suit !== 'bird')
    return 'Need a Bird card'
  return null
}

export function spendBird(s: GameState, cardId: number): void {
  const p = spendBirdProblem(s, cardId)
  if (p) fail('badBird', p)
  spendCard(s, 'marquise', cardId)
  s.turn.actionsLeft++
  emit(s, { type: 'effect', faction: 'marquise', label: '+1 action (Hawks)' })
}

// ---------------------------------------------------------------- Legal actions

export function marquiseLegal(s: GameState): Action[] {
  const out: Action[] = []
  const t = s.turn
  const p = player(s, 'marquise')
  if (t.phase === 'daylight') {
    if (t.actionsTaken === 0)
      for (const id of new Set(p.hand))
        if (!craftProblem(s, 'marquise', id)) out.push({ type: 'craft', cardId: id })
    if (t.actionsLeft > 0 || t.marchMovesLeft > 0)
      for (const [from, to] of movePairs(s, 'marquise')) {
        const n = clearing(s, from).warriors.marquise
        for (let count = 1; count <= n; count++) out.push({ type: 'move', from, to, count })
      }
    if (t.actionsLeft > 0) {
      for (const b of battleOptions(s, 'marquise'))
        for (const defender of b.defenders)
          out.push({ type: 'battle', clearingId: b.clearingId, defender })
      if (!recruitProblem(s)) out.push({ type: 'recruit' })
      for (const type of MARQUISE_BUILDINGS)
        for (const id of CLEARING_IDS)
          if (!buildProblem(s, type, id)) out.push({ type: 'build', building: type, clearingId: id })
      for (const id of new Set(buildingClearings(s, 'sawmill')))
        if (!overworkProblem(s, id)) out.push({ type: 'overwork', clearingId: id })
    }
    const bird = p.hand.find((id) => card(id).suit === 'bird')
    if (bird !== undefined) out.push({ type: 'spendBird', cardId: bird })
  }
  return out
}
