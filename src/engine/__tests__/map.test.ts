import { describe, expect, it } from 'vitest'
import {
  CLEARINGS,
  FORESTS,
  MAP_HEIGHT,
  MAP_WIDTH,
  OPPOSITE_CORNER,
  RIVER_PATH,
  ROADS,
  adjacentLocations,
  canMoveBetween,
  clearingsOfSuit,
  getClearingRule,
  getConnectedWood,
  openSlots,
  reachCheck,
  totalReach,
} from '../map'
import { applyAction, tryApplyAction } from '../game'
import { building, emptyGame, keep, setTurn, warriors, wood } from './fixtures'

describe('Autumn map topology', () => {
  it('has 12 clearings, 4 of each suit, and the canonical layout', () => {
    expect(CLEARINGS).toHaveLength(12)
    for (const suit of ['fox', 'rabbit', 'mouse'] as const)
      expect(clearingsOfSuit(suit)).toHaveLength(4)
    const spec: Record<number, [string, number, boolean, number[]]> = {
      1: ['fox', 1, false, [5, 9, 10]],
      2: ['rabbit', 2, false, [5, 6, 10]],
      3: ['fox', 1, false, [6, 7, 11]],
      4: ['mouse', 2, false, [8, 9, 12]],
      5: ['mouse', 2, false, [1, 2]],
      6: ['fox', 1, true, [2, 3, 11]],
      7: ['mouse', 2, false, [3, 8, 11, 12]],
      8: ['fox', 2, false, [4, 7]],
      9: ['rabbit', 2, false, [1, 4, 12]],
      10: ['rabbit', 1, true, [1, 2, 11, 12]],
      11: ['mouse', 2, true, [3, 6, 7, 10, 12]],
      12: ['rabbit', 1, true, [4, 7, 9, 10, 11]],
    }
    for (const c of CLEARINGS) {
      const [suit, slots, ruin, neighbors] = spec[c.id]!
      expect([c.suit, c.slots, c.ruin, c.neighbors]).toEqual([suit, slots, ruin, neighbors])
    }
  })

  it('has symmetric roads and 4 ruins', () => {
    for (const c of CLEARINGS)
      for (const n of c.neighbors) expect(CLEARINGS[n - 1]!.neighbors).toContain(c.id)
    expect(ROADS).toHaveLength(20)
    expect(CLEARINGS.filter((c) => c.ruin).map((c) => c.id)).toEqual([6, 10, 11, 12])
  })

  it('has opposite corners and a river path', () => {
    expect(OPPOSITE_CORNER).toEqual({ 1: 3, 3: 1, 2: 4, 4: 2 })
    expect(RIVER_PATH).toEqual([4, 12, 11, 2])
  })

  it('keeps clearings inside the map and well apart', () => {
    for (const c of CLEARINGS) {
      expect(c.x).toBeGreaterThanOrEqual(60)
      expect(c.x).toBeLessThanOrEqual(MAP_WIDTH - 60)
      expect(c.y).toBeGreaterThanOrEqual(60)
      expect(c.y).toBeLessThanOrEqual(MAP_HEIGHT - 60)
    }
    for (const a of CLEARINGS)
      for (const b of CLEARINGS)
        if (a.id < b.id) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(150)
  })

  it('models forests as planar faces with bordering clearings and adjacency', () => {
    // Euler: V - E + F = 2 → 12 - 20 + (inner faces + 1) = 2
    expect(FORESTS).toHaveLength(9)
    for (const f of FORESTS) {
      expect(f.clearings.length).toBeGreaterThanOrEqual(3)
      for (const other of f.adjacentForests)
        expect(FORESTS.find((x) => x.id === other)!.adjacentForests).toContain(f.id)
    }
    expect(FORESTS.find((f) => f.id === 'F3')!.clearings).toEqual([10, 11, 12])
    const fromForest = adjacentLocations({ kind: 'forest', id: 'F3' })
    expect(fromForest.filter((l) => l.kind === 'clearing').map((l) => l.id)).toEqual([10, 11, 12])
    expect(fromForest.some((l) => l.kind === 'forest')).toBe(true)
  })

  it('computes reach', () => {
    expect(totalReach(['marquise', 'eyrie', 'alliance', 'vagabond'])).toBe(25)
    expect(reachCheck(['marquise', 'eyrie'])).toEqual({ reach: 17, recommended: 17, ok: true })
    expect(reachCheck(['alliance', 'vagabond']).ok).toBe(false)
    expect(reachCheck(['eyrie', 'alliance', 'vagabond']).recommended).toBe(18)
  })
})

describe('Rule', () => {
  it('counts warriors + buildings, not tokens or the Vagabond', () => {
    const s = emptyGame(['marquise', 'eyrie', 'alliance', 'vagabond'])
    warriors(s, 5, { marquise: 1, alliance: 1 })
    wood(s, 5, 2)
    expect(getClearingRule(s, 5)).toMatchObject({ ruler: null, tied: true, eyrieTiebreak: false })
    building(s, 5, 'marquise', 'sawmill')
    expect(getClearingRule(s, 5).ruler).toBe('marquise')
    s.vagabond!.location = { kind: 'clearing', id: 9 }
    expect(getClearingRule(s, 9).ruler).toBeNull()
  })

  it('gives ties to the Eyrie (Lords of the Forest)', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    warriors(s, 7, { marquise: 2, eyrie: 2 })
    const r = getClearingRule(s, 7)
    expect(r).toMatchObject({ ruler: 'eyrie', tied: true, eyrieTiebreak: true })
    expect(r.countsByFaction).toEqual({ marquise: 2, eyrie: 2 })
    warriors(s, 7, { marquise: 1 })
    expect(getClearingRule(s, 7).ruler).toBe('marquise')
  })
})

describe('Connected Wood', () => {
  it('finds wood only through Marquise-ruled clearings and returns the path', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    // 1 — 10 — 12 chain ruled by cats; 9 ruled by Eyrie blocks the 1-9-4 route.
    warriors(s, 1, { marquise: 1 })
    warriors(s, 10, { marquise: 1 })
    warriors(s, 12, { marquise: 1 })
    warriors(s, 9, { eyrie: 1 })
    warriors(s, 4, { marquise: 1 })
    building(s, 1, 'marquise', 'sawmill')
    wood(s, 1, 2)
    wood(s, 4, 1)
    const w = getConnectedWood(s, 12)
    expect(w.connectedPath).toEqual(expect.arrayContaining([12, 10, 1, 4]))
    // 4 is reachable via 12 directly, so all 3 wood count.
    expect(w.woodCount).toBe(3)
    // Break 12's rule: now 12 itself is not a valid target.
    warriors(s, 12, { eyrie: 2 })
    expect(getConnectedWood(s, 12).woodCount).toBe(0)
    // From 10: 12 no longer ruled, 4 isolated.
    const w10 = getConnectedWood(s, 10)
    expect(w10.woodCount).toBe(2)
    expect(w10.connectedPath).not.toContain(4)
    expect(w10.woodSources).toEqual([{ clearingId: 1, count: 2 }])
  })
})

describe('Movement legality', () => {
  it('requires adjacency, warriors, and Rule of origin or destination', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    warriors(s, 1, { marquise: 2 })
    warriors(s, 10, { eyrie: 3 })
    expect(canMoveBetween(s, 'marquise', 1, 10)).toBe(true) // rules origin
    expect(canMoveBetween(s, 'marquise', 1, 3)).toBe(false) // not adjacent
    warriors(s, 1, { eyrie: 2 }) // Eyrie wins the tie in 1
    expect(canMoveBetween(s, 'marquise', 1, 10)).toBe(false)
    expect(canMoveBetween(s, 'marquise', 1, 5)).toBe(false) // 5 is empty: nobody rules
    setTurn(s, 'marquise', 'daylight')
    const r = tryApplyAction(s, { type: 'move', from: 1, to: 10, count: 1 })
    expect(r).toMatchObject({ ok: false, reason: 'Must rule origin or target' })
  })

  it('lets the Marquise march twice for one action', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    warriors(s, 1, { marquise: 3 })
    setTurn(s, 'marquise', 'daylight')
    let n = applyAction(s, { type: 'move', from: 1, to: 5, count: 2 })
    expect(n.turn.actionsLeft).toBe(2)
    expect(n.turn.marchMovesLeft).toBe(1)
    n = applyAction(n, { type: 'move', from: 5, to: 2, count: 2 })
    expect(n.turn.actionsLeft).toBe(2)
    expect(n.clearings[1]!.warriors.marquise).toBe(2)
  })

  it('tracks open slots and the Keep', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    expect(openSlots(s, 10)).toBe(1)
    s.clearings[9]!.ruin = null
    expect(openSlots(s, 10)).toBe(2)
    keep(s, 1)
    warriors(s, 1, { eyrie: 3 })
    expect(s.clearings[0]!.tokens.some((t) => t.type === 'keep')).toBe(true)
  })
})
