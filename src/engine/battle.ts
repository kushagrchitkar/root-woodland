/**
 * Interactive step-by-step battle:
 * ambush → counterAmbush → roll → attacker/defender modifiers → assignHits → done.
 * Windows with no possible choice are skipped automatically.
 */
import { card } from './deck'
import {
  addVp,
  discardCard,
  emit,
  ensure,
  fail,
  logLine,
  player,
  removeBuilding,
  removeToken,
  removeWarriors,
  takeFromHand,
} from './core'
import { FACTION_SHORT } from './factions/data'
import { damageableIndices, undamagedCount, vbItems } from './factions/vagabondItems'
import { clearing, isPresent, suitOf } from './map'
import { randomInt } from './rng'
import type { BattleState, Faction, GameState, HitPick, PersistentEffect } from './types'

export function hasEffect(s: GameState, f: Faction, effect: PersistentEffect): boolean {
  return !!s.players[f]?.crafted.some((id) => card(id).effect === effect)
}

export function effectCard(s: GameState, f: Faction, effect: PersistentEffect): number | null {
  return s.players[f]?.crafted.find((id) => card(id).effect === effect) ?? null
}

/** Warriors that count for capping rolled hits. */
export function battleStrength(s: GameState, f: Faction, clearingId: number): number {
  if (f === 'vagabond') return isPresent(s, 'vagabond', clearingId) ? undamagedCount(s, 'sword') : 0
  return clearing(s, clearingId).warriors[f]
}

export function ambushOptions(s: GameState, f: Faction, clearingId: number): number[] {
  const suit = suitOf(clearingId)
  return (s.players[f]?.hand ?? []).filter((id) => {
    const c = card(id)
    return c.kind === 'ambush' && (c.suit === suit || c.suit === 'bird')
  })
}

/** Factions that could be attacked by `attacker` in a clearing. */
export function battleTargets(s: GameState, attacker: Faction, clearingId: number): Faction[] {
  return s.order.filter((f) => {
    if (f === attacker) return false
    if (f === 'vagabond') return isPresent(s, 'vagabond', clearingId)
    const c = clearing(s, clearingId)
    return (
      c.warriors[f] > 0 ||
      c.buildings.some((b) => b.faction === f) ||
      c.tokens.some((t) => t.faction === f)
    )
  })
}

export function startBattle(
  s: GameState,
  attacker: Faction,
  defender: Faction,
  clearingId: number,
  opts: { free?: boolean } = {},
): void {
  ensure(attacker !== defender, 'selfBattle', 'Cannot battle yourself')
  ensure(
    battleStrength(s, attacker, clearingId) > 0 ||
      (attacker === 'vagabond' && isPresent(s, 'vagabond', clearingId)),
    'noWarriors',
    'Need warriors there',
  )
  ensure(
    battleTargets(s, attacker, clearingId).includes(defender),
    'noDefender',
    'No enemy pieces there',
  )
  const v = s.vagabond
  const hostileAtStart = v
    ? (Object.keys(v.relationships) as Faction[]).filter((f) => v.relationships[f] === 'hostile')
    : []
  const b: BattleState = {
    attacker,
    defender,
    clearingId,
    step: 'ambush',
    ambushCard: null,
    counterAmbushCard: null,
    ambushHits: 0,
    dice: null,
    attackerRolled: 0,
    defenderRolled: 0,
    attackerBonus: 0,
    defenderBonus: 0,
    bonusLabels: [],
    attackerArmorers: false,
    defenderArmorers: false,
    sappers: false,
    brutalTactics: false,
    attackerHits: 0,
    defenderHits: 0,
    pendingHits: [],
    hitsStage: 'main',
    defenseless: false,
    removedPieces: {},
    removedWarriors: {},
    hostileAtStart,
    free: !!opts.free,
    vagabondTurn: s.turn.faction === 'vagabond',
  }
  s.battle = b
  emit(s, {
    type: 'battle',
    faction: attacker,
    target: defender,
    clearingId,
    label: `${FACTION_SHORT[attacker]} attack!`,
  })
  logLine(s, `${FACTION_SHORT[attacker]} battles ${FACTION_SHORT[defender]} in clearing ${clearingId}`)
  advanceBattle(s)
}

function canAmbushNow(s: GameState, b: BattleState): boolean {
  if (hasEffect(s, b.attacker, 'scoutingParty')) return false
  return ambushOptions(s, b.defender, b.clearingId).length > 0
}

function attackerModifierOptions(
  s: GameState,
  b: BattleState,
): { armorers: boolean; brutalTactics: boolean } {
  return {
    armorers: hasEffect(s, b.attacker, 'armorers') && b.defenderRolled > 0,
    brutalTactics: hasEffect(s, b.attacker, 'brutalTactics'),
  }
}

function defenderModifierOptions(
  s: GameState,
  b: BattleState,
): { armorers: boolean; sappers: boolean } {
  return {
    armorers: hasEffect(s, b.defender, 'armorers') && b.attackerRolled > 0,
    sappers: hasEffect(s, b.defender, 'sappers'),
  }
}

export function battleModifierOptions(s: GameState): {
  armorers: boolean
  sappers: boolean
  brutalTactics: boolean
} {
  const b = s.battle
  if (!b) return { armorers: false, sappers: false, brutalTactics: false }
  if (b.step === 'attackerModifiers') return { ...attackerModifierOptions(s, b), sappers: false }
  if (b.step === 'defenderModifiers') return { ...defenderModifierOptions(s, b), brutalTactics: false }
  return { armorers: false, sappers: false, brutalTactics: false }
}

/** Run automatic steps until a real decision is needed or the battle ends. */
export function advanceBattle(s: GameState): void {
  for (let guard = 0; guard < 50; guard++) {
    const b = s.battle
    if (!b || s.winner) return
    switch (b.step) {
      case 'ambush':
        if (canAmbushNow(s, b)) return
        roll(s, b)
        continue
      case 'counterAmbush':
        if (ambushOptions(s, b.attacker, b.clearingId).length > 0) return
        applyAmbushHits(b)
        continue
      case 'attackerModifiers': {
        const o = attackerModifierOptions(s, b)
        if (o.armorers || o.brutalTactics) return
        b.step = 'defenderModifiers'
        continue
      }
      case 'defenderModifiers': {
        const o = defenderModifierOptions(s, b)
        if (o.armorers || o.sappers) return
        lockInHits(s, b)
        continue
      }
      case 'assignHits':
        if (resolveAutoHits(s, b)) return
        continue
      case 'done':
        finishBattle(s, b)
        return
    }
  }
}

function roll(s: GameState, b: BattleState): void {
  const d1 = randomInt(s, 4)
  const d2 = randomInt(s, 4)
  const high = Math.max(d1, d2)
  const low = Math.min(d1, d2)
  b.dice = [d1, d2]
  const guerrilla = b.defender === 'alliance'
  const atkRaw = guerrilla ? low : high
  const defRaw = guerrilla ? high : low
  const atkStrength = battleStrength(s, b.attacker, b.clearingId)
  const defStrength = battleStrength(s, b.defender, b.clearingId)
  b.attackerRolled = Math.min(atkRaw, atkStrength)
  b.defenderRolled = Math.min(defRaw, defStrength)
  b.defenseless = defStrength === 0
  b.bonusLabels = []
  if (b.defenseless) {
    b.attackerBonus++
    b.bonusLabels.push('Defenseless +1')
  }
  if (b.attacker === 'eyrie' && s.eyrie?.leader === 'commander') {
    b.attackerBonus++
    b.bonusLabels.push('Commander +1')
  }
  emit(s, {
    type: 'dice',
    faction: b.attacker,
    target: b.defender,
    clearingId: b.clearingId,
    amount: b.attackerRolled,
    label: `🎲 ${atkRaw} vs ${defRaw}${guerrilla ? ' (Guerrilla)' : ''}`,
    detail: `${d1},${d2}`,
  })
  logLine(
    s,
    `Dice ${d1} & ${d2}: ${FACTION_SHORT[b.attacker]} rolls ${b.attackerRolled}, ${FACTION_SHORT[b.defender]} rolls ${b.defenderRolled}${guerrilla ? ' (Guerrilla War)' : ''}`,
  )
  b.step = 'attackerModifiers'
}

function applyAmbushHits(b: BattleState): void {
  b.ambushHits = 2
  b.hitsStage = 'ambush'
  b.pendingHits = [{ taker: b.attacker, dealer: b.defender, count: 2 }]
  b.step = 'assignHits'
}

function lockInHits(s: GameState, b: BattleState): void {
  if (b.brutalTactics) {
    b.attackerBonus++
    b.bonusLabels.push('Brutal Tactics +1')
    addVp(s, b.defender, 1, 'Brutal Tactics', b.clearingId)
  }
  if (b.sappers) {
    b.defenderBonus++
    b.bonusLabels.push('Sappers +1')
  }
  b.attackerHits = (b.defenderArmorers ? 0 : b.attackerRolled) + b.attackerBonus
  b.defenderHits = (b.attackerArmorers ? 0 : b.defenderRolled) + b.defenderBonus
  b.hitsStage = 'main'
  b.pendingHits = []
  if (b.attackerHits > 0)
    b.pendingHits.push({ taker: b.defender, dealer: b.attacker, count: b.attackerHits })
  if (b.defenderHits > 0)
    b.pendingHits.push({ taker: b.attacker, dealer: b.defender, count: b.defenderHits })
  b.step = 'assignHits'
}

/** Options a hit-taker may choose from after warriors are gone. */
export function hitOptions(s: GameState, taker: Faction, clearingId: number): HitPick[] {
  if (taker === 'vagabond') return damageableIndices(s).map((index) => ({ kind: 'item', index }))
  const c = clearing(s, clearingId)
  return [
    ...c.buildings
      .filter((b) => b.faction === taker)
      .map((b) => ({ kind: 'building', building: b.type, suit: b.suit }) as HitPick),
    ...c.tokens
      .filter((t) => t.faction === taker)
      .map((t) => ({ kind: 'token', token: t.type }) as HitPick),
  ]
}

function pickKey(p: HitPick): string {
  if (p.kind === 'item') return `item:${p.index}`
  if (p.kind === 'building') return `b:${p.building}:${p.suit ?? ''}`
  return `t:${p.token}`
}

/** Apply automatic hits; returns true if a choice is required from the taker. */
function resolveAutoHits(s: GameState, b: BattleState): boolean {
  while (b.pendingHits.length) {
    const ph = b.pendingHits[0]!
    if (ph.taker !== 'vagabond') {
      const w = Math.min(ph.count, clearing(s, b.clearingId).warriors[ph.taker])
      if (w > 0) {
        dealWarriorHits(s, b, ph.taker, ph.dealer, w)
        ph.count -= w
      }
    }
    const opts = hitOptions(s, ph.taker, b.clearingId)
    if (ph.count <= 0 || opts.length === 0) {
      b.pendingHits.shift()
      continue
    }
    const distinct = new Set(opts.map(pickKey))
    if (ph.count >= opts.length || distinct.size === 1) {
      applyPicks(s, b, ph.taker, ph.dealer, opts.slice(0, Math.min(ph.count, opts.length)))
      b.pendingHits.shift()
      continue
    }
    if (ph.taker === 'vagabond') {
      // Identical item choices (same type & state) need no decision.
      const kinds = new Set(opts.map((o) => (o.kind === 'item' ? itemKey(s, o.index) : '')))
      if (kinds.size === 1) {
        applyPicks(s, b, ph.taker, ph.dealer, opts.slice(0, ph.count))
        b.pendingHits.shift()
        continue
      }
    }
    return true
  }
  if (b.hitsStage === 'ambush') afterAmbushHits(s, b)
  else b.step = 'done'
  return false
}

function itemKey(s: GameState, index: number): string {
  const it = vbItems(s)[index]!
  return `${it.type}:${it.exhausted}`
}

function afterAmbushHits(s: GameState, b: BattleState): void {
  if (b.attacker !== 'vagabond' && clearing(s, b.clearingId).warriors[b.attacker] === 0) {
    logLine(s, 'Ambush wiped out the attackers: battle ends')
    b.step = 'done'
    return
  }
  roll(s, b)
}

function dealWarriorHits(
  s: GameState,
  b: BattleState,
  taker: Faction,
  dealer: Faction,
  n: number,
): void {
  const hostileBefore = b.hostileAtStart.includes(taker)
  const removed = removeWarriors(s, taker, b.clearingId, n, {
    remover: dealer,
    inBattle: true,
    hostility: true,
  })
  b.removedWarriors[taker] = (b.removedWarriors[taker] ?? 0) + removed
  if (dealer === 'vagabond' && b.vagabondTurn && hostileBefore && removed > 0)
    addVp(s, 'vagabond', removed, 'Infamy', b.clearingId)
}

function applyPicks(
  s: GameState,
  b: BattleState,
  taker: Faction,
  dealer: Faction,
  picks: HitPick[],
): void {
  for (const p of picks) {
    if (p.kind === 'item') {
      const it = vbItems(s)[p.index]
      ensure(it && !it.damaged, 'badItem', 'Pick an undamaged item')
      it.damaged = true
      emit(s, {
        type: 'hit',
        faction: 'vagabond',
        clearingId: b.clearingId,
        label: `${it.type} damaged`,
      })
      continue
    }
    if (p.kind === 'building')
      removeBuilding(s, b.clearingId, taker, p.building, { remover: dealer, inBattle: true }, p.suit)
    else removeToken(s, b.clearingId, taker, p.token, { remover: dealer, inBattle: true })
    b.removedPieces[dealer] = (b.removedPieces[dealer] ?? 0) + 1
  }
}

function finishBattle(s: GameState, b: BattleState): void {
  if ((b.removedPieces.eyrie ?? 0) > 0 && s.eyrie?.leader === 'despot')
    addVp(s, 'eyrie', 1, 'Despot', b.clearingId)
  emit(s, {
    type: 'battle',
    faction: b.attacker,
    target: b.defender,
    clearingId: b.clearingId,
    label: 'Battle over',
    detail: `${b.attackerHits} vs ${b.defenderHits}`,
  })
  s.battle = null
}

// ---------------------------------------------------------------- Player decisions

export function battleDecider(s: GameState): Faction | null {
  const b = s.battle
  if (!b) return null
  switch (b.step) {
    case 'ambush':
    case 'defenderModifiers':
      return b.defender
    case 'counterAmbush':
    case 'attackerModifiers':
      return b.attacker
    case 'assignHits':
      return b.pendingHits[0]?.taker ?? null
    default:
      return null
  }
}

export function actAmbush(s: GameState, cardId: number | null): void {
  const b = s.battle
  ensure(b && b.step === 'ambush', 'noAmbushWindow', 'No ambush window now')
  if (cardId === null) {
    roll(s, b)
    advanceBattle(s)
    return
  }
  ensure(
    ambushOptions(s, b.defender, b.clearingId).includes(cardId),
    'badAmbush',
    'Need matching Ambush card',
  )
  takeFromHand(s, b.defender, cardId)
  discardCard(s, cardId)
  b.ambushCard = cardId
  emit(s, { type: 'ambush', faction: b.defender, clearingId: b.clearingId, label: 'Ambush! 2 hits' })
  logLine(s, `${FACTION_SHORT[b.defender]} springs an Ambush!`)
  if (ambushOptions(s, b.attacker, b.clearingId).length > 0) b.step = 'counterAmbush'
  else applyAmbushHits(b)
  advanceBattle(s)
}

export function actCounterAmbush(s: GameState, cardId: number | null): void {
  const b = s.battle
  ensure(b && b.step === 'counterAmbush', 'noCounterWindow', 'No counter-ambush now')
  if (cardId === null) {
    applyAmbushHits(b)
    advanceBattle(s)
    return
  }
  ensure(
    ambushOptions(s, b.attacker, b.clearingId).includes(cardId),
    'badAmbush',
    'Need matching Ambush card',
  )
  takeFromHand(s, b.attacker, cardId)
  discardCard(s, cardId)
  b.counterAmbushCard = cardId
  emit(s, { type: 'ambush', faction: b.attacker, clearingId: b.clearingId, label: 'Ambush cancelled!' })
  logLine(s, `${FACTION_SHORT[b.attacker]} counters the Ambush`)
  roll(s, b)
  advanceBattle(s)
}

function discardEffect(s: GameState, f: Faction, effect: PersistentEffect): void {
  const id = effectCard(s, f, effect)
  if (id === null) fail('noEffect', `No ${effect} card`)
  const p = player(s, f)
  p.crafted = p.crafted.filter((c) => c !== id)
  discardCard(s, id)
  emit(s, { type: 'effect', faction: f, label: `${card(id).name}!` })
}

export function actModifiers(
  s: GameState,
  choice: { armorers?: boolean; sappers?: boolean; brutalTactics?: boolean },
): void {
  const b = s.battle
  ensure(
    b && (b.step === 'attackerModifiers' || b.step === 'defenderModifiers'),
    'noModifierWindow',
    'No modifier window',
  )
  if (b.step === 'attackerModifiers') {
    const o = attackerModifierOptions(s, b)
    if (choice.armorers) {
      ensure(o.armorers, 'noArmorers', 'Armorers not available')
      discardEffect(s, b.attacker, 'armorers')
      b.attackerArmorers = true
    }
    if (choice.brutalTactics) {
      ensure(o.brutalTactics, 'noBrutal', 'Brutal Tactics not available')
      b.brutalTactics = true
    }
    ensure(!choice.sappers, 'noSappers', 'Sappers only when defending')
    b.step = 'defenderModifiers'
  } else {
    const o = defenderModifierOptions(s, b)
    if (choice.armorers) {
      ensure(o.armorers, 'noArmorers', 'Armorers not available')
      discardEffect(s, b.defender, 'armorers')
      b.defenderArmorers = true
    }
    if (choice.sappers) {
      ensure(o.sappers, 'noSappers', 'Sappers not available')
      discardEffect(s, b.defender, 'sappers')
      b.sappers = true
    }
    ensure(!choice.brutalTactics, 'noBrutal', 'Brutal Tactics only attacking')
    lockInHits(s, b)
  }
  advanceBattle(s)
}

export function actAssignHits(s: GameState, picks: HitPick[]): void {
  const b = s.battle
  ensure(b && b.step === 'assignHits' && b.pendingHits.length, 'noHits', 'No hits to assign')
  const ph = b.pendingHits[0]!
  const opts = hitOptions(s, ph.taker, b.clearingId)
  const need = Math.min(ph.count, opts.length)
  ensure(picks.length === need, 'pickCount', `Choose exactly ${need}`)
  const pool = opts.map(pickKey)
  for (const p of picks) {
    const i = pool.indexOf(pickKey(p))
    ensure(i >= 0, 'badPick', 'Invalid piece choice')
    pool.splice(i, 1)
  }
  applyPicks(s, b, ph.taker, ph.dealer, picks)
  b.pendingHits.shift()
  advanceBattle(s)
}
