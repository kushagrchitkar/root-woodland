/**
 * Tactile battle modal: attacker vs defender, Ambush windows, animated 2d4
 * dice with High/Low arrows (flipped for Guerrilla War), modifiers and hits.
 */
import { useEffect, useState, type ReactNode } from 'react'
import {
  battlePreview,
  battleStrength,
  card,
  clearingDef,
  getLegalActions,
  type Action,
  type Faction,
  type GameEvent,
  type GameState,
  type HitPick,
} from '../engine'
import { RootCard } from './Cards'
import { Glyph, Icon, ItemTile, Meeple, SuitIcon } from './icons'
import { FACTION_COLOR, FACTION_INK, FACTION_SHORT, ITEM_NAME, SUIT_NAME, cap } from './theme'

export interface BattleRecap {
  key: string
  attacker: Faction
  defender: Faction
  clearingId: number
  dice: [number, number]
  atkRolled: number
  guerrilla: boolean
  labels: string[]
  result: string | null
}

export function buildRecap(state: GameState, serial: number): BattleRecap | null {
  const ev = state.lastEvents
  const dice = ev.find((e) => e.type === 'dice')
  if (!dice || !dice.faction || !dice.target || dice.clearingId === undefined) return null
  const parts = (dice.detail ?? '0,0').split(',').map(Number) as [number, number]
  const over = ev.find((e) => e.type === 'battle' && e.label === 'Battle over')
  const labels = ev
    .filter((e) => ['ambush', 'hit', 'vp', 'remove', 'outrage', 'effect'].includes(e.type))
    .map((e) => e.label)
  return {
    key: `recap-${serial}`,
    attacker: dice.faction,
    defender: dice.target,
    clearingId: dice.clearingId,
    dice: parts,
    atkRolled: dice.amount ?? 0,
    guerrilla: dice.label.includes('Guerrilla'),
    labels: [...new Set(labels)].slice(0, 8),
    result: over?.detail ?? null,
  }
}

function D4({ value, rolling, tone }: { value: number; rolling: boolean; tone: 'high' | 'low' }) {
  return (
    <span className={`d4 ${tone}${rolling ? ' is-rolling' : ''}`} role="img" aria-label={rolling ? 'Rolling' : `Die shows ${value}`}>
      <svg viewBox="0 0 60 56" width="58" height="54" aria-hidden="true">
        <path d="M30 3 L57 52 H3 Z" fill="#fbf3df" stroke="#2b2118" strokeWidth="3" strokeLinejoin="round" />
        <path d="M30 3 L30 52 M30 3 L14 52 M30 3 L46 52" stroke="#2b2118" strokeWidth="1" opacity="0.15" />
        <text x="30" y="44" textAnchor="middle" fontSize="24" fontWeight="900" fill="#2b2118">
          {rolling ? '?' : value}
        </text>
      </svg>
    </span>
  )
}

function DiceTray({
  dice,
  guerrilla,
  attacker,
  defender,
  rolling,
  capNote,
}: {
  dice: [number, number]
  guerrilla: boolean
  attacker: Faction
  defender: Faction
  rolling: boolean
  capNote: string | null
}) {
  const high = Math.max(...dice)
  const low = Math.min(...dice)
  const highTo = guerrilla ? defender : attacker
  const lowTo = guerrilla ? attacker : defender
  return (
    <div className="dice-tray">
      <div className="dice-col">
        <D4 value={high} rolling={rolling} tone="high" />
        {!rolling && (
          <span className="die-arrow" style={{ color: FACTION_INK[highTo] }}>
            High <Glyph name="endPhase" size={14} /> <Meeple faction={highTo} size={18} /> {FACTION_SHORT[highTo]}
          </span>
        )}
      </div>
      <div className="dice-col">
        <D4 value={low} rolling={rolling} tone="low" />
        {!rolling && (
          <span className="die-arrow" style={{ color: FACTION_INK[lowTo] }}>
            Low <Glyph name="endPhase" size={14} /> <Meeple faction={lowTo} size={18} /> {FACTION_SHORT[lowTo]}
          </span>
        )}
      </div>
      {!rolling && guerrilla && <span className="tag tag-green flip">Guerrilla War! Dice flipped</span>}
      {!rolling && capNote && <span className="cap-note">{capNote}</span>}
    </div>
  )
}

function Side({ f, warriors, role, names }: { f: Faction; warriors: number; role: string; names: Record<Faction, string> }) {
  return (
    <div className="vs-side" style={{ ['--fc' as string]: FACTION_COLOR[f] }}>
      <Meeple faction={f} size={44} />
      <b>{names[f]}</b>
      <small>{role}</small>
      {warriors >= 0 && <span className="vs-count">{f === 'vagabond' ? 'Pawn' : `${warriors} warriors`}</span>}
    </div>
  )
}

function pickLabel(s: GameState, p: HitPick): ReactNode {
  if (p.kind === 'item') {
    const it = s.vagabond?.items[p.index]
    if (!it) return 'Item'
    return (
      <>
        <ItemTile item={it.type} state={it.exhausted ? 'exhausted' : 'ready'} size={30} />
        <span>{ITEM_NAME[it.type]}</span>
      </>
    )
  }
  const type = p.kind === 'building' ? p.building : p.token
  return (
    <>
      <Icon name={type} size={26} />
      <span>{cap(type)}</span>
    </>
  )
}

export interface BattleModalProps {
  state: GameState
  names: Record<Faction, string>
  isAuto: (f: Faction) => boolean
  onAction: (a: Action) => void
}

export function BattleModal({ state, names, isAuto, onAction }: BattleModalProps) {
  const b = state.battle!
  const decider =
    b.step === 'ambush' || b.step === 'defenderModifiers'
      ? b.defender
      : b.step === 'assignHits'
        ? (b.pendingHits[0]?.taker ?? b.attacker)
        : b.attacker
  const auto = isAuto(decider)
  const legal = auto ? [] : getLegalActions(state)
  const diceKey = b.dice ? `${b.clearingId}-${b.dice.join('')}-${state.turnNumber}-${state.log.length}` : null
  const [revealed, setRevealed] = useState<string | null>(null)
  const [rolling, setRolling] = useState(false)
  const humanSide = !isAuto(b.attacker) || !isAuto(b.defender)
  const needRoll = !!diceKey && revealed !== diceKey && humanSide && !auto && !rolling
  const [mods, setMods] = useState({ armorers: false, sappers: false, brutalTactics: false })
  useEffect(() => setMods({ armorers: false, sappers: false, brutalTactics: false }), [b.step])

  const roll = () => {
    setRolling(true)
    window.setTimeout(() => {
      setRolling(false)
      setRevealed(diceKey)
    }, 650)
  }
  const def = clearingDef(b.clearingId)
  const c = state.clearings[b.clearingId - 1]!
  const preview = battlePreview(state, b.attacker, b.clearingId, b.defender)
  const labels = [...new Set([...b.bonusLabels, ...preview.bonusLabels.filter((l) => l.includes('ready') || l.includes('Sappers'))])]
  const atkRaw = b.dice ? (b.defender === 'alliance' ? Math.min(...b.dice) : Math.max(...b.dice)) : 0
  const capNote =
    b.dice && b.attackerRolled < atkRaw
      ? `Rolled ${atkRaw}, capped at ${b.attackerRolled} warrior${b.attackerRolled === 1 ? '' : 's'}`
      : null

  let panel: ReactNode = null
  if (auto) {
    panel = (
      <p className="waiting">
        <Meeple faction={decider} size={22} /> {names[decider]} is deciding…
      </p>
    )
  } else if (needRoll || rolling) {
    panel = (
      <button type="button" className="btn btn-primary wide big" onClick={roll} disabled={rolling}>
        <Glyph name="dice" size={22} /> {rolling ? 'Rolling…' : 'Roll Dice'}
      </button>
    )
  } else if (b.step === 'ambush' || b.step === 'counterAmbush') {
    const type = b.step
    const cards = legal.filter((a): a is Extract<Action, { type: typeof type }> => a.type === type && a.cardId !== null)
    panel = (
      <div className="battle-choice">
        <p className="choice-title">
          <Glyph name="ambush" size={20} /> {type === 'ambush' ? 'Spring an Ambush? (2 hits first)' : 'Cancel their Ambush?'}
        </p>
        <div className="card-row">
          {cards.map((a) => (
            <RootCard key={a.cardId!} id={a.cardId!} size="mini" playable onClick={() => onAction(a)} />
          ))}
        </div>
        <button type="button" className="btn wide" onClick={() => onAction({ type, cardId: null })}>
          {type === 'ambush' ? (
            <>
              <Glyph name="dice" size={18} /> No Ambush · Roll
            </>
          ) : (
            'Take the Ambush'
          )}
        </button>
      </div>
    )
  } else if (b.step === 'attackerModifiers' || b.step === 'defenderModifiers') {
    const opts = legal.filter((a): a is Extract<Action, { type: 'battleModifiers' }> => a.type === 'battleModifiers')
    const can = {
      armorers: opts.some((o) => o.armorers),
      sappers: opts.some((o) => o.sappers),
      brutalTactics: opts.some((o) => o.brutalTactics),
    }
    const toggle = (k: keyof typeof mods, label: string, sub: string) =>
      can[k] ? (
        <button
          key={k}
          type="button"
          className={`opt-chip${mods[k] ? ' is-on' : ''}`}
          aria-pressed={mods[k]}
          onClick={() => setMods((m) => ({ ...m, [k]: !m[k] }))}
        >
          <Glyph name="effect" size={20} />
          <span className="opt-text">
            <span>{label}</span>
            <small>{sub}</small>
          </span>
        </button>
      ) : null
    panel = (
      <div className="battle-choice">
        <p className="choice-title">
          <Glyph name="effect" size={20} /> Battle cards
        </p>
        <div className="opt-row">
          {toggle('armorers', 'Armorers', 'Ignore rolled hits')}
          {toggle('sappers', 'Sappers', '+1 hit (discard)')}
          {toggle('brutalTactics', 'Brutal Tactics', '+1 hit, foe +1★')}
        </div>
        <button
          type="button"
          className="btn btn-primary wide"
          onClick={() => onAction({ type: 'battleModifiers', ...mods })}
        >
          <Glyph name="check" size={18} /> Lock in hits
        </button>
      </div>
    )
  } else if (b.step === 'assignHits') {
    const ph = b.pendingHits[0]
    // Choices that look identical (same item types in the same condition) are the same choice for a player.
    const seen = new Set<string>()
    const opts = legal
      .filter((a): a is Extract<Action, { type: 'assignHits' }> => a.type === 'assignHits')
      .filter((a) => {
        const sig = a.picks
          .map((p) => {
            if (p.kind !== 'item') return p.kind === 'building' ? p.building : p.token
            const it = state.vagabond?.items[p.index]
            return it ? `${it.type}:${it.exhausted ? 'x' : ''}${it.damaged ? 'd' : ''}` : `i${p.index}`
          })
          .sort()
          .join('+')
        if (seen.has(sig)) return false
        seen.add(sig)
        return true
      })
    panel = (
      <div className="battle-choice">
        <p className="choice-title">
          <Glyph name="hit" size={20} /> {names[ph?.taker ?? decider]}: take {ph?.count ?? 0} hit{ph?.count === 1 ? '' : 's'} — choose what to lose
        </p>
        <div className="opt-col">
          {opts.map((a, i) => {
            const scoring = a.picks.filter((p) => p.kind !== 'item').length
            return (
              <button key={i} type="button" className="opt-chip wide" onClick={() => onAction(a)}>
                {a.picks.map((p, j) => (
                  <span key={j} className="pick-piece">
                    {pickLabel(state, p)}
                  </span>
                ))}
                {scoring > 0 && ph && (
                  <span className="vp-badge">
                    +{scoring}★ {FACTION_SHORT[ph.dealer]}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div className="modal-backdrop battle-backdrop">
      <section className="modal battle-modal" role="dialog" aria-modal="true" aria-label="Battle">
        <header className="modal-head battle-head">
          <Glyph name="battle" size={22} />
          <h2>Battle in clearing {b.clearingId}</h2>
          <SuitIcon suit={def.suit} size={24} badge />
        </header>
        <div className="vs">
          <Side f={b.attacker} warriors={c.warriors[b.attacker]} role="Attacker" names={names} />
          <span className="vs-mark">VS</span>
          <Side f={b.defender} warriors={c.warriors[b.defender]} role="Defender" names={names} />
        </div>
        <div className="mod-row">
          {b.defender === 'alliance' && <span className="tag tag-green">Guerrilla War!</span>}
          {labels.map((l) => (
            <span key={l} className="tag tag-gold">
              {l}
            </span>
          ))}
          {b.ambushCard !== null && <span className="tag tag-red">{SUIT_NAME[card(b.ambushCard).suit]} Ambush!</span>}
          {b.counterAmbushCard !== null && <span className="tag tag-teal">Counter-Ambush</span>}
          <span className="tag">
            Max hits {Math.min(3, battleStrength(state, b.attacker, b.clearingId))} vs{' '}
            {Math.min(3, battleStrength(state, b.defender, b.clearingId))}
          </span>
        </div>
        {b.dice && (needRoll ? null : (
          <DiceTray
            dice={b.dice}
            guerrilla={b.defender === 'alliance'}
            attacker={b.attacker}
            defender={b.defender}
            rolling={rolling}
            capNote={capNote}
          />
        ))}
        {b.dice && !needRoll && !rolling && (
          <p className="hits-line">
            <Meeple faction={b.attacker} size={18} /> deals <b>{b.attackerHits || b.attackerRolled + b.attackerBonus}</b> ·{' '}
            <Meeple faction={b.defender} size={18} /> deals <b>{b.defenderHits || b.defenderRolled + b.defenderBonus}</b>
          </p>
        )}
        {panel}
      </section>
    </div>
  )
}

export function RecapModal({
  recap,
  names,
  onClose,
}: {
  recap: BattleRecap
  names: Record<Faction, string>
  onClose: () => void
}) {
  const [stage, setStage] = useState<'ready' | 'rolling' | 'shown'>('ready')
  const def = clearingDef(recap.clearingId)
  const atkRaw = recap.guerrilla ? Math.min(...recap.dice) : Math.max(...recap.dice)
  const capNote =
    recap.atkRolled < atkRaw
      ? `Rolled ${atkRaw}, capped at ${recap.atkRolled} warrior${recap.atkRolled === 1 ? '' : 's'}`
      : null
  const roll = () => {
    setStage('rolling')
    window.setTimeout(() => setStage('shown'), 650)
  }
  const [aHits, dHits] = (recap.result ?? '').split(' vs ')
  return (
    <div className="modal-backdrop battle-backdrop">
      <section className="modal battle-modal" role="dialog" aria-modal="true" aria-label="Battle result">
        <header className="modal-head battle-head">
          <Glyph name="battle" size={22} />
          <h2>Battle in clearing {recap.clearingId}</h2>
          <SuitIcon suit={def.suit} size={24} badge />
        </header>
        <div className="vs">
          <Side f={recap.attacker} warriors={-1} role="Attacker" names={names} />
          <span className="vs-mark">VS</span>
          <Side f={recap.defender} warriors={-1} role="Defender" names={names} />
        </div>
        {stage === 'ready' ? (
          <button type="button" className="btn btn-primary wide big" onClick={roll}>
            <Glyph name="dice" size={22} /> Roll Dice
          </button>
        ) : (
          <DiceTray
            dice={recap.dice}
            guerrilla={recap.guerrilla}
            attacker={recap.attacker}
            defender={recap.defender}
            rolling={stage === 'rolling'}
            capNote={capNote}
          />
        )}
        {stage === 'shown' && (
          <>
            {recap.result && (
              <p className="hits-line">
                <Meeple faction={recap.attacker} size={18} /> dealt <b>{aHits}</b> · <Meeple faction={recap.defender} size={18} /> dealt{' '}
                <b>{dHits}</b>
              </p>
            )}
            <div className="mod-row">
              {recap.labels.map((l) => (
                <span key={l} className="tag tag-gold">
                  {l}
                </span>
              ))}
            </div>
            <button type="button" className="btn btn-primary wide" onClick={onClose}>
              Continue
            </button>
          </>
        )}
      </section>
    </div>
  )
}

export function eventsMention(events: GameEvent[], type: GameEvent['type']): boolean {
  return events.some((e) => e.type === type)
}
