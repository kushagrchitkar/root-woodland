/** Vagabond item helpers shared by battle, AI and explainability. */
import { TRACK_ITEMS } from './data'
import type { GameState, ItemType, VagabondItem } from '../types'

export function vbItems(s: GameState): VagabondItem[] {
  return s.vagabond?.items ?? []
}

export function readyCount(s: GameState, type: ItemType): number {
  return vbItems(s).filter((i) => i.type === type && !i.exhausted && !i.damaged).length
}

export function undamagedCount(s: GameState, type: ItemType): number {
  return vbItems(s).filter((i) => i.type === type && !i.damaged).length
}

/** Exhaust n ready undamaged items of a type. Returns false if not enough. */
export function exhaustItems(s: GameState, type: ItemType, n = 1): boolean {
  if (readyCount(s, type) < n) return false
  let left = n
  for (const it of vbItems(s)) {
    if (left > 0 && it.type === type && !it.exhausted && !it.damaged) {
      it.exhausted = true
      left--
    }
  }
  return true
}

/** Exhaust any ready item, preferring the least useful type. */
export function exhaustAnyItem(s: GameState): ItemType | null {
  const order: ItemType[] = ['bag', 'coin', 'tea', 'hammer', 'crossbow', 'sword', 'torch', 'boot']
  for (const type of order) if (exhaustItems(s, type)) return type
  return null
}

export function anyReadyItem(s: GameState): boolean {
  return vbItems(s).some((i) => !i.exhausted && !i.damaged)
}

/** Items counted in the satchel: everything except undamaged tea / coin / bag on tracks. */
export function satchelCount(s: GameState): number {
  return vbItems(s).filter((i) => i.damaged || !TRACK_ITEMS.includes(i.type)).length
}

export function satchelCapacity(s: GameState): number {
  return 6 + 2 * undamagedCount(s, 'bag')
}

export function damageableIndices(s: GameState): number[] {
  return vbItems(s)
    .map((it, i) => ({ it, i }))
    .filter(({ it }) => !it.damaged)
    .map(({ i }) => i)
}
