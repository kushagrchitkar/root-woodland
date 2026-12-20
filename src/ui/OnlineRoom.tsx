/**
 * One online room on this iPhone: joining, the lobby, and the live game
 * (your own seat, everyone else's moves streaming in, bots driven by the host).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  chooseBotAction,
  getDecider,
  serializeGame,
  tryApplyAction,
  type Action,
  type Faction,
} from '../engine'
import { shareRoomInvite } from '../online/client'
import { ROOM_FACTIONS, botDriverClientId, seatOf } from '../online/protocol'
import { actionSummary, isBotSeat, roomNames, vacantFactions, type LocalGame } from '../online/sync'
import type { Room } from '../online/types'
import { useRoom, type RoomHandle } from '../online/useRoom'
import { useAutoPlay } from './autoplay'
import { ConnPill, GameScreen } from './GameScreen'
import { Glyph } from './icons'
import { OnlineLobby } from './OnlineLobby'
import { newFamilyGame, undoToHuman, type FamilySettings } from './session'

export interface SharedPrefs {
  coachOn: boolean
  onToggleCoach: () => void
  botFast: boolean
  onBotFast: (v: boolean) => void
}

export interface OnlineRoomProps {
  code: string
  serverUrl: string
  clientId: string
  playerName: string
  onPlayerName: (name: string) => void
  /** Leave for good: forget the room on this iPhone. */
  onLeave: () => void
  /** Go home but keep the room (the home screen offers Rejoin). */
  onHomeKeep: () => void
  shared: SharedPrefs
}

function useFlash(ms: number): [string | null, (s: string | null) => void] {
  const [v, setV] = useState<string | null>(null)
  const t = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(t.current), [])
  return [
    v,
    useCallback(
      (s: string | null) => {
        clearTimeout(t.current)
        setV(s)
        if (s) t.current = setTimeout(() => setV(null), ms)
      },
      [ms],
    ),
  ]
}

function RoomGate({
  title,
  body,
  action,
  onAction,
  status,
  code,
}: {
  title: string
  body: string
  action: string
  onAction: () => void
  status?: RoomHandle['status']
  code: string
}) {
  return (
    <main className="home lobby">
      <section className="home-card gate-card" aria-live="polite">
        <Glyph name="phones" size={54} />
        <h1 className="room-title">{title}</h1>
        <p>{body}</p>
        {status && <ConnPill status={status} code={code} wide />}
        <button type="button" className="btn big wide" onClick={onAction}>
          {action}
        </button>
      </section>
    </main>
  )
}

export function OnlineRoom(props: OnlineRoomProps) {
  const { code, serverUrl, clientId, playerName } = props
  const r = useRoom({ code, serverUrl, clientId, name: playerName })
  const [shareNote, setShareNote] = useFlash(2800)
  const [notice, setNotice] = useFlash(4200)
  useEffect(() => {
    if (r.notice) setNotice(r.notice.text)
  }, [r.notice, setNotice])

  const share = async () => {
    const res = await shareRoomInvite(code, serverUrl)
    setShareNote(
      res === 'copied'
        ? 'Link copied!'
        : res === 'shared'
          ? 'Invite shared!'
          : res === 'failed'
            ? `Couldn’t copy — the code is ${code}`
            : null,
    )
  }

  if (r.fatal)
    return (
      <RoomGate
        code={code}
        title={`Room ${code} not found`}
        body="It may have expired (rooms close after 2 quiet days) or the code has a typo."
        action="Back Home"
        onAction={props.onLeave}
      />
    )
  if (!r.room)
    return (
      <RoomGate
        code={code}
        title={`Joining room ${code}…`}
        body={
          r.status === 'reconnecting'
            ? 'Still trying to reach the room — waking the server can take a few seconds.'
            : 'Connecting to the woodland…'
        }
        action="Cancel"
        onAction={props.onHomeKeep}
        status={r.status}
      />
    )
  const room = r.room
  if (room.status === 'playing' && r.game)
    return (
      <OnlineGame
        key={`${room.code}-${r.game.state.seed}`}
        r={r}
        room={room}
        game={r.game}
        clientId={clientId}
        shared={props.shared}
        onShare={share}
        shareNote={shareNote}
        notice={notice}
        onLeave={props.onLeave}
        onHomeKeep={props.onHomeKeep}
      />
    )

  const start = () => {
    const settings: FamilySettings = {
      seats: Object.fromEntries(
        ROOM_FACTIONS.map((f) => {
          const s = room.seats[f]
          return [
            f,
            { mode: s.mode === 'human' ? 'human' : s.mode === 'bot' ? 'bot' : 'off', name: s.name },
          ]
        }),
      ) as FamilySettings['seats'],
      openHand: room.openHand,
      quickSetup: room.quickSetup,
    }
    r.send({ type: 'startGame', stateJson: serializeGame(newFamilyGame(settings)) })
  }

  return (
    <OnlineLobby
      room={room}
      clientId={clientId}
      status={r.status}
      name={playerName}
      onName={(n) => {
        props.onPlayerName(n)
        r.send({ type: 'updateName', name: n })
      }}
      onClaim={(f) => r.send({ type: 'claimSeat', faction: f, name: playerName || undefined })}
      onRelease={(f) => r.send({ type: 'releaseSeat', faction: f })}
      onConfigure={(f, mode) => r.send({ type: 'configureSeat', faction: f, mode })}
      onOptions={(o) => r.send({ type: 'updateOptions', ...o })}
      onStart={start}
      onShare={share}
      shareNote={shareNote}
      notice={room.status === 'playing' ? 'Loading the game…' : notice}
      onLeave={() => {
        const mine = seatOf(room, clientId)
        if (mine) r.send({ type: 'releaseSeat', faction: mine })
        props.onLeave()
      }}
    />
  )
}

function OnlineGame({
  r,
  room,
  game,
  clientId,
  shared,
  onShare,
  shareNote,
  notice,
  onLeave,
  onHomeKeep,
}: {
  r: RoomHandle
  room: Room
  game: LocalGame
  clientId: string
  shared: SharedPrefs
  onShare: () => void
  shareNote: string | null
  notice: string | null
  onLeave: () => void
  onHomeKeep: () => void
}) {
  const state = game.state
  const me = seatOf(room, clientId)
  const isHost = room.hostClientId === clientId
  const names = useMemo(() => roomNames(room), [room])
  const isBot = useCallback((f: Faction) => isBotSeat(room, f), [room])
  const amDriver = botDriverClientId(room) === clientId
  const vacant = useMemo(() => vacantFactions(room, state.order), [room, state.order])
  const [paused, setPaused] = useState(false)
  const [hold, setHold] = useState(false)
  const decider = getDecider(state)

  // The host (or the first connected player while the host is away) plays the bots, one paced step at a time.
  useAutoPlay(
    amDriver &&
      !!decider &&
      isBot(decider) &&
      !paused &&
      !hold &&
      !state.winner &&
      !r.pending &&
      r.status === 'connected',
    shared.botFast,
    state,
    () => {
      const d = getDecider(state)
      if (!d || !isBot(d)) return
      const a = chooseBotAction(state)
      if (!a) return
      const res = tryApplyAction(state, a)
      if (res.ok) r.commit(res.state, d, actionSummary(a, d))
    },
  )

  const onAction = (a: Action) => {
    const d = getDecider(state)
    if (!d || d !== me) throw new Error('It’s not your decision right now')
    const res = tryApplyAction(state, a)
    if (!res.ok) throw new Error(res.reason)
    if (!r.commit(res.state, d, actionSummary(a, d)))
      throw new Error('Reconnecting… try again in a moment')
  }

  return (
    <>
      <GameScreen
        state={state}
        names={names}
        isAuto={isBot}
        onAction={onAction}
        onUndo={() => r.undo(undoToHuman(state, isBot))}
        canUndo={state.history.length > 0 && (isHost || !!me) && !r.pending && r.status === 'connected'}
        privacy={!room.openHand}
        coachOn={shared.coachOn}
        onToggleCoach={shared.onToggleCoach}
        botPaused={paused}
        botFast={shared.botFast}
        onBotPaused={setPaused}
        onBotFast={shared.onBotFast}
        onHold={setHold}
        onHome={onHomeKeep}
        onPlayAgain={isHost ? () => r.send({ type: 'returnToLobby' }) : undefined}
        onSetup={onHomeKeep}
        onSeatBot={(f) => r.send({ type: 'configureSeat', faction: f, mode: 'bot' })}
        online={{
          code: room.code,
          myFaction: me,
          status: r.status,
          isHost,
          amDriver,
          openHand: room.openHand,
          vacant,
          onShare,
          shareNote,
          onBackToLobby: isHost ? () => r.send({ type: 'returnToLobby' }) : undefined,
          onHomeKeep,
          onLeave,
        }}
      />
      {notice && (
        <div className="room-toast" role="status">
          <Glyph name="info" size={18} />
          {notice}
        </div>
      )}
    </>
  )
}
