import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { chooseBotAction } from '../ai'
import {
  applyAction,
  canUndo,
  createGame,
  deserializeGame,
  getDecider,
  serializeGame,
  tryApplyAction,
  undoLastAction,
} from '../game'
import { botGame, playOut } from './helpers'

function engineFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) return f === '__tests__' ? [] : engineFiles(p)
    return p.endsWith('.ts') ? [p] : []
  })
}

describe('Engine purity & determinism', () => {
  it('has no React, DOM, timer, Node or Math.random dependencies', () => {
    const files = engineFiles(join(__dirname, '..'))
    expect(files.length).toBeGreaterThan(10)
    for (const f of files) {
      const src = readFileSync(f, 'utf8')
      expect(src, f).not.toMatch(/from ['"](react|react-dom|node:|fs|path)/)
      expect(src, f).not.toMatch(
        /\b(window|document|localStorage|globalThis)\s*\.|\b(setTimeout|setInterval|requestAnimationFrame)\s*\(|Math\.random|Date\.now/,
      )
    }
  })

  it('replays identically from the same seed', () => {
    const a = playOut(botGame(42, ['marquise', 'eyrie', 'alliance', 'vagabond'])).state
    const b = playOut(botGame(42, ['marquise', 'eyrie', 'alliance', 'vagabond'])).state
    expect(serializeGame(a)).toBe(serializeGame(b))
    const c = playOut(botGame(43, ['marquise', 'eyrie', 'alliance', 'vagabond'])).state
    expect(serializeGame(c)).not.toBe(serializeGame(a))
  })

  it('never mutates the input state', () => {
    let s = botGame(8, ['marquise', 'eyrie', 'alliance', 'vagabond'])
    for (let i = 0; i < 200 && !s.winner; i++) {
      const before = serializeGame(s)
      const next = applyAction(s, chooseBotAction(s)!)
      expect(serializeGame(s)).toBe(before)
      s = next
    }
  })
})

describe('Serialization', () => {
  it('round-trips mid-game and continues identically', () => {
    let s = botGame(9, ['marquise', 'eyrie', 'alliance', 'vagabond'])
    for (let i = 0; i < 150; i++) s = applyAction(s, chooseBotAction(s)!)
    const json = serializeGame(s)
    const r = deserializeGame(json)
    expect(serializeGame(r)).toBe(json)
    const a = playOut(s).state
    const b = playOut(r).state
    expect(serializeGame(a)).toBe(serializeGame(b))
  })

  it('rejects junk', () => {
    expect(() => deserializeGame('{"version":2}')).toThrow()
  })
})

describe('Undo', () => {
  it('restores previous states step by step', () => {
    let s = createGame({ seed: 5, factions: ['marquise', 'eyrie'], quickSetup: true })
    expect(canUndo(s)).toBe(false)
    const snapshots = [serializeGame(s)]
    for (let i = 0; i < 12; i++) {
      s = applyAction(s, chooseBotAction(s)!)
      snapshots.push(serializeGame(s))
    }
    for (let i = snapshots.length - 2; i >= 0; i--) {
      s = undoLastAction(s)
      expect(serializeGame({ ...s, lastEvents: [] })).toBe(
        serializeGame({ ...deserializeGame(snapshots[i]!), lastEvents: [] }),
      )
    }
    expect(canUndo(s)).toBe(false)
  })

  it('keeps a bounded history and can be disabled', () => {
    let s = createGame({ seed: 5, factions: ['marquise', 'eyrie'], quickSetup: true, undoLimit: 3 })
    for (let i = 0; i < 10; i++) s = applyAction(s, chooseBotAction(s)!)
    expect(s.history).toHaveLength(3)
    expect(s.history.every((h) => h.history.length === 0)).toBe(true)
    let t = createGame({ seed: 5, factions: ['marquise', 'eyrie'], quickSetup: true, undoLimit: 0 })
    t = applyAction(t, chooseBotAction(t)!)
    expect(canUndo(t)).toBe(false)
  })
})

describe('Rule errors', () => {
  it('rejects illegal actions without throwing from tryApplyAction', () => {
    const s = createGame({ seed: 5, factions: ['marquise', 'eyrie'], quickSetup: true })
    expect(getDecider(s)).toBe('marquise')
    expect(tryApplyAction(s, { type: 'explore' })).toMatchObject({ ok: false, reason: 'Vagabond only' })
    expect(tryApplyAction(s, { type: 'move', from: 1, to: 3, count: 1 })).toMatchObject({
      ok: false,
      reason: 'Clearings not connected',
    })
    expect(() => createGame({ seed: 1, factions: ['marquise'] })).toThrow()
    expect(() => createGame({ seed: 1, factions: ['marquise', 'marquise'] })).toThrow()
  })

  it('refuses actions after the game ends', () => {
    const s = playOut(botGame(3, ['marquise', 'eyrie'])).state
    expect(s.winner).not.toBeNull()
    expect(tryApplyAction(s, { type: 'endPhase' })).toMatchObject({ ok: false, code: 'gameOver' })
  })
})
