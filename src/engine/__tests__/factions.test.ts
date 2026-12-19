import { describe, expect, it } from 'vitest'
import {
  applyAction,
  cardCount,
  createGame,
  getDecider,
  getLegalActions,
  tryApplyAction,
} from '../game'
import { CLEARING_IDS, openSlots } from '../map'
import { quest, QUESTS } from '../deck'
import type { GameState } from '../types'
import {
  building,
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
  wood,
} from './fixtures'

const vpOf = (s: GameState, f: 'marquise' | 'eyrie' | 'alliance' | 'vagabond') => s.players[f]!.vp

describe('Interactive setup', () => {
  it('walks Keep, buildings, Eyrie corner, leader, character and forest', () => {
    let s = createGame({ seed: 3, factions: ['marquise', 'eyrie', 'alliance', 'vagabond'] })
    expect(s.phase).toBe('setup')
    expect(getDecider(s)).toBe('marquise')
    s = applyAction(s, { type: 'setupKeep', clearingId: 2 })
    expect(s.clearings[3]!.warriors.marquise).toBe(0) // opposite corner 4 stays empty
    expect(
      CLEARING_IDS.filter((id) => id !== 4).every((id) => s.clearings[id - 1]!.warriors.marquise === 1),
    ).toBe(true)
    const opts = getLegalActions(s).map((a) => (a as { clearingId: number }).clearingId)
    expect(opts.sort((a, b) => a - b)).toEqual([2, 5, 6, 10])
    s = applyAction(s, { type: 'setupBuilding', clearingId: 2 })
    s = applyAction(s, { type: 'setupBuilding', clearingId: 5 })
    s = applyAction(s, { type: 'setupBuilding', clearingId: 10 })
    expect(getLegalActions(s)).toEqual([{ type: 'setupEyrieCorner', clearingId: 4 }])
    s = applyAction(s, { type: 'setupEyrieCorner', clearingId: 4 })
    expect(s.clearings[3]!.warriors.eyrie).toBe(6)
    s = applyAction(s, { type: 'chooseLeader', leader: 'despot' })
    expect(s.eyrie!.decree.move).toEqual([{ vizier: true }])
    expect(s.eyrie!.decree.build).toEqual([{ vizier: true }])
    s = applyAction(s, { type: 'setupCharacter', character: 'tinker' })
    expect(s.vagabond!.items.map((i) => i.type)).toEqual(['boot', 'torch', 'bag', 'hammer'])
    s = applyAction(s, { type: 'setupForest', forestId: 'F5' })
    expect(s.phase).not.toBe('setup')
    expect(s.vagabond!.questsActive).toHaveLength(3)
    expect(s.turn.faction).toBe('marquise')
    expect(cardCount(s)).toBe(54)
  })
})

describe('Marquise de Cat', () => {
  it('places wood at each Sawmill in Birdsong, asking when Wood runs short', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    for (const id of [1, 5, 9]) {
      warriors(s, id, { marquise: 1 })
      building(s, id, 'marquise', 'sawmill')
    }
    s.marquise!.woodSupply = 2
    // Hand the turn to the Cats via the Eyrie's evening.
    setTurn(s, 'eyrie', 'evening')
    let n = applyAction(s, { type: 'endPhase' })
    expect(n.turn.faction).toBe('marquise')
    expect(n.prompts[0]).toMatchObject({ kind: 'woodPlacement', options: [1, 5, 9] })
    n = applyAction(n, { type: 'chooseClearing', clearingId: 9 })
    n = applyAction(n, { type: 'chooseClearing', clearingId: 1 })
    expect(n.marquise!.woodSupply).toBe(0)
    expect(n.clearings[8]!.tokens.filter((t) => t.type === 'wood')).toHaveLength(1)
    expect(n.clearings[4]!.tokens.filter((t) => t.type === 'wood')).toHaveLength(0)
  })

  it('builds with connected Wood, using the cost and VP tracks', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    warriors(s, 1, { marquise: 1 })
    warriors(s, 5, { marquise: 1 })
    building(s, 1, 'marquise', 'sawmill')
    wood(s, 1, 3)
    setTurn(s, 'marquise', 'daylight')
    expect(tryApplyAction(s, { type: 'build', building: 'sawmill', clearingId: 9 })).toMatchObject({
      ok: false,
      reason: 'Must rule this clearing',
    })
    let n = applyAction(s, { type: 'build', building: 'sawmill', clearingId: 5 })
    expect(vpOf(n, 'marquise')).toBe(1) // 2nd sawmill: cost 1, 1 VP
    expect(n.marquise!.woodSupply).toBe(5 + 1)
    n = applyAction(n, { type: 'build', building: 'workshop', clearingId: 5 })
    expect(vpOf(n, 'marquise')).toBe(1) // 1st workshop on map: free, 0 VP
    expect(tryApplyAction(n, { type: 'build', building: 'workshop', clearingId: 1 })).toMatchObject({
      ok: false,
    })
    expect(n.lastEvents.some((e) => e.type === 'place' && e.label === 'workshop built')).toBe(true)
  })

  it('recruits once per turn, overworks, and hires hawks', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    warriors(s, 1, { marquise: 1 })
    building(s, 1, 'marquise', 'recruiter')
    building(s, 9, 'marquise', 'recruiter')
    building(s, 5, 'marquise', 'sawmill')
    const fox = plain('fox', 1)[0]!
    const mouse = plain('mouse', 1)[0]!
    const bird = plain('bird', 1)[0]!
    setHand(s, 'marquise', [fox, mouse, bird])
    setTurn(s, 'marquise', 'daylight')
    let n = applyAction(s, { type: 'recruit' })
    expect(n.clearings[0]!.warriors.marquise).toBe(2)
    expect(n.clearings[8]!.warriors.marquise).toBe(1)
    expect(tryApplyAction(n, { type: 'recruit' })).toMatchObject({
      ok: false,
      reason: 'Already Recruited this turn',
    })
    expect(tryApplyAction(n, { type: 'overwork', clearingId: 5, cardId: fox })).toMatchObject({
      ok: false,
    })
    n = applyAction(n, { type: 'overwork', clearingId: 5, cardId: mouse })
    expect(n.clearings[4]!.tokens.filter((t) => t.type === 'wood')).toHaveLength(1)
    n = applyAction(n, { type: 'spendBird', cardId: bird })
    expect(n.turn.actionsLeft).toBe(2)
  })

  it('draws more with 3+ Recruiters and the Keep blocks enemy placement', () => {
    const s = emptyGame(['marquise', 'eyrie', 'alliance'])
    keep(s, 1)
    for (const id of [5, 9, 10]) building(s, id, 'marquise', 'recruiter')
    setHand(s, 'marquise', [])
    setTurn(s, 'marquise', 'evening')
    const n = applyAction(s, { type: 'endPhase' })
    expect(n.players.marquise!.hand).toHaveLength(2)
    // Keep: no roosts or sympathy in clearing 1.
    setSupporters(s, plain('fox', 3))
    setTurn(s, 'alliance', 'birdsong')
    expect(tryApplyAction(s, { type: 'spreadSympathy', clearingId: 1 })).toMatchObject({
      ok: false,
      reason: 'Keep blocks placement',
    })
  })
})

describe('Eyrie Dynasties', () => {
  function eyrieGame(): GameState {
    const s = emptyGame(['marquise', 'eyrie'], { eyrieLeader: 'builder' })
    building(s, 3, 'eyrie', 'roost')
    warriors(s, 3, { eyrie: 4 })
    return s
  }

  it('adds 1–2 cards (max one Bird) and resolves the Decree left to right', () => {
    const s = eyrieGame()
    const fox = plain('fox', 1)[0]!
    const [b1, b2] = plain('bird', 2)
    setHand(s, 'eyrie', [fox, b1!, b2!])
    setTurn(s, 'eyrie', 'birdsong')
    expect(tryApplyAction(s, { type: 'endPhase' })).toMatchObject({
      ok: false,
      reason: 'Add 1–2 cards to Decree',
    })
    let n = applyAction(s, { type: 'addToDecree', column: 'build', cardId: b1! })
    expect(tryApplyAction(n, { type: 'addToDecree', column: 'move', cardId: b2! })).toMatchObject({
      ok: false,
      reason: 'Only 1 Bird card per turn',
    })
    n = applyAction(n, { type: 'addToDecree', column: 'recruit', cardId: fox })
    // Two cards added: nothing else to do in Birdsong, so Daylight starts automatically.
    expect(n.turn.phase).toBe('daylight')
    expect(tryApplyAction(n, { type: 'move', from: 3, to: 7, count: 1 })).toMatchObject({
      ok: false,
      reason: 'Resolve recruit first',
    })
    n = applyAction(n, { type: 'recruit', clearingId: 3 })
    n = applyAction(n, { type: 'recruit', clearingId: 3 })
    expect(n.clearings[2]!.warriors.eyrie).toBe(6)
    n = applyAction(n, { type: 'move', from: 3, to: 7, count: 3 })
    n = applyAction(n, { type: 'build', clearingId: 7 })
    // Decree done → Evening resolves automatically and the (empty) Cats turn passes too.
    expect(n.lastEvents.some((e) => e.type === 'phase' && e.label === 'Eyrie Evening')).toBe(true)
    expect(n.turnNumber).toBeGreaterThan(s.turnNumber)
    expect(vpOf(n, 'eyrie')).toBe(1) // 2 roosts → 1 VP
  })

  it('Charismatic recruits two warriors', () => {
    const s = eyrieGame()
    s.eyrie!.leader = 'charismatic'
    s.eyrie!.decree = { recruit: [{ vizier: true }], move: [], battle: [], build: [] }
    setTurn(s, 'eyrie', 'daylight')
    const n = applyAction(s, { type: 'recruit', clearingId: 3 })
    expect(n.clearings[2]!.warriors.eyrie).toBe(6)
  })

  it('falls into Turmoil when a card cannot be fulfilled', () => {
    const s = eyrieGame()
    s.players.eyrie!.vp = 5
    const rabbit = plain('rabbit', 1)[0]!
    const bird = plain('bird', 1)[0]!
    setHand(s, 'eyrie', [rabbit, bird])
    setTurn(s, 'eyrie', 'birdsong')
    let n = applyAction(s, { type: 'addToDecree', column: 'recruit', cardId: rabbit }) // no rabbit roost!
    n = applyAction(n, { type: 'addToDecree', column: 'battle', cardId: bird })
    expect(n.turn.phase).toBe('daylight')
    n = applyAction(n, { type: 'recruit', clearingId: 3 }) // vizier
    // Only the rabbit recruit remains: impossible → automatic Turmoil.
    expect(n.lastEvents.some((e) => e.type === 'turmoil')).toBe(true)
    expect(n.prompts[0]).toMatchObject({ kind: 'chooseLeader', reason: 'turmoil' })
    // 2 viziers + 1 bird card = 3 VP lost (then roost VP 0 for 1 roost)
    expect(vpOf(n, 'eyrie')).toBe(2)
    expect(n.eyrie!.decree.recruit).toEqual([{ vizier: true }])
    expect(n.eyrie!.decree.battle).toEqual([])
    expect(getLegalActions(n).map((a) => (a as { leader: string }).leader)).toEqual([
      'charismatic',
      'commander',
      'despot',
    ])
    n = applyAction(n, { type: 'chooseLeader', leader: 'commander' })
    expect(n.eyrie!.decree.move).toEqual([{ vizier: true }])
    expect(n.eyrie!.decree.battle).toEqual([{ vizier: true }])
    expect(n.eyrie!.decree.recruit).toEqual([])
    expect(n.turnNumber).toBeGreaterThan(s.turnNumber)
    expect(cardCount(n)).toBe(54)
  })

  it('draws when the hand is empty and builds an emergency Roost', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    warriors(s, 1, { marquise: 1 })
    for (const id of CLEARING_IDS) if (id !== 2) warriors(s, id, { marquise: 1 })
    setHand(s, 'eyrie', [])
    setTurn(s, 'marquise', 'evening')
    s.turn.endingTurn = false
    const n = applyAction(s, { type: 'endPhase' })
    expect(n.turn.faction).toBe('eyrie')
    expect(n.players.eyrie!.hand).toHaveLength(1)
    const d = applyAction(n, { type: 'addToDecree', column: 'move', cardId: n.players.eyrie!.hand[0]! })
    expect(d.turn.phase).toBe('daylight')
    expect(d.clearings[1]!.buildings.some((b) => b.type === 'roost')).toBe(true)
    expect(d.clearings[1]!.warriors.eyrie).toBe(3)
  })

  it('scores the Roost track in Evening', () => {
    const s = eyrieGame()
    building(s, 7, 'eyrie', 'roost')
    building(s, 8, 'eyrie', 'roost')
    s.eyrie!.decree = { recruit: [], move: [], battle: [], build: [] }
    setTurn(s, 'eyrie', 'daylight')
    const n = applyAction(s, { type: 'endPhase' })
    expect(vpOf(n, 'eyrie')).toBe(2) // 3 roosts
    expect(n.players.eyrie!.hand.length).toBeGreaterThanOrEqual(2) // 1 + bonus at 3 roosts
  })
})

describe('Woodland Alliance', () => {
  function wa(): GameState {
    const s = emptyGame(['marquise', 'alliance'])
    setHand(s, 'alliance', [])
    return s
  }

  it('spreads Sympathy: cost track, adjacency, Martial Law and VP', () => {
    const s = wa()
    setSupporters(s, [...plain('rabbit', 4), plain('fox', 1)[0]!])
    setTurn(s, 'alliance', 'birdsong')
    let n = applyAction(s, { type: 'spreadSympathy', clearingId: 9 })
    expect(vpOf(n, 'alliance')).toBe(0)
    expect(n.alliance!.supporters).toHaveLength(4)
    expect(tryApplyAction(n, { type: 'spreadSympathy', clearingId: 2 })).toMatchObject({
      ok: false,
      reason: 'Must touch Sympathy',
    })
    warriors(n, 12, { marquise: 3 })
    expect(tryApplyAction(n, { type: 'spreadSympathy', clearingId: 12 })).toMatchObject({ ok: true })
    const ml = applyAction(n, { type: 'spreadSympathy', clearingId: 12 })
    expect(ml.alliance!.supporters).toHaveLength(2) // Martial Law: 1 + 1
    expect(vpOf(ml, 'alliance')).toBe(1)
    n = applyAction(n, { type: 'spreadSympathy', clearingId: 1 })
    expect(n.lastEvents.some((e) => e.type === 'sympathy')).toBe(true)
  })

  it('revolts: clears enemies, builds a base, places warriors and an officer', () => {
    const s = wa()
    sympathy(s, 9)
    sympathy(s, 12)
    warriors(s, 9, { marquise: 2 })
    building(s, 9, 'marquise', 'sawmill')
    wood(s, 9, 1)
    setSupporters(s, plain('rabbit', 2))
    setTurn(s, 'alliance', 'birdsong')
    const n = applyAction(s, { type: 'revolt', clearingId: 9 })
    expect(n.clearings[8]!.warriors.marquise).toBe(0)
    expect(n.clearings[8]!.buildings).toEqual([{ type: 'base', faction: 'alliance', suit: 'rabbit' }])
    expect(n.clearings[8]!.warriors.alliance).toBe(2) // 2 sympathetic rabbit clearings
    expect(n.alliance!.officers).toBe(1)
    expect(vpOf(n, 'alliance')).toBe(2) // sawmill + wood
    expect(n.alliance!.bases.rabbit).toBe(true)
    expect(tryApplyAction(n, { type: 'revolt', clearingId: 12 })).toMatchObject({ ok: false })
  })

  it('mobilizes up to 5 without a base, trains with a base, and runs operations', () => {
    const s = wa()
    const cardsIn = plain('fox', 5)
    setSupporters(s, plain('mouse', 5))
    setHand(s, 'alliance', cardsIn)
    setTurn(s, 'alliance', 'daylight')
    expect(tryApplyAction(s, { type: 'mobilize', cardId: cardsIn[0]! })).toMatchObject({
      ok: false,
      reason: 'Supporters full (5, no Base)',
    })
    expect(tryApplyAction(s, { type: 'train', cardId: cardsIn[0]! })).toMatchObject({
      ok: false,
      reason: 'Need a Base first',
    })
    building(s, 1, 'alliance', 'base', 'fox')
    sympathy(s, 1)
    let n = applyAction(s, { type: 'mobilize', cardId: cardsIn[0]! })
    expect(n.alliance!.supporters).toHaveLength(6)
    n = applyAction(n, { type: 'train', cardId: cardsIn[1]! })
    n = applyAction(n, { type: 'train', cardId: cardsIn[2]! })
    n = applyAction(n, { type: 'train', cardId: cardsIn[3]! })
    expect(n.alliance!.officers).toBe(3)
    n = applyAction(n, { type: 'endPhase' })
    expect(n.turn.phase).toBe('evening')
    expect(n.turn.opsLeft).toBe(3)
    n = applyAction(n, { type: 'recruit', clearingId: 1 })
    n = applyAction(n, { type: 'move', from: 1, to: 5, count: 1 })
    expect(n.turn.faction).toBe('alliance')
    n = applyAction(n, { type: 'organize', clearingId: 5 })
    expect(n.clearings[4]!.tokens.some((t) => t.type === 'sympathy')).toBe(true)
    expect(vpOf(n, 'alliance')).toBe(1)
  })

  it('Outrage: moving into Sympathy costs a matching card, or reveals the hand', () => {
    const s = wa()
    sympathy(s, 5)
    warriors(s, 1, { marquise: 3 })
    const mouse = plain('mouse', 1)[0]!
    setHand(s, 'marquise', [mouse])
    setSupporters(s, [])
    setTurn(s, 'marquise', 'daylight')
    let n = applyAction(s, { type: 'move', from: 1, to: 5, count: 1 })
    expect(n.alliance!.supporters).toEqual([mouse])
    expect(n.lastEvents.some((e) => e.label === 'Outrage!')).toBe(true)
    n = applyAction(n, { type: 'move', from: 1, to: 5, count: 1 })
    expect(n.revealed).toMatchObject({ owner: 'marquise', viewer: 'alliance' })
    expect(n.alliance!.supporters).toHaveLength(2)
    expect(cardCount(n)).toBe(54)
  })

  it('asks a human to choose which matching card to give', () => {
    const s = wa()
    sympathy(s, 5)
    warriors(s, 1, { marquise: 3 })
    const two = plain('mouse', 2)
    setHand(s, 'marquise', two)
    setTurn(s, 'marquise', 'daylight')
    let n = applyAction(s, { type: 'move', from: 1, to: 5, count: 1 })
    expect(n.prompts[0]).toMatchObject({ kind: 'outrage', faction: 'marquise', clearingId: 5 })
    n = applyAction(n, { type: 'outragePay', cardId: two[1]! })
    expect(n.players.marquise!.hand).toEqual([two[0]])
  })
})

describe('Vagabond', () => {
  function vb(character: 'thief' | 'tinker' | 'ranger' = 'thief'): GameState {
    const s = emptyGame(['marquise', 'eyrie', 'vagabond'], { vagabondCharacter: character })
    s.vagabond!.location = { kind: 'forest', id: 'F3' }
    setHand(s, 'vagabond', [])
    return s
  }

  it('refreshes 3 + 2×Tea, slips once, and explores Ruins', () => {
    const s = vb()
    s.vagabond!.items.forEach((i) => (i.exhausted = true))
    s.vagabond!.items.push({ type: 'boot', exhausted: true, damaged: false })
    setTurn(s, 'eyrie', 'evening')
    s.eyrie!.decree = { recruit: [], move: [], battle: [], build: [] }
    s.order = ['eyrie', 'vagabond', 'marquise']
    let n = applyAction(s, { type: 'endPhase' })
    expect(n.turn.faction).toBe('vagabond')
    // thief has tea → 5 refreshed: all 5 items.
    expect(n.vagabond!.items.filter((i) => !i.exhausted)).toHaveLength(5)
    n = applyAction(n, { type: 'slip', to: { kind: 'clearing', id: 10 } })
    expect(n.turn.phase).toBe('daylight') // nothing else to do in Birdsong
    const item = n.clearings[9]!.ruin!
    expect(openSlots(n, 10)).toBe(1)
    n = applyAction(n, { type: 'explore' })
    expect(n.clearings[9]!.ruin).toBeNull()
    expect(openSlots(n, 10)).toBe(2)
    expect(vpOf(n, 'vagabond')).toBe(1)
    expect(n.vagabond!.items.some((i) => i.type === item)).toBe(true)
    expect(n.lastEvents.find((e) => e.type === 'explore')!.label).toContain('Ruins!')
  })

  it('pays an extra Boot to move into Hostile warriors', () => {
    const s = vb()
    s.vagabond!.location = { kind: 'clearing', id: 10 }
    warriors(s, 1, { marquise: 1 })
    s.vagabond!.relationships.marquise = 'hostile'
    setTurn(s, 'vagabond', 'daylight')
    expect(tryApplyAction(s, { type: 'move', from: 10, to: 1, count: 1 })).toMatchObject({
      ok: false,
      reason: 'Need 2 Ready Boots (Hostile)',
    })
    s.vagabond!.items.push({ type: 'boot', exhausted: false, damaged: false })
    const n = applyAction(s, { type: 'move', from: 10, to: 1, count: 1 })
    expect(n.vagabond!.location).toEqual({ kind: 'clearing', id: 1 })
  })

  it('aids factions to become Allied, and can take crafted items', () => {
    const s = vb()
    s.vagabond!.location = { kind: 'clearing', id: 9 }
    s.vagabond!.items.push(
      ...Array.from({ length: 4 }, () => ({ type: 'coin' as const, exhausted: false, damaged: false })),
    )
    warriors(s, 9, { marquise: 1 })
    s.players.marquise!.craftedItems = ['boot']
    const rabbits = plain('rabbit', 5)
    setHand(s, 'vagabond', rabbits)
    setTurn(s, 'vagabond', 'daylight')
    let n = applyAction(s, { type: 'aid', target: 'marquise', cardId: rabbits[0]!, takeItem: 'boot' })
    expect(n.vagabond!.relationships.marquise).toBe('friendly1')
    expect(vpOf(n, 'vagabond')).toBe(1)
    expect(n.players.marquise!.hand).toContain(rabbits[0])
    expect(n.players.marquise!.craftedItems).toEqual([])
    n = applyAction(n, { type: 'aid', target: 'marquise', cardId: rabbits[1]! })
    expect(n.vagabond!.relationships.marquise).toBe('friendly1')
    n = applyAction(n, { type: 'aid', target: 'marquise', cardId: rabbits[2]! })
    expect(n.vagabond!.relationships.marquise).toBe('friendly2')
    expect(vpOf(n, 'vagabond')).toBe(3)
    n.vagabond!.relationships.marquise = 'allied'
    n = applyAction(n, { type: 'aid', target: 'marquise', cardId: rabbits[3]! })
    expect(vpOf(n, 'vagabond')).toBe(5)
  })

  it('completes quests for VP or cards and refills', () => {
    const s = vb()
    const q = QUESTS.find((x) => x.items[0] !== x.items[1] && x.suit === 'rabbit')!
    s.vagabond!.questsActive = [q.id, ...s.vagabond!.questsActive.filter((x) => x !== q.id).slice(0, 2)]
    s.vagabond!.questDeck = s.vagabond!.questDeck.filter((x) => x !== q.id)
    s.vagabond!.items = q.items.map((type) => ({ type, exhausted: false, damaged: false }))
    s.vagabond!.items.push({ type: 'boot', exhausted: false, damaged: false })
    s.vagabond!.location = { kind: 'clearing', id: 2 }
    setTurn(s, 'vagabond', 'daylight')
    const n = applyAction(s, { type: 'quest', questId: q.id, reward: 'vp' })
    expect(vpOf(n, 'vagabond')).toBe(1)
    expect(n.vagabond!.questsCompleted).toEqual([q.id])
    expect(n.vagabond!.questsActive).toHaveLength(3)
    expect(quest(q.id).suit).toBe('rabbit')
    const d = applyAction(s, { type: 'quest', questId: q.id, reward: 'draw' })
    expect(d.players.vagabond!.hand).toHaveLength(2)
  })

  it('strikes, repairs, and uses character specials', () => {
    const s = vb('ranger')
    s.vagabond!.location = { kind: 'clearing', id: 5 }
    warriors(s, 5, { marquise: 1 })
    building(s, 5, 'marquise', 'workshop')
    s.vagabond!.items.push(
      { type: 'crossbow', exhausted: false, damaged: false },
      { type: 'hammer', exhausted: false, damaged: false },
    )
    s.vagabond!.items.push(
      { type: 'sword', exhausted: false, damaged: true },
      { type: 'boot', exhausted: false, damaged: true },
    )
    setTurn(s, 'vagabond', 'daylight')
    let n = applyAction(s, { type: 'strike', target: 'marquise' })
    expect(n.clearings[4]!.warriors.marquise).toBe(0)
    expect(n.vagabond!.relationships.marquise).toBe('hostile')
    n = applyAction(n, { type: 'strike', target: 'marquise', piece: 'workshop' })
    expect(n.clearings[4]!.buildings).toHaveLength(0)
    expect(vpOf(n, 'vagabond')).toBe(1)
    const dmg = n.vagabond!.items.findIndex((i) => i.damaged)
    n = applyAction(n, { type: 'repair', itemIndex: dmg })
    expect(n.vagabond!.items.filter((i) => i.damaged)).toHaveLength(1)
    n = applyAction(n, { type: 'special' }) // Ranger: Hideout repairs
    expect(n.vagabond!.items.filter((i) => i.damaged)).toHaveLength(0)
  })

  it('Thief steals and Tinker takes from discard', () => {
    const s = vb('thief')
    s.vagabond!.location = { kind: 'clearing', id: 5 }
    warriors(s, 5, { marquise: 1 })
    setHand(s, 'marquise', plain('fox', 2))
    setTurn(s, 'vagabond', 'daylight')
    const n = applyAction(s, { type: 'special', target: 'marquise' })
    expect(n.players.vagabond!.hand).toHaveLength(1)
    expect(n.players.marquise!.hand).toHaveLength(1)
    const t = vb('tinker')
    t.vagabond!.location = { kind: 'clearing', id: 5 }
    const m = plain('mouse', 1)[0]!
    t.deck.splice(t.deck.indexOf(m), 1)
    t.discard.push(m)
    setTurn(t, 'vagabond', 'daylight')
    const d = applyAction(t, { type: 'special' })
    expect(d.players.vagabond!.hand).toEqual([m])
  })

  it('rests in a forest, draws 1 + Coins, and trims the satchel', () => {
    const s = vb()
    s.vagabond!.items = [
      { type: 'coin', exhausted: false, damaged: false },
      ...Array.from({ length: 8 }, () => ({ type: 'sword' as const, exhausted: false, damaged: true })),
    ]
    setTurn(s, 'vagabond', 'daylight')
    let n = applyAction(s, { type: 'endPhase' })
    expect(n.vagabond!.items.every((i) => !i.damaged)).toBe(true)
    expect(n.players.vagabond!.hand).toHaveLength(2)
    expect(n.prompts[0]).toMatchObject({ kind: 'discardItems' })
    n = applyAction(n, getLegalActions(n)[0]!)
    expect(n.vagabond!.items).toHaveLength(7)
    expect(n.turn.faction).not.toBe('vagabond')
  })

  it('crafts with Hammers matching the clearing suit', () => {
    const s = vb()
    s.vagabond!.location = { kind: 'clearing', id: 8 } // fox
    s.vagabond!.items.push({ type: 'hammer', exhausted: false, damaged: false })
    const anvil = named('Anvil')
    setHand(s, 'vagabond', [anvil])
    setTurn(s, 'vagabond', 'daylight')
    const n = applyAction(s, { type: 'craft', cardId: anvil })
    expect(vpOf(n, 'vagabond')).toBe(2)
    expect(n.vagabond!.items.filter((i) => i.type === 'hammer')).toHaveLength(2)
    expect(n.itemSupply.hammer).toBe(0)
  })

  it('Cobbler, Tax Collector and Better Burrow Bank effects work', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    warriors(s, 1, { marquise: 3 })
    giveCrafted(s, 'marquise', [named('Tax Collector'), named('Cobbler'), named('Better Burrow Bank')])
    setHand(s, 'marquise', [])
    setTurn(s, 'marquise', 'daylight')
    let n = applyAction(s, { type: 'useEffect', cardId: named('Tax Collector'), clearingId: 1 })
    expect(n.clearings[0]!.warriors.marquise).toBe(2)
    expect(n.players.marquise!.hand).toHaveLength(1)
    n = applyAction(n, { type: 'endPhase' })
    expect(n.turn.phase).toBe('evening')
    n = applyAction(n, { type: 'useEffect', cardId: named('Cobbler'), from: 1, to: 5, count: 2 })
    expect(n.clearings[4]!.warriors.marquise).toBe(2)
    expect(cardCount(n)).toBe(54)
  })
})
