import { describe, expect, it } from 'vitest'
import { chooseBotAction } from '../ai'
import { getCoachHint } from '../coach'
import { explainClearing, getActionOverview, type ActionOverviewEntry } from '../explain'
import { applyAction } from '../game'
import { CLEARING_IDS } from '../map'
import {
  createTutorialGame,
  getTutorialStep,
  restartTutorialStep,
  skipTutorialStep,
  tutorialApply,
  tutorialSuggestedAction,
  TUTORIAL_STEP_COUNT,
} from '../tutorial'
import type { GameState } from '../types'
import {
  building,
  emptyGame,
  game,
  keep,
  plain,
  setHand,
  setSupporters,
  setTurn,
  warriors,
  wood,
} from './fixtures'
import { botGame } from './helpers'

const words = (t: string) => t.trim().split(/\s+/).length
const entry = (s: GameState, key: string): ActionOverviewEntry => {
  const e = getActionOverview(s).entries.find((x) => x.key === key)
  if (!e) throw new Error(`no entry ${key}`)
  return e
}

describe('getActionOverview', () => {
  it('lists every Marquise Daylight action with availability', () => {
    const s = game(['marquise', 'eyrie', 'alliance', 'vagabond'])
    expect(s.turn).toMatchObject({ faction: 'marquise', phase: 'daylight' })
    const o = getActionOverview(s)
    expect(o.context).toBe('turn')
    expect(o.entries.map((e) => e.key)).toEqual(
      expect.arrayContaining([
        'craft',
        'march',
        'battle',
        'recruit',
        'build:sawmill',
        'build:workshop',
        'build:recruiter',
        'overwork',
        'hawks',
        'endPhase',
      ]),
    )
    for (const e of o.entries) {
      expect(words(e.shortLabel)).toBeLessThanOrEqual(3)
      if (e.available) {
        expect(e.preview).toBeDefined()
        expect(e.actions.length).toBeGreaterThan(0)
      } else {
        expect(words(e.lockReason!.shortText)).toBeGreaterThanOrEqual(2)
        expect(words(e.lockReason!.shortText)).toBeLessThanOrEqual(6)
      }
    }
    expect(entry(s, 'march').available).toBe(true)
    expect(entry(s, 'recruit').available).toBe(true)
  })

  it('explains locked actions with short reasons, highlights and missing icons', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    warriors(s, 1, { marquise: 2 })
    warriors(s, 5, { marquise: 1 })
    building(s, 1, 'marquise', 'sawmill')
    building(s, 5, 'marquise', 'recruiter')
    setHand(s, 'marquise', plain('rabbit', 1))
    setTurn(s, 'marquise', 'daylight')
    const build = entry(s, 'build:sawmill')
    expect(build.available).toBe(false)
    expect(build.lockReason).toMatchObject({
      shortText: 'Need 1 connected Wood',
      missingIcons: ['wood'],
    })
    expect(build.lockReason!.highlightClearingIds).toEqual([5]) // 1 is full; 5 lacks Wood
    expect(entry(s, 'overwork').lockReason!.shortText).toBe('Need matching Fox card')
    expect(entry(s, 'hawks').lockReason!.shortText).toBe('Need a Bird card')
    const recruited = applyAction(s, { type: 'recruit' })
    expect(entry(recruited, 'recruit').lockReason!.shortText).toBe('Already Recruited this turn')
    wood(s, 1, 1)
    const ok = entry(s, 'build:sawmill')
    expect(ok.available).toBe(true)
    expect(ok.preview!.vpRange).toEqual([1, 1])
    expect(ok.preview!.connectedWoodPaths.find((p) => p.clearingId === 5)).toMatchObject({ wood: 1 })
  })

  it('previews battles (Defenseless, Guerrilla War) and Outrage', () => {
    const s = emptyGame(['marquise', 'alliance'])
    warriors(s, 9, { marquise: 3 })
    building(s, 9, 'alliance', 'base', 'rabbit')
    s.clearings[8]!.tokens.push({ type: 'sympathy', faction: 'alliance' })
    s.alliance!.sympathySupply--
    setTurn(s, 'marquise', 'daylight')
    const b = entry(s, 'battle')
    expect(b.preview!.battlePreviews[0]).toMatchObject({
      clearingId: 9,
      defender: 'alliance',
      defenseless: true,
      guerrillaWar: true,
      attackerMaxHits: 4,
    })
    expect(b.preview!.triggersOutrage).toBe(true)
    expect(b.preview!.vpRange).toEqual([0, 2])
  })

  it('shows Vagabond item locks', () => {
    const s = emptyGame(['marquise', 'vagabond'])
    s.vagabond!.location = { kind: 'clearing', id: 10 }
    s.vagabond!.items.forEach((i) => (i.exhausted = true))
    setTurn(s, 'vagabond', 'daylight')
    expect(entry(s, 'move').lockReason).toMatchObject({
      shortText: 'Need 1 Ready Boot',
      missingIcons: ['boot'],
    })
    expect(entry(s, 'explore').lockReason!.shortText).toBe('Need 1 Ready Torch')
    s.vagabond!.items.forEach((i) => (i.exhausted = false))
    expect(entry(s, 'explore').available).toBe(true)
    expect(entry(s, 'explore').preview!.vpRange).toEqual([1, 1])
  })

  it('flags Eyrie Decree columns that risk Turmoil', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    building(s, 3, 'eyrie', 'roost')
    warriors(s, 3, { eyrie: 3 })
    setHand(s, 'eyrie', plain('rabbit', 2))
    setTurn(s, 'eyrie', 'birdsong')
    expect(entry(s, 'decree:recruit').preview!.turmoilRisk).toBe(true) // no rabbit roost
    expect(entry(s, 'decree:move').preview!.turmoilRisk).toBe(true) // no warriors in rabbit clearings
    const hint = getCoachHint(s)
    expect(hint.suggestedAction?.type).toBe('addToDecree')
  })

  it('groups battle and prompt decisions', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    warriors(s, 9, { marquise: 2, eyrie: 1 })
    setHand(s, 'eyrie', [0]) // card 0 is a Bird Ambush
    setTurn(s, 'marquise', 'daylight')
    const n = applyAction(s, { type: 'battle', clearingId: 9, defender: 'eyrie' })
    const o = getActionOverview(n)
    expect(o.context).toBe('battle')
    expect(o.decider).toBe('eyrie')
    expect(o.entries.map((e) => e.shortLabel)).toEqual(['No Ambush', 'Ambush!'])
  })
})

describe('explainClearing', () => {
  it('reports Rule tally, tiebreak, pieces and ruins', () => {
    const s = emptyGame(['marquise', 'eyrie', 'vagabond'])
    warriors(s, 10, { marquise: 2, eyrie: 2 })
    s.vagabond!.location = { kind: 'clearing', id: 10 }
    const x = explainClearing(s, 10)
    expect(x.rule.ruler).toBe('eyrie')
    expect(x.tiebreakBadge).toBe('Eyrie win ties')
    expect(x.ruins).toBe('hidden')
    expect(x.slots).toEqual({ total: 2, open: 1, ruinSlot: true })
    expect(x.pieces.find((p) => p.faction === 'vagabond')!.pawn).toBe(true)
    expect(x.actionVerdict).toBeNull()
  })

  it('gives a 2–5 word verdict for the selected action', () => {
    const s = emptyGame(['marquise', 'eyrie', 'alliance'])
    keep(s, 1)
    warriors(s, 1, { marquise: 1 })
    setSupporters(s, plain('fox', 3))
    setTurn(s, 'alliance', 'birdsong')
    expect(explainClearing(s, 1, 'spreadSympathy').actionVerdict).toEqual({
      ok: false,
      text: 'Keep blocks placement',
    })
    expect(explainClearing(s, 3, 'spreadSympathy').actionVerdict).toEqual({
      ok: true,
      text: 'Can spread Sympathy',
    })
    setTurn(s, 'marquise', 'daylight')
    warriors(s, 5, { marquise: 1 })
    building(s, 1, 'marquise', 'sawmill')
    expect(explainClearing(s, 5, 'build:sawmill').actionVerdict!.text).toBe('Need 1 connected Wood')
    for (const id of CLEARING_IDS) {
      const v = explainClearing(s, id, 'build:workshop').actionVerdict!
      expect(words(v.text)).toBeGreaterThanOrEqual(2)
      expect(words(v.text)).toBeLessThanOrEqual(5)
    }
  })
})

describe('Coach', () => {
  it('suggests a concrete action with a headline and reason', () => {
    const s = game(['marquise', 'eyrie', 'alliance', 'vagabond'])
    const h = getCoachHint(s)
    expect(h.suggestedAction).not.toBeNull()
    expect(h.headline.length).toBeGreaterThan(3)
    expect(words(h.shortWhy)).toBeLessThanOrEqual(8)
  })

  it('warns about Turmoil risk and opponents near victory', () => {
    const s = emptyGame(['marquise', 'eyrie'])
    building(s, 3, 'eyrie', 'roost')
    const rabbit = plain('rabbit', 1)[0]!
    setHand(s, 'eyrie', [rabbit, plain('fox', 1)[0]!])
    s.players.eyrie!.hand.shift()
    s.eyrie!.decree.battle.push({ cardId: rabbit }) // no warriors anywhere: unfulfillable
    setTurn(s, 'eyrie', 'birdsong')
    expect(getCoachHint(s).warning).toMatch(/^Turmoil risk/)
    const m = emptyGame(['marquise', 'eyrie'])
    m.players.eyrie!.vp = 27
    warriors(m, 1, { marquise: 2 })
    setTurn(m, 'marquise', 'daylight')
    expect(getCoachHint(m).warning).toBe('Eyrie near 30 VP!')
  })

  it('works for every decision in a bot game', () => {
    let s = botGame(11, ['marquise', 'eyrie', 'alliance', 'vagabond'])
    for (let i = 0; i < 120 && !s.winner; i++) {
      const h = getCoachHint(s)
      expect(h.suggestedAction).not.toBeNull()
      s = applyAction(s, chooseBotAction(s)!)
    }
  })
})

describe('Tutorial', () => {
  it('has 6 steps and completes by following suggestions', () => {
    let t = createTutorialGame()
    expect(TUTORIAL_STEP_COUNT).toBe(6)
    const titles: string[] = []
    for (let i = 0; i < 100 && !t.finished; i++) {
      const info = getTutorialStep(t)
      if (!titles.includes(info.title)) titles.push(info.title)
      expect(info.instruction.length).toBeGreaterThan(10)
      t = tutorialApply(t, tutorialSuggestedAction(t)!)
    }
    expect(t.finished).toBe(true)
    expect(t.completed).toEqual([true, true, true, true, true, true])
    expect(titles).toEqual([
      'Rule & March',
      'Connected Wood & Build',
      'Battle & Dice',
      'Decree & Turmoil',
      'Spread Sympathy',
      'Slip & Explore Ruins',
    ])
  })

  it('steps teach the right faction and can restart or skip', () => {
    let t = createTutorialGame()
    expect(getTutorialStep(t)).toMatchObject({ faction: 'marquise', index: 0, total: 6 })
    expect(getTutorialStep(t).highlightClearingIds).toEqual([1, 10])
    t = skipTutorialStep(skipTutorialStep(t))
    expect(getTutorialStep(t)).toMatchObject({ title: 'Battle & Dice', faction: 'marquise' })
    const battle = tutorialApply(t, tutorialSuggestedAction(t)!)
    expect(battle.completed[2]).toBe(true)
    expect(battle.state.turn.faction).toBe('eyrie')
    t = skipTutorialStep(skipTutorialStep(t))
    expect(getTutorialStep(t).faction).toBe('alliance')
    expect(restartTutorialStep(t).stepIndex).toBe(4)
    t = skipTutorialStep(t)
    expect(getTutorialStep(t).faction).toBe('vagabond')
    expect(t.state.vagabond!.location).toEqual({ kind: 'forest', id: 'F3' })
  })
})

describe('Short texts everywhere', () => {
  it('keeps lock reasons, labels and verdicts short across real games', () => {
    for (const seed of [21, 22]) {
      let s = botGame(seed, ['marquise', 'eyrie', 'alliance', 'vagabond'])
      for (let i = 0; i < 400 && !s.winner; i++) {
        if (i % 3 === 0) {
          const o = getActionOverview(s)
          for (const e of o.entries) {
            expect(words(e.shortLabel), e.shortLabel).toBeLessThanOrEqual(3)
            if (!e.available) {
              const n = words(e.lockReason!.shortText)
              expect(n, e.lockReason!.shortText).toBeGreaterThanOrEqual(2)
              expect(n, e.lockReason!.shortText).toBeLessThanOrEqual(6)
            }
          }
          if (o.context === 'turn' && i % 9 === 0) {
            const key = o.entries[0]!.key
            for (const id of CLEARING_IDS) {
              const v = explainClearing(s, id, key).actionVerdict
              if (v) {
                expect(words(v.text), v.text).toBeGreaterThanOrEqual(2)
                expect(words(v.text), v.text).toBeLessThanOrEqual(5)
              }
            }
          }
        }
        s = applyAction(s, chooseBotAction(s)!)
        for (const e of s.lastEvents) {
          expect(words(e.label), e.label).toBeLessThanOrEqual(6)
          expect(e.label.length, e.label).toBeLessThanOrEqual(34)
        }
      }
    }
  }, 60_000)
})
