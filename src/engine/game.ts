/**
 * Game creation, action dispatch, turn flow, legal actions, undo and
 * serialization. `applyAction` is the single pure entry point for changes.
 */
import {
  actAmbush,
  actAssignHits,
  actCounterAmbush,
  actModifiers,
  ambushOptions,
  battleDecider,
  battleModifierOptions,
  hitOptions,
} from './battle'
import {
  RuleError,
  drawCards,
  emit,
  ensure,
  fail,
  fieldHospitalsPossible,
  inGame,
  logLine,
  payOutrage,
  placeWarriors,
  player,
  queuePrompt,
  spendCard,
} from './core'
import { CARDS, ITEM_SUPPLY, QUESTS, RUIN_ITEMS, card, cardMatches } from './deck'
import { HAND_LIMIT, CHARACTERS, FACTION_SHORT } from './factions/data'
import * as alliance from './factions/alliance'
import * as eyrie from './factions/eyrie'
import * as marquise from './factions/marquise'
import * as vagabond from './factions/vagabond'
import { satchelCapacity, satchelCount, vbItems } from './factions/vagabondItems'
import { TRACK_ITEMS } from './factions/data'
import { CLEARINGS, CLEARING_IDS, FORESTS, clearing, clearingDef, suitOf } from './map'
import { normaliseSeed, shuffled } from './rng'
import {
  activateDominance,
  battleOptions,
  checkDominanceWin,
  doCraft,
  dominanceProblem,
  effectTimingProblem,
  movePairs,
  takeDominance,
  takeDominanceProblem,
  useEffect,
} from './shared'
import type {
  Action,
  ClearingState,
  DecreeColumn,
  Faction,
  GameConfig,
  GameState,
  HitPick,
  Prompt,
  TurnState,
} from './types'
import { ALL_FACTIONS } from './types'

// ---------------------------------------------------------------- Creation

function emptyClearing(id: number): ClearingState {
  return {
    id,
    warriors: { marquise: 0, eyrie: 0, alliance: 0, vagabond: 0 },
    buildings: [],
    tokens: [],
    ruin: null,
  }
}

export function freshTurn(faction: Faction): TurnState {
  const decreeResolved = { recruit: [], move: [], battle: [], build: [] } as Record<
    DecreeColumn,
    number[]
  >
  return {
    faction,
    phase: 'birdsong',
    actionsTaken: 0,
    actionsLeft: 0,
    marchMovesLeft: 0,
    recruited: false,
    craftingUsed: {},
    usedEffects: [],
    decreeAdded: 0,
    decreeBirdAdded: false,
    decreeColumn: 0,
    decreeResolved,
    decreeStarted: false,
    opsLeft: 0,
    slipped: false,
    endingTurn: false,
  }
}

export function createGame(config: GameConfig): GameState {
  const factions = config.factions
  if (factions.length < 2 || factions.length > 4)
    throw new RuleError('playerCount', 'Pick 2 to 4 factions')
  if (new Set(factions).size !== factions.length)
    throw new RuleError('duplicateFaction', 'Each faction once')
  for (const f of factions)
    if (!ALL_FACTIONS.includes(f)) throw new RuleError('badFaction', 'Unknown faction')
  const seed = normaliseSeed(config.seed)
  const s: GameState = {
    version: 1,
    seed,
    rng: seed,
    config: { ...config, factions: [...factions] },
    order: [...factions],
    players: {},
    clearings: CLEARINGS.map((c) => emptyClearing(c.id)),
    deck: [],
    discard: [],
    dominanceAvailable: [],
    itemSupply: { ...ITEM_SUPPLY },
    marquise: null,
    eyrie: null,
    alliance: null,
    vagabond: null,
    phase: 'setup',
    turn: freshTurn(factions[0]!),
    turnNumber: 0,
    prompts: [],
    battle: null,
    winner: null,
    lastEvents: [],
    log: [],
    history: [],
    revealed: null,
  }
  const ruinItems = shuffled(s, RUIN_ITEMS)
  CLEARINGS.filter((c) => c.ruin).forEach((c, i) => (clearing(s, c.id).ruin = ruinItems[i]!))
  s.deck = shuffled(
    s,
    CARDS.map((c) => c.id),
  )
  const bots = new Set(config.bots ?? [])
  for (const f of factions)
    s.players[f] = {
      faction: f,
      isBot: bots.has(f),
      vp: 0,
      hand: [],
      crafted: [],
      craftedItems: [],
      activeDominance: null,
      coalitionWith: null,
    }
  for (const f of factions) drawCards(s, f, 3)
  if (factions.includes('marquise'))
    s.marquise = {
      warriorSupply: 25,
      buildingSupply: { sawmill: 6, workshop: 6, recruiter: 6 },
      woodSupply: 8,
      keepClearing: null,
    }
  if (factions.includes('eyrie'))
    s.eyrie = {
      warriorSupply: 20,
      roostSupply: 7,
      leader: null,
      usedLeaders: [],
      decree: { recruit: [], move: [], battle: [], build: [] },
    }
  if (factions.includes('alliance')) {
    s.alliance = {
      warriorSupply: 10,
      officers: 0,
      bases: { fox: false, rabbit: false, mouse: false },
      sympathySupply: 10,
      supporters: [],
    }
    for (let i = 0; i < 3; i++) {
      const id = s.deck.shift()
      if (id !== undefined) s.alliance.supporters.push(id)
    }
  }
  if (factions.includes('vagabond')) {
    const questDeck = shuffled(
      s,
      QUESTS.map((q) => q.id),
    )
    const relationships: Partial<Record<Faction, 'indifferent'>> = {}
    for (const f of factions) if (f !== 'vagabond') relationships[f] = 'indifferent'
    s.vagabond = {
      character: null,
      location: null,
      items: [],
      relationships,
      aidsThisTurn: {},
      questsActive: questDeck.slice(0, 3),
      questDeck: questDeck.slice(3),
      questsCompleted: [],
    }
  }
  // Setup order: Marquise, Eyrie, Vagabond (Alliance needs no choices).
  if (s.marquise) {
    s.prompts.push({ kind: 'setupKeep', faction: 'marquise' })
    for (const building of ['sawmill', 'workshop', 'recruiter'] as const)
      s.prompts.push({ kind: 'setupBuilding', faction: 'marquise', building })
  }
  if (s.eyrie) {
    s.prompts.push({ kind: 'setupEyrieCorner', faction: 'eyrie' })
    s.prompts.push({ kind: 'chooseLeader', faction: 'eyrie', reason: 'setup' })
  }
  if (s.vagabond) {
    s.prompts.push({ kind: 'setupCharacter', faction: 'vagabond' })
    s.prompts.push({ kind: 'setupForest', faction: 'vagabond' })
  }
  logLine(s, `New game: ${factions.map((f) => FACTION_SHORT[f]).join(', ')}`)
  if (config.quickSetup) {
    while (s.prompts.length && s.phase === 'setup') dispatch(s, defaultSetupAction(s, s.prompts[0]!))
  }
  settle(s)
  return s
}

export function defaultSetupAction(s: GameState, p: Prompt): Action {
  switch (p.kind) {
    case 'setupKeep':
      return { type: 'setupKeep', clearingId: s.config.keepCorner ?? 1 }
    case 'setupBuilding':
      return { type: 'setupBuilding', clearingId: marquise.defaultSetupBuilding(s, p.building) }
    case 'setupEyrieCorner': {
      const opts = eyrie.eyrieCornerOptions(s)
      return { type: 'setupEyrieCorner', clearingId: opts.includes(3) ? 3 : opts[0]! }
    }
    case 'chooseLeader': {
      const opts = eyrie.leaderOptions(s)
      const want = s.config.eyrieLeader ?? 'builder'
      return { type: 'chooseLeader', leader: opts.includes(want) ? want : opts[0]! }
    }
    case 'setupCharacter':
      return { type: 'setupCharacter', character: s.config.vagabondCharacter ?? 'thief' }
    case 'setupForest':
      return { type: 'setupForest', forestId: s.config.vagabondForest ?? 'F3' }
    default:
      throw new RuleError('notSetup', 'Not a setup choice')
  }
}

// ---------------------------------------------------------------- Apply

function cloneState(s: GameState): GameState {
  return JSON.parse(JSON.stringify({ ...s, history: [] })) as GameState
}

export function applyAction(state: GameState, action: Action): GameState {
  if (state.winner) throw new RuleError('gameOver', 'The game is over')
  const draft = cloneState(state)
  draft.lastEvents = []
  draft.revealed = null
  dispatch(draft, action)
  settle(draft)
  const limit = state.config.undoLimit ?? 60
  draft.history = limit > 0 ? [...state.history, { ...state, history: [] }].slice(-limit) : []
  return draft
}

export type ApplyResult = { ok: true; state: GameState } | { ok: false; code: string; reason: string }

export function tryApplyAction(state: GameState, action: Action): ApplyResult {
  try {
    return { ok: true, state: applyAction(state, action) }
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, code: e.code, reason: e.shortText }
    throw e
  }
}

export function undoLastAction(state: GameState, steps = 1): GameState {
  let s = state
  for (let i = 0; i < steps && s.history.length; i++) {
    const prev = s.history[s.history.length - 1]!
    s = { ...prev, history: s.history.slice(0, -1), lastEvents: [] }
  }
  return s
}

export function canUndo(state: GameState): boolean {
  return state.history.length > 0
}

export function serializeGame(state: GameState, includeHistory = false): string {
  return JSON.stringify(includeHistory ? state : { ...state, history: [] })
}

export function deserializeGame(json: string): GameState {
  const s = JSON.parse(json) as GameState
  if (!s || s.version !== 1 || !Array.isArray(s.clearings) || s.clearings.length !== 12)
    throw new RuleError('badSave', 'Not a Root save')
  s.history = s.history ?? []
  s.lastEvents = s.lastEvents ?? []
  return s
}

// ---------------------------------------------------------------- Decider

export function getDecider(s: GameState): Faction | null {
  if (s.winner) return null
  if (s.battle) return battleDecider(s)
  if (s.prompts.length) return s.prompts[0]!.faction
  if (s.phase === 'setup') return null
  return s.turn.faction
}

export function currentPrompt(s: GameState): Prompt | null {
  return s.battle ? null : (s.prompts[0] ?? null)
}

// ---------------------------------------------------------------- Dispatch

function dispatch(s: GameState, a: Action): void {
  if (s.battle) return dispatchBattle(s, a)
  if (s.prompts.length) return dispatchPrompt(s, s.prompts[0]!, a)
  ensure(s.phase !== 'setup', 'setup', 'Finish setup first')
  dispatchTurn(s, a)
}

function dispatchBattle(s: GameState, a: Action): void {
  switch (a.type) {
    case 'ambush':
      return actAmbush(s, a.cardId)
    case 'counterAmbush':
      return actCounterAmbush(s, a.cardId)
    case 'battleModifiers':
      return actModifiers(s, a)
    case 'assignHits':
      return actAssignHits(s, a.picks)
    default:
      fail('inBattle', 'Finish the battle first')
  }
}

function dispatchPrompt(s: GameState, p: Prompt, a: Action): void {
  const done = () => {
    s.prompts.shift()
  }
  switch (p.kind) {
    case 'setupKeep':
      ensure(a.type === 'setupKeep', 'expectKeep', 'Choose a Keep corner')
      marquise.setupKeep(s, a.clearingId)
      return done()
    case 'setupBuilding':
      ensure(a.type === 'setupBuilding', 'expectBuilding', `Place your ${p.building}`)
      marquise.setupBuilding(s, p.building, a.clearingId)
      return done()
    case 'setupEyrieCorner':
      ensure(a.type === 'setupEyrieCorner', 'expectCorner', 'Choose the Eyrie corner')
      eyrie.setupEyrieCorner(s, a.clearingId)
      return done()
    case 'chooseLeader':
      ensure(a.type === 'chooseLeader', 'expectLeader', 'Choose a leader')
      eyrie.chooseLeader(s, a.leader)
      return done()
    case 'setupCharacter':
      ensure(a.type === 'setupCharacter', 'expectCharacter', 'Choose a character')
      vagabond.setupCharacter(s, a.character)
      return done()
    case 'setupForest':
      ensure(a.type === 'setupForest', 'expectForest', 'Choose a starting forest')
      vagabond.setupForest(s, a.forestId)
      return done()
    case 'discardHand': {
      ensure(a.type === 'discardCards', 'expectDiscard', 'Discard down to 5')
      const hand = player(s, p.faction).hand
      const excess = hand.length - HAND_LIMIT
      ensure(a.cardIds.length === excess, 'discardCount', `Discard exactly ${excess}`)
      ensure(new Set(a.cardIds).size === a.cardIds.length, 'discardCount', 'Pick different cards')
      for (const id of a.cardIds) spendCard(s, p.faction, id)
      emit(s, { type: 'discard', faction: p.faction, amount: excess, label: `-${excess} 🂠 discarded` })
      return done()
    }
    case 'discardItems': {
      ensure(a.type === 'discardItems', 'expectItems', 'Discard items to fit satchel')
      const excess = satchelCount(s) - satchelCapacity(s)
      const items = vbItems(s)
      ensure(
        a.itemIndices.length === excess && new Set(a.itemIndices).size === excess,
        'itemCount',
        `Discard exactly ${excess}`,
      )
      for (const i of a.itemIndices) {
        const it = items[i]
        ensure(it && (it.damaged || !TRACK_ITEMS.includes(it.type)), 'badItem', 'Pick satchel items')
      }
      s.vagabond!.items = items.filter((_, i) => !a.itemIndices.includes(i))
      emit(s, { type: 'item', faction: 'vagabond', amount: -excess, label: `-${excess} items` })
      return done()
    }
    case 'outrage':
      ensure(a.type === 'outragePay', 'expectOutrage', 'Pay Outrage card')
      done()
      payOutrage(s, p.faction, p.clearingId, a.cardId)
      return
    case 'fieldHospitals': {
      ensure(a.type === 'fieldHospitals', 'expectHospitals', 'Field Hospitals choice')
      done()
      const keep = s.marquise?.keepClearing
      if (a.cardId === null || keep === null || keep === undefined) return
      ensure(
        cardMatches(a.cardId, suitOf(p.clearingId)),
        'hospitalSuit',
        `Need matching ${suitOf(p.clearingId)} card`,
      )
      spendCard(s, 'marquise', a.cardId)
      const n = placeWarriors(s, 'marquise', keep, p.count, true)
      emit(s, {
        type: 'place',
        faction: 'marquise',
        clearingId: keep,
        amount: n,
        label: `Field Hospitals +${n}`,
      })
      return
    }
    case 'emergencyRoost':
      ensure(
        a.type === 'chooseClearing' && p.options.includes(a.clearingId),
        'expectClearing',
        'Pick a highlighted clearing',
      )
      done()
      eyrie.placeEmergencyRoost(s, a.clearingId)
      return
    case 'woodPlacement': {
      ensure(a.type === 'chooseClearing', 'expectClearing', 'Pick a Sawmill clearing')
      const rest = marquise.chooseWood(s, p.options, a.clearingId)
      if (rest.length) p.options = rest
      else done()
      return
    }
  }
}

function dispatchTurn(s: GameState, a: Action): void {
  const f = s.turn.faction
  switch (a.type) {
    case 'endPhase':
      return endPhase(s)
    case 'craft':
      return doCraft(s, f, a.cardId)
    case 'activateDominance':
      return activateDominance(s, f, a.cardId)
    case 'takeDominance':
      return takeDominance(s, f, a.cardId, a.payCardId)
    case 'useEffect':
      return useEffect(s, f, a)
    case 'move':
      if (f === 'marquise') return marquise.marquiseMove(s, a.from, a.to, a.count)
      if (f === 'eyrie') return eyrie.decreeMove(s, a.from, a.to, a.count)
      if (f === 'alliance') return alliance.allianceMove(s, a.from, a.to, a.count)
      return vagabond.vbMove(s, a.to)
    case 'battle':
      if (f === 'marquise') return marquise.marquiseBattle(s, a.clearingId, a.defender)
      if (f === 'eyrie') return eyrie.decreeBattle(s, a.clearingId, a.defender)
      if (f === 'alliance') return alliance.allianceBattle(s, a.clearingId, a.defender)
      return vagabond.vbBattle(s, a.clearingId, a.defender)
    case 'recruit':
      if (f === 'marquise') return marquise.marquiseRecruit(s, a.clearingIds)
      ensure(a.clearingId !== undefined, 'needClearing', 'Pick a clearing')
      if (f === 'eyrie') return eyrie.decreeRecruit(s, a.clearingId)
      if (f === 'alliance') return alliance.allianceRecruit(s, a.clearingId)
      return fail('noRecruit', 'Vagabond cannot recruit')
    case 'build':
      if (f === 'marquise') {
        ensure(a.building, 'needBuilding', 'Pick a building')
        return marquise.marquiseBuild(s, a.building, a.clearingId, a.woodFrom)
      }
      if (f === 'eyrie') return eyrie.decreeBuild(s, a.clearingId)
      return fail('noBuild', 'Cannot build')
    case 'overwork':
      ensure(f === 'marquise', 'wrongFaction', 'Marquise only')
      return marquise.overwork(s, a.clearingId, a.cardId)
    case 'spendBird':
      ensure(f === 'marquise', 'wrongFaction', 'Marquise only')
      return marquise.spendBird(s, a.cardId)
    case 'addToDecree':
      ensure(f === 'eyrie', 'wrongFaction', 'Eyrie only')
      return eyrie.addToDecree(s, a.column, a.cardId)
    case 'revolt':
      ensure(f === 'alliance', 'wrongFaction', 'Alliance only')
      return alliance.revolt(s, a.clearingId, a.cardIds)
    case 'spreadSympathy':
      ensure(f === 'alliance', 'wrongFaction', 'Alliance only')
      return alliance.spreadSympathy(s, a.clearingId, a.cardIds)
    case 'mobilize':
      ensure(f === 'alliance', 'wrongFaction', 'Alliance only')
      return alliance.mobilize(s, a.cardId)
    case 'train':
      ensure(f === 'alliance', 'wrongFaction', 'Alliance only')
      return alliance.train(s, a.cardId)
    case 'organize':
      ensure(f === 'alliance', 'wrongFaction', 'Alliance only')
      return alliance.organize(s, a.clearingId)
    case 'slip':
      ensure(f === 'vagabond', 'wrongFaction', 'Vagabond only')
      return vagabond.slip(s, a.to)
    case 'explore':
      ensure(f === 'vagabond', 'wrongFaction', 'Vagabond only')
      return vagabond.explore(s)
    case 'aid':
      ensure(f === 'vagabond', 'wrongFaction', 'Vagabond only')
      return vagabond.aid(s, a.target, a.cardId, a.takeItem)
    case 'quest':
      ensure(f === 'vagabond', 'wrongFaction', 'Vagabond only')
      return vagabond.doQuest(s, a.questId, a.reward)
    case 'strike':
      ensure(f === 'vagabond', 'wrongFaction', 'Vagabond only')
      return vagabond.strike(s, a.target, a.piece)
    case 'repair':
      ensure(f === 'vagabond', 'wrongFaction', 'Vagabond only')
      return vagabond.repair(s, a.itemIndex)
    case 'special':
      ensure(f === 'vagabond', 'wrongFaction', 'Vagabond only')
      return vagabond.special(s, a.target, a.cardId)
    default:
      fail('notNow', 'Not possible right now')
  }
}

// ---------------------------------------------------------------- Turn flow

function startTurn(s: GameState, f: Faction): void {
  s.turn = freshTurn(f)
  s.phase = 'birdsong'
  if (s.vagabond) s.vagabond.aidsThisTurn = {}
  emit(s, { type: 'phase', faction: f, label: `${FACTION_SHORT[f]} Birdsong` })
  logLine(s, `— ${FACTION_SHORT[f]} turn ${Math.floor(s.turnNumber / s.order.length) + 1} —`)
  checkDominanceWin(s, f)
  if (s.winner) return
  if (f === 'marquise') marquise.startMarquiseBirdsong(s)
  if (f === 'eyrie') eyrie.startEyrieBirdsong(s)
  if (f === 'vagabond') vagabond.refreshItems(s)
}

export function canEndPhase(s: GameState): boolean {
  const t = s.turn
  if (t.faction === 'eyrie' && t.phase === 'birdsong') return eyrie.canEndEyrieBirdsong(s)
  if (t.faction === 'eyrie' && t.phase === 'daylight')
    return eyrie.currentDecree(s) === null || eyrie.decreeStuck(s)
  return true
}

export function endPhaseProblem(s: GameState): string | null {
  const t = s.turn
  if (t.faction === 'eyrie' && t.phase === 'birdsong' && !eyrie.canEndEyrieBirdsong(s))
    return 'Add 1–2 cards to Decree'
  if (t.faction === 'eyrie' && t.phase === 'daylight' && !canEndPhase(s))
    return 'Resolve the Decree first'
  return null
}

function endPhase(s: GameState): void {
  const problem = endPhaseProblem(s)
  if (problem) fail('cannotEndPhase', problem)
  const t = s.turn
  if (t.phase === 'birdsong') {
    if (t.faction === 'eyrie') eyrie.emergencyRoostCheck(s)
    t.phase = 'daylight'
    s.phase = 'daylight'
    if (t.faction === 'marquise') t.actionsLeft = 3
    emit(s, { type: 'phase', faction: t.faction, label: `${FACTION_SHORT[t.faction]} Daylight` })
    return
  }
  if (t.phase === 'daylight') {
    if (t.faction === 'eyrie' && eyrie.currentDecree(s) !== null) eyrie.turmoil(s)
    enterEvening(s)
    return
  }
  finishEvening(s)
}

function enterEvening(s: GameState): void {
  const t = s.turn
  t.phase = 'evening'
  s.phase = 'evening'
  t.marchMovesLeft = 0
  emit(s, { type: 'phase', faction: t.faction, label: `${FACTION_SHORT[t.faction]} Evening` })
  if (t.faction === 'eyrie') eyrie.eyrieEveningScore(s)
  if (t.faction === 'alliance') t.opsLeft = s.alliance!.officers
  if (t.faction === 'vagabond') vagabond.vagabondEveningStart(s)
}

export function eveningDrawCount(s: GameState, f: Faction): number {
  if (f === 'marquise') return marquise.marquiseDrawCount(s)
  if (f === 'eyrie') return eyrie.eyrieDrawCount(s)
  if (f === 'alliance') return 1 + alliance.baseCount(s)
  return vagabond.vagabondDrawCount(s)
}

function finishEvening(s: GameState): void {
  const f = s.turn.faction
  drawCards(s, f, eveningDrawCount(s, f))
  if (player(s, f).hand.length > HAND_LIMIT) queuePrompt(s, { kind: 'discardHand', faction: f })
  if (f === 'vagabond' && satchelCount(s) > satchelCapacity(s))
    queuePrompt(s, { kind: 'discardItems', faction: 'vagabond' })
  s.turn.endingTurn = true
}

function nextTurn(s: GameState): void {
  const i = s.order.indexOf(s.turn.faction)
  s.turnNumber++
  startTurn(s, s.order[(i + 1) % s.order.length]!)
}

/** Run automatic steps (setup end, turn passing, empty-phase skipping). */
function settle(s: GameState): void {
  for (let guard = 0; guard < 500; guard++) {
    if (s.winner || s.battle) return
    if (s.prompts.length) {
      const p = s.prompts[0]!
      if (p.kind === 'fieldHospitals' && !fieldHospitalsPossible(s, p.clearingId)) {
        s.prompts.shift()
        continue
      }
      if (p.kind === 'discardHand' && player(s, p.faction).hand.length <= HAND_LIMIT) {
        s.prompts.shift()
        continue
      }
      return
    }
    if (s.phase === 'setup') {
      s.turnNumber = 0
      startTurn(s, s.order[0]!)
      continue
    }
    if (s.turn.endingTurn) {
      nextTurn(s)
      continue
    }
    if (canEndPhase(s) && turnActions(s).length === 0) {
      endPhase(s)
      continue
    }
    return
  }
  throw new Error('Engine settle loop did not converge')
}

// ---------------------------------------------------------------- Legal actions

function commonActions(s: GameState, f: Faction): Action[] {
  const out: Action[] = []
  const p = player(s, f)
  if (s.turn.phase === 'daylight') {
    for (const id of p.hand)
      if (card(id).kind === 'dominance' && !dominanceProblem(s, f, id))
        out.push({ type: 'activateDominance', cardId: id })
    for (const dom of s.dominanceAvailable) {
      const pay = p.hand.filter((id) => !takeDominanceProblem(s, f, dom, id)).sort((a, b) => a - b)[0]
      if (pay !== undefined) out.push({ type: 'takeDominance', cardId: dom, payCardId: pay })
    }
  }
  for (const id of p.crafted) {
    if (effectTimingProblem(s, f, id)) continue
    const others = s.order.filter((o) => o !== f)
    switch (card(id).effect) {
      case 'royalClaim':
        out.push({ type: 'useEffect', cardId: id })
        break
      case 'betterBurrowBank':
      case 'codebreakers':
        for (const o of others) out.push({ type: 'useEffect', cardId: id, target: o })
        break
      case 'standAndDeliver':
        for (const o of others)
          if (player(s, o).hand.length) out.push({ type: 'useEffect', cardId: id, target: o })
        break
      case 'commandWarren':
        for (const b of battleOptions(s, f))
          for (const d of b.defenders)
            out.push({ type: 'useEffect', cardId: id, clearingId: b.clearingId, target: d })
        break
      case 'taxCollector':
        for (const c of CLEARING_IDS)
          if (clearing(s, c).warriors[f] > 0) out.push({ type: 'useEffect', cardId: id, clearingId: c })
        break
      case 'cobbler':
        if (f === 'vagabond') {
          const loc = s.vagabond?.location
          if (loc) {
            const next =
              loc.kind === 'clearing'
                ? clearingDef(loc.id).neighbors
                : FORESTS.find((x) => x.id === loc.id)!.clearings
            for (const to of next) out.push({ type: 'useEffect', cardId: id, to })
          }
        } else
          for (const [from, to] of movePairs(s, f))
            out.push({ type: 'useEffect', cardId: id, from, to, count: clearing(s, from).warriors[f] })
        break
    }
  }
  return out
}

/** Optional/main actions for the turn player, excluding endPhase. */
export function turnActions(s: GameState): Action[] {
  const f = s.turn.faction
  if (!inGame(s, f)) return []
  let own: Action[] = []
  if (f === 'marquise') own = marquise.marquiseLegal(s)
  if (f === 'eyrie') own = eyrie.eyrieLegal(s)
  if (f === 'alliance') own = alliance.allianceLegal(s)
  if (f === 'vagabond') own = vagabond.vagabondLegal(s)
  return [...own, ...commonActions(s, f)]
}

function combinations<T>(items: T[], k: number, limit = 200): T[][] {
  const out: T[][] = []
  const rec = (start: number, acc: T[]) => {
    if (out.length >= limit) return
    if (acc.length === k) {
      out.push(acc.slice())
      return
    }
    for (let i = start; i < items.length; i++) {
      acc.push(items[i]!)
      rec(i + 1, acc)
      acc.pop()
    }
  }
  rec(0, [])
  return out
}

function battleLegal(s: GameState): Action[] {
  const b = s.battle!
  switch (b.step) {
    case 'ambush':
      return [
        { type: 'ambush', cardId: null },
        ...ambushOptions(s, b.defender, b.clearingId).map(
          (cardId) => ({ type: 'ambush', cardId }) as Action,
        ),
      ]
    case 'counterAmbush':
      return [
        { type: 'counterAmbush', cardId: null },
        ...ambushOptions(s, b.attacker, b.clearingId).map(
          (cardId) => ({ type: 'counterAmbush', cardId }) as Action,
        ),
      ]
    case 'attackerModifiers':
    case 'defenderModifiers': {
      const o = battleModifierOptions(s)
      const out: Action[] = []
      for (const armorers of o.armorers ? [false, true] : [false])
        for (const sappers of o.sappers ? [false, true] : [false])
          for (const brutalTactics of o.brutalTactics ? [false, true] : [false])
            out.push({ type: 'battleModifiers', armorers, sappers, brutalTactics })
      return out
    }
    case 'assignHits': {
      const ph = b.pendingHits[0]
      if (!ph) return []
      const opts = hitOptions(s, ph.taker, b.clearingId)
      const k = Math.min(ph.count, opts.length)
      const seen = new Set<string>()
      const out: Action[] = []
      for (const combo of combinations(opts, k)) {
        const key = JSON.stringify(
          combo.map((p) =>
            p.kind === 'item' ? vbItems(s)[p.index]!.type + vbItems(s)[p.index]!.exhausted : p,
          ),
        )
        if (seen.has(key)) continue
        seen.add(key)
        out.push({ type: 'assignHits', picks: combo as HitPick[] })
      }
      return out
    }
    default:
      return []
  }
}

function promptLegal(s: GameState, p: Prompt): Action[] {
  switch (p.kind) {
    case 'setupKeep':
      return marquise.keepCandidates().map((clearingId) => ({ type: 'setupKeep', clearingId }))
    case 'setupBuilding':
      return marquise
        .setupBuildingOptions(s)
        .map((clearingId) => ({ type: 'setupBuilding', clearingId }))
    case 'setupEyrieCorner':
      return eyrie.eyrieCornerOptions(s).map((clearingId) => ({ type: 'setupEyrieCorner', clearingId }))
    case 'chooseLeader':
      return eyrie.leaderOptions(s).map((leader) => ({ type: 'chooseLeader', leader }))
    case 'setupCharacter':
      return CHARACTERS.map((character) => ({ type: 'setupCharacter', character }))
    case 'setupForest':
      return FORESTS.map((f) => ({ type: 'setupForest', forestId: f.id }))
    case 'discardHand': {
      const hand = player(s, p.faction).hand
      return combinations(hand, hand.length - HAND_LIMIT).map((cardIds) => ({
        type: 'discardCards',
        cardIds,
      }))
    }
    case 'discardItems': {
      const idx = vbItems(s)
        .map((it, i) => ({ it, i }))
        .filter(({ it }) => it.damaged || !TRACK_ITEMS.includes(it.type))
        .map(({ i }) => i)
      return combinations(idx, satchelCount(s) - satchelCapacity(s)).map((itemIndices) => ({
        type: 'discardItems',
        itemIndices,
      }))
    }
    case 'outrage':
      return player(s, p.faction)
        .hand.filter((id) => cardMatches(id, suitOf(p.clearingId)))
        .map((cardId) => ({ type: 'outragePay', cardId }))
    case 'fieldHospitals':
      return [
        { type: 'fieldHospitals', cardId: null },
        ...player(s, 'marquise')
          .hand.filter((id) => cardMatches(id, suitOf(p.clearingId)))
          .map((cardId) => ({ type: 'fieldHospitals', cardId }) as Action),
      ]
    case 'emergencyRoost':
    case 'woodPlacement':
      return [...new Set(p.options)].map((clearingId) => ({ type: 'chooseClearing', clearingId }))
  }
}

/** Every legal action for the current decider. */
export function getLegalActions(s: GameState): Action[] {
  if (s.winner) return []
  if (s.battle) return battleLegal(s)
  if (s.prompts.length) return promptLegal(s, s.prompts[0]!)
  if (s.phase === 'setup') return []
  const out = turnActions(s)
  if (canEndPhase(s)) out.push({ type: 'endPhase' })
  return out
}

// ---------------------------------------------------------------- Invariants (used by tests & debug)

export function cardCount(s: GameState): number {
  let n = s.deck.length + s.discard.length + s.dominanceAvailable.length
  for (const f of s.order) {
    const p = s.players[f]!
    n += p.hand.length + p.crafted.length + (p.activeDominance !== null ? 1 : 0)
  }
  if (s.alliance) n += s.alliance.supporters.length
  if (s.eyrie)
    for (const col of ['recruit', 'move', 'battle', 'build'] as const)
      n += s.eyrie.decree[col].filter((d) => 'cardId' in d).length
  return n
}
