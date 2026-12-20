/**
 * The online room lobby: big room code + invite link, your name, four seat
 * cards (claim / leave, host Open | Bot | Off), host options and Start.
 */
import { useEffect, useState } from 'react'
import { reachCheck, type Faction } from '../engine'
import type { ConnStatus } from '../online/client'
import { ROOM_FACTIONS, lobbyCounts, seatOf } from '../online/protocol'
import type { HostSeatMode, Room } from '../online/types'
import { ConnPill } from './GameScreen'
import { Glyph, Meeple } from './icons'
import { FACTION_COLOR, FACTION_NAME, FACTION_SHORT } from './theme'

const BLURB: Record<Faction, string> = {
  marquise: 'Build & hold the forest',
  eyrie: 'Follow the Decree',
  alliance: 'Spark a revolution',
  vagabond: 'Explore, quest & aid',
}

export interface OnlineLobbyProps {
  room: Room
  clientId: string
  status: ConnStatus
  name: string
  onName: (name: string) => void
  onClaim: (f: Faction) => void
  onRelease: (f: Faction) => void
  onConfigure: (f: Faction, mode: HostSeatMode) => void
  onOptions: (o: { openHand?: boolean; quickSetup?: boolean }) => void
  onStart: () => void
  onShare: () => void
  shareNote: string | null
  notice: string | null
  onLeave: () => void
}

function SeatStatus({ room, f, clientId }: { room: Room; f: Faction; clientId: string }) {
  const s = room.seats[f]
  if (s.mode === 'human') {
    const you = s.clientId === clientId
    return (
      <span className={`seat-who ${s.connected ? 'is-on' : 'is-away'}`}>
        <span className="presence-dot" aria-hidden="true" />
        {s.name}
        {you ? ' (You)' : ''}
        {!s.connected && ' (Offline)'}
        {s.clientId === room.hostClientId && <span className="host-tag">Host</span>}
      </span>
    )
  }
  if (s.mode === 'bot')
    return (
      <span className="seat-who is-bot">
        <Glyph name="bot" size={16} /> {FACTION_SHORT[f]} Bot
      </span>
    )
  if (s.mode === 'open') return <span className="seat-who is-open">Open seat</span>
  return <span className="seat-who is-off">Off — not playing</span>
}

export function OnlineLobby(props: OnlineLobbyProps) {
  const { room, clientId, status } = props
  const isHost = room.hostClientId === clientId
  const mySeat = seatOf(room, clientId)
  const { active, humans, open } = lobbyCounts(room)
  const factions = ROOM_FACTIONS.filter(
    (f) => room.seats[f].mode === 'human' || room.seats[f].mode === 'bot',
  )
  const reach = factions.length >= 2 ? reachCheck(factions) : null
  const canStart = active >= 2 && humans >= 1 && status === 'connected'
  const [draft, setDraft] = useState(props.name)
  useEffect(() => setDraft(props.name), [props.name])
  const commitName = () => {
    const n = draft.replace(/\s+/g, ' ').trim().slice(0, 16)
    if (n && n !== props.name) props.onName(n)
    else setDraft(props.name)
  }

  return (
    <main className="home lobby">
      <section className="home-card room-card" aria-labelledby="room-h">
        <div className="room-card-top">
          <h1 id="room-h" className="room-title">
            <Glyph name="phones" size={30} /> Online Room
          </h1>
          <ConnPill status={status} code={room.code} wide />
        </div>
        <p className="room-label" aria-hidden="true">
          Room Code
        </p>
        <div className="room-code" role="img" aria-label={`Room code ${room.code.split('').join(' ')}`}>
          {room.code.split('').map((ch, i) => (
            <span key={i} className="code-tile">
              {ch}
            </span>
          ))}
        </div>
        <p className="room-help">Everyone opens the link (or types the code) on their own iPhone.</p>
        <button type="button" className="btn btn-primary big wide" onClick={props.onShare}>
          <Glyph name="share" size={20} /> Share Invite Link
        </button>
        <p className="share-note" role="status">
          {props.shareNote ?? ''}
        </p>
      </section>

      <section className="home-card name-card">
        <label className="name-field">
          <span>Your Name</span>
          <input
            className="name-input"
            value={draft}
            maxLength={16}
            autoComplete="nickname"
            enterKeyHint="done"
            placeholder="e.g. Mom"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            }}
          />
        </label>
      </section>

      <section className="home-card setup-card lobby-seats" aria-labelledby="seats-h">
        <h2 id="seats-h">Pick Your Faction</h2>
        {props.notice && (
          <p className="lobby-notice" role="alert">
            {props.notice}
          </p>
        )}
        <div className="seats">
          {ROOM_FACTIONS.map((f) => {
            const s = room.seats[f]
            const isMine = s.mode === 'human' && s.clientId === clientId
            const label = FACTION_NAME[f]
            return (
              <div
                key={f}
                className={`seat online-seat${s.mode === 'off' ? ' is-off' : ''}${isMine ? ' is-mine' : ''}`}
                style={{ ['--fc' as string]: FACTION_COLOR[f] }}
                data-seat={f}
              >
                <Meeple faction={f} size={40} />
                <div className="seat-main">
                  <b>{label}</b>
                  <small>{BLURB[f]}</small>
                  <SeatStatus room={room} f={f} clientId={clientId} />
                </div>
                <div className="seat-actions">
                  {s.mode === 'open' && (
                    <button
                      type="button"
                      className="btn btn-primary sm"
                      onClick={() => props.onClaim(f)}
                      aria-label={mySeat ? `Switch here: ${label}` : `Claim ${label}`}
                    >
                      {mySeat ? 'Switch here' : 'Claim'}
                    </button>
                  )}
                  {isMine && (
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => props.onRelease(f)}
                      aria-label={`Leave seat: ${label}`}
                    >
                      Leave seat
                    </button>
                  )}
                  {isHost && s.mode === 'human' && !s.connected && !isMine && (
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => props.onConfigure(f, 'open')}
                      aria-label={`Free Seat: ${label}`}
                    >
                      Free Seat
                    </button>
                  )}
                  {isHost && s.mode !== 'human' && (
                    <div className="seg seat-seg" role="radiogroup" aria-label={`${label} seat mode`}>
                      {(['open', 'bot', 'off'] as HostSeatMode[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          role="radio"
                          aria-checked={s.mode === m}
                          aria-label={`${label}: ${m === 'open' ? 'Open seat' : m === 'bot' ? 'AI Bot' : 'Off'}`}
                          className={s.mode === m ? 'is-on' : ''}
                          onClick={() => props.onConfigure(f, m)}
                        >
                          {m === 'open' ? (
                            <Glyph name="heart" size={16} />
                          ) : m === 'bot' ? (
                            <Glyph name="bot" size={16} />
                          ) : (
                            <Glyph name="pass" size={16} />
                          )}
                          <span>{m === 'open' ? 'Open' : m === 'bot' ? 'Bot' : 'Off'}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        <div
          className={`reach${reach && reach.ok ? ' is-ok' : ''}`}
          role="status"
          aria-label="Reach indicator"
        >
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

        {isHost ? (
          <>
            <label className="toggle">
              <input
                type="checkbox"
                checked={room.openHand}
                onChange={(e) => props.onOptions({ openHand: e.target.checked })}
              />
              <span className="switch" aria-hidden="true" />
              <span className="toggle-text">
                <b>Open-Hand Learning Mode</b>
                <small>
                  {room.openHand
                    ? 'Everyone sees every hand.'
                    : 'Private hands: each iPhone sees only its own cards.'}
                </small>
              </span>
            </label>
            <label className="toggle">
              <input
                type="checkbox"
                checked={room.quickSetup}
                onChange={(e) => props.onOptions({ quickSetup: e.target.checked })}
              />
              <span className="switch" aria-hidden="true" />
              <span className="toggle-text">
                <b>Quick Setup</b>
                <small>
                  {room.quickSetup
                    ? 'Start instantly with classic placements.'
                    : 'Place Keep, Roost & Vagabond yourselves.'}
                </small>
              </span>
            </label>
            {open > 0 && (
              <p className="tiny-note lobby-hint">
                {open === 1 ? '1 open seat sits out' : `${open} open seats sit out`} unless someone
                claims it — or set it to Bot.
              </p>
            )}
            <button
              type="button"
              className="btn btn-primary big wide"
              onClick={props.onStart}
              disabled={!canStart}
            >
              <Glyph name="play" size={18} /> Start Game · {active} factions
              {humans ? ` · ${humans} player${humans > 1 ? 's' : ''}` : ''}
            </button>
          </>
        ) : (
          <>
            <p className="lobby-options">
              <span className="tag">{room.openHand ? 'Open hands' : 'Private hands'}</span>
              <span className="tag">{room.quickSetup ? 'Quick setup' : 'Full setup'}</span>
            </p>
            <p className="waiting-host" role="status">
              <span className="wait-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              Waiting for {room.hostName} to start…
            </p>
          </>
        )}
      </section>

      <button type="button" className="btn wide leave-btn" onClick={props.onLeave}>
        <Glyph name="close" size={18} /> Leave Room
      </button>
    </main>
  )
}
