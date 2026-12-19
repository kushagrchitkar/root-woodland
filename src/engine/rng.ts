/**
 * Seeded deterministic PRNG (mulberry32). The generator state is a single
 * 32-bit integer stored on the game state, so games replay exactly.
 */

export function nextRandom(seed: number): { value: number; seed: number } {
  let t = (seed + 0x6d2b79f5) | 0
  const next = t
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296
  return { value, seed: next }
}

/** Anything holding an `rng` seed (the game state draft). */
export interface RngHolder {
  rng: number
}

export function randomFloat(holder: RngHolder): number {
  const { value, seed } = nextRandom(holder.rng)
  holder.rng = seed
  return value
}

/** Integer in [0, n). */
export function randomInt(holder: RngHolder, n: number): number {
  if (n <= 0) return 0
  return Math.floor(randomFloat(holder) * n)
}

/** Fisher–Yates shuffle returning a new array. */
export function shuffled<T>(holder: RngHolder, items: readonly T[]): T[] {
  const out = items.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(holder, i + 1)
    const tmp = out[i]!
    out[i] = out[j]!
    out[j] = tmp
  }
  return out
}

/** Normalise an arbitrary number into a non-zero 32-bit seed. */
export function normaliseSeed(seed: number): number {
  const s = Math.floor(Math.abs(seed)) % 2147483647
  return s === 0 ? 1337 : s
}
