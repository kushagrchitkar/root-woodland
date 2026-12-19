/**
 * Six-step interactive walkthrough on the real Autumn map. Each step starts
 * from a curated (but fully legal) game state and completes when the learner
 * performs the highlighted rule.
 */
import { chooseBotAction } from './ai'
import { card } from './deck'
import * as alliance from './factions/alliance'
import { placeRoost } from './factions/eyrie'
import * as marquise from './factions/marquise'
import { placeWarriors } from './core'
import { applyAction, createGame, getDecider } from './game'
import { CLEARING_IDS, clearing, suitOf } from './map'
import type { Action, Faction, GameEvent, GameState } from './types'

export interface TutorialStepInfo {
  id: string
  title: string
  faction: Faction
  instruction: string
  tip: string
  goal: string
  highlightClearingIds: number[]
}

interface StepDef extends Omit<TutorialStepInfo, 'highlightClearingIds'> {
  setup(): GameState
  highlight(s: GameState): number[]
  suggest(s: GameState): Action | null
  isComplete(events: GameEvent[], s: GameState): boolean
  isFailed?(events: GameEvent[], s: GameState): boolean
}

export interface TutorialSession {
  stepIndex: number
  state: GameState
  completed: boolean[]
  finished: boolean
  message: string | null
}

function baseGame(): GameState {
  return createGame({
    seed: 20261219,
    factions: ['marquise', 'eyrie', 'alliance', 'vagabond'],
    quickSetup: true,
    keepCorner: 1,
    eyrieLeader: 'builder',
    vagabondCharacter: 'thief',
    vagabondForest: 'F3',
    undoLimit: 40,
  })
}

function clean(s: GameState): GameState {
  return { ...s, lastEvents: [], history: [] }
}

/** Let bots play until `faction` starts its Birdsong with nothing pending. */
function advanceTo(s: GameState, faction: Faction): GameState {
  let cur = s
  for (let i = 0; i < 400; i++) {
    if (
      cur.turn.faction === faction &&
      cur.turn.phase === 'birdsong' &&
      !cur.battle &&
      !cur.prompts.length
    )
      return clean(cur)
    const a = chooseBotAction(cur)
    if (!a) break
    cur = applyAction(cur, a)
  }
  return clean(cur)
}

function mutate(s: GameState, fn: (d: GameState) => void): GameState {
  const d = JSON.parse(JSON.stringify({ ...s, history: [] })) as GameState
  fn(d)
  d.lastEvents = []
  return d
}

/** Swap a card of the wanted suit from the deck into a hand (keeps all 54 cards). */
function giveSuit(d: GameState, f: Faction, suit: string): number {
  const hand = d.players[f]!.hand
  const have = hand.find((id) => card(id).suit === suit && card(id).kind !== 'dominance')
  if (have !== undefined) return have
  const i = d.deck.findIndex(
    (id) => card(id).suit === suit && card(id).kind !== 'dominance' && card(id).kind !== 'ambush',
  )
  const pick = d.deck[i]!
  d.deck.splice(i, 1)
  if (hand.length) d.deck.push(hand.shift()!)
  hand.push(pick)
  return pick
}

function hasEvent(events: GameEvent[], type: GameEvent['type'], faction?: Faction): boolean {
  return events.some((e) => e.type === type && (!faction || e.faction === faction))
}

const STEPS: StepDef[] = [
  {
    id: 'rule-march',
    title: 'Rule & March',
    faction: 'marquise',
    instruction: 'You rule clearing 1. Move a warrior into clearing 10.',
    tip: 'Moving needs Rule at the start or the end.',
    goal: 'Move warriors to a neighbor',
    setup: () => clean(baseGame()),
    highlight: () => [1, 10],
    suggest: (s) =>
      s.battle || s.prompts.length ? chooseBotAction(s) : { type: 'move', from: 1, to: 10, count: 1 },
    isComplete: (ev) => hasEvent(ev, 'move', 'marquise'),
  },
  {
    id: 'wood-build',
    title: 'Connected Wood & Build',
    faction: 'marquise',
    instruction: 'Spend the Wood in 1 to build a Sawmill in clearing 10.',
    tip: 'Wood must travel through clearings you rule.',
    goal: 'Build a Sawmill for VP',
    setup: () => clean(baseGame()),
    highlight: () => [1, 10],
    suggest: (s) =>
      !marquise.buildProblem(s, 'sawmill', 10)
        ? { type: 'build', building: 'sawmill', clearingId: 10 }
        : chooseBotAction(s),
    isComplete: (ev) =>
      ev.some((e) => e.type === 'place' && e.faction === 'marquise' && e.label.includes('sawmill')),
  },
  {
    id: 'battle-dice',
    title: 'Battle & Dice',
    faction: 'marquise',
    instruction: 'Attack the Eyrie Roost in clearing 12.',
    tip: 'Attacker takes the high die; buildings score +1 VP.',
    goal: 'Win a battle',
    setup: () => {
      const s = mutate(baseGame(), (d) => {
        placeRoost(d, 12)
        placeWarriors(d, 'eyrie', 12, 1, true)
        placeWarriors(d, 'marquise', 12, 2, true)
        const hand = d.players.eyrie!.hand
        for (const id of hand.filter((c) => card(c).kind === 'ambush')) {
          hand.splice(hand.indexOf(id), 1)
          d.deck.push(id)
        }
      })
      // Pick a dice seed where the Cats knock down the Roost, so the lesson lands.
      for (let r = 1; r < 500; r++) {
        const trial = { ...s, rng: r }
        const after = applyAction(trial, { type: 'battle', clearingId: 12, defender: 'eyrie' })
        if (!after.battle && !after.clearings[11]!.buildings.some((b) => b.type === 'roost'))
          return clean(trial)
      }
      return s
    },
    highlight: () => [12],
    suggest: (s) =>
      s.battle || s.prompts.length
        ? chooseBotAction(s)
        : { type: 'battle', clearingId: 12, defender: 'eyrie' },
    isComplete: (ev, s) =>
      !s.battle && ev.some((e) => e.type === 'battle' && e.label === 'Battle over'),
  },
  {
    id: 'decree',
    title: 'Decree & Turmoil',
    faction: 'eyrie',
    instruction: 'Add your Fox card to Recruit, then carry out the Decree.',
    tip: 'Every Decree card must be done, or Turmoil strikes.',
    goal: 'Finish the Decree safely',
    setup: () => {
      const s = advanceTo(baseGame(), 'eyrie')
      return mutate(s, (d) => {
        giveSuit(d, 'eyrie', 'fox')
      })
    },
    highlight: (s) =>
      CLEARING_IDS.filter((id) => clearing(s, id).buildings.some((b) => b.type === 'roost')),
    suggest: (s) => {
      if (getDecider(s) !== 'eyrie') return chooseBotAction(s)
      if (
        s.turn.faction === 'eyrie' &&
        s.turn.phase === 'birdsong' &&
        s.turn.decreeAdded === 0 &&
        !s.prompts.length
      ) {
        const fox = s.players.eyrie!.hand.find((id) => card(id).suit === 'fox')
        if (fox !== undefined) return { type: 'addToDecree', column: 'recruit', cardId: fox }
      }
      if (s.turn.faction === 'eyrie' && s.turn.phase === 'birdsong' && !s.prompts.length)
        return { type: 'endPhase' }
      return chooseBotAction(s)
    },
    isComplete: (ev) =>
      ev.some((e) => e.type === 'phase' && e.label === 'Eyrie Evening') && !hasEvent(ev, 'turmoil'),
    isFailed: (ev) => hasEvent(ev, 'turmoil'),
  },
  {
    id: 'sympathy',
    title: 'Spread Sympathy',
    faction: 'alliance',
    instruction: 'Spend a Supporter to spread Sympathy.',
    tip: 'Enemies entering Sympathy owe you a card: Outrage!',
    goal: 'Place a Sympathy token',
    setup: () => advanceTo(baseGame(), 'alliance'),
    highlight: (s) => {
      const a = sympathyTarget(s)
      return a ? [a] : []
    },
    suggest: (s) => {
      const id = sympathyTarget(s)
      return id !== null && getDecider(s) === 'alliance' && s.turn.phase === 'birdsong'
        ? { type: 'spreadSympathy', clearingId: id }
        : chooseBotAction(s)
    },
    isComplete: (ev) => hasEvent(ev, 'sympathy', 'alliance'),
  },
  {
    id: 'slip-explore',
    title: 'Slip & Explore Ruins',
    faction: 'vagabond',
    instruction: 'Slip from the forest into clearing 10, then explore its Ruins.',
    tip: 'Slip is a free move; Ruins hide items.',
    goal: 'Find a Ruin item',
    setup: () => advanceTo(baseGame(), 'vagabond'),
    highlight: () => [10],
    suggest: (s) => {
      if (getDecider(s) !== 'vagabond') return chooseBotAction(s)
      const loc = s.vagabond!.location
      const t = s.turn
      if (t.phase === 'birdsong') {
        if (!t.slipped && loc?.kind === 'forest')
          return { type: 'slip', to: { kind: 'clearing', id: 10 } }
        return { type: 'endPhase' }
      }
      if (t.phase === 'daylight' && loc?.kind === 'clearing' && clearing(s, loc.id).ruin)
        return { type: 'explore' }
      return chooseBotAction(s)
    },
    isComplete: (ev) => hasEvent(ev, 'explore', 'vagabond'),
  },
]

function sympathyTarget(s: GameState): number | null {
  const ok = CLEARING_IDS.filter((id) => !alliance.spreadProblem(s, id))
  if (!ok.length) return null
  // Prefer a clearing with enemies nearby so the Outrage badge matters.
  return ok.sort((a, b) => crowd(s, b) - crowd(s, a) || a - b)[0]!
}

function crowd(s: GameState, id: number): number {
  const c = clearing(s, id)
  return (
    c.warriors.marquise +
    c.warriors.eyrie +
    (alliance.martialLaw(s, id) ? -10 : 0) +
    (suitOf(id) === 'rabbit' ? 0.1 : 0)
  )
}

export const TUTORIAL_STEP_COUNT = STEPS.length

export function createTutorialGame(): TutorialSession {
  return {
    stepIndex: 0,
    state: STEPS[0]!.setup(),
    completed: STEPS.map(() => false),
    finished: false,
    message: null,
  }
}

export function getTutorialStep(
  session: TutorialSession,
): TutorialStepInfo & { index: number; total: number } {
  const def = STEPS[Math.min(session.stepIndex, STEPS.length - 1)]!
  return {
    id: def.id,
    title: def.title,
    faction: def.faction,
    instruction: def.instruction,
    tip: def.tip,
    goal: def.goal,
    highlightClearingIds: def.highlight(session.state),
    index: session.stepIndex,
    total: STEPS.length,
  }
}

export function tutorialSuggestedAction(session: TutorialSession): Action | null {
  if (session.finished) return null
  return STEPS[session.stepIndex]!.suggest(session.state)
}

/** Apply a learner action; advances to the next curated step on success. */
export function tutorialApply(session: TutorialSession, action: Action): TutorialSession {
  if (session.finished) return session
  const def = STEPS[session.stepIndex]!
  const next = applyAction(session.state, action)
  if (def.isFailed?.(next.lastEvents, next))
    return { ...session, state: def.setup(), message: 'Turmoil! Try a safer Decree.' }
  if (def.isComplete(next.lastEvents, next)) {
    const completed = session.completed.slice()
    completed[session.stepIndex] = true
    const idx = session.stepIndex + 1
    if (idx >= STEPS.length)
      return {
        stepIndex: idx - 1,
        state: next,
        completed,
        finished: true,
        message: 'Tutorial complete!',
      }
    return {
      stepIndex: idx,
      state: STEPS[idx]!.setup(),
      completed,
      finished: false,
      message: `${def.title} done!`,
    }
  }
  return { ...session, state: next, message: null }
}

export function restartTutorialStep(session: TutorialSession): TutorialSession {
  return { ...session, state: STEPS[session.stepIndex]!.setup(), message: null, finished: false }
}

export function skipTutorialStep(session: TutorialSession): TutorialSession {
  const idx = session.stepIndex + 1
  if (idx >= STEPS.length) return { ...session, finished: true }
  return { ...session, stepIndex: idx, state: STEPS[idx]!.setup(), message: null }
}
