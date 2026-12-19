/** The 6-step interactive tutorial banner + finish celebration. */
import type { TutorialSession } from '../engine'
import { getTutorialStep } from '../engine'
import { Glyph, Meeple } from './icons'
import { Laurels } from './WoodlandArt'
import { FACTION_COLOR } from './theme'

export function TutorialBanner({
  session,
  onDo,
  onRestart,
  onSkip,
  canDo,
}: {
  session: TutorialSession
  onDo: () => void
  onRestart: () => void
  onSkip: () => void
  canDo: boolean
}) {
  const step = getTutorialStep(session)
  return (
    <section className="tut" style={{ ['--fc' as string]: FACTION_COLOR[step.faction] }} aria-label="Tutorial">
      <div className="tut-top">
        <ol className="tut-dots" aria-label={`Step ${step.index + 1} of ${step.total}`}>
          {Array.from({ length: step.total }, (_, i) => (
            <li
              key={i}
              className={session.completed[i] ? 'is-done' : i === step.index ? 'is-on' : ''}
              aria-current={i === step.index ? 'step' : undefined}
            >
              {session.completed[i] ? <Glyph name="check" size={10} /> : i + 1}
            </li>
          ))}
        </ol>
        <Meeple faction={step.faction} size={22} />
        <h2 className="tut-title">
          {step.index + 1}. {step.title}
        </h2>
      </div>
      <p className="tut-instr">{step.instruction}</p>
      <p className="tut-tip">
        <Glyph name="coach" size={14} /> {step.tip}
      </p>
      <div className="tut-btns">
        <button type="button" className="btn btn-primary sm" onClick={onDo} disabled={!canDo}>
          <Glyph name="play" size={14} /> Do This Step
        </button>
        <button type="button" className="btn sm" onClick={onRestart}>
          <Glyph name="undo" size={14} /> Restart
        </button>
        <button type="button" className="btn sm" onClick={onSkip}>
          Skip <Glyph name="endPhase" size={14} />
        </button>
      </div>
      {session.message && !session.finished && (
        <p className="tut-msg" role="status">
          {session.message}
        </p>
      )}
    </section>
  )
}

export function TutorialFinish({ onFamily, onHome }: { onFamily: () => void; onHome: () => void }) {
  return (
    <div className="victory" role="dialog" aria-modal="true" aria-label="Tutorial complete">
      <section className="victory-card">
        <div className="victory-cup">
          <Laurels />
          <Glyph name="trophy" size={68} />
        </div>
        <div className="victory-meeples">
          {(['marquise', 'eyrie', 'alliance', 'vagabond'] as const).map((f) => (
            <Meeple key={f} faction={f} size={52} />
          ))}
        </div>
        <div className="victory-ribbon">
          <h2>Tutorial complete!</h2>
        </div>
        <p className="victory-how">You know Rule, Wood, Battle, the Decree, Sympathy and Ruins.</p>
        <div className="victory-btns">
          <button type="button" className="btn btn-primary big" onClick={onFamily}>
            Start Family Game
          </button>
          <button type="button" className="btn big" onClick={onHome}>
            Home
          </button>
        </div>
      </section>
    </div>
  )
}
