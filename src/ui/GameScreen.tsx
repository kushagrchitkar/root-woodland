/**
 * The table: compact HUD, coach pill, interactive map, thumb-zone dock,
 * drawers (mobile) or side panel (desktop), and every modal.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  card,
  clearingDef,
  explainClearing,
  getActionOverview,
  getCoachHint,
  getDecider,
  type Action,
  type ActionOverviewEntry,
  type Faction,
  type GameEvent,
  type GameState,
} from '../engine'
import type { ConnStatus } from '../online/client'
import { canSeeHand, revealedCards } from '../online/sync'
import { ActionDock, mergeDecree } from './ActionDock'
import { BattleModal, RecapModal, buildRecap, type BattleRecap } from './BattleModal'
import { clearingParamKey, resolveFlow, startFlow, type FlowState, type ParamDef } from './flow'
import { Glyph, Meeple, PieceIcon, SuitIcon } from './icons'
import { FactionBoard, HandPanel, SupplyPanel } from './Panels'
import { MAP_PROMPTS, PromptModal, RevealModal, promptTitle } from './PromptModal'
import { FACTION_COLOR, FACTION_NAME, FACTION_SHORT, PHASES, SUIT_NAME, cap, vpText } from './theme'
import { VictoryScreen } from './VictoryScreen'
import { WoodlandMap, roadsWithin, type MapArrow, type MapPopup, type MapTarget, type Pip, type Loc } from './WoodlandMap'

/** Present when this iPhone is one seat of an online room. */
export interface OnlineView {
  code: string
  myFaction: Faction | null
  status: ConnStatus
  isHost: boolean
  /** This iPhone plays the bots (the host, or the first connected player while the host is away). */
  amDriver: boolean
  openHand: boolean
  /** In-game factions with nobody in the seat right now. */
  vacant: Faction[]
  onShare: () => void
  shareNote: string | null
  onBackToLobby?: () => void
  onHomeKeep: () => void
  onLeave: () => void
}

export interface GameScreenProps {
  state: GameState
  names: Record<Faction, string>
  isAuto: (f: Faction) => boolean
  onAction: (a: Action) => void
  onUndo: () => void
  canUndo: boolean
  privacy: boolean
  onTogglePrivacy?: () => void
  coachOn: boolean
  onToggleCoach: () => void
  botPaused: boolean
  botFast: boolean
  onBotPaused: (v: boolean) => void
  onBotFast: (v: boolean) => void
  onHold: (v: boolean) => void
  onHome: () => void
  onPlayAgain?: () => void
  onSetup?: () => void
  banner?: ReactNode
  highlight?: number[]
  hideVictory?: boolean
  undoLabel?: string
  online?: OnlineView
  /** Online host: hand a vacant seat to a bot. */
  onSeatBot?: (f: Faction) => void
}

type Panel = 'hand' | 'board' | 'supply'

const POPUP_TYPES = new Set<GameEvent['type']>([
  'vp', 'place', 'wood', 'battle', 'ambush', 'hit', 'outrage', 'revolt', 'sympathy', 'explore', 'aid', 'quest',
  'remove', 'craft', 'effect', 'item', 'turmoil', 'dominance',
])
const TOAST_TYPES = new Set<GameEvent['type']>(['phase', 'turmoil', 'draw', 'dominance', 'effect', 'vp', 'item', 'craft', 'discard', 'win'])

function toneFor(e: GameEvent): string {
  switch (e.type) {
    case 'vp':
      return (e.amount ?? 1) < 0 ? 'red' : 'gold'
    case 'wood':
      return 'wood'
    case 'outrage':
    case 'turmoil':
    case 'hit':
    case 'remove':
    case 'battle':
    case 'ambush':
      return 'red'
    case 'sympathy':
    case 'revolt':
      return 'green'
    default:
      return 'blue'
  }
}

function useMedia(query: string): boolean {
  const get = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false)
  const [m, setM] = useState(get)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia(query)
    const fn = () => setM(mq.matches)
    fn()
    mq.addEventListener?.('change', fn)
    return () => mq.removeEventListener?.('change', fn)
  }, [query])
  return m
}

function useTimed<T>(ms: number): [T | null, (v: T | null) => void] {
  const [v, setV] = useState<T | null>(null)
  const t = useRef<number | undefined>(undefined)
  const set = useCallback(
    (x: T | null) => {
      window.clearTimeout(t.current)
      setV(x)
      if (x !== null) t.current = window.setTimeout(() => setV(null), ms)
    },
    [ms],
  )
  useEffect(() => () => window.clearTimeout(t.current), [])
  return [v, set]
}

// ---------------------------------------------------------------- HUD pieces

function PhaseRibbon({ phase }: { phase: GameState['phase'] }) {
  return (
    <ol className="phase-ribbon" aria-label="Turn phase">
      {PHASES.map((p) => (
        <li key={p.id} className={phase === p.id ? 'is-on' : ''} aria-current={phase === p.id ? 'step' : undefined}>
          <Glyph name={p.icon} size={18} />
          <span className="phase-label">{p.label}</span>
        </li>
      ))}
    </ol>
  )
}

function ScoreStrip({
  state,
  decider,
  onPick,
  names,
  me,
}: {
  state: GameState
  decider: Faction | null
  onPick: (f: Faction) => void
  names: Record<Faction, string>
  me?: Faction | null
}) {
  const win = state.config.winVp ?? 30
  return (
    <div className="score-strip" role="list" aria-label="Scores">
      {state.order.map((f) => {
        const p = state.players[f]!
        const dom = p.activeDominance !== null ? p.activeDominance : null
        return (
          <button
            key={f}
            type="button"
            role="listitem"
            className={`score${state.turn.faction === f ? ' is-turn' : ''}${decider === f ? ' is-decider' : ''}${me === f ? ' is-me' : ''}`}
            style={{ ['--fc' as string]: FACTION_COLOR[f] }}
            onClick={() => onPick(f)}
            aria-label={`${names[f]} (${FACTION_SHORT[f]}${me === f ? ', you' : ''}): ${p.vp} VP. Open board`}
          >
            {me === f && (
              <span className="you-badge" aria-hidden="true">
                You
              </span>
            )}
            <Meeple faction={f} size={20} />
            {dom !== null ? (
              <SuitIcon suit={stateSuit(dom)} size={18} badge />
            ) : (
              <b>
                {p.vp}
                <small className="hide-xs">/{win}</small>
              </b>
            )}
          </button>
        )
      })}
    </div>
  )
}

function stateSuit(id: number) {
  return card(id).suit
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <section
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-grip" aria-hidden="true" />
        <header className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Glyph name="close" size={20} />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
      </section>
    </div>
  )
}

function ClearingInspector({
  state,
  id,
  entries,
  onStart,
  names,
}: {
  state: GameState
  id: number
  entries: ActionOverviewEntry[]
  onStart: (e: ActionOverviewEntry, picks: Record<string, string>) => void
  names: Record<Faction, string>
}) {
  const ex = explainClearing(state, id)
  const counts = Object.entries(ex.rule.countsByFaction).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)) as [Faction, number][]
  const verdict = ex.rule.ruler
    ? ex.tiebreakBadge
      ? 'Eyrie win ties'
      : `${FACTION_SHORT[ex.rule.ruler]} rule${ex.rule.ruler === 'eyrie' || ex.rule.ruler === 'alliance' ? '' : 's'}`
    : ex.rule.tied
      ? 'Tied: nobody rules'
      : 'Nobody rules'
  const quick = entries.filter((e) => e.available && clearingParamKey(e.actionType, id, e.actions))
  return (
    <div className="panel-pad inspector">
      <div className="insp-head">
        <SuitIcon suit={ex.suit} size={34} badge />
        <div>
          <b>
            Clearing {id} · {SUIT_NAME[ex.suit]}
          </b>
          <small>
            {ex.label} · {ex.slots.open} open slot{ex.slots.open === 1 ? '' : 's'}
          </small>
        </div>
      </div>
      <div className="rule-line" aria-label="Rule">
        {counts.length ? (
          counts.map(([f, n], i) => (
            <span key={f} className="rule-part">
              {i > 0 && <span className="vs-small">vs</span>}
              <Meeple faction={f} size={20} /> {FACTION_SHORT[f]} <b>{n}</b>
            </span>
          ))
        ) : (
          <span className="muted">No warriors or buildings</span>
        )}
        <span className="rule-arrow">→</span>
        <span className="rule-verdict" style={{ color: ex.rule.ruler ? FACTION_COLOR[ex.rule.ruler] : undefined }}>
          <Glyph name="crown" size={18} /> {verdict}
        </span>
      </div>
      <p className="tiny-note">Rule = warriors + buildings. Tokens and the Vagabond don’t count.</p>
      <div className="piece-chips">
        {ex.pieces.map((p) => (
          <span key={p.faction} className="piece-chip" style={{ ['--fc' as string]: FACTION_COLOR[p.faction] }}>
            <Meeple faction={p.faction} size={20} />
            <span>{names[p.faction]}</span>
            {p.warriors > 0 && <b>×{p.warriors}</b>}
            {p.buildings.map((b, i) => (
              <span key={i} className="mini-tag">
                {b}
              </span>
            ))}
            {p.tokens.map((t, i) => (
              <span key={`t${i}`} className="mini-tag">
                {t}
              </span>
            ))}
            {p.pawn && <span className="mini-tag">pawn</span>}
          </span>
        ))}
        {ex.ruins !== 'none' && (
          <span className="piece-chip">
            <PieceIcon type="ruin" size={20} /> Ruins {ex.ruins === 'hidden' ? '(unexplored)' : '(explored)'}
          </span>
        )}
      </div>
      <p className="tiny-note">Paths to: {ex.neighbors.join(', ')}</p>
      {quick.length > 0 && (
        <>
          <h4 className="mini-h">Do it here</h4>
          <div className="opt-row">
            {quick.map((e) => {
              const key = clearingParamKey(e.actionType, id, e.actions)!
              const loc = e.actionType === 'slip' ? `c:${id}` : String(id)
              return (
                <button key={e.key} type="button" className="opt-chip" onClick={() => onStart(e, { [key]: loc })}>
                  <span>{e.shortLabel}</span>
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

const CONN_TEXT: Record<ConnStatus, string> = {
  connected: 'Live',
  connecting: 'Connecting…',
  reconnecting: 'Reconnecting…',
  error: 'Offline',
  closed: 'Offline',
}

export function ConnPill({ status, code, wide }: { status: ConnStatus; code: string; wide?: boolean }) {
  const tone = status === 'connected' ? 'live' : status === 'error' || status === 'closed' ? 'down' : 'wait'
  return (
    <span className={`conn-pill is-${tone}${wide ? ' is-wide' : ''}`} role="status" aria-label={`Room ${code}: ${CONN_TEXT[status]}`}>
      <span className="conn-dot" aria-hidden="true" />
      <span className="conn-text">{wide || status !== 'connected' ? CONN_TEXT[status] : code}</span>
    </span>
  )
}

// ---------------------------------------------------------------- screen

export function GameScreen(props: GameScreenProps) {
  const {
    state,
    names,
    isAuto,
    onAction,
    onUndo,
    canUndo,
    privacy,
    coachOn,
    onToggleCoach,
    botPaused,
    botFast,
    onBotPaused,
    onBotFast,
    onHold,
    banner,
    highlight,
  } = props
  const isDesktop = useMedia('(min-width: 1024px)')
  const overview = useMemo(() => getActionOverview(state), [state])
  const entries = useMemo(() => mergeDecree(overview.entries), [overview])
  const legal = useMemo(() => overview.entries.flatMap((e) => e.actions), [overview])
  const online = props.online
  const me = online ? online.myFaction : null
  /** Can this device make the decision for `f`? (Online: only your own seat.) */
  const mine = useCallback((f: Faction) => (online ? f === me : !isAuto(f)), [online, me, isAuto])
  const decider = getDecider(state)
  const deciderAuto = decider ? !mine(decider) : true
  const humanTurn = !!decider && !deciderAuto && !state.winner
  const humans = state.order.filter((f) => !isAuto(f))
  const multiHuman = !online && humans.length > 1

  // Who is holding the phone (privacy) / whose hand is shown.
  const [viewer, setViewer] = useState<Faction | null>(me)
  useEffect(() => {
    if (online) setViewer(me)
    else if (humanTurn && (!privacy || !multiHuman)) setViewer(decider)
  }, [online, me, decider, humanTurn, privacy, multiHuman])
  // Separate iPhones never need the pass-the-phone curtain.
  const needCurtain = !online && privacy && multiHuman && humanTurn && viewer !== decider
  const canSee = useCallback(
    (f: Faction) =>
      online
        ? canSeeHand(state, f, me, online.openHand)
        : !!state.winner || !privacy || (f === viewer && !needCurtain),
    [online, me, state, privacy, viewer, needCurtain],
  )
  const revealedFor = useCallback((f: Faction) => (online ? revealedCards(state, f, me) : null), [online, state, me])

  // Flow (multi-tap targeting)
  const [flowBox, setFlowBox] = useState<{ s: GameState; flow: FlowState } | null>(null)
  const autoFlow = useMemo(() => {
    if (!humanTurn || state.battle || !state.prompts.length) return null
    if (!MAP_PROMPTS.has(state.prompts[0]!.kind)) return null
    const e = overview.entries.find((x) => x.available)
    return e ? startFlow(e) : null
  }, [humanTurn, state, overview])
  const flow = flowBox && flowBox.s === state ? flowBox.flow : autoFlow
  const step = flow ? resolveFlow(flow) : null
  const flowEntry = flow ? (entries.find((e) => e.key === flow.key) ?? null) : null
  const promptHead = autoFlow && flow === autoFlow ? promptTitle(state.prompts[0]!) : null

  const [lock, setLock] = useTimed<{ text: string; key: string }>(3200)
  const [tempPulse, setTempPulse] = useTimed<number[]>(2600)
  const [verdict, setVerdict] = useTimed<{ clearingId: number; text: string; ok: boolean }>(2000)
  const [inspect, setInspect] = useState<number | null>(null)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [boardFaction, setBoardFaction] = useState<Faction>(state.turn.faction)
  const [handPick, setHandPick] = useState<Faction | null>(null)
  const [menu, setMenu] = useState(false)
  const [cardMenu, setCardMenu] = useState<{ id: number; entries: ActionOverviewEntry[] } | null>(null)
  const [recap, setRecap] = useState<BattleRecap | null>(null)
  const [revealSeen, setRevealSeen] = useState<GameState | null>(null)
  const [popups, setPopups] = useState<MapPopup[]>([])
  const [toasts, setToasts] = useState<{ key: string; text: string; faction?: Faction }[]>([])
  const serial = useRef(0)
  const [errorToast, setErrorToast] = useTimed<string>(2600)

  const act = useCallback(
    (a: Action) => {
      setFlowBox(null)
      setCardMenu(null)
      try {
        onAction(a)
      } catch (e) {
        setErrorToast(e instanceof Error ? e.message : 'Not allowed')
      }
    },
    [onAction, setErrorToast],
  )

  const advance = (next: FlowState) => {
    const st = resolveFlow(next)
    if (st.kind === 'done') act(st.action)
    else setFlowBox({ s: state, flow: next })
  }

  const onEntry = (e: ActionOverviewEntry) => {
    setInspect(null)
    if (!e.available) {
      const lr = e.lockReason
      setLock({ text: lr?.shortText ?? 'Not available', key: e.key })
      setTempPulse(lr?.highlightClearingIds.length ? lr.highlightClearingIds : null)
      return
    }
    setLock(null)
    advance(startFlow(e))
  }

  const onPick = (param: ParamDef, value: string) => {
    if (!flow || !step || step.kind !== 'choose') return
    setVerdict(null)
    advance({ ...flow, picks: { ...step.picks, [param.key]: value } })
  }

  const onBack = () => {
    if (!flow || !step || step.kind !== 'choose') return
    const keys = Object.keys(flow.picks)
    let picks = { ...flow.picks }
    while (keys.length) {
      delete picks[keys.pop()!]
      const r = resolveFlow({ ...flow, picks })
      if (r.kind === 'choose' && r.param.key !== step.param.key) {
        picks = Object.fromEntries(Object.entries(picks).filter(([k]) => k in r.picks))
        break
      }
    }
    setFlowBox({ s: state, flow: { ...flow, picks } })
  }

  // Events → popups, toasts, battle recap (not for the state we opened with)
  const firstState = useRef(state)
  useEffect(() => {
    const evs = state.lastEvents
    if (!evs.length || state === firstState.current) return
    const newPop: MapPopup[] = []
    const newToast: { key: string; text: string; faction?: Faction }[] = []
    let d = 0
    for (const e of evs) {
      serial.current++
      const key = `e${serial.current}`
      if (e.clearingId !== undefined && POPUP_TYPES.has(e.type) && e.type !== 'dice') {
        newPop.push({ key, clearingId: e.clearingId, label: e.label, tone: toneFor(e), delay: d })
        d = Math.min(d + 200, 1200)
      } else if (TOAST_TYPES.has(e.type) && e.clearingId === undefined) {
        newToast.push({ key, text: e.label, faction: e.faction })
      }
    }
    if (newPop.length) {
      setPopups((p) => [...p, ...newPop].slice(-16))
      const ids = new Set(newPop.map((p) => p.key))
      window.setTimeout(() => setPopups((p) => p.filter((x) => !ids.has(x.key))), 2300 + d)
    }
    if (newToast.length) {
      setToasts((t) => [...t, ...newToast].slice(-3))
      const ids = new Set(newToast.map((p) => p.key))
      window.setTimeout(() => setToasts((t) => t.filter((x) => !ids.has(x.key))), 2600)
    }
    if (!state.battle && evs.some((e) => e.type === 'dice')) {
      const r = buildRecap(state, serial.current)
      if (r && (mine(r.attacker) || mine(r.defender))) {
        setRecap(r)
        onHold(true)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  const closeRecap = () => {
    setRecap(null)
    onHold(false)
  }

  // Coach
  const hint = useMemo(
    () => (coachOn && !banner && humanTurn && !needCurtain ? getCoachHint(state) : null),
    [coachOn, banner, humanTurn, needCurtain, state],
  )

  // Map overlays from the current flow step
  const mapStep = step && step.kind === 'choose' && (step.param.kind === 'clearing' || step.param.kind === 'location') ? step : null
  const mover = overview.faction ?? state.turn.faction
  const hasSympathy = (id: number) => state.clearings[id - 1]!.tokens.some((t) => t.type === 'sympathy')
  const woodInfo = useMemo(() => {
    if (!flow || !mapStep || flow.actionType !== 'build' || overview.faction !== 'marquise' || !flowEntry?.preview) return null
    const paths = flowEntry.preview.connectedWoodPaths
    const ids = [...new Set(paths.flatMap((p) => p.path))]
    return {
      byTarget: new Map(paths.map((p) => [p.clearingId, p.wood])),
      roads: roadsWithin(ids),
      sources: ids.filter((id) => state.clearings[id - 1]!.tokens.some((t) => t.type === 'wood')),
    }
  }, [flow, mapStep, overview.faction, flowEntry, state])

  const targets: MapTarget[] = []
  const arrows: MapArrow[] = []
  const selected: number[] = []
  if (flow && step && step.kind !== 'empty') {
    const picks = step.picks
    const vbLoc = state.vagabond?.location ?? null
    const origin: Loc | null =
      flow.actionType === 'slip' || (flow.actionType === 'move' && mover === 'vagabond')
        ? vbLoc
          ? vbLoc.kind === 'clearing'
            ? { kind: 'clearing', id: vbLoc.id }
            : { kind: 'forest', id: vbLoc.id }
          : null
        : picks.from && Number(picks.from) > 0
          ? { kind: 'clearing', id: Number(picks.from) }
          : null
    if (origin && origin.kind === 'clearing' && flow.actionType === 'move') selected.push(origin.id)
    // Show where an already-picked (or only possible) clearing is, e.g. the Eyrie's first Roost.
    if (picks.clearingId && Number(picks.clearingId) > 0) selected.push(Number(picks.clearingId))
    if (mapStep) {
      const vp = flowEntry?.preview ? flowEntry.preview.vpRange : null
      for (const o of mapStep.options) {
        const [k, raw] = mapStep.param.kind === 'location' ? o.split(':') : ['c', o]
        const isForest = k === 'f'
        const pips: Pip[] = []
        if (!isForest) {
          const id = Number(raw)
          if (woodInfo) pips.push({ text: String(woodInfo.byTarget.get(id) ?? 0), tone: 'wood' })
          if (flow.actionType === 'revolt' && vp && vp[1] > 0) pips.push({ text: `+${vp[1]}★`, tone: 'gold' })
          const entering = flow.actionType === 'move' || flow.actionType === 'slip' ? mapStep.param.key === 'to' : flow.actionType === 'battle'
          if (entering && mover !== 'alliance' && state.alliance && hasSympathy(id)) pips.push({ text: 'Outrage!', tone: 'red' })
          if (flow.actionType === 'explore' || (flow.actionType === 'slip' && state.clearings[id - 1]!.ruin))
            pips.push({ text: 'Ruins', tone: 'blue' })
        }
        targets.push({ kind: isForest ? 'forest' : 'clearing', id: raw!, pips })
        if (origin && (mapStep.param.key === 'to' || flow.actionType === 'slip'))
          arrows.push({ from: origin, to: isForest ? { kind: 'forest', id: raw! } : { kind: 'clearing', id: Number(raw) } })
      }
    } else if (origin && picks.to && (flow.actionType === 'move' || flow.actionType === 'slip')) {
      arrows.push({ from: origin, to: { kind: 'clearing', id: Number(picks.to) }, strong: true })
    }
  }
  const pulseIds = [...(tempPulse ?? []), ...(highlight ?? [])]

  const verdictKey = flow
    ? flow.key.startsWith('build:') || flow.key === 'march' || flow.key === 'spread'
      ? flow.key
      : flow.actionType
    : undefined

  const onClearing = (id: number) => {
    if (mapStep) {
      const val = mapStep.param.kind === 'location' ? `c:${id}` : String(id)
      if (mapStep.options.includes(val)) return onPick(mapStep.param, val)
      let text = 'Not a target'
      let ok = false
      try {
        const v = explainClearing(state, id, verdictKey).actionVerdict
        if (v) {
          ok = v.ok
          text = v.text
        }
      } catch {
        /* setup states have no verdicts */
      }
      if (mapStep.param.key === 'to' && step && step.kind === 'choose' && step.picks.from) {
        ok = false
        text = clearingDef(id).neighbors.includes(Number(step.picks.from)) ? text : `Not next to ${step.picks.from}`
      } else if (ok) {
        ok = false
        text = 'Pick a glowing spot'
      }
      setVerdict({ clearingId: id, text, ok })
      return
    }
    if (flow) return
    setInspect(id)
  }
  const onForest = (fid: string) => {
    if (mapStep && mapStep.param.kind === 'location' && mapStep.options.includes(`f:${fid}`))
      onPick(mapStep.param, `f:${fid}`)
  }

  const startWith = (e: ActionOverviewEntry, picks: Record<string, string>) => {
    setInspect(null)
    setPanel(null)
    advance(startFlow(e, picks))
  }

  const onPlayCard = (id: number) => {
    const es = entries.filter((e) => e.available && e.actions.some((a) => 'cardId' in a && a.cardId === id))
    if (es.length === 1) {
      startWith(es[0]!, { cardId: String(id) })
      return
    }
    setCardMenu({ id, entries: es })
  }

  const handFaction: Faction | null = online
    ? (handPick ?? me ?? state.order[0] ?? null)
    : privacy
      ? viewer
      : (handPick ?? viewer ?? (humanTurn ? decider : null) ?? humans[0] ?? state.order[0] ?? null)
  const pickableHands = online || !privacy

  const openBoard = (f: Faction) => {
    setBoardFaction(f)
    setPanel('board')
  }

  const panelContent = (p: Panel) => {
    if (p === 'hand')
      return (
        <>
          {cardMenu && (
            <div className="card-menu">
              <span>Play this card:</span>
              {cardMenu.entries.map((e) => (
                <button key={e.key} type="button" className="btn btn-primary sm" onClick={() => startWith(e, { cardId: String(cardMenu.id) })}>
                  {e.shortLabel}
                </button>
              ))}
              <button type="button" className="icon-btn sm" aria-label="Close" onClick={() => setCardMenu(null)}>
                <Glyph name="close" size={16} />
              </button>
            </div>
          )}
          <HandPanel
            state={state}
            faction={handFaction}
            legal={humanTurn && handFaction === decider ? legal : []}
            canSee={canSee}
            factions={pickableHands ? state.order : []}
            onPickFaction={pickableHands ? setHandPick : undefined}
            onPlayCard={humanTurn && handFaction === decider ? onPlayCard : undefined}
            names={names}
            me={me}
            revealedFor={revealedFor}
          />
        </>
      )
    if (p === 'board')
      return <FactionBoard state={state} faction={boardFaction} onPick={setBoardFaction} canSee={canSee} names={names} />
    return <SupplyPanel state={state} legal={humanTurn ? legal : []} onAction={act} names={names} />
  }

  // ---------------------------------------------------------------- dock content
  const phaseText = state.battle
    ? 'Battle'
    : state.prompts.length
      ? promptTitle(state.prompts[0]!).replace(/[!.]+$/, '')
      : cap(state.turn.phase)
  let dock: ReactNode
  if (state.winner) dock = <p className="waiting">Game over!</p>
  else if (!decider) dock = <p className="waiting">Setting up the woodland…</p>
  else if (online && deciderAuto && (!isAuto(decider) || !online.amDriver)) {
    const vacant = online.vacant.includes(decider)
    const bot = isAuto(decider)
    dock = (
      <div className="wait-bar" role="status" style={{ ['--fc' as string]: FACTION_COLOR[decider] }}>
        <Meeple faction={decider} size={30} />
        <span className="bot-text">
          <b>
            {vacant
              ? `Waiting for a player to take the ${FACTION_SHORT[decider]} seat…`
              : bot
                ? `${names[decider]} thinking…`
                : state.prompts.length && !state.battle
                  ? `Waiting for ${names[decider]} (${phaseText})…`
                  : `Waiting for ${names[decider]} · ${FACTION_SHORT[decider]} ${phaseText}…`}
          </b>
          <small>
            {vacant
              ? online.isHost
                ? 'Open the menu to set this seat to Bot, or share the invite.'
                : 'Share the invite link so they can rejoin.'
              : 'You can explore the map, your hand and the boards meanwhile.'}
          </small>
        </span>
        <span className="wait-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      </div>
    )
  } else if (deciderAuto)
    dock = (
      <div className="bot-banner" role="status">
        <Meeple faction={decider} size={30} />
        <span className="bot-text">
          <b>{names[decider]}</b>
          <small>{botPaused ? 'Paused' : 'is playing…'}</small>
        </span>
        <button
          type="button"
          className={`icon-btn${botPaused ? ' is-on' : ''}`}
          onClick={() => onBotPaused(!botPaused)}
          aria-label={botPaused ? 'Resume bots' : 'Pause bots'}
        >
          <Glyph name={botPaused ? 'play' : 'pause'} size={18} />
        </button>
        <button
          type="button"
          className={`icon-btn${botFast ? ' is-on' : ''}`}
          onClick={() => onBotFast(!botFast)}
          aria-label={botFast ? 'Normal speed' : 'Fast bots'}
          aria-pressed={botFast}
        >
          <Glyph name="fast" size={18} />
        </button>
      </div>
    )
  else if (needCurtain) dock = <p className="waiting">Pass the phone…</p>
  else if (state.battle) dock = <p className="waiting">⚔ Battle! Answer on the battle card.</p>
  else if (state.prompts.length && !MAP_PROMPTS.has(state.prompts[0]!.kind))
    dock = <p className="waiting">{promptTitle(state.prompts[0]!)}</p>
  else
    dock = (
      <ActionDock
        state={state}
        overview={overview}
        flow={flow}
        step={step}
        names={names}
        lock={lock}
        onEntry={onEntry}
        onPick={onPick}
        onCancel={() => setFlowBox(null)}
        onConfirm={act}
        onBack={onBack}
        promptTitle={promptHead}
        vp={flowEntry?.preview && flow?.actionType !== 'battle' ? vpText(flowEntry.preview.vpRange) : null}
      />
    )

  const reacting = decider && decider !== state.turn.faction && !state.winner && state.phase !== 'setup'
  const deciderLabel = state.battle
    ? 'Battle!'
    : state.prompts.length && decider
      ? promptTitle(state.prompts[0]!)
      : cap(state.turn.phase)

  const prompt = humanTurn && !state.battle && state.prompts.length && !MAP_PROMPTS.has(state.prompts[0]!.kind) ? state.prompts[0]! : null
  const showReveal =
    !!state.revealed &&
    revealSeen !== state &&
    !needCurtain &&
    (online
      ? state.revealed.viewer === 'all' || state.revealed.viewer === me
      : state.revealed.viewer === 'all'
        ? humans.length > 0
        : !isAuto(state.revealed.viewer))
  const turnBanner =
    online && humanTurn && !state.winner ? (
      <div className={`turn-banner${reacting ? ' is-react' : ''}`} role="status">
        <Glyph name={reacting ? 'ambush' : 'play'} size={16} />
        {reacting ? 'Your reaction!' : 'Your turn'}
        <small>
          {FACTION_SHORT[decider!]} · {phaseText}
        </small>
      </div>
    ) : null

  const tabs: { id: Panel; label: string; icon: 'hand' | 'board' | 'supply'; badge?: number }[] = [
    { id: 'hand', label: 'Hand', icon: 'hand', badge: handFaction ? state.players[handFaction]?.hand.length : undefined },
    { id: 'board', label: 'Boards', icon: 'board' },
    { id: 'supply', label: 'Supply', icon: 'supply' },
  ]
  const activePanel: Panel = panel ?? 'hand'

  return (
    <main className={`game${isDesktop ? ' is-desktop' : ''}`} style={{ ['--turn' as string]: FACTION_COLOR[state.turn.faction] }}>
      <header className="hud">
        <div className="hud-row">
          <div
            className={`decider${reacting ? ' is-reacting' : ''}`}
            style={{ ['--fc' as string]: decider ? FACTION_COLOR[decider] : '#7a4a2a' }}
            aria-live="polite"
          >
            {decider ? <Meeple faction={decider} size={30} /> : <Glyph name="forest" size={26} />}
            <span className="decider-text">
              <b>
                {decider ? names[decider] : state.winner ? 'Game over' : 'Setup'}
                {online && decider && decider === me ? ' (You)' : ''}
              </b>
              <small>
                {decider ? FACTION_SHORT[decider] : ''}
                {decider ? ' · ' : ''}
                {reacting ? `${deciderLabel}` : deciderLabel}
                {decider && isAuto(decider) ? ' · Bot' : ''}
              </small>
            </span>
            {reacting && <span className="react-badge">React!</span>}
          </div>
          {online && <ConnPill status={online.status} code={online.code} />}
          <div className="hud-btns">
            <button type="button" className="icon-btn" onClick={onUndo} disabled={!canUndo} aria-label={props.undoLabel ?? 'Undo'}>
              <Glyph name="undo" size={20} />
            </button>
            {!banner && (
              <button
                type="button"
                className={`icon-btn${coachOn ? ' is-on' : ''}`}
                onClick={onToggleCoach}
                aria-label={coachOn ? 'Hide coach' : 'Show coach'}
                aria-pressed={coachOn}
              >
                <Glyph name="coach" size={20} />
              </button>
            )}
            <button type="button" className="icon-btn" onClick={() => setMenu(true)} aria-label="Menu">
              <Glyph name="menu" size={20} />
            </button>
          </div>
        </div>
        <div className="hud-row">
          <PhaseRibbon phase={state.phase} />
          <ScoreStrip state={state} decider={decider} onPick={openBoard} names={names} me={me} />
        </div>
      </header>

      {banner}
      {hint && (
        <div className="coach" role="status" aria-label="Coach hint">
          <Glyph name="coach" size={22} />
          <div className="coach-text">
            <b>{hint.headline}</b>
            <span>{hint.shortWhy}</span>
          </div>
          {hint.warning && <span className="warn-badge red coach-warn">{hint.warning}</span>}
          <div className="coach-btns">
            <button
              type="button"
              className="btn sm"
              onClick={() => setTempPulse(hint.highlightClearingIds.length ? hint.highlightClearingIds : null)}
              disabled={!hint.highlightClearingIds.length}
            >
              <Glyph name="eye" size={16} /> Show
            </button>
            <button
              type="button"
              className="btn btn-primary sm"
              onClick={() => hint.suggestedAction && act(hint.suggestedAction)}
              disabled={!hint.suggestedAction}
            >
              Do it
            </button>
          </div>
        </div>
      )}

      <section className="map-area" aria-label="Map">
        <WoodlandMap
          state={state}
          targets={targets}
          selected={selected}
          pulse={pulseIds}
          arrows={arrows}
          woodPath={woodInfo ? { roads: woodInfo.roads, sources: woodInfo.sources } : null}
          popups={popups}
          verdict={verdict}
          onClearing={onClearing}
          onForest={onForest}
        />
        <div className="toasts" aria-live="polite">
          {toasts.map((t) => (
            <span key={t.key} className="toast" style={{ ['--fc' as string]: t.faction ? FACTION_COLOR[t.faction] : '#7a4a2a' }}>
              {t.faction && <Meeple faction={t.faction} size={18} />}
              {t.text}
            </span>
          ))}
          {errorToast && <span className="toast err">{errorToast}</span>}
        </div>
      </section>

      {isDesktop ? (
        <aside className="side">
          <section className="dock" aria-label="Action dock">
            {turnBanner}
            {dock}
          </section>
          <div className="side-tabs" role="tablist">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activePanel === t.id}
                className={activePanel === t.id ? 'is-on' : ''}
                onClick={() => setPanel(t.id)}
              >
                <Glyph name={t.icon} size={18} /> {t.label}
                {t.badge !== undefined && <span className="count-pill">{t.badge}</span>}
              </button>
            ))}
          </div>
          <div className="side-body">
            {inspect !== null ? (
              <>
                <div className="side-insp-head">
                  <b>Clearing {inspect}</b>
                  <button type="button" className="icon-btn sm" onClick={() => setInspect(null)} aria-label="Close inspector">
                    <Glyph name="close" size={16} />
                  </button>
                </div>
                <ClearingInspector state={state} id={inspect} entries={humanTurn ? entries : []} onStart={startWith} names={names} />
              </>
            ) : (
              panelContent(activePanel)
            )}
          </div>
        </aside>
      ) : (
        <>
          <section className="dock" aria-label="Action dock">
            {turnBanner}
            {dock}
          </section>
          <nav className="tabbar" aria-label="Drawers">
            {tabs.map((t) => (
              <button key={t.id} type="button" onClick={() => setPanel(t.id)} aria-haspopup="dialog">
                <Glyph name={t.icon} size={22} />
                <span>{t.label}</span>
                {t.badge !== undefined && (
                  <span className="count-pill">
                    {t.badge}
                    <span className="sr-only"> cards</span>
                  </span>
                )}
              </button>
            ))}
          </nav>
          {panel && (
            <Sheet title={panel === 'hand' ? 'Hand' : panel === 'board' ? 'Faction Boards' : 'Supply & Effects'} onClose={() => setPanel(null)}>
              {panelContent(panel)}
            </Sheet>
          )}
          {inspect !== null && (
            <Sheet title={`Clearing ${inspect}`} onClose={() => setInspect(null)}>
              <ClearingInspector state={state} id={inspect} entries={humanTurn ? entries : []} onStart={startWith} names={names} />
            </Sheet>
          )}
        </>
      )}

      {state.battle && !needCurtain && (
        <BattleModal
          key={`${state.battle.clearingId}-${state.turnNumber}`}
          state={state}
          names={names}
          isAuto={isAuto}
          canDecide={online ? mine : undefined}
          onAction={act}
        />
      )}
      {recap && !state.battle && !needCurtain && <RecapModal key={recap.key} recap={recap} names={names} onClose={closeRecap} />}
      {prompt && !needCurtain && !recap && (
        <PromptModal key={`${prompt.kind}-${state.log.length}`} state={state} prompt={prompt} legal={legal} names={names} onAction={act} />
      )}
      {showReveal && !recap && <RevealModal state={state} names={names} onClose={() => setRevealSeen(state)} />}

      {needCurtain && decider && (
        <div className="curtain" role="dialog" aria-modal="true" aria-label="Pass the phone">
          <div className="curtain-card" style={{ ['--fc' as string]: FACTION_COLOR[decider] }}>
            <Meeple faction={decider} size={84} />
            <h2>Pass to {names[decider]}</h2>
            <p>
              {FACTION_NAME[decider]}
              {reacting ? ` · ${deciderLabel}` : ''}
            </p>
            <p className="tiny-note">Hands stay hidden until you’re ready.</p>
            <button type="button" className="btn btn-primary big" onClick={() => setViewer(decider)}>
              I’m Ready
            </button>
          </div>
        </div>
      )}

      {menu && (
        <Sheet title="Menu" onClose={() => setMenu(false)}>
          <div className="menu-list">
            {online && (
              <div className="room-menu" aria-label="Online room">
                <div className="room-menu-head">
                  <span className="room-menu-code">
                    <small>Room</small>
                    <b>{online.code}</b>
                  </span>
                  <ConnPill status={online.status} code={online.code} wide />
                </div>
                <button type="button" className="menu-item" onClick={online.onShare}>
                  <Glyph name="hand" size={22} /> Copy Invite Link
                  <span className="switch-txt" role="status">
                    {online.shareNote ?? ''}
                  </span>
                </button>
                {online.isHost && online.onBackToLobby && (
                  <button
                    type="button"
                    className="menu-item"
                    onClick={() => {
                      setMenu(false)
                      online.onBackToLobby!()
                    }}
                  >
                    <Glyph name="back" size={22} /> Back to Lobby <span className="switch-txt">everyone</span>
                  </button>
                )}
              </div>
            )}
            {!banner && (
              <button type="button" className="menu-item" onClick={onToggleCoach} aria-pressed={coachOn}>
                <Glyph name="coach" size={22} /> Coach hints <span className="switch-txt">{coachOn ? 'On' : 'Off'}</span>
              </button>
            )}
            {props.onTogglePrivacy && !online && (
              <button type="button" className="menu-item" onClick={props.onTogglePrivacy} aria-pressed={!privacy}>
                <Glyph name="eye" size={22} /> Open-hand learning <span className="switch-txt">{privacy ? 'Off' : 'On'}</span>
              </button>
            )}
            {(!online || online.amDriver) && (
              <>
                <button type="button" className="menu-item" onClick={() => onBotFast(!botFast)} aria-pressed={botFast}>
                  <Glyph name="fast" size={22} /> Fast bots <span className="switch-txt">{botFast ? 'On' : 'Off'}</span>
                </button>
                <button type="button" className="menu-item" onClick={() => onBotPaused(!botPaused)} aria-pressed={botPaused}>
                  <Glyph name="pause" size={22} /> Pause bots <span className="switch-txt">{botPaused ? 'On' : 'Off'}</span>
                </button>
              </>
            )}
            {online && online.isHost &&
              online.vacant.map((f) => (
                <button key={f} type="button" className="menu-item" onClick={() => props.onSeatBot?.(f)}>
                  <Glyph name="bot" size={22} /> Bot plays {FACTION_SHORT[f]} <span className="switch-txt">until they rejoin</span>
                </button>
              ))}
            {online ? (
              <>
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    setMenu(false)
                    online.onHomeKeep()
                  }}
                >
                  <Glyph name="home" size={22} /> Home <span className="switch-txt">stay in room</span>
                </button>
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    setMenu(false)
                    online.onLeave()
                  }}
                >
                  <Glyph name="close" size={22} /> Leave Room
                </button>
              </>
            ) : (
              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  setMenu(false)
                  props.onHome()
                }}
              >
                <Glyph name="home" size={22} /> Home <span className="switch-txt">saved</span>
              </button>
            )}
          </div>
        </Sheet>
      )}

      {state.winner && !props.hideVictory && (
        <VictoryScreen
          state={state}
          names={names}
          onPlayAgain={props.onPlayAgain}
          onSetup={props.onSetup ?? props.onHome}
          setupLabel={online ? 'Home' : undefined}
        />
      )}
    </main>
  )
}
