/**
 * Turn a list of concrete legal actions into an effortless tap-by-tap flow.
 * Each action type has an ordered list of parameters; a parameter with only
 * one possible value is picked automatically, so the player only ever taps
 * real choices (origin → destination → how many).
 */
import type { Action, ActionOverviewEntry, ActionType } from '../engine'

export type ParamKind = 'clearing' | 'location' | 'card' | 'faction' | 'option'

export interface ParamDef {
  key: string
  kind: ParamKind
  get(a: Action): string
}

const NONE = '-'
const v = (x: unknown): string => (x === undefined || x === null ? NONE : String(x))

function p(key: string, kind: ParamKind, get: (a: any) => unknown): ParamDef {
  return { key, kind, get: (a) => v(get(a)) }
}

const PARAMS: Partial<Record<ActionType, ParamDef[]>> = {
  move: [p('from', 'clearing', (a) => a.from), p('to', 'clearing', (a) => a.to), p('count', 'option', (a) => a.count)],
  battle: [p('clearingId', 'clearing', (a) => a.clearingId), p('defender', 'faction', (a) => a.defender)],
  recruit: [p('clearingId', 'clearing', (a) => a.clearingId)],
  build: [p('building', 'option', (a) => a.building), p('clearingId', 'clearing', (a) => a.clearingId)],
  overwork: [p('clearingId', 'clearing', (a) => a.clearingId), p('cardId', 'card', (a) => a.cardId)],
  spendBird: [p('cardId', 'card', (a) => a.cardId)],
  addToDecree: [p('cardId', 'card', (a) => a.cardId), p('column', 'option', (a) => a.column)],
  revolt: [p('clearingId', 'clearing', (a) => a.clearingId)],
  spreadSympathy: [p('clearingId', 'clearing', (a) => a.clearingId)],
  mobilize: [p('cardId', 'card', (a) => a.cardId)],
  train: [p('cardId', 'card', (a) => a.cardId)],
  organize: [p('clearingId', 'clearing', (a) => a.clearingId)],
  craft: [p('cardId', 'card', (a) => a.cardId)],
  activateDominance: [p('cardId', 'card', (a) => a.cardId)],
  takeDominance: [p('cardId', 'card', (a) => a.cardId), p('payCardId', 'card', (a) => a.payCardId)],
  useEffect: [
    p('cardId', 'card', (a) => a.cardId),
    p('target', 'faction', (a) => a.target),
    p('from', 'clearing', (a) => a.from),
    p('clearingId', 'clearing', (a) => a.clearingId),
    p('to', 'clearing', (a) => a.to),
    p('count', 'option', (a) => a.count),
  ],
  slip: [p('to', 'location', (a) => (a.to.kind === 'clearing' ? `c:${a.to.id}` : `f:${a.to.id}`))],
  aid: [p('target', 'faction', (a) => a.target), p('cardId', 'card', (a) => a.cardId), p('takeItem', 'option', (a) => a.takeItem)],
  quest: [p('questId', 'option', (a) => a.questId), p('reward', 'option', (a) => a.reward)],
  strike: [p('target', 'faction', (a) => a.target), p('piece', 'option', (a) => a.piece)],
  repair: [p('itemIndex', 'option', (a) => a.itemIndex)],
  special: [p('target', 'faction', (a) => a.target), p('cardId', 'card', (a) => a.cardId)],
  setupKeep: [p('clearingId', 'clearing', (a) => a.clearingId)],
  setupBuilding: [p('clearingId', 'clearing', (a) => a.clearingId)],
  setupEyrieCorner: [p('clearingId', 'clearing', (a) => a.clearingId)],
  setupForest: [p('forestId', 'location', (a) => `f:${a.forestId}`)],
  chooseClearing: [p('clearingId', 'clearing', (a) => a.clearingId)],
  outragePay: [p('cardId', 'card', (a) => a.cardId)],
  fieldHospitals: [p('cardId', 'card', (a) => a.cardId)],
  chooseLeader: [p('leader', 'option', (a) => a.leader)],
  setupCharacter: [p('character', 'option', (a) => a.character)],
}

export function paramsFor(type: ActionType): ParamDef[] {
  return PARAMS[type] ?? []
}

export interface FlowState {
  key: string
  label: string
  icon: string
  actionType: ActionType
  actions: Action[]
  picks: Record<string, string>
}

export type FlowStep =
  | { kind: 'done'; action: Action; picks: Record<string, string> }
  | {
      kind: 'choose'
      param: ParamDef
      options: string[]
      /** Remaining actions consistent with the picks so far. */
      actions: Action[]
      picks: Record<string, string>
    }
  | { kind: 'empty' }

/** Walk the parameters: auto-pick single options, stop at the first real choice. */
export function resolveFlow(flow: Pick<FlowState, 'actions' | 'picks' | 'actionType'>): FlowStep {
  let remaining = flow.actions
  const picks = { ...flow.picks }
  if (!remaining.length) return { kind: 'empty' }
  const params = PARAMS[flow.actionType] ?? []
  for (const param of params) {
    if (param.key in picks) {
      remaining = remaining.filter((a) => param.get(a) === picks[param.key])
      if (!remaining.length) return { kind: 'empty' }
      continue
    }
    const options = [...new Set(remaining.map((a) => param.get(a)))]
    if (options.length === 1) {
      picks[param.key] = options[0]!
      continue
    }
    return { kind: 'choose', param, options: sortOptions(param, options), actions: remaining, picks }
  }
  return { kind: 'done', action: remaining[0]!, picks }
}

function sortOptions(param: ParamDef, options: string[]): string[] {
  if (param.kind === 'clearing' || param.key === 'count' || param.key === 'itemIndex')
    return options.slice().sort((a, b) => Number(a) - Number(b))
  return options
}

export function startFlow(entry: ActionOverviewEntry, picks: Record<string, string> = {}): FlowState {
  return {
    key: entry.key,
    label: entry.shortLabel,
    icon: entry.icon,
    actionType: entry.actionType,
    actions: entry.actions,
    picks,
  }
}

/** Which map param (clearing id) a given action touches, for pre-picking from the map. */
export function clearingParamKey(type: ActionType, clearingId: number, actions: Action[]): string | null {
  const params = PARAMS[type] ?? []
  for (const prm of params) {
    if (prm.kind !== 'clearing' && prm.kind !== 'location') continue
    const val = prm.kind === 'location' ? `c:${clearingId}` : String(clearingId)
    if (actions.some((a) => prm.get(a) === val)) return prm.key
  }
  return null
}

export function locationValue(param: ParamDef, raw: string): { kind: 'clearing' | 'forest'; id: string } {
  if (param.kind === 'clearing') return { kind: 'clearing', id: raw }
  const [k, id] = raw.split(':')
  return { kind: k === 'f' ? 'forest' : 'clearing', id: id! }
}

export const NONE_VALUE = NONE

/** Every card id that some legal action could play right now. */
export function playableCards(actions: Action[]): Set<number> {
  const out = new Set<number>()
  for (const a of actions) {
    if ('cardId' in a && typeof a.cardId === 'number') out.add(a.cardId)
    if (a.type === 'takeDominance') out.add(a.payCardId)
  }
  return out
}
