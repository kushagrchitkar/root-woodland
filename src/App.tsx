/**
 * Root Woodland app shell: Home/Setup, the family game (with bot pacing,
 * undo and auto-save) and the 6-step interactive tutorial.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ALL_FACTIONS,
  chooseBotAction,
  createTutorialGame,
  getDecider,
  getTutorialStep,
  restartTutorialStep,
  skipTutorialStep,
  tryApplyAction,
  tutorialApply,
  tutorialSuggestedAction,
  type Action,
  type Faction,
  type GameState,
  type TutorialSession,
} from './engine'
import {
  clearActiveRoom,
  createRoomRequest,
  fetchRoom,
  getClientId,
  loadActiveRoom,
  loadPlayerName,
  resolveServerUrl,
  roomFromSearch,
  saveActiveRoom,
  savePlayerName,
  type ActiveRoom,
} from './online/client'
import { normalizeCode, isValidCode } from './online/protocol'
import { useAutoPlay } from './ui/autoplay'
import { buildRecap } from './ui/BattleModal'
import { GameScreen } from './ui/GameScreen'
import { OnlineRoom } from './ui/OnlineRoom'
import {
  loadGame,
  loadSettings,
  newFamilyGame,
  saveGame,
  saveSettings,
  undoToHuman,
  type FamilySettings,
  type SavedGame,
} from './ui/session'
import { SetupScreen } from './ui/SetupScreen'
import { FACTION_SHORT } from './ui/theme'
import { TutorialBanner, TutorialFinish } from './ui/TutorialBanner'


function namesFor(settings: FamilySettings): Record<Faction, string> {
  return Object.fromEntries(
    ALL_FACTIONS.map((f) => {
      const seat = settings.seats[f]
      return [f, seat.mode === 'human' ? seat.name.trim() || FACTION_SHORT[f] : `${FACTION_SHORT[f]} Bot`]
    }),
  ) as Record<Faction, string>
}

interface Shared {
  coachOn: boolean
  onToggleCoach: () => void
  botFast: boolean
  onBotFast: (v: boolean) => void
}

// ---------------------------------------------------------------- family game

function GameContainer({
  initial,
  settings,
  onHome,
  onSettings,
  onPlayAgain,
  shared,
}: {
  initial: GameState
  settings: FamilySettings
  onHome: () => void
  onSettings: (s: FamilySettings) => void
  /** Starts a fresh game in a fresh table (no leftover popups, flows or pauses). */
  onPlayAgain: () => void
  shared: Shared
}) {
  const [state, setState] = useState(initial)
  const [paused, setPaused] = useState(false)
  const [hold, setHold] = useState(false)
  const privacy = !settings.openHand
  const names = useMemo(() => namesFor(settings), [settings])
  const isAuto = useCallback((f: Faction) => !!state.players[f]?.isBot, [state.players])

  useEffect(() => saveGame(settings, state), [settings, state])

  const decider = getDecider(state)
  useAutoPlay(!!decider && isAuto(decider) && !paused && !hold && !state.winner, shared.botFast, state, () => {
    const a = chooseBotAction(state)
    if (!a) return
    const r = tryApplyAction(state, a)
    if (r.ok) setState(r.state)
  })

  const onAction = (a: Action) => {
    const r = tryApplyAction(state, a)
    if (!r.ok) throw new Error(r.reason)
    setState(r.state)
  }
  const humans = state.order.filter((f) => !isAuto(f))
  return (
    <GameScreen
      state={state}
      names={names}
      isAuto={isAuto}
      onAction={onAction}
      onUndo={() => setState((s) => undoToHuman(s, isAuto))}
      canUndo={state.history.length > 0 && humans.length > 0}
      privacy={privacy}
      onTogglePrivacy={() => onSettings({ ...settings, openHand: !settings.openHand })}
      coachOn={shared.coachOn}
      onToggleCoach={shared.onToggleCoach}
      botPaused={paused}
      botFast={shared.botFast}
      onBotPaused={setPaused}
      onBotFast={shared.onBotFast}
      onHold={setHold}
      onHome={onHome}
      onPlayAgain={onPlayAgain}
      onSetup={onHome}
    />
  )
}

// ---------------------------------------------------------------- tutorial

const TUTORIAL_NAMES: Record<Faction, string> = {
  marquise: 'Cats',
  eyrie: 'Eyrie',
  alliance: 'Alliance',
  vagabond: 'Vagabond',
}

function TutorialContainer({ onHome, onFamily, shared }: { onHome: () => void; onFamily: () => void; shared: Shared }) {
  const [session, setSession] = useState<TutorialSession>(createTutorialGame)
  const [paused, setPaused] = useState(false)
  const [hold, setHold] = useState(false)
  const learner = getTutorialStep(session).faction
  const isAuto = useCallback((f: Faction) => f !== learner, [learner])
  const decider = getDecider(session.state)
  const suggested = useMemo(() => tutorialSuggestedAction(session), [session])

  // When a battle finishes a step, keep showing that step's board (so the toppled
  // Roost is visible) under the battle recap; move on once the recap is closed.
  const [pending, setPending] = useState<TutorialSession | null>(null)
  const apply = (a: Action) => {
    if (pending) return
    const probe = tryApplyAction(session.state, a)
    if (!probe.ok) throw new Error(probe.reason)
    const next = tutorialApply(session, a)
    const r = next.stepIndex !== session.stepIndex && !next.finished ? buildRecap(probe.state, 0) : null
    if (r && (!isAuto(r.attacker) || !isAuto(r.defender))) {
      // GameScreen shows the recap for this state and releases `hold` when it closes.
      setPending(next)
      setSession({ ...session, state: probe.state, completed: next.completed, message: next.message })
      return
    }
    setSession(next)
  }
  const onHold = (v: boolean) => {
    setHold(v)
    if (!v && pending) {
      setSession(pending)
      setPending(null)
    }
  }

  useAutoPlay(
    !session.finished && !pending && !!decider && decider !== learner && !paused && !hold,
    shared.botFast,
    session,
    () => {
      const a = tutorialSuggestedAction(session)
      if (a) {
        try {
          apply(a)
        } catch {
          /* ignore */
        }
      }
    },
  )

  return (
    <>
      <GameScreen
        state={session.state}
        names={TUTORIAL_NAMES}
        isAuto={isAuto}
        onAction={apply}
        onUndo={() => setSession((s) => ({ ...s, state: undoToHuman(s.state, isAuto) }))}
        canUndo={session.state.history.length > 0}
        privacy={false}
        coachOn={false}
        onToggleCoach={shared.onToggleCoach}
        botPaused={paused}
        botFast={shared.botFast}
        onBotPaused={setPaused}
        onBotFast={shared.onBotFast}
        onHold={onHold}
        onHome={onHome}
        hideVictory
        highlight={session.finished ? [] : getTutorialStep(session).highlightClearingIds}
        banner={
          <TutorialBanner
            session={session}
            canDo={!!suggested && decider === learner && !pending}
            onDo={() => {
              if (suggested) {
                try {
                  apply(suggested)
                } catch {
                  /* ignore */
                }
              }
            }}
            onRestart={() => {
              setPending(null)
              setSession((s) => restartTutorialStep(pending ?? s))
            }}
            onSkip={() => {
              setPending(null)
              setSession((s) => pending ?? skipTutorialStep(s))
            }}
          />
        }
      />
      {session.finished && !hold && <TutorialFinish onFamily={onFamily} onHome={onHome} />}
    </>
  )
}

// ---------------------------------------------------------------- app

type Screen = 'home' | 'game' | 'tutorial' | 'online'

interface OnlineTarget {
  code: string
  serverUrl: string
}

/** A `?room=CODE` invite link jumps straight in; a room we were in when Safari reloaded rejoins by itself. */
function initialOnline(): OnlineTarget | null {
  if (typeof window === 'undefined') return null
  const fromLink = roomFromSearch(window.location.search)
  if (fromLink) {
    const target = { code: fromLink, serverUrl: resolveServerUrl() }
    saveActiveRoom({ ...target, inRoom: true })
    // Drop the invite params so "Leave Room" + reload doesn't pull you straight back in.
    try {
      const url = new URL(window.location.href)
      url.searchParams.delete('room')
      url.searchParams.delete('server')
      window.history.replaceState(null, '', url.pathname + (url.search || '') + url.hash)
    } catch {
      /* file:// and friends */
    }
    return target
  }
  const active = loadActiveRoom()
  return active && active.inRoom ? { code: active.code, serverUrl: active.serverUrl } : null
}

export default function App() {
  const [settings, setSettings] = useState<FamilySettings>(loadSettings)
  const [saved, setSaved] = useState<SavedGame | null>(loadGame)
  const [online, setOnline] = useState<OnlineTarget | null>(initialOnline)
  const [screen, setScreen] = useState<Screen>(() => (online ? 'online' : 'home'))
  const [savedRoom, setSavedRoom] = useState<ActiveRoom | null>(loadActiveRoom)
  const [clientId] = useState(getClientId)
  const [playerName, setPlayerName] = useState(loadPlayerName)
  const [onlineBusy, setOnlineBusy] = useState<'create' | 'join' | null>(null)
  const [onlineError, setOnlineError] = useState<string | null>(null)
  const [game, setGame] = useState<{ state: GameState; id: number } | null>(null)
  const [coachOn, setCoachOn] = useState(true)
  const [botFast, setBotFast] = useState(false)
  const shared: Shared = {
    coachOn,
    onToggleCoach: () => setCoachOn((c) => !c),
    botFast,
    onBotFast: setBotFast,
  }

  const updateSettings = (s: FamilySettings) => {
    setSettings(s)
    saveSettings(s)
  }
  const goHome = () => {
    setSaved(loadGame())
    setSavedRoom(loadActiveRoom())
    setScreen('home')
  }
  const enterRoom = (target: OnlineTarget) => {
    saveActiveRoom({ ...target, inRoom: true })
    setOnlineError(null)
    setOnline(target)
    setScreen('online')
  }
  const createRoom = async () => {
    if (onlineBusy) return
    setOnlineBusy('create')
    setOnlineError(null)
    const serverUrl = resolveServerUrl()
    try {
      const name = playerName.trim() || 'Player 1'
      if (!playerName.trim()) {
        setPlayerName(name)
        savePlayerName(name)
      }
      const { code } = await createRoomRequest(serverUrl, clientId, name)
      enterRoom({ code, serverUrl })
    } catch (e) {
      setOnlineError(e instanceof Error ? e.message : 'Couldn’t create a room')
    } finally {
      setOnlineBusy(null)
    }
  }
  const joinRoom = async (raw: string) => {
    if (onlineBusy) return
    const code = normalizeCode(raw)
    if (!isValidCode(code)) {
      setOnlineError('Room codes are 4 letters, like FERN.')
      return
    }
    setOnlineBusy('join')
    setOnlineError(null)
    const serverUrl = resolveServerUrl()
    try {
      await fetchRoom(serverUrl, code)
      enterRoom({ code, serverUrl })
    } catch (e) {
      setOnlineError(e instanceof Error ? e.message : 'Couldn’t join that room')
    } finally {
      setOnlineBusy(null)
    }
  }
  const start = () => {
    saveSettings(settings)
    setGame({ state: newFamilyGame(settings), id: Date.now() })
    setScreen('game')
  }

  if (screen === 'online' && online)
    return (
      <OnlineRoom
        key={`${online.serverUrl}/${online.code}`}
        code={online.code}
        serverUrl={online.serverUrl}
        clientId={clientId}
        playerName={playerName}
        onPlayerName={(n) => {
          setPlayerName(n)
          savePlayerName(n)
        }}
        onLeave={() => {
          clearActiveRoom()
          setOnline(null)
          goHome()
        }}
        onHomeKeep={() => {
          saveActiveRoom({ ...online, inRoom: false })
          setOnline(null)
          goHome()
        }}
        shared={shared}
      />
    )
  if (screen === 'tutorial')
    return <TutorialContainer onHome={goHome} onFamily={start} shared={shared} />
  if (screen === 'game' && game)
    return (
      <GameContainer
        key={game.id}
        initial={game.state}
        settings={settings}
        onSettings={updateSettings}
        onPlayAgain={start}
        onHome={goHome}
        shared={shared}
      />
    )
  return (
    <SetupScreen
      settings={settings}
      onChange={updateSettings}
      onStart={start}
      onTutorial={() => setScreen('tutorial')}
      saved={saved}
      online={{
        savedCode: savedRoom?.code ?? null,
        busy: onlineBusy,
        error: onlineError,
        onCreate: createRoom,
        onJoin: joinRoom,
        onRejoin: () => savedRoom && enterRoom({ code: savedRoom.code, serverUrl: savedRoom.serverUrl }),
        onForget: () => {
          clearActiveRoom()
          setSavedRoom(null)
        },
      }}
      onResume={() => {
        if (!saved) return
        setSettings(saved.settings)
        setGame({ state: saved.state, id: Date.now() })
        setScreen('game')
      }}
    />
  )
}

