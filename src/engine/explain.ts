/**
 * Explainability: every action for the current decision with availability,
 * previews and crisp lock reasons, plus per-clearing explanations.
 */
import { battleStrength, effectCard } from './battle'
import { card, quest, SUIT_ICONS } from './deck'
import * as alliance from './factions/alliance'
import { FACTION_SHORT, RELATIONSHIP_NEXT, ROOST_VP } from './factions/data'
import * as eyrie from './factions/eyrie'
import * as marquise from './factions/marquise'
import * as vagabond from './factions/vagabond'
import { readyCount, vbItems } from './factions/vagabondItems'
import { endPhaseProblem, getDecider, getLegalActions } from './game'
import {
  CLEARING_IDS,
  clearing,
  clearingDef,
  getClearingRule,
  getConnectedWood,
  isPresent,
  openSlots,
  totalSlots,
  type RuleInfo,
} from './map'
import { craftProblem, craftingPieces, moveProblem } from './shared'
import type {
  Action,
  ActionType,
  ClearingSuit,
  Faction,
  GameState,
  ItemType,
  MarquiseBuilding,
} from './types'
import { DECREE_COLUMNS } from './types'

export interface LockReason {
  code: string
  /** 2–6 words. */
  shortText: string
  highlightClearingIds: number[]
  missingIcons: string[]
}

export interface BattlePreview {
  clearingId: number
  defender: Faction
  attackerMaxHits: number
  defenderMaxHits: number
  defenseless: boolean
  guerrillaWar: boolean
  ambushRisk: boolean
  bonusLabels: string[]
}

export interface ActionPreview {
  targetClearingIds: number[]
  vpRange: [number, number]
  triggersOutrage: boolean
  turmoilRisk: boolean
  battlePreviews: BattlePreview[]
  connectedWoodPaths: { clearingId: number; wood: number; path: number[] }[]
}

export interface ActionOverviewEntry {
  key: string
  actionType: ActionType
  shortLabel: string
  icon: string
  costIcons: string[]
  available: boolean
  /** Concrete legal actions for this entry (empty when locked). */
  actions: Action[]
  preview?: ActionPreview
  lockReason?: LockReason
}

export interface ActionOverview {
  decider: Faction | null
  faction: Faction | null
  phase: GameState['phase']
  context: 'turn' | 'battle' | 'prompt' | 'setup' | 'gameOver'
  entries: ActionOverviewEntry[]
}

// ---------------------------------------------------------------- helpers

function lock(
  code: string,
  shortText: string,
  highlight: number[] = [],
  missing: string[] = [],
): LockReason {
  return { code, shortText, highlightClearingIds: [...new Set(highlight)], missingIcons: missing }
}

const GENERIC = new Set([
  'Must rule this clearing',
  'No open building slot',
  'Card suit does not match',
  'Clearings not connected',
  'No warriors to move',
  'Not adjacent',
  'Already sympathetic',
  'Must touch Sympathy',
  'Keep blocks placement',
  'Needs a Sympathy token',
  'No battle possible here',
  'Need a Roost here',
  'Need a Base here',
  'Already has a Roost',
  'Need an Alliance warrior',
])

/** Pick the most useful problem among per-clearing problems. */
function bestProblem(
  pairs: { id: number; problem: string | null }[],
  code: string,
  fallback: string,
  missing: string[] = [],
): LockReason {
  const counts = new Map<string, number[]>()
  for (const p of pairs) if (p.problem) counts.set(p.problem, [...(counts.get(p.problem) ?? []), p.id])
  const entries = [...counts.entries()]
  const specific = entries.filter(([t]) => !GENERIC.has(t))
  const pool = specific.length ? specific : entries
  pool.sort((a, b) => b[1].length - a[1].length)
  const top = pool[0]
  if (!top) return lock(code, fallback, [], missing)
  return lock(code, top[0], top[1].length < 12 ? top[1] : [], missing)
}

function targetsOf(actions: Action[]): number[] {
  const out = new Set<number>()
  for (const a of actions) {
    if ('clearingId' in a && typeof a.clearingId === 'number') out.add(a.clearingId)
    if (a.type === 'move') out.add(a.to)
    if (a.type === 'slip' && a.to.kind === 'clearing') out.add(a.to.id)
  }
  return [...out].sort((x, y) => x - y)
}

function hasSympathy(s: GameState, id: number): boolean {
  return clearing(s, id).tokens.some((t) => t.type === 'sympathy')
}

function enemyScorables(s: GameState, f: Faction, id: number, only?: Faction): number {
  const c = clearing(s, id)
  return (
    c.buildings.filter((b) => b.faction !== f && (!only || b.faction === only)).length +
    c.tokens.filter((t) => t.faction !== f && (!only || t.faction === only)).length
  )
}

function actionVp(s: GameState, f: Faction, a: Action): [number, number] {
  switch (a.type) {
    case 'build':
      if (f === 'marquise' && a.building)
        return [marquise.nextBuildVp(s, a.building), marquise.nextBuildVp(s, a.building)]
      if (f === 'eyrie') {
        const r = eyrie.roostsOnMap(s)
        const d = (ROOST_VP[r + 1] ?? 0) - (ROOST_VP[r] ?? 0)
        return [d, d]
      }
      return [0, 0]
    case 'craft': {
      const c = card(a.cardId)
      if (c.kind === 'item') {
        const vp = f === 'eyrie' && s.eyrie?.leader !== 'builder' ? 1 : (c.vp ?? 0)
        return [vp, vp]
      }
      if (c.kind === 'favor' && c.favorSuit) {
        const n = CLEARING_IDS.filter((id) => clearingDef(id).suit === c.favorSuit).reduce(
          (k, id) => k + enemyScorables(s, f, id),
          0,
        )
        return [n, n]
      }
      return [0, 0]
    }
    case 'spreadSympathy':
    case 'organize': {
      const vp = alliance.nextSympathyVp(s)
      return [vp, vp]
    }
    case 'revolt': {
      const n = enemyScorables(s, 'alliance', a.clearingId)
      return [n, n]
    }
    case 'battle': {
      const max =
        enemyScorables(s, f, a.clearingId, a.defender) +
        (f === 'eyrie' && s.eyrie?.leader === 'despot' ? 1 : 0)
      const infamy =
        f === 'vagabond' && s.vagabond?.relationships[a.defender] === 'hostile'
          ? Math.min(3, clearing(s, a.clearingId).warriors[a.defender])
          : 0
      return [0, Math.min(max, 4) + infamy]
    }
    case 'explore':
      return [1, 1]
    case 'quest': {
      if (a.reward === 'draw') return [0, 0]
      const n = vagabond.completedOfSuit(s, quest(a.questId).suit) + 1
      return [n, n]
    }
    case 'aid': {
      const rel = s.vagabond?.relationships[a.target] ?? 'indifferent'
      if (rel === 'allied') return [2, 2]
      const step = RELATIONSHIP_NEXT[rel]
      return step ? [0, step.vp] : [0, 0]
    }
    case 'strike':
      return clearing(s, vagabond.vbClearing(s) ?? 1).warriors[a.target] > 0 ? [0, 0] : [1, 1]
    default:
      return [0, 0]
  }
}

function triggersOutrage(s: GameState, f: Faction, a: Action): boolean {
  if (f === 'alliance' || !s.alliance) return false
  if (a.type === 'move') return hasSympathy(s, a.to)
  if (a.type === 'slip') return a.to.kind === 'clearing' && hasSympathy(s, a.to.id)
  if (
    (a.type === 'battle' && a.defender === 'alliance') ||
    (a.type === 'strike' && a.target === 'alliance')
  ) {
    const id = a.type === 'battle' ? a.clearingId : vagabond.vbClearing(s)
    return id !== null && hasSympathy(s, id)
  }
  if (a.type === 'craft') {
    const c = card(a.cardId)
    return (
      c.kind === 'favor' &&
      CLEARING_IDS.some((id) => clearingDef(id).suit === c.favorSuit && hasSympathy(s, id))
    )
  }
  return false
}

export function battlePreview(
  s: GameState,
  attacker: Faction,
  clearingId: number,
  defender: Faction,
): BattlePreview {
  const atk = battleStrength(s, attacker, clearingId)
  const def = battleStrength(s, defender, clearingId)
  const defenseless = def === 0
  const bonusLabels: string[] = []
  let bonus = 0
  if (defenseless) {
    bonus++
    bonusLabels.push('Defenseless +1')
  }
  if (attacker === 'eyrie' && s.eyrie?.leader === 'commander') {
    bonus++
    bonusLabels.push('Commander +1')
  }
  if (effectCard(s, attacker, 'brutalTactics') !== null) bonusLabels.push('Brutal Tactics ready')
  if (effectCard(s, defender, 'sappers') !== null) bonusLabels.push('Foe has Sappers')
  const scouting = effectCard(s, attacker, 'scoutingParty') !== null
  return {
    clearingId,
    defender,
    attackerMaxHits: Math.min(3, atk) + bonus,
    defenderMaxHits: Math.min(3, def),
    defenseless,
    guerrillaWar: defender === 'alliance',
    ambushRisk: !scouting && (s.players[defender]?.hand.length ?? 0) > 0,
    bonusLabels,
  }
}

function buildPreview(
  s: GameState,
  f: Faction,
  actions: Action[],
  extra: Partial<ActionPreview> = {},
): ActionPreview {
  let lo = Infinity
  let hi = 0
  for (const a of actions) {
    const [l, h] = actionVp(s, f, a)
    lo = Math.min(lo, l)
    hi = Math.max(hi, h)
  }
  const battlePreviews = actions
    .filter((a): a is Action & { type: 'battle' } => a.type === 'battle')
    .map((a) => battlePreview(s, f, a.clearingId, a.defender))
  const effectBattles = actions
    .filter(
      (a): a is Action & { type: 'useEffect' } =>
        a.type === 'useEffect' && card(a.cardId).effect === 'commandWarren' && !!a.target,
    )
    .map((a) => battlePreview(s, f, a.clearingId!, a.target!))
  return {
    targetClearingIds: targetsOf(actions),
    vpRange: [lo === Infinity ? 0 : lo, hi],
    triggersOutrage: actions.some((a) => triggersOutrage(s, f, a)),
    turmoilRisk: false,
    battlePreviews: [...battlePreviews, ...effectBattles],
    connectedWoodPaths: [],
    ...extra,
  }
}

function makeEntry(
  s: GameState,
  f: Faction,
  key: string,
  actionType: ActionType,
  shortLabel: string,
  icon: string,
  costIcons: string[],
  actions: Action[],
  lockFn: () => LockReason,
  extra?: (actions: Action[]) => Partial<ActionPreview>,
): ActionOverviewEntry {
  if (actions.length)
    return {
      key,
      actionType,
      shortLabel,
      icon,
      costIcons,
      available: true,
      actions,
      preview: buildPreview(s, f, actions, extra ? extra(actions) : {}),
    }
  return {
    key,
    actionType,
    shortLabel,
    icon,
    costIcons,
    available: false,
    actions: [],
    lockReason: lockFn(),
  }
}

function cap(x: string): string {
  return x[0]!.toUpperCase() + x.slice(1)
}

// ---------------------------------------------------------------- shared entries

function craftEntry(s: GameState, f: Faction, legal: Action[]): ActionOverviewEntry {
  const actions = legal.filter((a) => a.type === 'craft')
  const pieceIcon =
    f === 'marquise' ? 'workshop' : f === 'eyrie' ? 'roost' : f === 'alliance' ? 'sympathy' : 'hammer'
  return makeEntry(s, f, 'craft', 'craft', 'Craft', 'craft', ['card', pieceIcon], actions, () => {
    const hand = s.players[f]!.hand
    if (!hand.length) return lock('emptyHand', 'No cards in hand', [], ['card'])
    if (!craftingPieces(s, f).length) {
      const t = s.turn
      if (t.phase !== 'daylight') return lock('phase', 'Craft in Daylight')
      if (f === 'vagabond') return lock('noHammer', 'Need 1 Ready Hammer', [], ['hammer'])
      return lock('noPieces', `Need a free ${cap(pieceIcon)}`, [], [pieceIcon])
    }
    const problems = hand.map((id) => craftProblem(s, f, id)).filter((p): p is string => !!p)
    const counts = new Map<string, number>()
    for (const p of problems) counts.set(p, (counts.get(p) ?? 0) + 1)
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
    return lock(
      'cannotCraft',
      top ? top[0] : 'No craftable card',
      craftingPieces(s, f).map((p) => p.clearingId),
      [pieceIcon],
    )
  })
}

function commonEntries(s: GameState, f: Faction, legal: Action[]): ActionOverviewEntry[] {
  const out: ActionOverviewEntry[] = []
  const p = s.players[f]!
  const dom = legal.filter((a) => a.type === 'activateDominance')
  if (p.hand.some((id) => card(id).kind === 'dominance') && s.turn.phase === 'daylight')
    out.push(
      makeEntry(s, f, 'dominance', 'activateDominance', 'Dominance', 'dominance', ['card'], dom, () =>
        p.vp < 10
          ? lock('needVp', 'Need 10 VP first', [], ['vp'])
          : lock('dominance', 'Dominance not allowed now'),
      ),
    )
  const take = legal.filter((a) => a.type === 'takeDominance')
  if (take.length)
    out.push(
      makeEntry(
        s,
        f,
        'takeDominance',
        'takeDominance',
        'Take Dominance',
        'dominance',
        ['card'],
        take,
        () => lock('none', 'No Dominance available'),
      ),
    )
  for (const id of p.crafted) {
    const c = card(id)
    const acts = legal.filter((a) => a.type === 'useEffect' && a.cardId === id)
    if (!c.effect || ['armorers', 'sappers', 'brutalTactics', 'scoutingParty'].includes(c.effect))
      continue
    if (!acts.length) continue
    out.push(
      makeEntry(s, f, `effect:${id}`, 'useEffect', c.name, 'effect', [], acts, () =>
        lock('effect', 'Not usable now'),
      ),
    )
  }
  return out
}

function endEntry(s: GameState, f: Faction, legal: Action[]): ActionOverviewEntry {
  const t = s.turn
  let label =
    t.phase === 'birdsong' ? 'To Daylight' : t.phase === 'daylight' ? 'To Evening' : 'End turn'
  if (
    f === 'eyrie' &&
    t.phase === 'daylight' &&
    eyrie.currentDecree(s) !== null &&
    eyrie.decreeStuck(s)
  )
    label = 'Accept Turmoil'
  const acts = legal.filter((a) => a.type === 'endPhase')
  return makeEntry(
    s,
    f,
    'endPhase',
    'endPhase',
    label,
    'endPhase',
    [],
    acts,
    () => lock('cannotEnd', endPhaseProblem(s) ?? 'Finish this step first'),
    () => ({ turmoilRisk: label === 'Accept Turmoil' }),
  )
}

// ---------------------------------------------------------------- Marquise

function marquiseEntries(s: GameState, legal: Action[]): ActionOverviewEntry[] {
  const f: Faction = 'marquise'
  const t = s.turn
  const out: ActionOverviewEntry[] = []
  if (t.phase !== 'daylight') return out
  const noActions = () => lock('noActions', 'No actions left', [], ['action'])
  out.push(craftEntry(s, f, legal))
  out.push(
    makeEntry(
      s,
      f,
      'march',
      'move',
      t.marchMovesLeft > 0 ? 'March (1 left)' : 'March',
      'move',
      ['action'],
      legal.filter((a) => a.type === 'move'),
      () => {
        if (t.actionsLeft < 1 && t.marchMovesLeft < 1) return noActions()
        const pairs = CLEARING_IDS.filter((id) => clearing(s, id).warriors.marquise > 0).flatMap(
          (from) =>
            clearingDef(from).neighbors.map((to) => ({
              id: to,
              problem: moveProblem(s, f, from, to, 1),
            })),
        )
        return bestProblem(pairs, 'cannotMove', 'No warriors to move')
      },
    ),
  )
  out.push(
    makeEntry(
      s,
      f,
      'battle',
      'battle',
      'Battle',
      'battle',
      ['action'],
      legal.filter((a) => a.type === 'battle'),
      () => (t.actionsLeft < 1 ? noActions() : lock('noEnemies', 'No enemy in your clearings')),
    ),
  )
  out.push(
    makeEntry(
      s,
      f,
      'recruit',
      'recruit',
      'Recruit',
      'recruit',
      ['action'],
      legal.filter((a) => a.type === 'recruit'),
      () => {
        const p = marquise.recruitProblem(s) ?? 'Cannot recruit now'
        return lock(
          'cannotRecruit',
          p,
          marquise.buildingClearings(s, 'recruiter'),
          p.includes('Recruiter') ? ['recruiter'] : [],
        )
      },
    ),
  )
  for (const type of ['sawmill', 'workshop', 'recruiter'] as MarquiseBuilding[]) {
    const acts = legal.filter((a) => a.type === 'build' && a.building === type)
    out.push(
      makeEntry(
        s,
        f,
        `build:${type}`,
        'build',
        `Build ${cap(type)}`,
        type,
        [
          'action',
          ...Array(
            marquise.nextBuildCost(s, type) === Infinity ? 0 : marquise.nextBuildCost(s, type),
          ).fill('wood'),
        ],
        acts,
        () => {
          if (t.actionsLeft < 1) return noActions()
          if (s.marquise!.buildingSupply[type] < 1) return lock('allBuilt', `All ${type}s built`)
          const pairs = CLEARING_IDS.map((id) => ({ id, problem: marquise.buildProblem(s, type, id) }))
          return bestProblem(pairs, 'cannotBuild', 'No place to build', ['wood'])
        },
        (acts) => ({
          connectedWoodPaths: acts.map((a) => {
            const w = getConnectedWood(s, (a as Action & { type: 'build' }).clearingId)
            return {
              clearingId: (a as Action & { type: 'build' }).clearingId,
              wood: w.woodCount,
              path: w.connectedPath,
            }
          }),
        }),
      ),
    )
  }
  out.push(
    makeEntry(
      s,
      f,
      'overwork',
      'overwork',
      'Overwork',
      'wood',
      ['action', 'card'],
      legal.filter((a) => a.type === 'overwork'),
      () => {
        if (t.actionsLeft < 1) return noActions()
        const mills = marquise.buildingClearings(s, 'sawmill')
        if (!mills.length) return lock('noSawmill', 'Need a Sawmill first', [], ['sawmill'])
        return bestProblem(
          mills.map((id) => ({ id, problem: marquise.overworkProblem(s, id) })),
          'cannotOverwork',
          'Cannot overwork now',
          ['card'],
        )
      },
    ),
  )
  out.push(
    makeEntry(
      s,
      f,
      'hawks',
      'spendBird',
      'Hire Hawks',
      'bird',
      ['bird'],
      legal.filter((a) => a.type === 'spendBird'),
      () => lock('noBird', 'Need a Bird card', [], ['bird']),
    ),
  )
  return out
}

// ---------------------------------------------------------------- Eyrie

function eyrieEntries(s: GameState, legal: Action[]): ActionOverviewEntry[] {
  const f: Faction = 'eyrie'
  const t = s.turn
  const out: ActionOverviewEntry[] = []
  if (t.phase === 'birdsong') {
    for (const column of DECREE_COLUMNS) {
      const acts = legal.filter((a) => a.type === 'addToDecree' && a.column === column)
      out.push(
        makeEntry(
          s,
          f,
          `decree:${column}`,
          'addToDecree',
          `Decree: ${cap(column)}`,
          'decree',
          ['card'],
          acts,
          () => {
            const hand = s.players.eyrie!.hand
            if (!hand.length) return lock('emptyHand', 'No cards in hand', [], ['card'])
            return lock('decreeFull', eyrie.addToDecreeProblem(s, column, hand[0]!) ?? 'Cannot add now')
          },
          (acts) => ({
            turmoilRisk: acts.every((a) =>
              eyrie
                .decreeRisks(s, [{ column, cardId: (a as Action & { type: 'addToDecree' }).cardId }])
                .some((r) => !r.ok),
            ),
          }),
        ),
      )
    }
  }
  if (t.phase === 'daylight') {
    out.push(craftEntry(s, f, legal))
    const cur = eyrie.currentDecree(s)
    for (const column of DECREE_COLUMNS) {
      const type: ActionType = column
      const acts = cur && cur.column === column ? legal.filter((a) => a.type === type) : []
      out.push(
        makeEntry(
          s,
          f,
          `decree:${column}`,
          type,
          cap(column),
          column === 'build' ? 'roost' : column,
          ['decree'],
          acts,
          () => {
            if (!cur) return lock('decreeDone', 'Decree complete')
            const idx = DECREE_COLUMNS.indexOf(cur.column)
            if (DECREE_COLUMNS.indexOf(column) < idx || !s.eyrie!.decree[column].length)
              return lock('noCards', 'No Decree cards here')
            if (cur.column !== column) return lock('order', `Resolve ${cur.column} first`)
            const suits = cur.slots.map((x) => x.suit)
            return lock(
              'turmoil',
              'Cannot fulfill: Turmoil!',
              [],
              suits.map((x) => x),
            )
          },
          () => ({ turmoilRisk: eyrie.decreeRisks(s).some((r) => !r.ok) }),
        ),
      )
    }
  }
  return out
}

// ---------------------------------------------------------------- Alliance

function allianceEntries(s: GameState, legal: Action[]): ActionOverviewEntry[] {
  const f: Faction = 'alliance'
  const t = s.turn
  const out: ActionOverviewEntry[] = []
  const per = (fn: (id: number) => string | null) => CLEARING_IDS.map((id) => ({ id, problem: fn(id) }))
  if (t.phase === 'birdsong') {
    out.push(
      makeEntry(
        s,
        f,
        'revolt',
        'revolt',
        'Revolt',
        'revolt',
        ['supporter', 'supporter'],
        legal.filter((a) => a.type === 'revolt'),
        () => {
          if (!alliance.sympatheticClearings(s).length)
            return lock('noSympathy', 'Needs a Sympathy token', [], ['sympathy'])
          return bestProblem(
            per((id) => alliance.revoltProblem(s, id)),
            'cannotRevolt',
            'Cannot revolt now',
            ['supporter'],
          )
        },
      ),
    )
    out.push(
      makeEntry(
        s,
        f,
        'spread',
        'spreadSympathy',
        'Spread Sympathy',
        'sympathy',
        ['supporter'],
        legal.filter((a) => a.type === 'spreadSympathy'),
        () => {
          if (s.alliance!.sympathySupply < 1) return lock('allPlaced', 'All Sympathy placed')
          return bestProblem(
            per((id) => alliance.spreadProblem(s, id)),
            'cannotSpread',
            'Need more Supporters',
            ['supporter'],
          )
        },
      ),
    )
  }
  if (t.phase === 'daylight') {
    out.push(craftEntry(s, f, legal))
    const hand = s.players.alliance!.hand
    out.push(
      makeEntry(
        s,
        f,
        'mobilize',
        'mobilize',
        'Mobilize',
        'supporter',
        ['card'],
        legal.filter((a) => a.type === 'mobilize'),
        () =>
          lock(
            'cannotMobilize',
            hand.length
              ? (alliance.mobilizeProblem(s, hand[0]!) ?? 'Cannot mobilize')
              : 'No cards in hand',
            [],
            ['card'],
          ),
      ),
    )
    out.push(
      makeEntry(
        s,
        f,
        'train',
        'train',
        'Train Officer',
        'officer',
        ['card'],
        legal.filter((a) => a.type === 'train'),
        () =>
          lock(
            'cannotTrain',
            hand.length ? (alliance.trainProblem(s, hand[0]!) ?? 'Cannot train') : 'No cards in hand',
            [],
            ['card'],
          ),
      ),
    )
  }
  if (t.phase === 'evening') {
    const noOps = () =>
      lock('noOps', s.alliance!.officers ? 'No operations left' : 'Need an Officer', [], ['officer'])
    out.push(
      makeEntry(
        s,
        f,
        'move',
        'move',
        'Move',
        'move',
        ['officer'],
        legal.filter((a) => a.type === 'move'),
        () => (t.opsLeft < 1 ? noOps() : lock('cannotMove', 'No warriors to move')),
      ),
    )
    out.push(
      makeEntry(
        s,
        f,
        'battle',
        'battle',
        'Battle',
        'battle',
        ['officer'],
        legal.filter((a) => a.type === 'battle'),
        () => (t.opsLeft < 1 ? noOps() : lock('noEnemies', 'No enemy in your clearings')),
      ),
    )
    out.push(
      makeEntry(
        s,
        f,
        'recruit',
        'recruit',
        'Recruit',
        'recruit',
        ['officer'],
        legal.filter((a) => a.type === 'recruit'),
        () =>
          t.opsLeft < 1
            ? noOps()
            : alliance.baseCount(s)
              ? lock('noSupply', 'No warriors in supply')
              : lock('noBase', 'Need a Base first', [], ['base']),
      ),
    )
    out.push(
      makeEntry(
        s,
        f,
        'organize',
        'organize',
        'Organize',
        'sympathy',
        ['officer', 'warrior'],
        legal.filter((a) => a.type === 'organize'),
        () =>
          t.opsLeft < 1
            ? noOps()
            : bestProblem(
                per((id) => alliance.organizeProblem(s, id)),
                'cannotOrganize',
                'Need an Alliance warrior',
              ),
      ),
    )
  }
  return out
}

// ---------------------------------------------------------------- Vagabond

function itemLock(type: ItemType, code: string): LockReason {
  return lock(code, `Need 1 Ready ${cap(type)}`, [], [type])
}

function vagabondEntries(s: GameState, legal: Action[]): ActionOverviewEntry[] {
  const f: Faction = 'vagabond'
  const t = s.turn
  const out: ActionOverviewEntry[] = []
  const here = vagabond.vbClearing(s)
  const notHere = () => lock('inForest', 'Must be in a clearing')
  if (t.phase === 'birdsong')
    out.push(
      makeEntry(
        s,
        f,
        'slip',
        'slip',
        'Slip',
        'slip',
        [],
        legal.filter((a) => a.type === 'slip'),
        () => lock('slipped', t.slipped ? 'Already slipped this turn' : 'Slip only in Birdsong'),
      ),
    )
  if (t.phase !== 'daylight') return out
  const ent = (
    key: string,
    type: ActionType,
    label: string,
    icon: string,
    cost: string[],
    fn: () => LockReason,
  ) =>
    out.push(
      makeEntry(
        s,
        f,
        key,
        type,
        label,
        icon,
        cost,
        legal.filter((a) => a.type === type),
        fn,
      ),
    )
  ent('move', 'move', 'Move', 'move', ['boot'], () =>
    readyCount(s, 'boot') < 1
      ? itemLock('boot', 'noBoot')
      : lock('hostile', 'Need 2 Ready Boots (Hostile)', [], ['boot']),
  )
  ent('battle', 'battle', 'Battle', 'battle', ['sword'], () =>
    here === null
      ? notHere()
      : readyCount(s, 'sword') < 1
        ? itemLock('sword', 'noSword')
        : lock('noEnemies', 'No enemy pieces there'),
  )
  ent('explore', 'explore', 'Explore Ruins', 'explore', ['torch'], () => {
    const p = vagabond.exploreProblem(s) ?? 'Cannot explore now'
    const ruins = CLEARING_IDS.filter((id) => clearing(s, id).ruin)
    return lock(
      'cannotExplore',
      p,
      p === 'No Ruin here' ? ruins : [],
      p.includes('Torch') ? ['torch'] : ['ruin'],
    )
  })
  ent('aid', 'aid', 'Aid', 'aid', ['item', 'card'], () => {
    if (here === null) return notHere()
    const others = s.order.filter((o) => o !== 'vagabond')
    const hand = s.players.vagabond!.hand
    if (!hand.length) return lock('noCards', 'No cards in hand', [], ['card'])
    const probs = others
      .flatMap((o) => hand.map((id) => vagabond.aidProblem(s, o, id)))
      .filter((x): x is string => !!x)
    return lock(
      'cannotAid',
      probs.find((x) => x.startsWith('Need')) ?? probs[0] ?? 'Cannot aid now',
      [],
      ['card'],
    )
  })
  ent('quest', 'quest', 'Quest', 'quest', ['item', 'item'], () => {
    const v = s.vagabond!
    const probs = v.questsActive.map((q) => vagabond.questProblem(s, q)).filter((x): x is string => !!x)
    const pick = probs.find((x) => x.startsWith('Need')) ?? probs[0] ?? 'No quests available'
    const suits = v.questsActive.map((q) => quest(q).suit)
    return lock(
      'cannotQuest',
      pick,
      pick.startsWith('Go to') ? CLEARING_IDS.filter((id) => suits.includes(clearingDef(id).suit)) : [],
      [],
    )
  })
  ent('strike', 'strike', 'Strike', 'strike', ['crossbow'], () =>
    here === null
      ? notHere()
      : readyCount(s, 'crossbow') < 1
        ? itemLock('crossbow', 'noCrossbow')
        : lock('noTarget', 'No target pieces here'),
  )
  ent('repair', 'repair', 'Repair', 'repair', ['hammer'], () =>
    !vbItems(s).some((i) => i.damaged)
      ? lock('noDamage', 'No damaged items')
      : itemLock('hammer', 'noHammer'),
  )
  out.push(craftEntry(s, f, legal))
  const ch = s.vagabond!.character
  ent(
    'special',
    'special',
    ch === 'thief' ? 'Steal' : ch === 'tinker' ? 'Day Labor' : 'Hideout',
    'special',
    ['torch'],
    () =>
      lock(
        'cannotSpecial',
        vagabond.specialProblem(s) ?? 'Pick a faction here',
        [],
        readyCount(s, 'torch') < 1 ? ['torch'] : [],
      ),
  )
  return out
}

// ---------------------------------------------------------------- Battle / prompt entries

const PROMPT_LABEL: Record<string, [string, string]> = {
  ambush: ['Ambush!', 'ambush'],
  counterAmbush: ['Counter-Ambush', 'ambush'],
  battleModifiers: ['Battle cards', 'effect'],
  assignHits: ['Take hits', 'hit'],
  setupKeep: ['Place Keep', 'keep'],
  setupBuilding: ['Place building', 'build'],
  setupEyrieCorner: ['Place Roost', 'roost'],
  chooseLeader: ['Choose leader', 'leader'],
  setupCharacter: ['Choose character', 'vagabond'],
  setupForest: ['Choose forest', 'forest'],
  discardCards: ['Discard to 5', 'card'],
  discardItems: ['Drop items', 'bag'],
  outragePay: ['Pay Outrage', 'outrage'],
  fieldHospitals: ['Field Hospitals', 'recruit'],
  chooseClearing: ['Pick clearing', 'clearing'],
}

function groupedEntries(s: GameState, f: Faction, legal: Action[]): ActionOverviewEntry[] {
  const groups = new Map<string, Action[]>()
  for (const a of legal) {
    const key =
      a.type === 'ambush' && a.cardId === null
        ? 'noAmbush'
        : a.type === 'counterAmbush' && a.cardId === null
          ? 'noCounter'
          : a.type
    groups.set(key, [...(groups.get(key) ?? []), a])
  }
  return [...groups.entries()].map(([key, acts]) => {
    const [label, icon] =
      key === 'noAmbush'
        ? ['No Ambush', 'pass']
        : key === 'noCounter'
          ? ['No counter', 'pass']
          : (PROMPT_LABEL[key] ?? [cap(key), key])
    return makeEntry(s, f, key, acts[0]!.type, label, icon, [], acts, () =>
      lock('none', 'Not available'),
    )
  })
}

/** Every action for the current decision, with availability, previews and lock reasons. */
export function getActionOverview(s: GameState): ActionOverview {
  const decider = getDecider(s)
  if (s.winner)
    return { decider: null, faction: null, phase: s.phase, context: 'gameOver', entries: [] }
  if (!decider) return { decider: null, faction: null, phase: s.phase, context: 'setup', entries: [] }
  const legal = getLegalActions(s)
  if (s.battle)
    return {
      decider,
      faction: decider,
      phase: s.phase,
      context: 'battle',
      entries: groupedEntries(s, decider, legal),
    }
  if (s.prompts.length) {
    const ctx = s.phase === 'setup' ? 'setup' : 'prompt'
    return {
      decider,
      faction: decider,
      phase: s.phase,
      context: ctx,
      entries: groupedEntries(s, decider, legal),
    }
  }
  const f = s.turn.faction
  let entries: ActionOverviewEntry[] = []
  if (f === 'marquise') entries = marquiseEntries(s, legal)
  if (f === 'eyrie') entries = eyrieEntries(s, legal)
  if (f === 'alliance') entries = allianceEntries(s, legal)
  if (f === 'vagabond') entries = vagabondEntries(s, legal)
  entries.push(...commonEntries(s, f, legal))
  entries.push(endEntry(s, f, legal))
  return { decider, faction: f, phase: s.phase, context: 'turn', entries }
}

// ---------------------------------------------------------------- Clearing explanation

export interface ClearingPiecesSummary {
  faction: Faction
  warriors: number
  buildings: string[]
  tokens: string[]
  pawn: boolean
}

export interface ClearingExplanation {
  clearingId: number
  suit: ClearingSuit
  suitIcon: string
  label: string
  slots: { total: number; open: number; ruinSlot: boolean }
  rule: RuleInfo
  rulerLabel: string
  tiebreakBadge: string | null
  pieces: ClearingPiecesSummary[]
  ruins: 'hidden' | 'explored' | 'none'
  sympathy: boolean
  keep: boolean
  neighbors: number[]
  actionVerdict: { ok: boolean; text: string } | null
}

function shortVerdict(text: string): string {
  const words = text.replace(/\s*\(.*\)$/, '').split(/\s+/)
  return words.slice(0, 5).join(' ')
}

function verdictFor(s: GameState, id: number, type: string): { ok: boolean; text: string } {
  const legal = getLegalActions(s)
  const [base, sub] = type.split(':')
  const matches = legal.filter((a) => {
    if (
      a.type !== base &&
      !(base === 'march' && a.type === 'move') &&
      !(base === 'spread' && a.type === 'spreadSympathy')
    )
      return false
    if (sub && a.type === 'build' && a.building && a.building !== sub) return false
    if (a.type === 'move') return a.from === id || a.to === id
    if (a.type === 'slip') return a.to.kind === 'clearing' && a.to.id === id
    if ('clearingId' in a && typeof a.clearingId === 'number') return a.clearingId === id
    if (
      a.type === 'explore' ||
      a.type === 'aid' ||
      a.type === 'quest' ||
      a.type === 'strike' ||
      a.type === 'special'
    )
      return vagabond.vbClearing(s) === id
    return false
  })
  if (matches.length) return { ok: true, text: OK_TEXT[base!] ?? 'Possible here' }
  const f = s.turn.faction
  let problem: string | null = null
  switch (base) {
    case 'build':
      if (f === 'marquise')
        problem = marquise.buildProblem(s, (sub as MarquiseBuilding) ?? 'sawmill', id)
      if (f === 'eyrie') problem = eyrie.decreeBuildProblem(s, id)
      break
    case 'recruit':
      if (f === 'marquise')
        problem =
          marquise.recruitProblem(s) ??
          (marquise.buildingClearings(s, 'recruiter').includes(id) ? null : 'Need a Recruiter here')
      if (f === 'eyrie') problem = eyrie.decreeRecruitProblem(s, id)
      if (f === 'alliance') problem = alliance.allianceRecruitProblem(s, id)
      break
    case 'move':
    case 'march': {
      if (f === 'vagabond') problem = vagabond.vbMoveProblem(s, id)
      else {
        const from = clearing(s, id).warriors[f] > 0 ? id : null
        problem = from === null ? 'No warriors to move' : 'Must rule origin or target'
      }
      break
    }
    case 'battle':
      if (f === 'vagabond')
        problem = vagabond.vbClearing(s) === id ? 'Need 1 Ready Sword' : 'Vagabond must be there'
      else problem = battleStrength(s, f, id) < 1 ? 'Need warriors here' : 'No enemy pieces here'
      break
    case 'overwork':
      problem = marquise.overworkProblem(s, id)
      break
    case 'spread':
    case 'spreadSympathy':
      problem = alliance.spreadProblem(s, id)
      break
    case 'revolt':
      problem = alliance.revoltProblem(s, id)
      break
    case 'organize':
      problem = alliance.organizeProblem(s, id)
      break
    case 'explore':
      problem = vagabond.vbClearing(s) !== id ? 'Vagabond must be there' : vagabond.exploreProblem(s)
      if (!clearing(s, id).ruin) problem = 'No Ruin here'
      break
    case 'slip':
      problem = 'Not adjacent'
      break
    case 'aid':
    case 'quest':
    case 'strike':
    case 'special':
      problem = vagabond.vbClearing(s) !== id ? 'Vagabond must be there' : 'Not possible here'
      break
    case 'craft':
      problem = craftingPieces(s, f).some((p) => p.clearingId === id)
        ? 'No craftable card'
        : 'No crafting piece here'
      break
    default:
      problem = 'Not possible here'
  }
  return { ok: false, text: shortVerdict(problem ?? 'Not possible here') }
}

const OK_TEXT: Record<string, string> = {
  build: 'Can build here',
  recruit: 'Can recruit here',
  move: 'Can move here',
  march: 'Can march here',
  battle: 'Can battle here',
  overwork: 'Can overwork here',
  spread: 'Can spread Sympathy',
  spreadSympathy: 'Can spread Sympathy',
  revolt: 'Can revolt here',
  organize: 'Can organize here',
  explore: 'Can explore Ruins',
  slip: 'Can slip here',
  aid: 'Can aid here',
  quest: 'Can quest here',
  strike: 'Can strike here',
  special: 'Special works here',
  craft: 'Can craft here',
}

export function explainClearing(
  s: GameState,
  id: number,
  activeActionType?: string,
): ClearingExplanation {
  const def = clearingDef(id)
  const c = clearing(s, id)
  const rule = getClearingRule(s, id)
  const pieces: ClearingPiecesSummary[] = s.order
    .map((f) => ({
      faction: f,
      warriors: c.warriors[f],
      buildings: c.buildings
        .filter((b) => b.faction === f)
        .map((b) => (b.type === 'base' ? `${b.suit} base` : b.type)),
      tokens: c.tokens.filter((t) => t.faction === f).map((t) => t.type),
      pawn: f === 'vagabond' && isPresent(s, 'vagabond', id),
    }))
    .filter((p) => p.warriors || p.buildings.length || p.tokens.length || p.pawn)
  const rulerLabel = rule.ruler
    ? `${FACTION_SHORT[rule.ruler]} rule${rule.ruler === 'eyrie' || rule.ruler === 'alliance' ? '' : 's'}`
    : rule.tied
      ? 'Tied: no ruler'
      : 'Nobody rules'
  return {
    clearingId: id,
    suit: def.suit,
    suitIcon: SUIT_ICONS[def.suit],
    label: def.label,
    slots: { total: totalSlots(id), open: openSlots(s, id), ruinSlot: !!c.ruin },
    rule,
    rulerLabel,
    tiebreakBadge: rule.eyrieTiebreak ? 'Eyrie win ties' : null,
    pieces,
    ruins: def.ruin ? (c.ruin ? 'hidden' : 'explored') : 'none',
    sympathy: c.tokens.some((t) => t.type === 'sympathy'),
    keep: c.tokens.some((t) => t.type === 'keep'),
    neighbors: [...def.neighbors],
    actionVerdict:
      activeActionType && !s.winner && s.phase !== 'setup' ? verdictFor(s, id, activeActionType) : null,
  }
}
