/** Celebratory end screen: winner, how they won, and everyone's final tally. */
import { card, type Faction, type GameState } from '../engine'
import { Glyph, Meeple, SuitIcon } from './icons'
import { Laurels } from './WoodlandArt'
import { FACTION_COLOR, FACTION_NAME, SUIT_NAME } from './theme'

export function VictoryScreen({
  state,
  names,
  onPlayAgain,
  onSetup,
  setupLabel = 'Setup',
}: {
  state: GameState
  names: Record<Faction, string>
  onPlayAgain?: () => void
  onSetup?: () => void
  setupLabel?: string
}) {
  const w = state.winner!
  const lead = w.factions[0]!
  const dom = state.players[lead]?.activeDominance
  const how =
    w.reason === 'dominance' && dom !== null && dom !== undefined
      ? `${SUIT_NAME[card(dom).suit]} Dominance`
      : w.reason === 'coalition'
        ? 'Coalition victory'
        : `${state.players[lead]?.vp ?? 30} Victory Points`
  const ranked = state.order.slice().sort((a, b) => (state.players[b]?.vp ?? 0) - (state.players[a]?.vp ?? 0))
  return (
    <div className="victory" role="dialog" aria-modal="true" aria-label="Victory">
      <div className="confetti" aria-hidden="true">
        {Array.from({ length: 18 }, (_, i) => (
          <span key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 6) * 0.25}s`, background: ['#e2a730', '#c94934', '#358444', '#2a5f99'][i % 4] }} />
        ))}
      </div>
      <section className="victory-card" style={{ ['--fc' as string]: FACTION_COLOR[lead] }}>
        <div className="victory-cup">
          <Laurels />
          <Glyph name="trophy" size={68} />
        </div>
        <div className="victory-meeples">
          {w.factions.map((f) => (
            <Meeple key={f} faction={f} size={72} />
          ))}
        </div>
        <div className="victory-ribbon">
          <h2>
            {w.factions.map((f) => names[f]).join(' & ')} {w.factions.length > 1 ? 'win' : 'wins'}!
          </h2>
        </div>
        <p className="victory-how">
          {w.reason === 'dominance' && dom !== null && dom !== undefined ? <SuitIcon suit={card(dom).suit} size={22} badge /> : <Glyph name="vp" size={22} />}
          {w.factions.map((f) => FACTION_NAME[f]).join(' + ')} · {how}
        </p>
        <table className="tally">
          <thead>
            <tr>
              <th>Player</th>
              <th>VP</th>
              <th>Crafted</th>
              <th>Hand</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((f) => {
              const p = state.players[f]!
              return (
                <tr key={f} className={w.factions.includes(f) ? 'is-win' : ''}>
                  <td>
                    <Meeple faction={f} size={20} /> {names[f]}
                  </td>
                  <td>{p.activeDominance !== null ? <SuitIcon suit={card(p.activeDominance).suit} size={16} badge /> : p.vp}</td>
                  <td>{p.crafted.length + p.craftedItems.length}</td>
                  <td>{p.hand.length}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="victory-btns">
          {onPlayAgain && (
            <button type="button" className="btn btn-primary big" onClick={onPlayAgain}>
              Play Again
            </button>
          )}
          {onSetup && (
            <button type="button" className="btn big" onClick={onSetup}>
              {setupLabel}
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
