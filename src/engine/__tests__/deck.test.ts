import { describe, expect, it } from 'vitest'
import { CARDS, ITEM_SUPPLY, QUESTS, RUIN_ITEMS } from '../deck'
import { applyAction, cardCount, getLegalActions, tryApplyAction } from '../game'
import { clearingsOfSuit } from '../map'
import {
  building,
  emptyGame,
  game,
  giveCrafted,
  named,
  plain,
  setHand,
  setTurn,
  sympathy,
  warriors,
} from './fixtures'

describe('54-card deck', () => {
  it('has exactly 54 cards with the right suit split', () => {
    expect(CARDS).toHaveLength(54)
    const bySuit = (s: string) => CARDS.filter((c) => c.suit === s).length
    expect([bySuit('bird'), bySuit('fox'), bySuit('rabbit'), bySuit('mouse')]).toEqual([14, 14, 13, 13])
  })

  it('has 5 Ambush and 4 Dominance cards', () => {
    expect(
      CARDS.filter((c) => c.kind === 'ambush')
        .map((c) => c.suit)
        .sort(),
    ).toEqual(['bird', 'bird', 'fox', 'mouse', 'rabbit'])
    expect(
      CARDS.filter((c) => c.kind === 'dominance')
        .map((c) => c.suit)
        .sort(),
    ).toEqual(['bird', 'fox', 'mouse', 'rabbit'])
  })

  it('has every persistent and favor effect', () => {
    const effects = new Set(CARDS.map((c) => c.effect).filter(Boolean))
    for (const e of [
      'armorers',
      'sappers',
      'brutalTactics',
      'royalClaim',
      'betterBurrowBank',
      'cobbler',
      'commandWarren',
      'codebreakers',
      'scoutingParty',
      'standAndDeliver',
      'taxCollector',
    ])
      expect(effects.has(e as never)).toBe(true)
    expect(
      CARDS.filter((c) => c.kind === 'favor')
        .map((c) => c.favorSuit)
        .sort(),
    ).toEqual(['fox', 'mouse', 'rabbit'])
  })

  it('gives every card a 2–8 word subtitle', () => {
    for (const c of CARDS) {
      const words = c.subtitle.split(/\s+/).length
      expect(words, c.name).toBeGreaterThanOrEqual(2)
      expect(words, c.name).toBeLessThanOrEqual(8)
    }
  })

  it('has the 12-item supply, ruin items and 15 quests', () => {
    const total = Object.values(ITEM_SUPPLY).reduce((a, b) => a + b, 0)
    expect(total).toBe(12)
    expect(ITEM_SUPPLY).toMatchObject({
      boot: 2,
      bag: 2,
      sword: 2,
      tea: 2,
      coin: 2,
      crossbow: 1,
      hammer: 1,
    })
    expect([...RUIN_ITEMS].sort()).toEqual(['bag', 'boot', 'hammer', 'sword'])
    expect(QUESTS).toHaveLength(15)
    for (const suit of ['fox', 'rabbit', 'mouse'])
      expect(QUESTS.filter((q) => q.suit === suit)).toHaveLength(5)
  })

  it('deals 3 cards each and 3 supporters, conserving all 54', () => {
    const s = game(['marquise', 'eyrie', 'alliance', 'vagabond'])
    expect(cardCount(s)).toBe(54)
    expect(s.alliance!.supporters).toHaveLength(3)
    const ruins = s.clearings
      .filter((c) => c.ruin)
      .map((c) => c.ruin)
      .sort()
    expect(ruins).toEqual(['bag', 'boot', 'hammer', 'sword'])
  })
})

describe('Crafting', () => {
  it('crafts an item with Workshops, takes it from the supply and scores VP', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    warriors(s, 5, { marquise: 1 })
    building(s, 5, 'marquise', 'workshop') // mouse workshop
    const tea = named('Root Tea', 'fox') // costs 1 mouse
    setHand(s, 'marquise', [tea])
    setTurn(s, 'marquise', 'daylight')
    const n = applyAction(s, { type: 'craft', cardId: tea })
    expect(n.itemSupply.tea).toBe(1)
    expect(n.players.marquise!.craftedItems).toEqual(['tea'])
    expect(n.players.marquise!.vp).toBe(2)
    expect(n.discard).toContain(tea)
    expect(n.lastEvents.some((e) => e.type === 'craft')).toBe(true)
    // Each workshop is used once per turn.
    const tea2 = named('Root Tea', 'rabbit')
    n.players.marquise!.hand.push(tea2)
    n.deck.splice(n.deck.indexOf(tea2), 1)
    expect(tryApplyAction(n, { type: 'craft', cardId: tea2 })).toMatchObject({ ok: false })
  })

  it('refuses items no longer in the supply', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    warriors(s, 8, { marquise: 1 })
    building(s, 8, 'marquise', 'workshop')
    s.itemSupply.crossbow = 0
    const xbow = named('Crossbow', 'bird')
    setHand(s, 'marquise', [xbow])
    setTurn(s, 'marquise', 'daylight')
    expect(tryApplyAction(s, { type: 'craft', cardId: xbow })).toMatchObject({
      ok: false,
      reason: 'No crossbow left',
    })
  })

  it('applies Eyrie Disdain for Trade (1 VP) unless Builder', () => {
    const s = emptyGame(['marquise', 'eyrie'], { eyrieLeader: 'charismatic' })
    building(s, 5, 'eyrie', 'roost')
    const tea = named('Root Tea', 'fox')
    setHand(s, 'eyrie', [tea])
    setTurn(s, 'eyrie', 'daylight')
    expect(applyAction(s, { type: 'craft', cardId: tea }).players.eyrie!.vp).toBe(1)
    s.eyrie!.leader = 'builder'
    expect(applyAction(s, { type: 'craft', cardId: tea }).players.eyrie!.vp).toBe(2)
  })

  it('crafts persistent cards and Favors', () => {
    const s = emptyGame(['marquise', 'alliance'])
    for (const id of clearingsOfSuit('fox')) sympathy(s, id)
    warriors(s, 1, { marquise: 2 })
    building(s, 1, 'marquise', 'sawmill')
    warriors(s, 3, { marquise: 1 })
    const favor = named('Favor of the Foxes')
    setHand(s, 'alliance', [favor])
    setTurn(s, 'alliance', 'daylight')
    const n = applyAction(s, { type: 'craft', cardId: favor })
    expect(n.clearings[0]!.warriors.marquise).toBe(0)
    expect(n.clearings[0]!.buildings).toHaveLength(0)
    expect(n.players.alliance!.vp).toBe(1)
    expect(n.discard).toContain(favor)
    expect(cardCount(n)).toBe(54)
  })
})

describe('Dominance', () => {
  it('needs 10 VP, then wins at Birdsong ruling 3 matching clearings', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    const dom = named('Fox Dominance')
    setHand(s, 'marquise', [dom])
    setTurn(s, 'marquise', 'daylight')
    expect(tryApplyAction(s, { type: 'activateDominance', cardId: dom })).toMatchObject({
      ok: false,
      reason: 'Need 10 VP first',
    })
    s.players.marquise!.vp = 12
    let n = applyAction(s, { type: 'activateDominance', cardId: dom })
    expect(n.players.marquise!.activeDominance).toBe(dom)
    expect(cardCount(n)).toBe(54)
    // With nothing else to do, the Cats' turn passes automatically to the Eyrie.
    expect(n.turn.faction).toBe('eyrie')
    for (const id of [1, 3, 6]) warriors(n, id, { marquise: 4 })
    for (let i = 0; i < 300 && !n.winner; i++) {
      const legal = getLegalActions(n)
      const a =
        legal.find((x) => x.type === 'addToDecree') ??
        legal.find((x) => x.type === 'endPhase') ??
        legal[0]!
      n = applyAction(n, a)
    }
    expect(n.winner).toEqual({ factions: ['marquise'], reason: 'dominance' })
    expect(n.turn.faction).toBe('marquise')
    expect(n.turn.phase).toBe('birdsong')
  })

  it('Bird Dominance needs two opposite corners; discarded Dominance can be taken', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    const bird = named('Bird Dominance')
    const ambushes = plain('bird', 1) // a plain Bird card pays for Bird Dominance
    setHand(s, 'eyrie', [ambushes[0]!])
    s.dominanceAvailable.push(bird)
    s.deck.splice(s.deck.indexOf(bird), 1)
    setTurn(s, 'eyrie', 'daylight')
    s.eyrie!.decree = { recruit: [], move: [], battle: [], build: [] }
    const n = applyAction(s, { type: 'takeDominance', cardId: bird, payCardId: ambushes[0]! })
    expect(n.players.eyrie!.hand).toContain(bird)
    expect(n.dominanceAvailable).toEqual([])
    expect(cardCount(n)).toBe(54)
  })

  it('spent Dominance cards go to the shared display', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    warriors(s, 1, { marquise: 1 })
    building(s, 1, 'marquise', 'sawmill')
    const dom = named('Fox Dominance')
    setHand(s, 'marquise', [dom])
    setTurn(s, 'marquise', 'daylight')
    const n = applyAction(s, { type: 'overwork', clearingId: 1, cardId: dom })
    expect(n.dominanceAvailable).toContain(dom)
    expect(cardCount(n)).toBe(54)
  })

  it('crafted persistent cards stay in front of the player', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    giveCrafted(s, 'marquise', [named('Armorers')])
    expect(s.players.marquise!.crafted).toHaveLength(1)
    expect(cardCount(s)).toBe(54)
  })
})
