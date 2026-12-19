import { describe, expect, it } from 'vitest'
import { applyAction, cardCount, getDecider, getLegalActions } from '../game'
import type { GameState } from '../types'
import {
  building,
  diceSeed,
  emptyGame,
  giveCrafted,
  keep,
  named,
  plain,
  setHand,
  setSupporters,
  setTurn,
  sympathy,
  warriors,
} from './fixtures'

function cats(d1: number, d2: number): GameState {
  const s = emptyGame(['marquise', 'eyrie', 'alliance', 'vagabond'])
  for (const f of ['eyrie', 'alliance', 'vagabond', 'marquise'] as const) setHand(s, f, [])
  setTurn(s, 'marquise', 'daylight')
  s.rng = diceSeed(d1, d2)
  return s
}

const ev = (s: GameState, type: string) => s.lastEvents.filter((e) => e.type === type)

describe('Battle basics', () => {
  it('attacker takes the high die, defender the low; buildings score +1 VP', () => {
    const s = cats(3, 1)
    warriors(s, 5, { marquise: 3, eyrie: 1 })
    building(s, 5, 'eyrie', 'roost')
    const n = applyAction(s, { type: 'battle', clearingId: 5, defender: 'eyrie' })
    expect(n.battle).toBeNull()
    expect(n.clearings[4]!.warriors.eyrie).toBe(0)
    expect(n.clearings[4]!.buildings).toHaveLength(0)
    expect(n.clearings[4]!.warriors.marquise).toBe(2)
    expect(n.players.marquise!.vp).toBe(1)
    expect(ev(n, 'dice')[0]!.label).toContain('3 vs 1')
    expect(n.turn.actionsLeft).toBe(2)
  })

  it('caps rolled hits at warriors present', () => {
    const s = cats(3, 2)
    warriors(s, 5, { marquise: 1, eyrie: 3 })
    const n = applyAction(s, { type: 'battle', clearingId: 5, defender: 'eyrie' })
    expect(n.clearings[4]!.warriors.eyrie).toBe(2)
    expect(n.clearings[4]!.warriors.marquise).toBe(0)
  })

  it('defenseless defenders take +1 hit', () => {
    const s = cats(0, 0)
    warriors(s, 5, { marquise: 1 })
    building(s, 5, 'eyrie', 'roost')
    const n = applyAction(s, { type: 'battle', clearingId: 5, defender: 'eyrie' })
    expect(n.clearings[4]!.buildings).toHaveLength(0)
    expect(n.players.marquise!.vp).toBe(1)
  })

  it('Woodland Alliance Guerrilla War: defender takes the high die', () => {
    const s = cats(3, 0)
    warriors(s, 5, { marquise: 3, alliance: 3 })
    const n = applyAction(s, { type: 'battle', clearingId: 5, defender: 'alliance' })
    expect(n.clearings[4]!.warriors.alliance).toBe(3)
    expect(n.clearings[4]!.warriors.marquise).toBe(0)
    expect(ev(n, 'dice')[0]!.label).toContain('Guerrilla')
  })

  it('lets the defender choose which building to lose', () => {
    const s = cats(1, 0)
    warriors(s, 5, { marquise: 2 })
    building(s, 5, 'marquise', 'sawmill')
    building(s, 5, 'marquise', 'workshop')
    setTurn(s, 'eyrie', 'daylight')
    s.rng = diceSeed(0, 0) // 0 rolled + 1 Defenseless = exactly 1 hit
    warriors(s, 5, { eyrie: 1 })
    s.eyrie!.decree = { recruit: [], move: [], battle: [{ vizier: true }], build: [] }
    // No cat warriors: the single hit must take a building, and the Cats choose which.
    s.clearings[4]!.warriors.marquise = 0
    s.marquise!.warriorSupply += 2
    let n = applyAction(s, { type: 'battle', clearingId: 5, defender: 'marquise' })
    expect(getDecider(n)).toBe('marquise')
    expect(n.battle!.step).toBe('assignHits')
    const opts = getLegalActions(n)
    expect(opts).toHaveLength(2)
    n = applyAction(n, { type: 'assignHits', picks: [{ kind: 'building', building: 'workshop' }] })
    expect(n.clearings[4]!.buildings.map((b) => b.type)).toEqual(['sawmill'])
    expect(n.players.eyrie!.vp).toBe(1)
  })
})

describe('Ambush', () => {
  it('deals 2 hits before the roll and can end the battle', () => {
    const s = cats(3, 3)
    warriors(s, 9, { marquise: 2, eyrie: 1 }) // rabbit clearing
    const amb = named('Ambush!', 'rabbit')
    setHand(s, 'eyrie', [amb])
    let n = applyAction(s, { type: 'battle', clearingId: 9, defender: 'eyrie' })
    expect(n.battle!.step).toBe('ambush')
    expect(getDecider(n)).toBe('eyrie')
    n = applyAction(n, { type: 'ambush', cardId: amb })
    expect(n.battle).toBeNull()
    expect(n.clearings[8]!.warriors.marquise).toBe(0)
    expect(ev(n, 'dice')).toHaveLength(0)
    expect(ev(n, 'ambush')[0]!.label).toBe('Ambush! 2 hits')
    expect(cardCount(n)).toBe(54)
  })

  it('can be cancelled by a matching counter-Ambush', () => {
    const s = cats(2, 0)
    warriors(s, 9, { marquise: 2, eyrie: 1 })
    const [birdA, birdB] = [named('Ambush!', 'bird'), named('Ambush!', 'rabbit')]
    setHand(s, 'eyrie', [birdA])
    setHand(s, 'marquise', [birdB])
    let n = applyAction(s, { type: 'battle', clearingId: 9, defender: 'eyrie' })
    n = applyAction(n, { type: 'ambush', cardId: birdA })
    expect(n.battle!.step).toBe('counterAmbush')
    n = applyAction(n, { type: 'counterAmbush', cardId: birdB })
    expect(n.battle).toBeNull()
    expect(n.clearings[8]!.warriors.eyrie).toBe(0)
    expect(n.clearings[8]!.warriors.marquise).toBe(2)
  })

  it('cannot touch an attacker with Scouting Party', () => {
    const s = cats(1, 0)
    warriors(s, 9, { marquise: 2, eyrie: 1 })
    const amb = named('Ambush!', 'bird')
    setHand(s, 'eyrie', [amb])
    giveCrafted(s, 'marquise', [named('Scouting Party')])
    const n = applyAction(s, { type: 'battle', clearingId: 9, defender: 'eyrie' })
    expect(n.battle).toBeNull()
    expect(n.players.eyrie!.hand).toContain(amb)
  })
})

describe('Bonus hits and battle cards', () => {
  it('Eyrie Commander adds a hit; Despot scores for buildings', () => {
    const s = emptyGame(['marquise', 'eyrie'], { eyrieLeader: 'commander' })
    setHand(s, 'marquise', [])
    warriors(s, 5, { eyrie: 2, marquise: 1 })
    building(s, 5, 'marquise', 'sawmill')
    setTurn(s, 'eyrie', 'daylight')
    s.eyrie!.decree = { recruit: [], move: [], battle: [{ vizier: true }], build: [] }
    s.rng = diceSeed(1, 0)
    let n = applyAction(s, { type: 'battle', clearingId: 5, defender: 'marquise' })
    expect(n.clearings[4]!.warriors.marquise).toBe(0)
    expect(n.clearings[4]!.buildings).toHaveLength(0)
    expect(n.players.eyrie!.vp).toBe(1)
    const d = { ...s, eyrie: { ...s.eyrie!, leader: 'despot' as const } }
    n = applyAction(
      { ...d, rng: diceSeed(2, 0) },
      { type: 'battle', clearingId: 5, defender: 'marquise' },
    )
    expect(n.players.eyrie!.vp).toBe(2)
  })

  it('Armorers ignore rolled hits; Sappers add a defense hit', () => {
    const s = cats(2, 2)
    warriors(s, 5, { marquise: 3, eyrie: 3 })
    giveCrafted(s, 'eyrie', [named('Armorers'), named('Sappers')])
    let n = applyAction(s, { type: 'battle', clearingId: 5, defender: 'eyrie' })
    expect(n.battle!.step).toBe('defenderModifiers')
    n = applyAction(n, { type: 'battleModifiers', armorers: true, sappers: true })
    expect(n.clearings[4]!.warriors.eyrie).toBe(3)
    expect(n.clearings[4]!.warriors.marquise).toBe(0)
    expect(n.players.eyrie!.crafted).toHaveLength(0)
    expect(cardCount(n)).toBe(54)
  })

  it('Brutal Tactics adds a hit and gives the defender 1 VP', () => {
    const s = cats(1, 0)
    warriors(s, 5, { marquise: 3, eyrie: 2 })
    giveCrafted(s, 'marquise', [named('Brutal Tactics')])
    let n = applyAction(s, { type: 'battle', clearingId: 5, defender: 'eyrie' })
    expect(n.battle!.step).toBe('attackerModifiers')
    n = applyAction(n, { type: 'battleModifiers', brutalTactics: true })
    expect(n.clearings[4]!.warriors.eyrie).toBe(0)
    expect(n.players.eyrie!.vp).toBe(1)
    expect(n.players.marquise!.crafted).toHaveLength(1)
  })
})

describe('Faction battle rules', () => {
  it('Field Hospitals return fallen cats to the Keep', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    keep(s, 1)
    warriors(s, 5, { marquise: 2, eyrie: 3 })
    const mouse = plain('mouse', 1)[0]!
    setHand(s, 'marquise', [mouse])
    setTurn(s, 'eyrie', 'daylight')
    s.eyrie!.decree = { recruit: [], move: [], battle: [{ vizier: true }], build: [] }
    s.rng = diceSeed(3, 0)
    let n = applyAction(s, { type: 'battle', clearingId: 5, defender: 'marquise' })
    expect(n.prompts[0]).toMatchObject({ kind: 'fieldHospitals', count: 2, clearingId: 5 })
    expect(getDecider(n)).toBe('marquise')
    n = applyAction(n, { type: 'fieldHospitals', cardId: mouse })
    expect(n.clearings[0]!.warriors.marquise).toBe(2)
    expect(n.players.marquise!.hand).toHaveLength(0)
  })

  it('Vagabond: hits damage items, removing warriors makes Hostile, Infamy scores', () => {
    const s = emptyGame(['marquise', 'vagabond'], { vagabondCharacter: 'ranger' })
    s.vagabond!.location = { kind: 'clearing', id: 5 }
    s.vagabond!.items.push({ type: 'sword', exhausted: false, damaged: false })
    warriors(s, 5, { marquise: 3 })
    setHand(s, 'marquise', [])
    setTurn(s, 'vagabond', 'daylight')
    s.rng = diceSeed(2, 1)
    let n = applyAction(s, { type: 'battle', clearingId: 5, defender: 'marquise' })
    // Vagabond chooses which item to damage (several different undamaged items).
    if (n.battle) {
      expect(getDecider(n)).toBe('vagabond')
      const opts = getLegalActions(n)
      n = applyAction(n, opts[0]!)
    }
    expect(n.vagabond!.relationships.marquise).toBe('hostile')
    expect(n.clearings[4]!.warriors.marquise).toBe(1)
    expect(n.vagabond!.items.filter((i) => i.damaged)).toHaveLength(1)
    expect(n.players.vagabond!.vp).toBe(0)
    // Already hostile: Infamy scores per warrior removed.
    n.rng = diceSeed(2, 0)
    n.vagabond!.items.forEach((i) => (i.exhausted = false))
    const m = applyAction(n, { type: 'battle', clearingId: 5, defender: 'marquise' })
    expect(m.players.vagabond!.vp).toBe(1)
  })

  it('Outrage when the attacker removes Sympathy; Base loss strips supporters and officers', () => {
    const s = emptyGame(['marquise', 'alliance'])
    warriors(s, 9, { marquise: 3 })
    building(s, 9, 'alliance', 'base', 'rabbit')
    sympathy(s, 9)
    s.alliance!.officers = 3
    s.alliance!.warriorSupply -= 3
    const [r1] = plain('rabbit', 1)
    const [f1] = plain('fox', 1)
    const [b1] = plain('bird', 1)
    setSupporters(s, [r1!, f1!, b1!])
    const r2 = plain('rabbit', 2)[1]!
    setHand(s, 'marquise', [r2])
    setHand(s, 'alliance', [])
    setTurn(s, 'marquise', 'daylight')
    s.rng = diceSeed(2, 2) // Guerrilla War: attacker gets the low die (2)
    const n = applyAction(s, { type: 'battle', clearingId: 9, defender: 'alliance' })
    // 2 rolled + 1 Defenseless = 3 hits ≥ base + sympathy → both removed.
    expect(n.clearings[8]!.buildings).toHaveLength(0)
    expect(n.clearings[8]!.tokens).toHaveLength(0)
    expect(n.players.marquise!.vp).toBe(2)
    expect(n.alliance!.bases.rabbit).toBe(false)
    expect(n.alliance!.supporters).toEqual([f1, r2])
    expect(n.alliance!.officers).toBe(1)
    expect(n.players.marquise!.hand).toEqual([])
    expect(n.lastEvents.some((e) => e.type === 'outrage')).toBe(true)
    expect(cardCount(n)).toBe(54)
  })
})
