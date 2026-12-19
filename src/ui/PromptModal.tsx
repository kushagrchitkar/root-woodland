/**
 * Reaction prompts and setup choices: Leader & Character cards, discards,
 * Outrage, Field Hospitals, plus the revealed-hand (Codebreakers) peek.
 */
import { useState, type ReactNode } from 'react'
import {
  card,
  factionData,
  suitOf,
  type Action,
  type EyrieLeader,
  type Faction,
  type GameState,
  type Prompt,
  type VagabondCharacter,
} from '../engine'
import { RootCard } from './Cards'
import { Glyph, ItemIcon, ItemTile, Meeple, SuitIcon } from './icons'
import { FACTION_SHORT, ITEM_NAME, SUIT_NAME, cap } from './theme'

const { LEADERS, LEADER_TEXT, LEADER_VIZIERS, CHARACTERS, CHARACTER_TEXT, VAGABOND_START_ITEMS, TRACK_ITEMS, HAND_LIMIT } =
  factionData

/** Prompts answered on the map / dock rather than in a modal. */
export const MAP_PROMPTS = new Set<Prompt['kind']>([
  'setupKeep',
  'setupBuilding',
  'setupEyrieCorner',
  'setupForest',
  'emergencyRoost',
  'woodPlacement',
])

export function promptTitle(p: Prompt): string {
  switch (p.kind) {
    case 'setupKeep':
      return 'Place the Keep in a corner'
    case 'setupBuilding':
      return `Place a ${cap(p.building)}`
    case 'setupEyrieCorner':
      return 'Place the first Roost'
    case 'setupForest':
      return 'Pick a starting forest'
    case 'emergencyRoost':
      return 'Emergency Roost'
    case 'woodPlacement':
      return 'Pick a Sawmill for Wood'
    case 'chooseLeader':
      return p.reason === 'turmoil' ? 'Turmoil! Pick a new leader' : 'Choose your Eyrie leader'
    case 'setupCharacter':
      return 'Choose your Vagabond'
    case 'discardHand':
      return 'Discard down to 5'
    case 'discardItems':
      return 'Satchel too full'
    case 'outrage':
      return 'Outrage!'
    case 'fieldHospitals':
      return 'Field Hospitals'
  }
}

export interface PromptModalProps {
  state: GameState
  prompt: Prompt
  legal: Action[]
  names: Record<Faction, string>
  onAction: (a: Action) => void
}

function Shell({ title, faction, names, children, sub }: { title: string; faction: Faction; names: Record<Faction, string>; children: ReactNode; sub?: string }) {
  return (
    <div className="modal-backdrop">
      <section className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <Meeple faction={faction} size={30} />
          <div>
            <h2>{title}</h2>
            <small>
              {names[faction]} · {FACTION_SHORT[faction]}
              {sub ? ` · ${sub}` : ''}
            </small>
          </div>
        </header>
        {children}
      </section>
    </div>
  )
}

export function PromptModal({ state, prompt, legal, names, onAction }: PromptModalProps) {
  const [sel, setSel] = useState<number[]>([])
  const f = prompt.faction
  const title = promptTitle(prompt)
  const toggle = (x: number, max: number) =>
    setSel((s) => (s.includes(x) ? s.filter((y) => y !== x) : s.length < max ? [...s, x] : [...s.slice(1), x]))

  switch (prompt.kind) {
    case 'chooseLeader': {
      const ok = new Set(legal.filter((a) => a.type === 'chooseLeader').map((a) => (a as { leader: EyrieLeader }).leader))
      return (
        <Shell title={title} faction={f} names={names}>
          <div className="pick-grid">
            {LEADERS.map((l) => (
              <button
                key={l}
                type="button"
                className={`leader-card${ok.has(l) ? '' : ' is-dim'}`}
                disabled={!ok.has(l)}
                onClick={() => onAction({ type: 'chooseLeader', leader: l })}
              >
                <Glyph name="leader" size={30} />
                <b>{cap(l)}</b>
                <small>{LEADER_TEXT[l]}</small>
                <span className="viziers">
                  {LEADER_VIZIERS[l].map((c) => (
                    <span key={c} className="vizier-chip">
                      <SuitIcon suit="bird" size={14} badge /> {cap(c)}
                    </span>
                  ))}
                </span>
                {!ok.has(l) && <span className="lock-pill">Used</span>}
              </button>
            ))}
          </div>
        </Shell>
      )
    }
    case 'setupCharacter':
      return (
        <Shell title={title} faction={f} names={names}>
          <div className="pick-grid">
            {CHARACTERS.map((c: VagabondCharacter) => (
              <button key={c} type="button" className="leader-card" onClick={() => onAction({ type: 'setupCharacter', character: c })}>
                <Meeple faction="vagabond" size={36} />
                <b>{cap(c)}</b>
                <small>{CHARACTER_TEXT[c]}</small>
                <span className="viziers">
                  {VAGABOND_START_ITEMS[c].map((it, i) => (
                    <ItemIcon key={i} item={it} size={22} title={ITEM_NAME[it]} />
                  ))}
                </span>
              </button>
            ))}
          </div>
        </Shell>
      )
    case 'discardHand': {
      const hand = state.players[f]!.hand
      const need = hand.length - HAND_LIMIT
      return (
        <Shell title={title} faction={f} names={names} sub={`pick ${need}`}>
          <div className="hand-grid">
            {hand.map((id) => (
              <RootCard key={id} id={id} size="mini" selected={sel.includes(id)} onClick={() => toggle(id, need)} />
            ))}
          </div>
          <button
            type="button"
            className="btn btn-primary wide"
            disabled={sel.length !== need}
            onClick={() => onAction({ type: 'discardCards', cardIds: sel })}
          >
            Discard {sel.length}/{need}
          </button>
        </Shell>
      )
    }
    case 'discardItems': {
      const items = state.vagabond!.items
      const eligible = items.map((it, i) => ({ it, i })).filter(({ it }) => it.damaged || !TRACK_ITEMS.includes(it.type))
      const need = (legal[0] as { itemIndices?: number[] } | undefined)?.itemIndices?.length ?? 1
      return (
        <Shell title={title} faction={f} names={names} sub={`drop ${need}`}>
          <div className="item-grid">
            {eligible.map(({ it, i }) => (
              <button
                key={i}
                type="button"
                className={`item-btn${sel.includes(i) ? ' is-on' : ''}`}
                aria-pressed={sel.includes(i)}
                onClick={() => toggle(i, need)}
                aria-label={ITEM_NAME[it.type]}
              >
                <ItemTile item={it.type} state={it.damaged ? 'damaged' : it.exhausted ? 'exhausted' : 'ready'} size={46} />
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-primary wide"
            disabled={sel.length !== need}
            onClick={() => onAction({ type: 'discardItems', itemIndices: sel })}
          >
            Drop {sel.length}/{need}
          </button>
        </Shell>
      )
    }
    case 'outrage': {
      const suit = suitOf(prompt.clearingId)
      const opts = legal.filter((a): a is Extract<Action, { type: 'outragePay' }> => a.type === 'outragePay')
      return (
        <Shell title={title} faction={f} names={names} sub={`clearing ${prompt.clearingId}`}>
          <p className="prompt-why">
            <Glyph name="outrage" size={20} /> You upset the Alliance. Give them a <SuitIcon suit={suit} size={18} badge />{' '}
            {SUIT_NAME[suit]} card.
          </p>
          <div className="card-row">
            {opts.map((a) => (
              <RootCard key={a.cardId} id={a.cardId} size="mini" playable onClick={() => onAction(a)} />
            ))}
          </div>
        </Shell>
      )
    }
    case 'fieldHospitals': {
      const suit = suitOf(prompt.clearingId)
      const opts = legal.filter(
        (a): a is Extract<Action, { type: 'fieldHospitals' }> => a.type === 'fieldHospitals' && a.cardId !== null,
      )
      return (
        <Shell title={title} faction={f} names={names}>
          <p className="prompt-why">
            <Meeple faction="marquise" size={20} /> {prompt.count} cat{prompt.count === 1 ? '' : 's'} fell. Spend a{' '}
            <SuitIcon suit={suit} size={18} badge /> card to return them to the Keep?
          </p>
          <div className="card-row">
            {opts.map((a) => (
              <RootCard key={a.cardId!} id={a.cardId!} size="mini" playable onClick={() => onAction(a)} />
            ))}
          </div>
          <button type="button" className="btn wide" onClick={() => onAction({ type: 'fieldHospitals', cardId: null })}>
            Skip
          </button>
        </Shell>
      )
    }
    default:
      return null
  }
}

export function RevealModal({
  state,
  names,
  onClose,
}: {
  state: GameState
  names: Record<Faction, string>
  onClose: () => void
}) {
  const r = state.revealed!
  return (
    <div className="modal-backdrop">
      <section className="modal" role="dialog" aria-modal="true" aria-label="Revealed hand">
        <header className="modal-head">
          <Glyph name="eye" size={26} />
          <div>
            <h2>{names[r.owner]}’s hand</h2>
            <small>Revealed{r.viewer === 'all' ? ' to everyone' : ` to ${names[r.viewer]}`}</small>
          </div>
        </header>
        <div className="hand-grid">
          {r.cards.map((id, i) => (
            <RootCard key={`${id}-${i}`} id={id} size="mini" />
          ))}
          {!r.cards.length && <p className="empty-note">No cards.</p>}
        </div>
        <button type="button" className="btn btn-primary wide" onClick={onClose}>
          Got it
        </button>
      </section>
    </div>
  )
}

export function cardName(id: number): string {
  return card(id).name
}
