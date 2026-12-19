/** Family game settings and localStorage persistence. */
import {
  ALL_FACTIONS,
  createGame,
  deserializeGame,
  getDecider,
  serializeGame,
  undoLastAction,
  type Faction,
  type GameState,
} from '../engine'

export type SeatMode = 'human' | 'bot' | 'off'

export interface SeatConfig {
  mode: SeatMode
  name: string
}

export interface FamilySettings {
  seats: Record<Faction, SeatConfig>
  openHand: boolean
  quickSetup: boolean
}

export const DEFAULT_SETTINGS: FamilySettings = {
  seats: {
    marquise: { mode: 'human', name: 'Player 1' },
    eyrie: { mode: 'human', name: 'Player 2' },
    alliance: { mode: 'bot', name: 'Alliance Bot' },
    vagabond: { mode: 'bot', name: 'Vagabond Bot' },
  },
  openHand: true,
  quickSetup: true,
}

export function activeFactions(settings: FamilySettings): Faction[] {
  return ALL_FACTIONS.filter((f) => settings.seats[f].mode !== 'off')
}

export function newFamilyGame(settings: FamilySettings, seed = randomSeed()): GameState {
  const factions = activeFactions(settings)
  return createGame({
    seed,
    factions,
    bots: factions.filter((f) => settings.seats[f].mode === 'bot'),
    quickSetup: settings.quickSetup,
  })
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2_000_000_000) + 1
}

const SAVE_KEY = 'root-woodland:save:v1'
const SETTINGS_KEY = 'root-woodland:settings:v1'

export interface SavedGame {
  settings: FamilySettings
  state: GameState
  savedAt: number
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function saveGame(settings: FamilySettings, state: GameState): void {
  try {
    storage()?.setItem(
      SAVE_KEY,
      JSON.stringify({ settings, state: serializeGame(state), savedAt: Date.now() }),
    )
  } catch {
    /* storage full or blocked: play on */
  }
}

export function loadGame(): SavedGame | null {
  try {
    const raw = storage()?.getItem(SAVE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { settings: FamilySettings; state: string; savedAt: number }
    return { settings: parsed.settings, state: deserializeGame(parsed.state), savedAt: parsed.savedAt }
  } catch {
    return null
  }
}

export function clearSave(): void {
  try {
    storage()?.removeItem(SAVE_KEY)
  } catch {
    /* ignore */
  }
}

export function saveSettings(settings: FamilySettings): void {
  try {
    storage()?.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    /* ignore */
  }
}

export function loadSettings(): FamilySettings {
  try {
    const raw = storage()?.getItem(SETTINGS_KEY)
    if (raw) {
      const s = JSON.parse(raw) as FamilySettings
      if (s && s.seats && ALL_FACTIONS.every((f) => s.seats[f])) return { ...DEFAULT_SETTINGS, ...s }
    }
  } catch {
    /* ignore */
  }
  return structuredCloneSafe(DEFAULT_SETTINGS)
}

function structuredCloneSafe<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T
}

/** Undo back to the most recent decision made by someone who is not auto-played. */
export function undoToHuman(state: GameState, isAuto: (f: Faction) => boolean): GameState {
  let s = undoLastAction(state)
  for (let i = 0; i < 200 && s.history.length; i++) {
    const d = getDecider(s)
    if (d && !isAuto(d)) break
    s = undoLastAction(s)
  }
  return s
}

export function seatName(settings: FamilySettings | null, f: Faction, fallback: string): string {
  const n = settings?.seats[f]?.name?.trim()
  return n || fallback
}
