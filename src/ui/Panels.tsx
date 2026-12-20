/** Drawer / side-panel content: Hand, Faction Boards, Supply & Effects. */
import { useState, type ReactNode } from 'react'
import {
  DECREE_COLUMNS,
  ITEM_SUPPLY,
  card,
  clearingDef,
  eyrieRules,
  factionData,
  marquiseRules,
  quest,
  type Action,
  type DecreeCard,
  type Faction,
  type GameState,
  type ItemType,
  type MarquiseBuilding,
  type Relationship,
} from '../engine'
import { RootCard } from './Cards'
import { playableCards } from './flow'
import { Glyph, ItemIcon, ItemTile, Meeple, PieceIcon, SuitIcon } from './icons'
import { FACTION_COLOR, FACTION_NAME, FACTION_SHORT, ITEM_NAME, cap } from './theme'

const {
  MARQUISE_BUILD_COST,
  MARQUISE_BUILD_VP,
  ROOST_VP,
  LEADER_TEXT,
  SYMPATHY_VP,
  sympathyCost,
  CHARACTER_TEXT,
  TRACK_ITEMS,
} = factionData

// ---------------------------------------------------------------- Hand

export function HandPanel({
  state,
  faction,
  legal,
  canSee,
  factions,
  onPickFaction,
  onPlayCard,
  names,
  me,
  revealedFor,
}: {
  state: GameState
  faction: Faction | null
  legal: Action[]
  canSee: (f: Faction) => boolean
  factions: Faction[]
  onPickFaction?: (f: Faction) => void
  onPlayCard?: (id: number) => void
  names: Record<Faction, string>
  /** Online: this iPhone's own faction. */
  me?: Faction | null
  /** Online: cards of a hidden hand revealed to you (Codebreakers). */
  revealedFor?: (f: Faction) => number[] | null
}) {
  if (!faction)
    return <p className="empty-note">Hands appear here once a player takes a turn.</p>
  const p = state.players[faction]
  if (!p) return null
  const visible = canSee(faction)
  const revealed = !visible ? (revealedFor?.(faction) ?? null) : null
  const playable = playableCards(legal)
  return (
    <div className="panel-pad">
      {onPickFaction && factions.length > 1 && (
        <div className="seg" role="tablist" aria-label="Whose hand">
          {factions.map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={f === faction}
              className={f === faction ? 'is-on' : ''}
              onClick={() => onPickFaction(f)}
            >
              <Meeple faction={f} size={18} />
              <span>{state.players[f]!.hand.length}</span>
              <span className="sr-only">
                {' '}
                {names[f]}
                {me === f ? ' (you)' : ''}
              </span>
            </button>
          ))}
        </div>
      )}
      <h3 className="panel-h">
        <Meeple faction={faction} size={22} /> {me === faction ? 'Your hand' : `${names[faction]}’s hand`}
        <span className="count-pill">{p.hand.length}</span>
      </h3>
      {!p.hand.length && <p className="empty-note">No cards in hand.</p>}
      {!visible && p.hand.length > 0 && (
        <p className="hidden-note">
          <Glyph name="lock" size={14} />
          {revealed
            ? `Revealed to you by Codebreakers · ${p.hand.length} card${p.hand.length === 1 ? '' : 's'}`
            : `${p.hand.length} hidden card${p.hand.length === 1 ? '' : 's'} — only ${names[faction]} can see them`}
        </p>
      )}
      <div className="hand-grid">
        {revealed
          ? revealed.map((id, i) => <RootCard key={`r${id}-${i}`} id={id} />)
          : p.hand.map((id, i) => (
              <RootCard
                key={visible ? `${id}-${i}` : `h${i}`}
                id={visible ? id : 0}
                hidden={!visible}
                playable={visible && playable.has(id)}
                onClick={visible && playable.has(id) && onPlayCard ? () => onPlayCard(id) : undefined}
              />
            ))}
      </div>
      {visible && playable.size > 0 && <p className="tiny-note">✨ Glowing cards can be played right now — tap one.</p>}
      {state.alliance && faction === 'alliance' && (
        <>
          <h3 className="panel-h">
            <Glyph name="supporter" size={20} /> Supporters <span className="count-pill">{state.alliance.supporters.length}</span>
          </h3>
          {visible ? (
            <div className="hand-grid">
              {state.alliance.supporters.map((id, i) => (
                <RootCard key={`s${id}-${i}`} id={id} size="mini" />
              ))}
            </div>
          ) : (
            <p className="hidden-note">
              <Glyph name="supporter" size={16} /> {state.alliance.supporters.length} Supporters · kept secret
            </p>
          )}
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Boards

function Track({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="track" aria-label={label}>
      <span className="track-label">{label}</span>
      <div className="track-cells">{children}</div>
    </div>
  )
}

function Stat({ icon, value, label }: { icon: ReactNode; value: ReactNode; label: string }) {
  return (
    <span className="stat" aria-label={`${label}: ${String(value)}`}>
      {icon}
      <b>{value}</b>
      <small>{label}</small>
    </span>
  )
}

function MarquiseBoard({ s }: { s: GameState }) {
  const m = s.marquise!
  return (
    <>
      <div className="stat-row">
        <Stat icon={<Meeple faction="marquise" size={22} />} value={m.warriorSupply} label="Warriors" />
        <Stat icon={<PieceIcon type="wood" size={22} />} value={m.woodSupply} label="Wood" />
        <Stat icon={<Glyph name="card" size={20} />} value={marquiseRules.marquiseDrawCount(s)} label="Draw" />
        <Stat icon={<PieceIcon type="keep" size={22} />} value={m.keepClearing ?? '–'} label="Keep" />
      </div>
      {(['sawmill', 'workshop', 'recruiter'] as MarquiseBuilding[]).map((b) => {
        const built = 6 - m.buildingSupply[b]
        return (
          <Track key={b} label={cap(b)}>
            {MARQUISE_BUILD_COST.map((cost, i) => (
              <span key={i} className={`cell${i < built ? ' is-built' : ''}${i === built ? ' is-next' : ''}`}>
                {i < built ? (
                  <PieceIcon type={b} size={24} />
                ) : (
                  <>
                    <span className="cell-cost">
                      <PieceIcon type="wood" size={13} />
                      {cost}
                    </span>
                    <span className="cell-vp">+{MARQUISE_BUILD_VP[b][i]}★</span>
                  </>
                )}
              </span>
            ))}
          </Track>
        )
      })}
    </>
  )
}

function decreeCardView(dc: DecreeCard, resolved: boolean, key: number) {
  const suit = eyrieRules.decreeCardSuit(dc)
  const vizier = 'vizier' in dc
  return (
    <span key={key} className={`decree-card${resolved ? ' is-done' : ''}${vizier ? ' is-vizier' : ''}`}>
      <SuitIcon suit={suit} size={20} badge />
      <small>{vizier ? 'Vizier' : card((dc as { cardId: number }).cardId).name}</small>
      {resolved && (
        <span className="done-check" aria-label="resolved">
          <Glyph name="check" size={14} />
        </span>
      )}
    </span>
  )
}

function EyrieBoard({ s }: { s: GameState }) {
  const e = s.eyrie!
  const roosts = 7 - e.roostSupply
  const resolving = s.turn.faction === 'eyrie' && s.turn.phase === 'daylight'
  const risks = eyrieRules.decreeRisks(s)
  return (
    <>
      <div className="stat-row">
        <Stat icon={<Meeple faction="eyrie" size={22} />} value={e.warriorSupply} label="Warriors" />
        <Stat icon={<PieceIcon type="roost" size={22} />} value={roosts} label="Roosts" />
        <Stat icon={<Glyph name="card" size={20} />} value={eyrieRules.eyrieDrawCount(s)} label="Draw" />
      </div>
      {e.leader && (
        <div className="leader-card small">
          <Glyph name="leader" size={22} />
          <b>{cap(e.leader)}</b>
          <small>{LEADER_TEXT[e.leader]}</small>
        </div>
      )}
      <div className="decree" aria-label="The Decree">
        {DECREE_COLUMNS.map((col) => {
          const risky = risks.some((r) => r.column === col && !r.ok)
          return (
            <div key={col} className={`decree-col${risky ? ' is-risky' : ''}`}>
              <span className="decree-h">
                <Glyph name={col === 'build' ? 'build' : col} size={16} />
                {cap(col)}
              </span>
              {e.decree[col].map((dc, i) => decreeCardView(dc, resolving && s.turn.decreeResolved[col].includes(i), i))}
              {risky && <span className="warn-badge red">Turmoil risk</span>}
            </div>
          )
        })}
      </div>
      <Track label="Roosts">
        {ROOST_VP.slice(1).map((vp, i) => (
          <span key={i} className={`cell${i < roosts ? ' is-built' : ''}`}>
            {i < roosts ? <PieceIcon type="roost" size={24} /> : <span className="cell-vp">+{vp}★</span>}
          </span>
        ))}
      </Track>
      {e.usedLeaders.length > 0 && <p className="tiny-note">Deposed leaders: {e.usedLeaders.map(cap).join(', ')}</p>}
    </>
  )
}

function AllianceBoard({ s, canSee }: { s: GameState; canSee: boolean }) {
  const a = s.alliance!
  const placed = 10 - a.sympathySupply
  return (
    <>
      <div className="stat-row">
        <Stat icon={<Meeple faction="alliance" size={22} />} value={a.warriorSupply} label="Warriors" />
        <Stat icon={<Glyph name="officer" size={20} />} value={a.officers} label="Officers" />
        <Stat icon={<Glyph name="supporter" size={20} />} value={a.supporters.length} label="Supporters" />
      </div>
      <div className="bases">
        {(['fox', 'rabbit', 'mouse'] as const).map((suit) => (
          <span key={suit} className={`base-slot${a.bases[suit] ? ' is-built' : ''}`}>
            <PieceIcon type="base" size={30} suit={suit} />
            <small>{a.bases[suit] ? 'On map' : 'Ready'}</small>
          </span>
        ))}
      </div>
      <Track label="Sympathy">
        {SYMPATHY_VP.map((vp, i) => (
          <span key={i} className={`cell${i < placed ? ' is-built' : ''}${i === placed ? ' is-next' : ''}`}>
            {i < placed ? (
              <PieceIcon type="sympathy" size={24} />
            ) : (
              <>
                <span className="cell-cost">
                  <Glyph name="supporter" size={12} />
                  {sympathyCost(i)}
                </span>
                <span className="cell-vp">+{vp}★</span>
              </>
            )}
          </span>
        ))}
      </Track>
      <p className="tiny-note">
        {canSee
          ? 'Supporter cards are in the Hand tab.'
          : `${a.supporters.length} Supporter${a.supporters.length === 1 ? '' : 's'} · their cards are secret.`}
      </p>
    </>
  )
}

const REL_STEPS: Relationship[] = ['hostile', 'indifferent', 'friendly1', 'friendly2', 'allied']
const REL_LABEL: Record<Relationship, string> = {
  hostile: 'Hostile',
  indifferent: 'Neutral',
  friendly1: 'Friendly',
  friendly2: 'Friendly+',
  allied: 'Allied',
}

function VagabondBoard({ s }: { s: GameState }) {
  const v = s.vagabond!
  const satchel = v.items.map((it, i) => ({ it, i })).filter(({ it }) => it.damaged || !TRACK_ITEMS.includes(it.type))
  const track = v.items.map((it, i) => ({ it, i })).filter(({ it }) => !it.damaged && TRACK_ITEMS.includes(it.type))
  const loc = v.location
  return (
    <>
      <div className="stat-row">
        <Stat icon={<Meeple faction="vagabond" size={22} />} value={cap(v.character ?? '?')} label="Character" />
        <Stat
          icon={<Glyph name={loc?.kind === 'forest' ? 'forest' : 'clearing'} size={20} />}
          value={loc ? (loc.kind === 'clearing' ? loc.id : 'Forest') : '–'}
          label="Location"
        />
        <Stat icon={<Glyph name="quest" size={20} />} value={v.questsCompleted.length} label="Quests" />
      </div>
      {v.character && <p className="tiny-note">Special: {CHARACTER_TEXT[v.character]}</p>}
      <h4 className="mini-h">Satchel</h4>
      <div className="item-grid">
        {satchel.map(({ it, i }) => (
          <ItemTile key={i} item={it.type} state={it.damaged ? 'damaged' : it.exhausted ? 'exhausted' : 'ready'} size={44} />
        ))}
        {!satchel.length && <span className="tiny-note">Empty</span>}
      </div>
      <div className="legend">
        <span>
          <ItemTile item="boot" size={22} /> Ready
        </span>
        <span>
          <ItemTile item="boot" state="exhausted" size={22} /> Tired
        </span>
        <span>
          <ItemTile item="boot" state="damaged" size={22} /> Damaged
        </span>
      </div>
      <h4 className="mini-h">Tracks</h4>
      <div className="item-grid">
        {(['tea', 'coin', 'bag'] as ItemType[]).map((t) => {
          const items = track.filter(({ it }) => it.type === t)
          return (
            <span key={t} className="track-slot">
              <ItemIcon item={t} size={22} />
              <b>×{items.length}</b>
              <small>{t === 'tea' ? 'Refresh' : t === 'coin' ? 'Draw' : 'Carry'}</small>
            </span>
          )
        })}
      </div>
      <h4 className="mini-h">Relationships</h4>
      <div className="rel-list">
        {(Object.keys(v.relationships) as Faction[]).map((f) => {
          const r = v.relationships[f]!
          return (
            <div key={f} className="rel-row">
              <Meeple faction={f} size={20} />
              <div className="rel-track">
                {REL_STEPS.map((st) => (
                  <span key={st} className={`rel-step${st === r ? ' is-on' : ''}${st === 'hostile' ? ' hostile' : ''}`}>
                    {REL_LABEL[st]}
                  </span>
                ))}
              </div>
            </div>
          )
        })}
      </div>
      <h4 className="mini-h">Active quests</h4>
      <div className="quest-list">
        {v.questsActive.map((q) => {
          const d = quest(q)
          return (
            <div key={q} className="quest">
              <SuitIcon suit={d.suit} size={22} badge />
              <b>{d.name}</b>
              <span className="quest-items">
                {d.items.map((it, i) => (
                  <ItemIcon key={i} item={it} size={20} />
                ))}
              </span>
            </div>
          )
        })}
      </div>
    </>
  )
}

export function FactionBoard({
  state,
  faction,
  onPick,
  canSee,
  names,
}: {
  state: GameState
  faction: Faction
  onPick: (f: Faction) => void
  canSee: (f: Faction) => boolean
  names: Record<Faction, string>
}) {
  const p = state.players[faction]
  return (
    <div className="panel-pad">
      <div className="seg board-tabs" style={{ ['--fc' as string]: FACTION_COLOR[faction] }} role="tablist" aria-label="Faction board">
        {state.order.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={f === faction}
            className={f === faction ? 'is-on' : ''}
            onClick={() => onPick(f)}
          >
            <Meeple faction={f} size={20} />
            <span className="hide-xs">{FACTION_SHORT[f]}</span>
            <span className="sr-only">{FACTION_NAME[f]} board</span>
          </button>
        ))}
      </div>
      <div className="board" style={{ ['--fc' as string]: FACTION_COLOR[faction] }}>
        <div className="board-head">
          <Meeple faction={faction} size={34} />
          <div>
            <b>{FACTION_NAME[faction]}</b>
            <small>{names[faction]}</small>
          </div>
          <span className="vp-big">
            <Glyph name="vp" size={20} /> {p?.vp ?? 0}
          </span>
        </div>
        {faction === 'marquise' && state.marquise && <MarquiseBoard s={state} />}
        {faction === 'eyrie' && state.eyrie && <EyrieBoard s={state} />}
        {faction === 'alliance' && state.alliance && <AllianceBoard s={state} canSee={canSee('alliance')} />}
        {faction === 'vagabond' && state.vagabond && <VagabondBoard s={state} />}
        {p && (
          <div className="board-foot">
            <span>
              <Glyph name="hand" size={18} /> {p.hand.length} cards
            </span>
            {p.craftedItems.length > 0 && (
              <span className="crafted-items">
                {p.craftedItems.map((it, i) => (
                  <ItemIcon key={i} item={it} size={20} title={ITEM_NAME[it]} />
                ))}
              </span>
            )}
            {p.crafted.map((id) => (
              <span key={id} className="tag tag-teal">
                {card(id).name}
              </span>
            ))}
            {p.activeDominance !== null && (
              <span className="tag tag-gold">
                <SuitIcon suit={card(p.activeDominance).suit} size={14} badge /> Dominance
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- Supply & effects

export function SupplyPanel({
  state,
  legal,
  onAction,
  names,
}: {
  state: GameState
  legal: Action[]
  onAction: (a: Action) => void
  names: Record<Faction, string>
}) {
  const [showLog, setShowLog] = useState(false)
  const items = Object.keys(ITEM_SUPPLY).filter((k) => ITEM_SUPPLY[k as ItemType] > 0) as ItemType[]
  const take = legal.filter((a): a is Extract<Action, { type: 'takeDominance' }> => a.type === 'takeDominance')
  const log = state.log.slice(-40).reverse()
  return (
    <div className="panel-pad">
      <h3 className="panel-h">
        <Glyph name="supply" size={20} /> Craftable items
      </h3>
      <div className="item-grid">
        {items.map((t) => {
          const left = state.itemSupply[t]
          return (
            <span key={t} className={`supply-item${left ? '' : ' is-gone'}`} aria-label={`${ITEM_NAME[t]}: ${left} of ${ITEM_SUPPLY[t]} left`}>
              <ItemIcon item={t} size={26} />
              <b>
                {left}/{ITEM_SUPPLY[t]}
              </b>
            </span>
          )
        })}
      </div>
      <h3 className="panel-h">
        <Glyph name="dominance" size={20} /> Dominance
      </h3>
      {state.dominanceAvailable.length === 0 && <p className="tiny-note">No Dominance cards on display.</p>}
      <div className="hand-grid">
        {state.dominanceAvailable.map((id) => {
          const a = take.find((t) => t.cardId === id)
          return (
            <div key={id} className="dom-wrap">
              <RootCard id={id} size="mini" />
              {a && (
                <button type="button" className="btn btn-primary sm" onClick={() => onAction(a)}>
                  Claim
                </button>
              )}
            </div>
          )
        })}
      </div>
      <h3 className="panel-h">
        <Glyph name="effect" size={20} /> Crafted effects
      </h3>
      <div className="effects">
        {state.order.map((f) => {
          const p = state.players[f]!
          if (!p.crafted.length && !p.craftedItems.length) return null
          return (
            <div key={f} className="effect-row">
              <Meeple faction={f} size={20} />
              <span className="effect-name">{names[f]}</span>
              {p.crafted.map((id) => (
                <span key={id} className="tag tag-teal" title={card(id).subtitle}>
                  {card(id).name}
                </span>
              ))}
              {p.craftedItems.map((it, i) => (
                <ItemIcon key={i} item={it} size={18} title={ITEM_NAME[it]} />
              ))}
            </div>
          )
        })}
        {state.order.every((f) => !state.players[f]!.crafted.length && !state.players[f]!.craftedItems.length) && (
          <p className="tiny-note">Nothing crafted yet.</p>
        )}
      </div>
      <div className="stat-row">
        <Stat icon={<Glyph name="card" size={20} />} value={state.deck.length} label="Deck" />
        <Stat icon={<Glyph name="pass" size={18} />} value={state.discard.length} label="Discard" />
        <Stat
          icon={<Glyph name="explore" size={18} />}
          value={state.clearings.filter((c) => c.ruin).length}
          label="Ruins"
        />
      </div>
      <button type="button" className="btn wide" onClick={() => setShowLog((x) => !x)} aria-expanded={showLog}>
        <Glyph name="quest" size={18} /> {showLog ? 'Hide' : 'Show'} recent events
      </button>
      {showLog && (
        <ol className="log">
          {log.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ol>
      )}
    </div>
  )
}

export function suitLabel(id: number) {
  const def = clearingDef(id)
  return <SuitIcon suit={def.suit} size={16} badge />
}
