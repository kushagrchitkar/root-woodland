/**
 * The Autumn map: 12 clearings, roads, forests, ruins, river and Rule helpers.
 */
import type { ClearingState, ClearingSuit, Faction, GameState, PawnLocation } from './types'
import { ALL_FACTIONS } from './types'

export interface ClearingDef {
  id: number
  suit: ClearingSuit
  /** Open building slots (not counting the slot a Ruin occupies). */
  slots: number
  ruin: boolean
  neighbors: number[]
  x: number
  y: number
  label: string
}

export interface ForestDef {
  id: string
  clearings: number[]
  adjacentForests: string[]
  x: number
  y: number
}

export const MAP_WIDTH = 1000
export const MAP_HEIGHT = 680

export const CLEARINGS: readonly ClearingDef[] = [
  {
    id: 1,
    suit: 'fox',
    slots: 1,
    ruin: false,
    neighbors: [5, 9, 10],
    x: 110,
    y: 100,
    label: 'NW corner',
  },
  {
    id: 2,
    suit: 'rabbit',
    slots: 2,
    ruin: false,
    neighbors: [5, 6, 10],
    x: 890,
    y: 100,
    label: 'NE corner',
  },
  {
    id: 3,
    suit: 'fox',
    slots: 1,
    ruin: false,
    neighbors: [6, 7, 11],
    x: 890,
    y: 590,
    label: 'SE corner',
  },
  {
    id: 4,
    suit: 'mouse',
    slots: 2,
    ruin: false,
    neighbors: [8, 9, 12],
    x: 110,
    y: 590,
    label: 'SW corner',
  },
  { id: 5, suit: 'mouse', slots: 2, ruin: false, neighbors: [1, 2], x: 500, y: 85, label: 'North' },
  { id: 6, suit: 'fox', slots: 1, ruin: true, neighbors: [2, 3, 11], x: 880, y: 345, label: 'East' },
  {
    id: 7,
    suit: 'mouse',
    slots: 2,
    ruin: false,
    neighbors: [3, 8, 11, 12],
    x: 655,
    y: 590,
    label: 'South-East',
  },
  { id: 8, suit: 'fox', slots: 2, ruin: false, neighbors: [4, 7], x: 380, y: 600, label: 'South-West' },
  {
    id: 9,
    suit: 'rabbit',
    slots: 2,
    ruin: false,
    neighbors: [1, 4, 12],
    x: 110,
    y: 350,
    label: 'West',
  },
  {
    id: 10,
    suit: 'rabbit',
    slots: 1,
    ruin: true,
    neighbors: [1, 2, 11, 12],
    x: 470,
    y: 255,
    label: 'Center-North',
  },
  {
    id: 11,
    suit: 'mouse',
    slots: 2,
    ruin: true,
    neighbors: [3, 6, 7, 10, 12],
    x: 645,
    y: 430,
    label: 'Center-East',
  },
  {
    id: 12,
    suit: 'rabbit',
    slots: 1,
    ruin: true,
    neighbors: [4, 7, 9, 10, 11],
    x: 320,
    y: 440,
    label: 'Center-West',
  },
]

export const CLEARING_IDS: readonly number[] = CLEARINGS.map((c) => c.id)

/** Opposite corner pairs. */
export const CORNERS: readonly number[] = [1, 2, 3, 4]
export const OPPOSITE_CORNER: Readonly<Record<number, number>> = { 1: 3, 3: 1, 2: 4, 4: 2 }

/** Visual river path (clearing order) and polyline coordinates. */
export const RIVER_PATH: readonly number[] = [4, 12, 11, 2]
export const RIVER_POLYLINE: readonly [number, number][] = [
  [0, 655],
  [110, 590],
  [205, 525],
  [320, 440],
  [480, 452],
  [645, 430],
  [770, 270],
  [890, 100],
  [1000, 30],
]

const FOREST_FACES: readonly [string, number[]][] = [
  ['F1', [1, 5, 2, 10]],
  ['F2', [1, 10, 12, 9]],
  ['F3', [10, 11, 12]],
  ['F4', [2, 6, 11, 10]],
  ['F5', [6, 3, 11]],
  ['F6', [11, 3, 7]],
  ['F7', [12, 11, 7]],
  ['F8', [9, 12, 4]],
  ['F9', [4, 12, 7, 8]],
]

function faceEdges(face: number[]): string[] {
  return face.map((a, i) => edgeKey(a, face[(i + 1) % face.length]!))
}

export function edgeKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`
}

export const FORESTS: readonly ForestDef[] = FOREST_FACES.map(([id, face]) => {
  const edges = new Set(faceEdges(face))
  const adjacentForests = FOREST_FACES.filter(
    ([other, f]) => other !== id && faceEdges(f).some((e) => edges.has(e)),
  ).map(([other]) => other)
  const pts = face.map((c) => CLEARINGS[c - 1]!)
  return {
    id,
    clearings: [...face].sort((a, b) => a - b),
    adjacentForests,
    x: Math.round(pts.reduce((s, p) => s + p.x, 0) / pts.length),
    y: Math.round(pts.reduce((s, p) => s + p.y, 0) / pts.length),
  }
})

export const ROADS: readonly [number, number][] = (() => {
  const out: [number, number][] = []
  for (const c of CLEARINGS) for (const n of c.neighbors) if (c.id < n) out.push([c.id, n])
  return out
})()

export function clearingDef(id: number): ClearingDef {
  const def = CLEARINGS[id - 1]
  if (!def) throw new Error(`Unknown clearing ${id}`)
  return def
}

export function forestDef(id: string): ForestDef {
  const def = FORESTS.find((f) => f.id === id)
  if (!def) throw new Error(`Unknown forest ${id}`)
  return def
}

export function suitOf(id: number): ClearingSuit {
  return clearingDef(id).suit
}

export function areAdjacent(a: number, b: number): boolean {
  return clearingDef(a).neighbors.includes(b)
}

export function clearingsOfSuit(suit: ClearingSuit): number[] {
  return CLEARINGS.filter((c) => c.suit === suit).map((c) => c.id)
}

/** Locations adjacent to a pawn location (for Vagabond Slip). */
export function adjacentLocations(loc: PawnLocation): PawnLocation[] {
  if (loc.kind === 'clearing') {
    const out: PawnLocation[] = clearingDef(loc.id).neighbors.map((id) => ({ kind: 'clearing', id }))
    for (const f of FORESTS) if (f.clearings.includes(loc.id)) out.push({ kind: 'forest', id: f.id })
    return out
  }
  const f = forestDef(loc.id)
  return [
    ...f.clearings.map((id) => ({ kind: 'clearing', id }) as PawnLocation),
    ...f.adjacentForests.map((id) => ({ kind: 'forest', id }) as PawnLocation),
  ]
}

// ---------------------------------------------------------------- Board queries

export function clearing(state: GameState, id: number): ClearingState {
  const c = state.clearings[id - 1]
  if (!c) throw new Error(`Unknown clearing ${id}`)
  return c
}

export function totalSlots(id: number): number {
  const def = clearingDef(id)
  return def.slots + (def.ruin ? 1 : 0)
}

export function openSlots(state: GameState, id: number): number {
  const c = clearing(state, id)
  return totalSlots(id) - c.buildings.length - (c.ruin ? 1 : 0)
}

export function hasKeep(state: GameState, id: number): boolean {
  return clearing(state, id).tokens.some((t) => t.type === 'keep')
}

/** The Keep: only the Marquise may place pieces in the Keep clearing. */
export function canPlaceIn(state: GameState, faction: Faction, id: number): boolean {
  return faction === 'marquise' || !hasKeep(state, id)
}

export function piecesOf(state: GameState, faction: Faction, id: number): number {
  const c = clearing(state, id)
  return (
    c.warriors[faction] +
    c.buildings.filter((b) => b.faction === faction).length +
    c.tokens.filter((t) => t.faction === faction).length
  )
}

/** Any piece of the faction in the clearing (including the Vagabond pawn). */
export function isPresent(state: GameState, faction: Faction, id: number): boolean {
  if (faction === 'vagabond') {
    const loc = state.vagabond?.location
    return !!loc && loc.kind === 'clearing' && loc.id === id
  }
  return piecesOf(state, faction, id) > 0
}

export function totalPieces(state: GameState, id: number): number {
  const c = clearing(state, id)
  return ALL_FACTIONS.reduce((s, f) => s + c.warriors[f], 0) + c.buildings.length + c.tokens.length
}

export interface RuleInfo {
  ruler: Faction | null
  countsByFaction: Partial<Record<Faction, number>>
  tied: boolean
  eyrieTiebreak: boolean
}

/** Rule: most warriors + buildings (tokens and the Vagabond don't count). Eyrie wins ties. */
export function getClearingRule(state: GameState, id: number): RuleInfo {
  const c = clearing(state, id)
  const counts: Partial<Record<Faction, number>> = {}
  for (const f of ALL_FACTIONS) {
    if (f === 'vagabond') continue
    const n = c.warriors[f] + c.buildings.filter((b) => b.faction === f).length
    if (n > 0) counts[f] = n
  }
  let best = 0
  for (const n of Object.values(counts)) best = Math.max(best, n ?? 0)
  if (best === 0) return { ruler: null, countsByFaction: counts, tied: false, eyrieTiebreak: false }
  const top = (Object.keys(counts) as Faction[]).filter((f) => counts[f] === best)
  if (top.length === 1)
    return { ruler: top[0]!, countsByFaction: counts, tied: false, eyrieTiebreak: false }
  if (top.includes('eyrie'))
    return { ruler: 'eyrie', countsByFaction: counts, tied: true, eyrieTiebreak: true }
  return { ruler: null, countsByFaction: counts, tied: true, eyrieTiebreak: false }
}

export function rules(state: GameState, faction: Faction, id: number): boolean {
  return getClearingRule(state, id).ruler === faction
}

export function ruledClearings(state: GameState, faction: Faction): number[] {
  return CLEARING_IDS.filter((id) => rules(state, faction, id))
}

export interface ConnectedWood {
  woodCount: number
  /** All Marquise-ruled clearings reachable from the target (including the target). */
  connectedPath: number[]
  woodSources: { clearingId: number; count: number }[]
}

/** Wood reachable from a target clearing through Marquise-ruled clearings. */
export function getConnectedWood(state: GameState, targetId: number): ConnectedWood {
  if (!rules(state, 'marquise', targetId)) return { woodCount: 0, connectedPath: [], woodSources: [] }
  const seen = new Set<number>([targetId])
  const queue = [targetId]
  const order: number[] = []
  while (queue.length) {
    const id = queue.shift()!
    order.push(id)
    for (const n of clearingDef(id).neighbors) {
      if (!seen.has(n) && rules(state, 'marquise', n)) {
        seen.add(n)
        queue.push(n)
      }
    }
  }
  const woodSources = order
    .map((id) => ({
      clearingId: id,
      count: clearing(state, id).tokens.filter((t) => t.type === 'wood').length,
    }))
    .filter((w) => w.count > 0)
  return {
    woodCount: woodSources.reduce((s, w) => s + w.count, 0),
    connectedPath: order,
    woodSources,
  }
}

/** Faction warriors may move from → to: adjacent, has warriors, rules origin or destination. */
export function canMoveBetween(state: GameState, faction: Faction, from: number, to: number): boolean {
  if (!areAdjacent(from, to)) return false
  if (clearing(state, from).warriors[faction] < 1) return false
  return rules(state, faction, from) || rules(state, faction, to)
}

/** Shortest path length between clearings (BFS over roads). */
export function distance(a: number, b: number): number {
  if (a === b) return 0
  const seen = new Set([a])
  let frontier = [a]
  let d = 0
  while (frontier.length) {
    d++
    const next: number[] = []
    for (const id of frontier)
      for (const n of clearingDef(id).neighbors) {
        if (n === b) return d
        if (!seen.has(n)) {
          seen.add(n)
          next.push(n)
        }
      }
    frontier = next
  }
  return Infinity
}

// ---------------------------------------------------------------- Reach

export const FACTION_REACH: Readonly<Record<Faction, number>> = {
  marquise: 10,
  eyrie: 7,
  vagabond: 5,
  alliance: 3,
}
export const RECOMMENDED_REACH: Readonly<Record<number, number>> = { 2: 17, 3: 18, 4: 21 }

export function totalReach(factions: readonly Faction[]): number {
  return factions.reduce((s, f) => s + FACTION_REACH[f], 0)
}

export function reachCheck(factions: readonly Faction[]): {
  reach: number
  recommended: number
  ok: boolean
} {
  const reach = totalReach(factions)
  const recommended = RECOMMENDED_REACH[factions.length] ?? 17
  return { reach, recommended, ok: reach >= recommended }
}
