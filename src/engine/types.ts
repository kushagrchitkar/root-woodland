/**
 * Core types for the Root (base game, Autumn map) rules engine.
 * The engine is pure and deterministic: every type here is plain JSON data.
 */

export type Faction = 'marquise' | 'eyrie' | 'alliance' | 'vagabond'
export const ALL_FACTIONS: readonly Faction[] = ['marquise', 'eyrie', 'alliance', 'vagabond']

export type ClearingSuit = 'fox' | 'rabbit' | 'mouse'
export type Suit = ClearingSuit | 'bird'
export const CLEARING_SUITS: readonly ClearingSuit[] = ['fox', 'rabbit', 'mouse']

export type ItemType = 'boot' | 'bag' | 'sword' | 'tea' | 'coin' | 'crossbow' | 'hammer' | 'torch'
export type BuildingType = 'sawmill' | 'workshop' | 'recruiter' | 'roost' | 'base'
export type MarquiseBuilding = 'sawmill' | 'workshop' | 'recruiter'
export type TokenType = 'wood' | 'keep' | 'sympathy'

export interface Building {
  type: BuildingType
  faction: Faction
  /** Woodland Alliance bases carry a suit. */
  suit?: ClearingSuit
}

export interface Token {
  type: TokenType
  faction: Faction
}

export interface ClearingState {
  id: number
  warriors: Record<Faction, number>
  buildings: Building[]
  tokens: Token[]
  /** Hidden ruin item, or null once explored (or if the clearing never had a ruin). */
  ruin: ItemType | null
}

export type PawnLocation = { kind: 'clearing'; id: number } | { kind: 'forest'; id: string }

export type Phase = 'setup' | 'birdsong' | 'daylight' | 'evening' | 'gameOver'

// ---------------------------------------------------------------- Cards

export type CraftCost = ClearingSuit | 'any'
export type CardKind = 'item' | 'ambush' | 'dominance' | 'persistent' | 'favor'
export type PersistentEffect =
  | 'armorers'
  | 'sappers'
  | 'brutalTactics'
  | 'royalClaim'
  | 'betterBurrowBank'
  | 'cobbler'
  | 'commandWarren'
  | 'codebreakers'
  | 'scoutingParty'
  | 'standAndDeliver'
  | 'taxCollector'

export interface CardDef {
  id: number
  name: string
  suit: Suit
  kind: CardKind
  cost: CraftCost[]
  item?: ItemType
  vp?: number
  effect?: PersistentEffect
  favorSuit?: ClearingSuit
  /** Short beginner-friendly effect line (2–8 words). */
  subtitle: string
}

export interface QuestDef {
  id: number
  name: string
  suit: ClearingSuit
  items: [ItemType, ItemType]
}

// ---------------------------------------------------------------- Factions

export type EyrieLeader = 'builder' | 'charismatic' | 'commander' | 'despot'
export type DecreeColumn = 'recruit' | 'move' | 'battle' | 'build'
export const DECREE_COLUMNS: readonly DecreeColumn[] = ['recruit', 'move', 'battle', 'build']
/** A decree card is either a real card id or a Loyal Vizier (bird). */
export type DecreeCard = { cardId: number } | { vizier: true }

export type VagabondCharacter = 'thief' | 'tinker' | 'ranger'
export type Relationship = 'indifferent' | 'friendly1' | 'friendly2' | 'allied' | 'hostile'

export interface VagabondItem {
  type: ItemType
  exhausted: boolean
  damaged: boolean
}

export interface MarquiseState {
  warriorSupply: number
  /** Buildings still on the faction board (not on the map). */
  buildingSupply: Record<MarquiseBuilding, number>
  woodSupply: number
  keepClearing: number | null
}

export interface EyrieState {
  warriorSupply: number
  roostSupply: number
  leader: EyrieLeader | null
  usedLeaders: EyrieLeader[]
  decree: Record<DecreeColumn, DecreeCard[]>
}

export interface AllianceState {
  warriorSupply: number
  officers: number
  bases: Record<ClearingSuit, boolean>
  sympathySupply: number
  supporters: number[]
}

export interface VagabondState {
  character: VagabondCharacter | null
  location: PawnLocation | null
  items: VagabondItem[]
  relationships: Partial<Record<Faction, Relationship>>
  aidsThisTurn: Partial<Record<Faction, number>>
  questsActive: number[]
  questDeck: number[]
  questsCompleted: number[]
}

export interface PlayerState {
  faction: Faction
  isBot: boolean
  vp: number
  hand: number[]
  /** Persistent crafted cards in front of the player. */
  crafted: number[]
  /** Items crafted onto this player's board (non-Vagabond). */
  craftedItems: ItemType[]
  /** Activated dominance card (score marker removed). */
  activeDominance: number | null
  /** Vagabond coalition partner. */
  coalitionWith: Faction | null
}

// ---------------------------------------------------------------- Turn & prompts

export interface TurnState {
  faction: Faction
  phase: 'birdsong' | 'daylight' | 'evening'
  /** Number of main actions taken this phase (Marquise/WA/Vagabond bookkeeping). */
  actionsTaken: number
  // Marquise
  actionsLeft: number
  marchMovesLeft: number
  recruited: boolean
  /** Crafting pieces used this turn, by clearing id → count. */
  craftingUsed: Record<string, number>
  /** Persistent effects used this turn (card ids). */
  usedEffects: number[]
  // Eyrie
  decreeAdded: number
  decreeBirdAdded: boolean
  decreeColumn: number
  /** Indices (per column) already resolved this turn. */
  decreeResolved: Record<DecreeColumn, number[]>
  decreeStarted: boolean
  // Alliance
  opsLeft: number
  // Vagabond
  slipped: boolean
  /** Evening finished; the turn passes once prompts are resolved. */
  endingTurn: boolean
}

export type Prompt =
  | { kind: 'setupKeep'; faction: 'marquise' }
  | { kind: 'setupBuilding'; faction: 'marquise'; building: MarquiseBuilding }
  | { kind: 'setupEyrieCorner'; faction: 'eyrie' }
  | { kind: 'chooseLeader'; faction: 'eyrie'; reason: 'setup' | 'turmoil' }
  | { kind: 'setupCharacter'; faction: 'vagabond' }
  | { kind: 'setupForest'; faction: 'vagabond' }
  | { kind: 'discardHand'; faction: Faction }
  | { kind: 'discardItems'; faction: 'vagabond' }
  | { kind: 'outrage'; faction: Faction; clearingId: number }
  | { kind: 'fieldHospitals'; faction: 'marquise'; clearingId: number; count: number }
  | { kind: 'emergencyRoost'; faction: 'eyrie'; options: number[] }
  | { kind: 'woodPlacement'; faction: 'marquise'; options: number[] }

// ---------------------------------------------------------------- Battle

export type BattleStep =
  'ambush' | 'counterAmbush' | 'attackerModifiers' | 'defenderModifiers' | 'assignHits' | 'done'

export interface PendingHits {
  taker: Faction
  dealer: Faction
  count: number
}

export interface BattleState {
  attacker: Faction
  defender: Faction
  clearingId: number
  step: BattleStep
  ambushCard: number | null
  counterAmbushCard: number | null
  ambushHits: number
  /** Raw dice values (0..3). */
  dice: [number, number] | null
  /** Rolled hits after capping. */
  attackerRolled: number
  defenderRolled: number
  attackerBonus: number
  defenderBonus: number
  bonusLabels: string[]
  attackerArmorers: boolean
  defenderArmorers: boolean
  sappers: boolean
  brutalTactics: boolean
  /** Final hits dealt (filled once modifiers are locked in). */
  attackerHits: number
  defenderHits: number
  pendingHits: PendingHits[]
  /** Whether pending hits come from an Ambush (before the roll) or the main exchange. */
  hitsStage: 'ambush' | 'main'
  /** Defender had no warriors (or no undamaged swords) when dice were rolled. */
  defenseless: boolean
  /** Buildings/tokens removed per dealer, for Despot / summaries. */
  removedPieces: Partial<Record<Faction, number>>
  removedWarriors: Partial<Record<Faction, number>>
  /** Factions that were already hostile to the Vagabond when the battle started. */
  hostileAtStart: Faction[]
  /** Whether this battle was started through a free effect (Command Warren). */
  free: boolean
  /** Context: what continues after the battle (Eyrie decree etc). */
  vagabondTurn: boolean
}

// ---------------------------------------------------------------- Events

export type GameEventType =
  | 'vp'
  | 'place'
  | 'move'
  | 'wood'
  | 'craft'
  | 'battle'
  | 'dice'
  | 'ambush'
  | 'hit'
  | 'outrage'
  | 'revolt'
  | 'sympathy'
  | 'turmoil'
  | 'explore'
  | 'aid'
  | 'quest'
  | 'dominance'
  | 'phase'
  | 'win'
  | 'draw'
  | 'discard'
  | 'remove'
  | 'effect'
  | 'item'

export interface GameEvent {
  type: GameEventType
  faction?: Faction
  clearingId?: number
  amount?: number
  /** Crisp 2–5 word label for floating popups. */
  label: string
  detail?: string
  target?: Faction
  from?: number
  to?: number
}

// ---------------------------------------------------------------- Game

export interface GameConfig {
  seed: number
  factions: Faction[]
  /** Factions controlled by bots. */
  bots?: Faction[]
  /** Auto-resolve setup choices with sensible defaults. */
  quickSetup?: boolean
  keepCorner?: number
  eyrieLeader?: EyrieLeader
  vagabondCharacter?: VagabondCharacter
  vagabondForest?: string
  /** Max undo snapshots kept (default 60, 0 disables undo history). */
  undoLimit?: number
  winVp?: number
}

export interface Winner {
  factions: Faction[]
  reason: 'vp' | 'dominance' | 'coalition'
}

export interface GameState {
  version: 1
  seed: number
  rng: number
  config: GameConfig
  /** Seat order (turn order). */
  order: Faction[]
  players: Partial<Record<Faction, PlayerState>>
  clearings: ClearingState[]
  deck: number[]
  discard: number[]
  dominanceAvailable: number[]
  itemSupply: Record<ItemType, number>
  marquise: MarquiseState | null
  eyrie: EyrieState | null
  alliance: AllianceState | null
  vagabond: VagabondState | null
  phase: Phase
  turn: TurnState
  turnNumber: number
  prompts: Prompt[]
  battle: BattleState | null
  winner: Winner | null
  lastEvents: GameEvent[]
  log: string[]
  /** Previous states (each with empty history) for undo. */
  history: GameState[]
  /** Last revealed hand (Codebreakers / Outrage) – informational only. */
  revealed: { viewer: Faction | 'all'; owner: Faction; cards: number[] } | null
}

// ---------------------------------------------------------------- Actions

export type Action =
  // setup
  | { type: 'setupKeep'; clearingId: number }
  | { type: 'setupBuilding'; clearingId: number }
  | { type: 'setupEyrieCorner'; clearingId: number }
  | { type: 'chooseLeader'; leader: EyrieLeader }
  | { type: 'setupCharacter'; character: VagabondCharacter }
  | { type: 'setupForest'; forestId: string }
  // generic flow
  | { type: 'endPhase' }
  | { type: 'chooseClearing'; clearingId: number }
  | { type: 'discardCards'; cardIds: number[] }
  | { type: 'discardItems'; itemIndices: number[] }
  | { type: 'outragePay'; cardId: number }
  | { type: 'fieldHospitals'; cardId: number | null }
  // shared
  | { type: 'craft'; cardId: number }
  | { type: 'activateDominance'; cardId: number }
  | { type: 'takeDominance'; cardId: number; payCardId: number }
  | {
      type: 'useEffect'
      cardId: number
      target?: Faction
      clearingId?: number
      from?: number
      to?: number
      count?: number
    }
  | { type: 'move'; from: number; to: number; count: number }
  | { type: 'battle'; clearingId: number; defender: Faction }
  | { type: 'recruit'; clearingId?: number; clearingIds?: number[] }
  | { type: 'build'; clearingId: number; building?: MarquiseBuilding; woodFrom?: number[] }
  // marquise
  | { type: 'overwork'; clearingId: number; cardId?: number }
  | { type: 'spendBird'; cardId: number }
  // eyrie
  | { type: 'addToDecree'; column: DecreeColumn; cardId: number }
  // alliance
  | { type: 'revolt'; clearingId: number; cardIds?: number[] }
  | { type: 'spreadSympathy'; clearingId: number; cardIds?: number[] }
  | { type: 'mobilize'; cardId: number }
  | { type: 'train'; cardId: number }
  | { type: 'organize'; clearingId: number }
  // vagabond
  | { type: 'slip'; to: PawnLocation }
  | { type: 'explore' }
  | { type: 'aid'; target: Faction; cardId: number; takeItem?: ItemType }
  | { type: 'quest'; questId: number; reward: 'vp' | 'draw' }
  | { type: 'strike'; target: Faction; piece?: BuildingType | TokenType | 'warrior' }
  | { type: 'repair'; itemIndex: number }
  | { type: 'special'; target?: Faction; cardId?: number }
  // battle steps
  | { type: 'ambush'; cardId: number | null }
  | { type: 'counterAmbush'; cardId: number | null }
  | { type: 'battleModifiers'; armorers?: boolean; sappers?: boolean; brutalTactics?: boolean }
  | { type: 'assignHits'; picks: HitPick[] }

export type HitPick =
  | { kind: 'building'; building: BuildingType; suit?: ClearingSuit }
  | { kind: 'token'; token: TokenType }
  | { kind: 'item'; index: number }

export type ActionType = Action['type']
