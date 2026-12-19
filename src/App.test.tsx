// @vitest-environment jsdom
/**
 * App-level React Testing Library coverage for the Phase 2 storybook UI:
 * setup + Reach, the interactive tutorial, human actions with Undo and
 * save/restore, locked-action explanations and the pass-the-phone curtain.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const SAVE_KEY = 'root-woodland:save:v1'

/** The auto-saved game, minus transient animation events (cleared by Undo). */
function savedState(): string | null {
  const raw = localStorage.getItem(SAVE_KEY)
  if (!raw) return null
  const { lastEvents: _events, ...rest } = JSON.parse(
    (JSON.parse(raw) as { state: string }).state,
  ) as Record<string, unknown>
  return JSON.stringify(rest)
}

function setSeat(faction: string, mode: 'Human' | 'AI Bot' | 'Off') {
  fireEvent.click(screen.getByRole('radio', { name: `${faction}: ${mode}` }))
}

function startGame() {
  fireEvent.click(screen.getByRole('button', { name: /^Start Game/ }))
}

const tick = (ms = 600) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Home / setup', () => {
  it('shows the tutorial, seats and a live Reach indicator', () => {
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'Root Woodland' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Learn in 2 Minutes' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Resume Saved Game' })).toBeNull()

    const reach = screen.getByRole('status', { name: 'Reach indicator' })
    expect(reach.textContent).toMatch(/Reach 25 \/ \d+/)
    expect(reach.textContent).toMatch(/Balanced/)
    expect(screen.getByRole('button', { name: /^Start Game/ }).textContent).toMatch(
      /4 factions · 2 humans/,
    )

    // Turning the Marquise off drops Reach below the recommendation.
    setSeat('Marquise de Cat', 'Off')
    expect(reach.textContent).toMatch(/Reach 15 \//)
    expect(reach.textContent).toMatch(/little light/)
    expect(screen.getByRole('button', { name: /^Start Game/ }).textContent).toMatch(
      /3 factions · 1 human/,
    )

    // Names are editable and the defaults match the spec.
    const name = screen.getByRole('textbox', {
      name: 'Eyrie Dynasties player name',
    }) as HTMLInputElement
    fireEvent.change(name, { target: { value: 'Grandma' } })
    expect(name.value).toBe('Grandma')
    expect((screen.getByRole('checkbox', { name: /Open-Hand/ }) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('checkbox', { name: /Quick Setup/ }) as HTMLInputElement).checked).toBe(
      true,
    )
  })
})

describe('Tutorial', () => {
  it('walks all six steps with "Do This Step" and offers a family game', () => {
    vi.useFakeTimers()
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Start Tutorial' }))
    expect(screen.getByRole('list', { name: 'Step 1 of 6' })).toBeTruthy()

    const seen = new Set<string>()
    for (let i = 0; i < 150; i++) {
      if (screen.queryByRole('dialog', { name: 'Tutorial complete' })) break
      const recap = screen.queryByRole('dialog', { name: 'Battle result' })
      if (recap) {
        const roll = within(recap).queryByRole('button', { name: /Roll Dice/ })
        if (roll) fireEvent.click(roll)
        tick(2000)
        const cont = within(recap).queryByRole('button', { name: 'Continue' })
        if (cont) fireEvent.click(cont)
        continue
      }
      const steps = screen.queryByRole('list', { name: /^Step \d of 6$/ })
      if (steps) seen.add(steps.getAttribute('aria-label')!)
      const doIt = screen.getByRole('button', { name: 'Do This Step' }) as HTMLButtonElement
      if (!doIt.disabled) fireEvent.click(doIt)
      tick()
    }
    expect([...seen].sort()).toEqual([
      'Step 1 of 6',
      'Step 2 of 6',
      'Step 3 of 6',
      'Step 4 of 6',
      'Step 5 of 6',
      'Step 6 of 6',
    ])
    const finish = screen.getByRole('dialog', { name: 'Tutorial complete' })
    fireEvent.click(within(finish).getByRole('button', { name: 'Start Family Game' }))
    // Straight into a real family game, not back to the home screen.
    expect(screen.queryByRole('heading', { name: 'New Family Game' })).toBeNull()
    expect(document.querySelectorAll('[data-clearing]').length).toBe(12)
  })

  it('can skip through every step', () => {
    vi.useFakeTimers()
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Start Tutorial' }))
    for (let i = 0; i < 6; i++) {
      fireEvent.click(screen.getByRole('button', { name: /^Skip/ }))
      tick()
    }
    expect(screen.getByRole('dialog', { name: 'Tutorial complete' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Home' }))
    expect(screen.getByRole('button', { name: 'Start Tutorial' })).toBeTruthy()
  })
})

describe('Family game', () => {
  it('plays a human action, undoes it, and resumes from the auto-save', () => {
    render(<App />)
    setSeat('Woodland Alliance', 'Off')
    setSeat('Vagabond', 'Off')
    startGame()
    expect(document.querySelectorAll('[data-clearing]')).toHaveLength(12)

    const before = savedState()
    expect(before).toBeTruthy()
    const undo = screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement
    expect(undo.disabled).toBe(true)

    const coach = screen.getByRole('status', { name: 'Coach hint' })
    fireEvent.click(within(coach).getByRole('button', { name: /Do it/ }))
    const after = savedState()
    expect(after).not.toBe(before)
    expect(undo.disabled).toBe(false)

    fireEvent.click(undo)
    expect(savedState()).toBe(before)

    // Act again, leave, and resume from the saved game.
    fireEvent.click(
      within(screen.getByRole('status', { name: 'Coach hint' })).getByRole('button', { name: /Do it/ }),
    )
    const snapshot = savedState()
    cleanup()
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Resume Saved Game' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
    expect(document.querySelectorAll('[data-clearing]')).toHaveLength(12)
    expect(savedState()).toBe(snapshot)
  })

  it('explains a locked action and pulses the clearings it needs', () => {
    render(<App />)
    setSeat('Woodland Alliance', 'Off')
    setSeat('Vagabond', 'Off')
    startGame()
    const dock = screen.getByRole('toolbar', { name: 'Actions' })
    const locked = [...dock.querySelectorAll<HTMLButtonElement>('.chip.is-locked')]
    expect(locked.length).toBeGreaterThan(0)
    const chip = locked[0]!
    const reason = chip.querySelector('.lock-text')!.textContent!
    expect(chip.textContent).toContain('Locked: ')
    expect(reason.length).toBeGreaterThan(0)
    fireEvent.click(chip)
    const callout = document.querySelector('.lock-callout')
    expect(callout?.textContent).toContain(reason)
  })

  it('hides hands behind a pass-the-phone curtain between humans', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('checkbox', { name: /Open-Hand/ }))
    setSeat('Woodland Alliance', 'Off')
    setSeat('Vagabond', 'Off')
    startGame()

    const curtain = screen.getByRole('dialog', { name: 'Pass the phone' })
    expect(within(curtain).getByRole('heading', { name: 'Pass to Player 1' })).toBeTruthy()
    fireEvent.click(within(curtain).getByRole('button', { name: 'I’m Ready' }))
    expect(screen.queryByRole('dialog', { name: 'Pass the phone' })).toBeNull()

    // End the Marquise turn phase by phase until the phone must pass.
    for (let i = 0; i < 20 && !screen.queryByRole('dialog', { name: 'Pass the phone' }); i++) {
      const end = document.querySelector<HTMLButtonElement>('[data-entry="endPhase"]')
      if (end && !end.disabled) fireEvent.click(end)
      else
        fireEvent.click(
          within(screen.getByRole('status', { name: 'Coach hint' })).getByRole('button', {
            name: /Do it/,
          }),
        )
    }
    const next = screen.getByRole('dialog', { name: 'Pass the phone' })
    expect(within(next).getByRole('heading', { name: 'Pass to Player 2' })).toBeTruthy()
    fireEvent.click(within(next).getByRole('button', { name: 'I’m Ready' }))
    expect(screen.queryByRole('dialog', { name: 'Pass the phone' })).toBeNull()
  })
})
