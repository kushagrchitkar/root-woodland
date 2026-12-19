/**
 * The 54-card shared deck, the 15 Vagabond quests and the 12-item craft supply.
 */
import type { CardDef, CraftCost, ItemType, QuestDef, Suit } from './types'

type Spec = Omit<CardDef, 'id'>

const item = (name: string, suit: Suit, cost: CraftCost[], it: ItemType, vp: number): Spec => ({
  name,
  suit,
  kind: 'item',
  cost,
  item: it,
  vp,
  subtitle: `Craft a ${it} for ${vp} VP`,
})
const ambush = (suit: Suit): Spec => ({
  name: 'Ambush!',
  suit,
  kind: 'ambush',
  cost: [],
  subtitle: suit === 'bird' ? 'Defend anywhere: deal 2 hits' : `Defend in ${suit}: deal 2 hits`,
})
const dominance = (suit: Suit): Spec => ({
  name: `${suit[0]!.toUpperCase()}${suit.slice(1)} Dominance`,
  suit,
  kind: 'dominance',
  cost: [],
  subtitle: suit === 'bird' ? 'Win: rule two opposite corners' : `Win: rule three ${suit} clearings`,
})

const SPECS: Spec[] = [
  // ---------------- Bird (14)
  ambush('bird'),
  ambush('bird'),
  dominance('bird'),
  {
    name: 'Armorers',
    suit: 'bird',
    kind: 'persistent',
    cost: ['fox'],
    effect: 'armorers',
    subtitle: 'Discard: ignore rolled hits taken',
  },
  {
    name: 'Armorers',
    suit: 'bird',
    kind: 'persistent',
    cost: ['fox'],
    effect: 'armorers',
    subtitle: 'Discard: ignore rolled hits taken',
  },
  {
    name: 'Sappers',
    suit: 'bird',
    kind: 'persistent',
    cost: ['mouse'],
    effect: 'sappers',
    subtitle: 'Defending: discard for +1 hit',
  },
  {
    name: 'Sappers',
    suit: 'bird',
    kind: 'persistent',
    cost: ['mouse'],
    effect: 'sappers',
    subtitle: 'Defending: discard for +1 hit',
  },
  {
    name: 'Brutal Tactics',
    suit: 'bird',
    kind: 'persistent',
    cost: ['fox', 'fox'],
    effect: 'brutalTactics',
    subtitle: 'Attacking: +1 hit, foe +1 VP',
  },
  {
    name: 'Brutal Tactics',
    suit: 'bird',
    kind: 'persistent',
    cost: ['fox', 'fox'],
    effect: 'brutalTactics',
    subtitle: 'Attacking: +1 hit, foe +1 VP',
  },
  {
    name: 'Royal Claim',
    suit: 'bird',
    kind: 'persistent',
    cost: ['any', 'any', 'any', 'any'],
    effect: 'royalClaim',
    subtitle: 'Birdsong: discard, +1 VP per rule',
  },
  item('Woodland Runners', 'bird', ['rabbit'], 'boot', 1),
  item('Arms Trader', 'bird', ['fox', 'fox'], 'sword', 2),
  item('Crossbow', 'bird', ['fox'], 'crossbow', 1),
  item('Birdy Bindle', 'bird', ['mouse'], 'bag', 1),
  // ---------------- Fox (14)
  ambush('fox'),
  dominance('fox'),
  item('Gently Used Knapsack', 'fox', ['mouse'], 'bag', 1),
  item('Root Tea', 'fox', ['mouse'], 'tea', 2),
  item('Travel Gear', 'fox', ['rabbit'], 'boot', 1),
  item('Protection Racket', 'fox', ['rabbit', 'rabbit'], 'coin', 3),
  item('Foxfolk Steel', 'fox', ['fox', 'fox'], 'sword', 2),
  item('Anvil', 'fox', ['fox'], 'hammer', 2),
  {
    name: 'Stand and Deliver!',
    suit: 'fox',
    kind: 'persistent',
    cost: ['mouse', 'mouse', 'mouse'],
    effect: 'standAndDeliver',
    subtitle: 'Birdsong: steal a card, foe +1 VP',
  },
  {
    name: 'Stand and Deliver!',
    suit: 'fox',
    kind: 'persistent',
    cost: ['mouse', 'mouse', 'mouse'],
    effect: 'standAndDeliver',
    subtitle: 'Birdsong: steal a card, foe +1 VP',
  },
  {
    name: 'Tax Collector',
    suit: 'fox',
    kind: 'persistent',
    cost: ['fox', 'rabbit', 'mouse'],
    effect: 'taxCollector',
    subtitle: 'Daylight: remove warrior, draw 1',
  },
  {
    name: 'Tax Collector',
    suit: 'fox',
    kind: 'persistent',
    cost: ['fox', 'rabbit', 'mouse'],
    effect: 'taxCollector',
    subtitle: 'Daylight: remove warrior, draw 1',
  },
  {
    name: 'Tax Collector',
    suit: 'fox',
    kind: 'persistent',
    cost: ['fox', 'rabbit', 'mouse'],
    effect: 'taxCollector',
    subtitle: 'Daylight: remove warrior, draw 1',
  },
  {
    name: 'Favor of the Foxes',
    suit: 'fox',
    kind: 'favor',
    cost: ['fox', 'fox', 'fox'],
    favorSuit: 'fox',
    subtitle: 'Clear enemies from fox clearings',
  },
  // ---------------- Rabbit (13)
  ambush('rabbit'),
  dominance('rabbit'),
  item("Smuggler's Trail", 'rabbit', ['mouse'], 'bag', 1),
  item('Root Tea', 'rabbit', ['mouse'], 'tea', 2),
  item('A Visit to Friends', 'rabbit', ['rabbit'], 'boot', 1),
  item('Bake Sale', 'rabbit', ['rabbit', 'rabbit'], 'coin', 3),
  {
    name: 'Command Warren',
    suit: 'rabbit',
    kind: 'persistent',
    cost: ['rabbit', 'rabbit'],
    effect: 'commandWarren',
    subtitle: 'Daylight: one free battle',
  },
  {
    name: 'Command Warren',
    suit: 'rabbit',
    kind: 'persistent',
    cost: ['rabbit', 'rabbit'],
    effect: 'commandWarren',
    subtitle: 'Daylight: one free battle',
  },
  {
    name: 'Better Burrow Bank',
    suit: 'rabbit',
    kind: 'persistent',
    cost: ['rabbit', 'rabbit'],
    effect: 'betterBurrowBank',
    subtitle: 'Birdsong: you and a friend draw',
  },
  {
    name: 'Better Burrow Bank',
    suit: 'rabbit',
    kind: 'persistent',
    cost: ['rabbit', 'rabbit'],
    effect: 'betterBurrowBank',
    subtitle: 'Birdsong: you and a friend draw',
  },
  {
    name: 'Cobbler',
    suit: 'rabbit',
    kind: 'persistent',
    cost: ['rabbit', 'rabbit'],
    effect: 'cobbler',
    subtitle: 'Evening: one free move',
  },
  {
    name: 'Cobbler',
    suit: 'rabbit',
    kind: 'persistent',
    cost: ['rabbit', 'rabbit'],
    effect: 'cobbler',
    subtitle: 'Evening: one free move',
  },
  {
    name: 'Favor of the Rabbits',
    suit: 'rabbit',
    kind: 'favor',
    cost: ['rabbit', 'rabbit', 'rabbit'],
    favorSuit: 'rabbit',
    subtitle: 'Clear enemies from rabbit clearings',
  },
  // ---------------- Mouse (13)
  ambush('mouse'),
  dominance('mouse'),
  item('Mouse-in-a-Sack', 'mouse', ['mouse'], 'bag', 1),
  item('Root Tea', 'mouse', ['mouse'], 'tea', 2),
  item('Travel Gear', 'mouse', ['rabbit'], 'boot', 1),
  item('Investments', 'mouse', ['rabbit', 'rabbit'], 'coin', 3),
  item('Sword', 'mouse', ['fox', 'fox'], 'sword', 2),
  item('Crossbow', 'mouse', ['fox'], 'crossbow', 1),
  {
    name: 'Scouting Party',
    suit: 'mouse',
    kind: 'persistent',
    cost: ['mouse', 'mouse'],
    effect: 'scoutingParty',
    subtitle: 'Attacking: immune to Ambush',
  },
  {
    name: 'Scouting Party',
    suit: 'mouse',
    kind: 'persistent',
    cost: ['mouse', 'mouse'],
    effect: 'scoutingParty',
    subtitle: 'Attacking: immune to Ambush',
  },
  {
    name: 'Codebreakers',
    suit: 'mouse',
    kind: 'persistent',
    cost: ['mouse'],
    effect: 'codebreakers',
    subtitle: "Daylight: peek at a foe's hand",
  },
  {
    name: 'Codebreakers',
    suit: 'mouse',
    kind: 'persistent',
    cost: ['mouse'],
    effect: 'codebreakers',
    subtitle: "Daylight: peek at a foe's hand",
  },
  {
    name: 'Favor of the Mice',
    suit: 'mouse',
    kind: 'favor',
    cost: ['mouse', 'mouse', 'mouse'],
    favorSuit: 'mouse',
    subtitle: 'Clear enemies from mouse clearings',
  },
]

export const CARDS: readonly CardDef[] = SPECS.map((s, id) => ({ ...s, id }))
export const DECK_SIZE = 54
if (CARDS.length !== DECK_SIZE) throw new Error(`Deck must have 54 cards, has ${CARDS.length}`)

export function card(id: number): CardDef {
  const c = CARDS[id]
  if (!c) throw new Error(`Unknown card ${id}`)
  return c
}

/** Bird cards are wild when a suit must be matched. */
export function cardMatches(id: number, suit: Suit): boolean {
  const s = card(id).suit
  return s === suit || s === 'bird'
}

/** The 12-item shared craft supply printed on the board. */
export const ITEM_SUPPLY: Readonly<Record<ItemType, number>> = {
  boot: 2,
  bag: 2,
  sword: 2,
  tea: 2,
  coin: 2,
  crossbow: 1,
  hammer: 1,
  torch: 0,
}

export const RUIN_ITEMS: readonly ItemType[] = ['bag', 'boot', 'hammer', 'sword']

export const QUESTS: readonly QuestDef[] = (
  [
    ['Fundraising', 'fox', 'tea', 'coin'],
    ['Errand', 'fox', 'tea', 'boot'],
    ['Logistics Help', 'fox', 'boot', 'bag'],
    ['Repair a Shed', 'fox', 'torch', 'hammer'],
    ['Give a Speech', 'fox', 'torch', 'tea'],
    ['Guard Duty', 'rabbit', 'torch', 'sword'],
    ['Errand', 'rabbit', 'tea', 'boot'],
    ['Give a Speech', 'rabbit', 'torch', 'tea'],
    ['Fend Off a Bear', 'rabbit', 'torch', 'crossbow'],
    ['Expel Bandits', 'rabbit', 'sword', 'sword'],
    ['Expel Bandits', 'mouse', 'sword', 'sword'],
    ['Guard Duty', 'mouse', 'torch', 'sword'],
    ['Fend Off a Bear', 'mouse', 'torch', 'crossbow'],
    ['Escort', 'mouse', 'boot', 'boot'],
    ['Logistics Help', 'mouse', 'boot', 'bag'],
  ] as const
).map(([name, suit, a, b], id) => ({ id, name, suit, items: [a, b] as [ItemType, ItemType] }))

export function quest(id: number): QuestDef {
  const q = QUESTS[id]
  if (!q) throw new Error(`Unknown quest ${id}`)
  return q
}

export const ITEM_ICONS: Readonly<Record<ItemType, string>> = {
  boot: '🥾',
  bag: '🎒',
  sword: '🗡️',
  tea: '🍵',
  coin: '🪙',
  crossbow: '🏹',
  hammer: '🔨',
  torch: '🔥',
}

export const SUIT_ICONS: Readonly<Record<Suit, string>> = {
  fox: '🦊',
  rabbit: '🐰',
  mouse: '🐭',
  bird: '🐦',
}
