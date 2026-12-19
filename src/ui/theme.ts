/** Storybook palette, names and small shared helpers for the UI. */
import type { ClearingSuit, Faction, ItemType, Suit } from '../engine'
import { factionData } from '../engine'

export const FACTION_COLOR: Record<Faction, string> = {
  marquise: '#d35a24',
  eyrie: '#2a5f99',
  alliance: '#358444',
  vagabond: '#4a4d57',
}
/** Faction colours deep enough for small text on parchment (WCAG AA). */
export const FACTION_INK: Record<Faction, string> = {
  marquise: '#a8401a',
  eyrie: '#2a5f99',
  alliance: '#2a6b37',
  vagabond: '#4a4d57',
}
export const FACTION_ACCENT: Record<Faction, string> = {
  marquise: '#f6b48a',
  eyrie: '#9cc3ec',
  alliance: '#9fd7a2',
  vagabond: '#d69828',
}
export const SUIT_COLOR: Record<Suit, string> = {
  fox: '#c94934',
  rabbit: '#d99b26',
  mouse: '#be7236',
  bird: '#268585',
}
/** Deeper suit shades for light text on top (WCAG AA ≥ 4.5:1 against cream). */
export const SUIT_DARK: Record<Suit, string> = {
  fox: '#b03d2b',
  rabbit: '#8f6510',
  mouse: '#9a5523',
  bird: '#1f6f6f',
}
export const SUIT_NAME: Record<Suit, string> = {
  fox: 'Fox',
  rabbit: 'Rabbit',
  mouse: 'Mouse',
  bird: 'Bird',
}
export const ITEM_NAME: Record<ItemType, string> = {
  boot: 'Boot',
  bag: 'Bag',
  sword: 'Sword',
  torch: 'Torch',
  tea: 'Tea',
  coin: 'Coin',
  crossbow: 'Crossbow',
  hammer: 'Hammer',
}

export const FACTION_NAME = factionData.FACTION_NAMES
export const FACTION_SHORT = factionData.FACTION_SHORT

export const PHASES = [
  { id: 'birdsong', label: 'Birdsong', icon: 'birdsong' },
  { id: 'daylight', label: 'Daylight', icon: 'daylight' },
  { id: 'evening', label: 'Evening', icon: 'evening' },
] as const

export function cap(x: string): string {
  return x ? x[0]!.toUpperCase() + x.slice(1) : x
}

export function isClearingSuit(s: string): s is ClearingSuit {
  return s === 'fox' || s === 'rabbit' || s === 'mouse'
}

export function vpText(range: [number, number] | undefined): string | null {
  if (!range || range[1] <= 0) return null
  return range[0] === range[1] ? `+${range[1]}` : `+${range[0]}–${range[1]}`
}
