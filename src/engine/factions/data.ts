/** Printed faction-board constants. */
import type {
  DecreeColumn,
  EyrieLeader,
  Faction,
  ItemType,
  MarquiseBuilding,
  Relationship,
  VagabondCharacter,
} from '../types'

export const FACTION_NAMES: Readonly<Record<Faction, string>> = {
  marquise: 'Marquise de Cat',
  eyrie: 'Eyrie Dynasties',
  alliance: 'Woodland Alliance',
  vagabond: 'Vagabond',
}
export const FACTION_SHORT: Readonly<Record<Faction, string>> = {
  marquise: 'Cats',
  eyrie: 'Eyrie',
  alliance: 'Alliance',
  vagabond: 'Vagabond',
}
export const FACTION_ICONS: Readonly<Record<Faction, string>> = {
  marquise: '🐈',
  eyrie: '🦅',
  alliance: '✊',
  vagabond: '🦝',
}

export const WARRIOR_TOTAL: Readonly<Record<Faction, number>> = {
  marquise: 25,
  eyrie: 20,
  alliance: 10,
  vagabond: 0,
}

export const MARQUISE_BUILD_COST: readonly number[] = [0, 1, 2, 3, 3, 4]
export const MARQUISE_BUILD_VP: Readonly<Record<MarquiseBuilding, readonly number[]>> = {
  sawmill: [0, 1, 2, 3, 4, 5],
  workshop: [0, 2, 2, 3, 4, 5],
  recruiter: [0, 1, 2, 3, 3, 4],
}
export const MARQUISE_BUILDINGS: readonly MarquiseBuilding[] = ['sawmill', 'workshop', 'recruiter']
export const MARQUISE_WOOD_TOTAL = 8
export const MARQUISE_BUILDING_TOTAL = 6

export const ROOST_TOTAL = 7
/** Roost track VP indexed by roosts on the map. */
export const ROOST_VP: readonly number[] = [0, 0, 1, 2, 3, 4, 4, 5]

export const LEADER_VIZIERS: Readonly<Record<EyrieLeader, [DecreeColumn, DecreeColumn]>> = {
  builder: ['recruit', 'move'],
  charismatic: ['recruit', 'battle'],
  commander: ['move', 'battle'],
  despot: ['move', 'build'],
}
export const LEADERS: readonly EyrieLeader[] = ['builder', 'charismatic', 'commander', 'despot']
export const LEADER_TEXT: Readonly<Record<EyrieLeader, string>> = {
  builder: 'Crafted items score full VP',
  charismatic: 'Recruit places 2 warriors',
  commander: '+1 hit when attacking',
  despot: '+1 VP when destroying buildings',
}

export const SYMPATHY_TOTAL = 10
/** VP scored when placing the n-th sympathy token (index = tokens already on map). */
export const SYMPATHY_VP: readonly number[] = [0, 1, 1, 1, 2, 2, 3, 4, 4, 4]
export function sympathyCost(placed: number): number {
  return placed < 3 ? 1 : placed < 6 ? 2 : 3
}
export const SUPPORTER_CAP_WITHOUT_BASE = 5

export const VAGABOND_START_ITEMS: Readonly<Record<VagabondCharacter, ItemType[]>> = {
  thief: ['boot', 'torch', 'tea', 'sword'],
  tinker: ['boot', 'torch', 'bag', 'hammer'],
  ranger: ['boot', 'torch', 'crossbow', 'sword'],
}
export const CHARACTER_TEXT: Readonly<Record<VagabondCharacter, string>> = {
  thief: 'Steal a random card',
  tinker: 'Take a card from discard',
  ranger: 'Repair three damaged items',
}
export const CHARACTERS: readonly VagabondCharacter[] = ['thief', 'tinker', 'ranger']

/** Aids in one turn needed to advance from a relationship, and VP for reaching the next one. */
export const RELATIONSHIP_NEXT: Partial<
  Record<Relationship, { next: Relationship; aids: number; vp: number }>
> = {
  indifferent: { next: 'friendly1', aids: 1, vp: 1 },
  friendly1: { next: 'friendly2', aids: 2, vp: 2 },
  friendly2: { next: 'allied', aids: 2, vp: 2 },
}
export const ALLIED_AID_VP = 2
/** Items that sit on tracks (not in the satchel) while undamaged. */
export const TRACK_ITEMS: readonly ItemType[] = ['tea', 'coin', 'bag']

export const HAND_LIMIT = 5
export const DEFAULT_WIN_VP = 30
