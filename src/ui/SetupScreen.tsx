/** Home: welcome, 2-minute tutorial, resume, and the family game setup. */
import { useState } from 'react'
import { ALL_FACTIONS, reachCheck, type Faction } from '../engine'
import { normalizeCode } from '../online/protocol'
import { Glyph, Meeple } from './icons'
import { TitleGrove } from './WoodlandArt'
import { activeFactions, type FamilySettings, type SavedGame, type SeatMode } from './session'
import { FACTION_COLOR, FACTION_NAME, FACTION_SHORT } from './theme'

const BLURB: Record<Faction, string> = {
  marquise: 'Build & hold the forest',
  eyrie: 'Follow the Decree',
  alliance: 'Spark a revolution',
  vagabond: 'Explore, quest & aid',
}

export interface OnlineHomeProps {
  savedCode: string | null
  busy: 'create' | 'join' | null
  error: string | null
  onCreate: () => void
  onJoin: (code: string) => void
  onRejoin: () => void
  onForget: () => void
}

function OnlineCard({ online }: { online: OnlineHomeProps }) {
  const [code, setCode] = useState('')
  return (
    <section className="home-card online-card" aria-labelledby="online-h">
      <div className="oc-head">
        <div className="tc-icon oc-icon">
          <Glyph name="phones" size={40} />
        </div>
        <div className="tc-text">
          <h2 id="online-h">Play on Separate iPhones</h2>
          <p>Online Room · everyone on their own phone, private hands, one live board.</p>
        </div>
      </div>
      {online.savedCode && (
        <div className="rejoin-row">
          <button type="button" className="btn rejoin-pill" onClick={online.onRejoin}>
            <span className="presence-dot" aria-hidden="true" /> Rejoin Room {online.savedCode}
          </button>
          <button type="button" className="icon-btn" onClick={online.onForget} aria-label={`Forget room ${online.savedCode}`}>
            <Glyph name="close" size={18} />
          </button>
        </div>
      )}
      <button type="button" className="btn btn-primary big wide oc-create" onClick={online.onCreate} disabled={!!online.busy}>
        <Glyph name="plus" size={20} /> {online.busy === 'create' ? 'Creating Room…' : 'Create Room'}
      </button>
      <form
        className="join-row"
        onSubmit={(e) => {
          e.preventDefault()
          online.onJoin(code)
        }}
      >
        <label className="join-label" htmlFor="join-code">
          Room Code
        </label>
        <input
          id="join-code"
          className="code-input"
          value={code}
          onChange={(e) => setCode(normalizeCode(e.target.value))}
          placeholder="FERN"
          maxLength={4}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
        />
        <button type="submit" className="btn join-btn" disabled={code.length !== 4 || !!online.busy}>
          {online.busy === 'join' ? 'Joining…' : 'Join'}
        </button>
      </form>
      {online.error && (
        <p className="online-error" role="alert">
          {online.error}
        </p>
      )}
    </section>
  )
}

export function SetupScreen({
  settings,
  onChange,
  onStart,
  onTutorial,
  saved,
  onResume,
  online,
}: {
  settings: FamilySettings
  onChange: (s: FamilySettings) => void
  onStart: () => void
  onTutorial: () => void
  saved: SavedGame | null
  onResume: () => void
  online?: OnlineHomeProps
}) {
  const active = activeFactions(settings)
  const reach = active.length >= 2 ? reachCheck(active) : null
  const humans = active.filter((f) => settings.seats[f].mode === 'human').length
  const setSeat = (f: Faction, patch: Partial<FamilySettings['seats'][Faction]>) =>
    onChange({ ...settings, seats: { ...settings.seats, [f]: { ...settings.seats[f], ...patch } } })
  const canStart = active.length >= 2 && active.length <= 4

  return (
    <main className="home">
      <header className="home-hero">
        <TitleGrove />
        <div className="hero-meeples" aria-hidden="true">
          {ALL_FACTIONS.map((f) => (
            <Meeple key={f} faction={f} size={46} />
          ))}
        </div>
        <h1>Root Woodland</h1>
        <p className="tagline">A cozy woodland war — learn it and play it together.</p>
      </header>

      <section className="home-card tutorial-card">
        <div className="tc-icon">
          <Glyph name="coach" size={40} />
        </div>
        <div className="tc-text">
          <h2>Learn in 2 Minutes</h2>
          <p>6 tiny interactive steps on the real map.</p>
        </div>
        <button type="button" className="btn btn-primary big" onClick={onTutorial}>
          Start Tutorial
        </button>
      </section>

      {online && <OnlineCard online={online} />}

      {saved && (
        <section className="home-card resume-card">
          <div className="resume-meeples">
            {saved.state.order.map((f) => (
              <Meeple key={f} faction={f} size={26} />
            ))}
          </div>
          <div className="tc-text">
            <h2>Resume Saved Game</h2>
            <p>
              Round {Math.floor(saved.state.turnNumber / Math.max(1, saved.state.order.length)) + 1} ·{' '}
              {saved.state.winner ? 'finished' : `${FACTION_SHORT[saved.state.turn.faction]}’s turn`}
            </p>
          </div>
          <button type="button" className="btn big" onClick={onResume}>
            Resume
          </button>
        </section>
      )}

      <section className="home-card setup-card" aria-labelledby="newgame-h">
        <p className="card-eyebrow">
          <Glyph name="heart" size={14} /> Pass &amp; Play on One Device
        </p>
        <h2 id="newgame-h">New Family Game</h2>
        <div className="seats">
          {ALL_FACTIONS.map((f) => {
            const seat = settings.seats[f]
            return (
              <div key={f} className={`seat${seat.mode === 'off' ? ' is-off' : ''}`} style={{ ['--fc' as string]: FACTION_COLOR[f] }}>
                <Meeple faction={f} size={40} />
                <div className="seat-main">
                  <b>{FACTION_NAME[f]}</b>
                  <small>{BLURB[f]}</small>
                  {seat.mode === 'human' && (
                    <input
                      className="name-input"
                      value={seat.name}
                      maxLength={16}
                      aria-label={`${FACTION_NAME[f]} player name`}
                      onChange={(e) => setSeat(f, { name: e.target.value })}
                      placeholder="Name"
                    />
                  )}
                </div>
                <div className="seg seat-seg" role="radiogroup" aria-label={`${FACTION_NAME[f]} seat`}>
                  {(['human', 'bot', 'off'] as SeatMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={seat.mode === m}
                      aria-label={`${FACTION_NAME[f]}: ${m === 'human' ? 'Human' : m === 'bot' ? 'AI Bot' : 'Off'}`}
                      className={seat.mode === m ? 'is-on' : ''}
                      onClick={() =>
                        setSeat(f, {
                          mode: m,
                          // A seat switched from Bot to Human should never be called "… Bot".
                          ...(m === 'human' && (!seat.name.trim() || /\bbot$/i.test(seat.name.trim()))
                            ? { name: `Player ${ALL_FACTIONS.indexOf(f) + 1}` }
                            : {}),
                        })
                      }
                    >
                      {m === 'human' ? <Glyph name="heart" size={16} /> : m === 'bot' ? <Glyph name="bot" size={16} /> : <Glyph name="pass" size={16} />}
                      <span>{m === 'human' ? 'Human' : m === 'bot' ? 'Bot' : 'Off'}</span>
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>

        <div className={`reach${reach && reach.ok ? ' is-ok' : ''}`} role="status" aria-label="Reach indicator">
          {reach ? (
            <>
              <span className="reach-bar" aria-hidden="true">
                <span style={{ width: `${Math.min(100, (reach.reach / reach.recommended) * 100)}%` }} />
              </span>
              <b>
                Reach {reach.reach} / {reach.recommended}
              </b>
              <span>{reach.ok ? '✓ Balanced' : 'A little light — still fun to learn!'}</span>
            </>
          ) : (
            <b>Pick at least 2 factions</b>
          )}
        </div>

        <label className="toggle">
          <input
            type="checkbox"
            checked={settings.openHand}
            onChange={(e) => onChange({ ...settings, openHand: e.target.checked })}
          />
          <span className="switch" aria-hidden="true" />
          <span className="toggle-text">
            <b>Open-Hand Learning Mode</b>
            <small>{settings.openHand ? 'Everyone sees every hand.' : 'Pass-the-phone curtain hides hands.'}</small>
          </span>
        </label>
        <label className="toggle">
          <input
            type="checkbox"
            checked={settings.quickSetup}
            onChange={(e) => onChange({ ...settings, quickSetup: e.target.checked })}
          />
          <span className="switch" aria-hidden="true" />
          <span className="toggle-text">
            <b>Quick Setup</b>
            <small>{settings.quickSetup ? 'Start instantly with classic placements.' : 'Place Keep, Roost & Vagabond yourselves.'}</small>
          </span>
        </label>

        <button type="button" className="btn btn-primary big wide" onClick={onStart} disabled={!canStart}>
          <Glyph name="play" size={18} /> Start Game · {active.length} factions{humans ? ` · ${humans} human${humans > 1 ? 's' : ''}` : ''}
        </button>
      </section>
      <p className="home-foot">Root is a board game by Leder Games. This is a fan-made learning companion for families.</p>
    </main>
  )
}
