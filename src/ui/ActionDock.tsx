/**
 * Thumb-zone action dock, driven by getActionOverview(): raised chips for what
 * you can do, dimmed chips with a 2–5 word lock pill for what you can't, and
 * an inline picker for each step of a multi-tap flow.
 */
import type { ReactNode } from 'react'
import {
  card,
  clearingDef,
  craftProblem,
  eyrieRules,
  forestDef,
  marquiseRules,
  quest,
  vagabondRules,
  type Action,
  type ActionOverview,
  type ActionOverviewEntry,
  type DecreeColumn,
  type Faction,
  type GameState,
  type ItemType,
  type MarquiseBuilding,
} from '../engine'
import { RootCard } from './Cards'
import { type FlowState, type FlowStep, NONE_VALUE, type ParamDef } from './flow'
import { Glyph, Icon, ItemIcon, ItemTile, Meeple, PieceIcon, SuitIcon } from './icons'
import { FACTION_SHORT, ITEM_NAME, cap, vpText } from './theme'

// ---------------------------------------------------------------- option labels

export interface OptionView {
  label: string
  icon?: ReactNode
  sub?: string
  warn?: string
  vp?: string
}

function decreeRisky(s: GameState, column: DecreeColumn, cardId: number): boolean {
  const base = eyrieRules.decreeRisks(s).filter((r) => r.column === column && !r.ok).length
  const withCard = eyrieRules
    .decreeRisks(s, [{ column, cardId }])
    .filter((r) => r.column === column && !r.ok).length
  return withCard > base
}

export function optionView(
  s: GameState,
  flow: FlowState,
  step: Extract<FlowStep, { kind: 'choose' }>,
  value: string,
): OptionView {
  const key = step.param.key
  const maxCount = Math.max(
    ...step.options.filter((o) => o !== NONE_VALUE).map((o) => Number(o) || 0),
    0,
  )
  switch (key) {
    case 'count': {
      const n = Number(value)
      return { label: n === maxCount && n > 1 ? `All ${n}` : String(n), icon: <Glyph name="recruit" size={18} /> }
    }
    case 'building': {
      const b = value as MarquiseBuilding
      return {
        label: cap(b),
        icon: <PieceIcon type={b} size={22} />,
        sub: `${marquiseRules.nextBuildCost(s, b)} Wood`,
        vp: `+${marquiseRules.nextBuildVp(s, b)}`,
      }
    }
    case 'column': {
      const col = value as DecreeColumn
      const cardId = Number(step.picks.cardId)
      const risky = Number.isFinite(cardId) && decreeRisky(s, col, cardId)
      return {
        label: cap(col),
        icon: <Glyph name={col === 'build' ? 'build' : col === 'recruit' ? 'recruit' : col} size={20} />,
        warn: risky ? 'Turmoil risk' : undefined,
      }
    }
    case 'questId': {
      const q = quest(Number(value))
      return {
        label: q.name,
        icon: <SuitIcon suit={q.suit} size={20} badge />,
        sub: q.items.map((i) => ITEM_NAME[i]).join(' + '),
      }
    }
    case 'reward': {
      if (value === 'draw') return { label: 'Draw 2', icon: <Glyph name="card" size={20} /> }
      const q = quest(Number(step.picks.questId))
      return {
        label: 'Score VP',
        icon: <Glyph name="vp" size={20} />,
        vp: `+${vagabondRules.completedOfSuit(s, q.suit) + 1}`,
      }
    }
    case 'takeItem':
      return value === NONE_VALUE
        ? { label: 'No item', icon: <Glyph name="pass" size={18} /> }
        : { label: `Take ${ITEM_NAME[value as ItemType]}`, icon: <ItemIcon item={value as ItemType} size={22} /> }
    case 'piece':
      return value === NONE_VALUE
        ? { label: 'Best piece', icon: <Glyph name="strike" size={18} /> }
        : { label: cap(value), icon: <Icon name={value} size={22} /> }
    case 'itemIndex': {
      const it = s.vagabond?.items[Number(value)]
      return it
        ? { label: ITEM_NAME[it.type], icon: <ItemTile item={it.type} state="damaged" size={30} /> }
        : { label: value }
    }
    case 'leader':
    case 'character':
      return { label: cap(value) }
    default:
      if (value === NONE_VALUE) return { label: flow.actionType === 'fieldHospitals' ? 'Skip' : 'None' }
      return { label: value }
  }
}

// ---------------------------------------------------------------- chips

function CostRow({ icons }: { icons: string[] }) {
  if (!icons.length) return null
  const shown = icons.slice(0, 5)
  return (
    <span className="cost-row" aria-hidden="true">
      {shown.map((c, i) => (
        <Icon key={i} name={c} size={14} />
      ))}
      {icons.length > 5 && <span className="cost-more">+{icons.length - 5}</span>}
    </span>
  )
}

export function ActionChip({
  entry,
  onTap,
}: {
  entry: ActionOverviewEntry
  onTap: (e: ActionOverviewEntry) => void
}) {
  const vp = vpText(entry.preview?.vpRange)
  const isBattle = entry.actionType === 'battle'
  return (
    <button
      type="button"
      className={`chip${entry.available ? '' : ' is-locked'}${entry.preview?.turmoilRisk ? ' is-risky' : ''}`}
      onClick={() => onTap(entry)}
      data-entry={entry.key}
    >
      <span className="chip-ico">
        <Icon name={entry.icon} size={26} />
      </span>
      <span className="chip-body">
        <span className="chip-label">{entry.shortLabel}</span>
        {entry.available ? (
          <span className="chip-meta">
            <CostRow icons={entry.costIcons} />
            {vp && !isBattle && (
              <span className="vp-badge">
                {vp}★<span className="sr-only"> VP</span>
              </span>
            )}
            {isBattle && vp && (
              <span className="vp-badge">
                ≤{entry.preview!.vpRange[1]}★<span className="sr-only"> VP</span>
              </span>
            )}
            {entry.preview?.triggersOutrage && <span className="warn-badge">Outrage</span>}
            {entry.preview?.turmoilRisk && <span className="warn-badge red">Turmoil</span>}
          </span>
        ) : (
          <span className="lock-pill">
            <Glyph name="lock" size={11} />
            <span className="sr-only">Locked: </span>
            <span className="lock-text">
              {/* Keep the exact callout text and allow a narrow tile to wrap between suits. */}
              {entry.lockReason?.shortText.split(/(\+)/).map((part, i) =>
                part === '+' ? <span className="cost-plus" key={i}>+<wbr /></span> : part,
              )}
            </span>
          </span>
        )}
      </span>
    </button>
  )
}

// ---------------------------------------------------------------- dock

export interface ActionDockProps {
  state: GameState
  overview: ActionOverview
  flow: FlowState | null
  step: FlowStep | null
  names: Record<Faction, string>
  lock: { text: string; key: string } | null
  onEntry: (e: ActionOverviewEntry) => void
  onPick: (param: ParamDef, value: string) => void
  onCancel: () => void
  onConfirm: (a: Action) => void
  onBack: () => void
  promptTitle?: string | null
  vp?: string | null
}

function clearingChipLabel(id: number) {
  const def = clearingDef(id)
  return (
    <>
      <SuitIcon suit={def.suit} size={18} badge />
      <span>{id}</span>
    </>
  )
}

export function FlowPanel({
  state,
  flow,
  step,
  names,
  onPick,
  onCancel,
  onConfirm,
  onBack,
  promptTitle,
  vp,
}: Omit<ActionDockProps, 'overview' | 'lock' | 'onEntry'> & { flow: FlowState; step: FlowStep }) {
  const pickedCount = Object.keys(flow.picks).length
  const header = (
    <div className="flow-head">
      {pickedCount > 0 && !promptTitle ? (
        <button type="button" className="icon-btn sm" onClick={onBack} aria-label="Back one step">
          <Glyph name="back" size={18} />
        </button>
      ) : null}
      <span className="flow-title">
        <Icon name={flow.icon} size={22} />
        <span>{promptTitle ?? flow.label}</span>
        {vp && <span className="vp-badge">{vp}★</span>}
      </span>
      <PickSummary flow={flow} step={step} />
      {!promptTitle && (
        <button type="button" className="icon-btn sm" onClick={onCancel} aria-label="Cancel">
          <Glyph name="close" size={18} />
        </button>
      )}
    </div>
  )
  if (step.kind === 'empty')
    return (
      <div className="flow">
        {header}
        <p className="flow-hint">Nothing left to choose.</p>
      </div>
    )
  if (step.kind === 'done')
    return (
      <div className="flow">
        {header}
        <button type="button" className="btn btn-primary wide" onClick={() => onConfirm(step.action)}>
          <Glyph name="check" size={18} /> Confirm
        </button>
      </div>
    )
  const { param, options } = step
  let body: ReactNode
  if (param.kind === 'clearing' || param.kind === 'location') {
    const verb =
      param.key === 'from' ? 'Pick where from' : param.key === 'to' ? 'Pick where to' : 'Tap a glowing spot'
    body = (
      <>
        <p className="flow-hint">
          <span className="tap-dot" aria-hidden="true" /> {verb} on the map
        </p>
        <div className="opt-row">
          {options.map((o) => {
            const [k, id] = param.kind === 'location' ? o.split(':') : ['c', o]
            return (
              <button
                key={o}
                type="button"
                className="opt-chip"
                onClick={() => onPick(param, o)}
                aria-label={k === 'f' ? `Forest between clearings ${forestDef(id!).clearings.join(', ')}` : `Clearing ${id}`}
              >
                {k === 'f' ? (
                  <>
                    <Glyph name="forest" size={18} />
                    <span>{forestDef(id!).clearings.join('·')}</span>
                  </>
                ) : (
                  clearingChipLabel(Number(id))
                )}
              </button>
            )
          })}
        </div>
      </>
    )
  } else if (param.kind === 'card') {
    const hand =
      flow.actionType === 'craft' || flow.actionType === 'addToDecree'
        ? (state.players[state.turn.faction]?.hand ?? [])
        : []
    const locked = hand.filter((id) => !options.includes(String(id)))
    body = (
      <div className="card-row">
        {options.map((o) =>
          o === NONE_VALUE ? (
            <button key={o} type="button" className="opt-chip tall" onClick={() => onPick(param, o)}>
              <Glyph name="pass" size={20} />
              <span>{flow.actionType === 'fieldHospitals' ? 'Skip' : 'None'}</span>
            </button>
          ) : (
            <RootCard
              key={o}
              id={Number(o)}
              size="mini"
              playable
              onClick={() => onPick(param, o)}
              note={cardNote(state, flow, Number(o))}
            />
          ),
        )}
        {flow.actionType === 'craft' &&
          locked.map((id) => (
            <RootCard
              key={`l${id}`}
              id={id}
              size="mini"
              dim
              note={
                <span className="lock-pill">
                  <Glyph name="lock" size={10} />
                  <span>{craftProblem(state, state.turn.faction, id) ?? 'Locked'}</span>
                </span>
              }
            />
          ))}
      </div>
    )
  } else if (param.kind === 'faction') {
    body = (
      <div className="opt-row">
        {options.map((o) =>
          o === NONE_VALUE ? (
            <button key={o} type="button" className="opt-chip" onClick={() => onPick(param, o)}>
              <span>No target</span>
            </button>
          ) : (
            <button
              key={o}
              type="button"
              className="opt-chip faction-opt"
              onClick={() => onPick(param, o)}
              data-faction={o}
            >
              <Meeple faction={o as Faction} size={24} />
              <span>{names[o as Faction] ?? FACTION_SHORT[o as Faction]}</span>
              {flow.actionType === 'battle' && <BattleHint state={state} flow={flow} defender={o as Faction} picks={step.picks} />}
            </button>
          ),
        )}
      </div>
    )
  } else {
    body = (
      <div className="opt-row">
        {options.map((o) => {
          const v = optionView(state, flow, step, o)
          return (
            <button
              key={o}
              type="button"
              className={`opt-chip${v.warn ? ' is-risky' : ''}`}
              onClick={() => onPick(param, o)}
              aria-label={`${v.label}${v.sub ? ', ' + v.sub : ''}${v.vp ? `, ${v.vp} VP` : ''}${v.warn ? ', ' + v.warn : ''}`}
            >
              {v.icon}
              <span className="opt-text">
                <span>{v.label}</span>
                {v.sub && <small>{v.sub}</small>}
              </span>
              {v.vp && <span className="vp-badge">{v.vp}★</span>}
              {v.warn && <span className="warn-badge red">{v.warn}</span>}
            </button>
          )
        })}
      </div>
    )
  }
  return (
    <div className="flow">
      {header}
      {body}
    </div>
  )
}

function cardNote(s: GameState, flow: FlowState, id: number): ReactNode {
  const c = card(id)
  if (flow.actionType === 'craft') {
    if (c.kind === 'item') {
      const vp = s.turn.faction === 'eyrie' && s.eyrie?.leader !== 'builder' ? 1 : (c.vp ?? 0)
      return vp ? <span className="vp-badge">+{vp}★</span> : null
    }
    return <span className="tag tag-teal">Effect</span>
  }
  return null
}

function BattleHint({
  state,
  flow,
  defender,
  picks,
}: {
  state: GameState
  flow: FlowState
  defender: Faction
  picks: Record<string, string>
}) {
  const id = Number(picks.clearingId)
  if (!Number.isFinite(id)) return null
  const c = state.clearings[id - 1]
  if (!c) return null
  const w = c.warriors[defender]
  void flow
  return <small className="muted">{defender === 'vagabond' ? 'pawn' : `${w}⚔`}</small>
}

function PickSummary({ flow, step }: { flow: FlowState; step: FlowStep }) {
  const picks = step.kind === 'choose' || step.kind === 'done' ? step.picks : flow.picks
  const parts: ReactNode[] = []
  if (flow.actionType === 'move' && picks.from && picks.from !== '0') {
    parts.push(
      <span key="m" className="pick">
        {picks.from} → {picks.to ?? '?'}
      </span>,
    )
  } else if (picks.clearingId) {
    parts.push(
      <span key="c" className="pick">
        ⊙ {picks.clearingId}
      </span>,
    )
  }
  if (picks.cardId && picks.cardId !== NONE_VALUE && flow.actionType !== 'craft') {
    parts.push(
      <span key="k" className="pick">
        {card(Number(picks.cardId)).name}
      </span>,
    )
  }
  if (!parts.length) return <span className="flex1" />
  return <span className="pick-sum flex1">{parts}</span>
}

export function ActionDock(props: ActionDockProps) {
  const { overview, flow, step, onEntry, lock } = props
  if (flow && step) return <FlowPanel {...props} flow={flow} step={step} />
  const entries = mergeDecree(overview.entries)
  const end = entries.find((e) => e.actionType === 'endPhase')
  const rest = entries.filter((e) => e !== end)
  const avail = rest.filter((e) => e.available)
  const locked = rest.filter((e) => !e.available)
  return (
    <div className="dock-main">
      <div className="chip-grid" role="toolbar" aria-label="Actions">
        {[...avail, ...locked].map((e) => (
          <ActionChip key={e.key} entry={e} onTap={onEntry} />
        ))}
      </div>
      {lock && (
        <div className="lock-callout" role="status">
          <Glyph name="lock" size={14} /> <span>{lock.text}</span>
        </div>
      )}
      {end && (
        <button
          type="button"
          className={`btn end-btn${end.preview?.turmoilRisk ? ' btn-danger' : ''}${avail.length ? '' : ' btn-primary'}`}
          onClick={() => onEntry(end)}
          disabled={!end.available}
          data-entry="endPhase"
        >
          <span>{end.available ? end.shortLabel : (end.lockReason?.shortText ?? end.shortLabel)}</span>
          <Glyph name="endPhase" size={18} />
        </button>
      )}
    </div>
  )
}

/** Eyrie Birdsong: one "Add to Decree" chip (card → column) instead of four. */
export function mergeDecree(entries: ActionOverviewEntry[]): ActionOverviewEntry[] {
  const decree = entries.filter((e) => e.actionType === 'addToDecree')
  if (decree.length < 2) return entries
  const actions = decree.flatMap((e) => e.actions)
  const first = decree[0]!
  const merged: ActionOverviewEntry = {
    key: 'decree:add',
    actionType: 'addToDecree',
    shortLabel: 'Add to Decree',
    icon: 'decree',
    costIcons: ['card'],
    available: actions.length > 0,
    actions,
    preview: actions.length
      ? {
          targetClearingIds: [],
          vpRange: [0, 0],
          triggersOutrage: false,
          turmoilRisk: decree.filter((d) => d.available).every((d) => d.preview?.turmoilRisk),
          battlePreviews: [],
          connectedWoodPaths: [],
        }
      : undefined,
    lockReason: actions.length ? undefined : first.lockReason,
  }
  const out: ActionOverviewEntry[] = []
  let placed = false
  for (const e of entries) {
    if (e.actionType === 'addToDecree') {
      if (!placed) out.push(merged)
      placed = true
    } else out.push(e)
  }
  return out
}
