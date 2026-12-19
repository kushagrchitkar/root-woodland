/**
 * Root Woodland app shell: Home/Setup, the family game (with bot pacing,
 * undo and auto-save) and the 6-step interactive tutorial.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import { RecapModal, buildRecap, type BattleRecap } from './ui/BattleModal'
import { GameScreen } from './ui/GameScreen'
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

const BOT_DELAY = 450
const BOT_DELAY_FAST = 110

/** Play one automatic decision at a time so families can follow along. */
function useAutoPlay(enabled: boolean, fast: boolean, key: unknown, step: () => void) {
  const stepRef = useRef(step)
  stepRef.current = step
  useEffect(() => {
    if (!enabled) return
    const t = window.setTimeout(() => stepRef.current(), fast ? BOT_DELAY_FAST : BOT_DELAY)
    return () => window.clearTimeout(t)
  }, [enabled, fast, key])
}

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
  shared,
}: {
  initial: GameState
  settings: FamilySettings
  onHome: () => void
  onSettings: (s: FamilySettings) => void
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
      onPlayAgain={() => setState(newFamilyGame(settings))}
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
  const [recap, setRecap] = useState<BattleRecap | null>(null)
  const serial = useRef(1000)
  const learner = getTutorialStep(session).faction
  const isAuto = useCallback((f: Faction) => f !== learner, [learner])
  const decider = getDecider(session.state)
  const suggested = useMemo(() => tutorialSuggestedAction(session), [session])

  const apply = (a: Action) => {
    const probe = tryApplyAction(session.state, a)
    if (!probe.ok) throw new Error(probe.reason)
    const next = tutorialApply(session, a)
    if (next.stepIndex !== session.stepIndex || next.finished) {
      const r = buildRecap(probe.state, ++serial.current)
      if (r) setRecap(r)
    }
    setSession(next)
  }

  useAutoPlay(
    !session.finished && !!decider && decider !== learner && !paused && !hold && !recap,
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
        onHold={setHold}
        onHome={onHome}
        hideVictory
        highlight={session.finished ? [] : getTutorialStep(session).highlightClearingIds}
        banner={
          <TutorialBanner
            session={session}
            canDo={!!suggested && decider === learner}
            onDo={() => {
              if (suggested) {
                try {
                  apply(suggested)
                } catch {
                  /* ignore */
                }
              }
            }}
            onRestart={() => setSession((s) => restartTutorialStep(s))}
            onSkip={() => setSession((s) => skipTutorialStep(s))}
          />
        }
      />
      {recap && <RecapModal key={recap.key} recap={recap} names={TUTORIAL_NAMES} onClose={() => setRecap(null)} />}
      {session.finished && !recap && <TutorialFinish onFamily={onFamily} onHome={onHome} />}
    </>
  )
}

// ---------------------------------------------------------------- app

type Screen = 'home' | 'game' | 'tutorial'

export default function App() {
  const [settings, setSettings] = useState<FamilySettings>(loadSettings)
  const [saved, setSaved] = useState<SavedGame | null>(loadGame)
  const [screen, setScreen] = useState<Screen>('home')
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
    setScreen('home')
  }
  const start = () => {
    saveSettings(settings)
    setGame({ state: newFamilyGame(settings), id: Date.now() })
    setScreen('game')
  }

  if (screen === 'tutorial')
    return <TutorialContainer onHome={goHome} onFamily={() => setScreen('home')} shared={shared} />
  if (screen === 'game' && game)
    return (
      <GameContainer
        key={game.id}
        initial={game.state}
        settings={settings}
        onSettings={updateSettings}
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
      onResume={() => {
        if (!saved) return
        setSettings(saved.settings)
        setGame({ state: saved.state, id: Date.now() })
        setScreen('game')
      }}
    />
  )
}

