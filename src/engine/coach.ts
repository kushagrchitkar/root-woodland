/** Coach: one friendly suggestion for whoever must decide now. */
import { chooseBotAction } from './ai'
import { card, quest } from './deck'
import * as alliance from './factions/alliance'
import { FACTION_SHORT } from './factions/data'
import * as eyrie from './factions/eyrie'
import * as marquise from './factions/marquise'
import { getDecider } from './game'
import { clearing } from './map'
import type { Action, Faction, GameState } from './types'

export interface CoachHint {
  headline: string
  shortWhy: string
  highlightClearingIds: number[]
  suggestedAction: Action | null
  warning?: string
}

function cap(x: string): string {
  return x[0]!.toUpperCase() + x.slice(1)
}

function describe(
  s: GameState,
  f: Faction,
  a: Action,
): { headline: string; why: string; ids: number[] } {
  switch (a.type) {
    case 'move':
      if (f === 'vagabond')
        return { headline: `Move to clearing ${a.to}`, why: 'Head for Ruins or quests', ids: [a.to] }
      return {
        headline: `Move ${a.count} to clearing ${a.to}`,
        why: 'Rule more clearings',
        ids: [a.from, a.to],
      }
    case 'battle':
      return {
        headline: `Battle ${FACTION_SHORT[a.defender]} in ${a.clearingId}`,
        why: 'Remove pieces, score VP',
        ids: [a.clearingId],
      }
    case 'build':
      if (f === 'marquise' && a.building)
        return {
          headline: `Build a ${cap(a.building)} in ${a.clearingId}`,
          why: `+${marquise.nextBuildVp(s, a.building)} VP for ${marquise.nextBuildCost(s, a.building)} Wood`,
          ids: [a.clearingId],
        }
      return {
        headline: `Build a Roost in ${a.clearingId}`,
        why: 'More Roosts, more VP',
        ids: [a.clearingId],
      }
    case 'recruit':
      return {
        headline: 'Recruit warriors',
        why: 'More warriors, more Rule',
        ids: a.clearingId
          ? [a.clearingId]
          : f === 'marquise'
            ? marquise.buildingClearings(s, 'recruiter')
            : [],
      }
    case 'craft': {
      const c = card(a.cardId)
      return { headline: `Craft ${c.name}`, why: c.subtitle, ids: [] }
    }
    case 'overwork':
      return {
        headline: `Overwork Sawmill ${a.clearingId}`,
        why: 'Card becomes extra Wood',
        ids: [a.clearingId],
      }
    case 'spendBird':
      return { headline: 'Hire Hawks', why: 'Bird card = +1 action', ids: [] }
    case 'addToDecree':
      return {
        headline: `Decree: ${cap(a.column)} (${card(a.cardId).suit})`,
        why: 'Grow your Decree safely',
        ids: [],
      }
    case 'revolt':
      return {
        headline: `Revolt in ${a.clearingId}!`,
        why: 'Base, warriors and an Officer',
        ids: [a.clearingId],
      }
    case 'spreadSympathy':
      return {
        headline: `Spread Sympathy to ${a.clearingId}`,
        why: `+${alliance.nextSympathyVp(s)} VP and Outrage`,
        ids: [a.clearingId],
      }
    case 'mobilize':
      return { headline: 'Mobilize a Supporter', why: 'Supporters fuel Sympathy', ids: [] }
    case 'train':
      return { headline: 'Train an Officer', why: 'Officers = Evening operations', ids: [] }
    case 'organize':
      return {
        headline: `Organize in ${a.clearingId}`,
        why: `Warrior becomes Sympathy, +${alliance.nextSympathyVp(s)} VP`,
        ids: [a.clearingId],
      }
    case 'slip':
      return {
        headline:
          a.to.kind === 'clearing' ? `Slip to clearing ${a.to.id}` : `Slip to forest ${a.to.id}`,
        why: 'Free move, no Boot',
        ids: a.to.kind === 'clearing' ? [a.to.id] : [],
      }
    case 'explore':
      return { headline: 'Explore the Ruins', why: 'New item and +1 VP', ids: [] }
    case 'aid':
      return { headline: `Aid the ${FACTION_SHORT[a.target]}`, why: 'Friendship scores VP', ids: [] }
    case 'quest':
      return {
        headline: `Quest: ${quest(a.questId).name}`,
        why: a.reward === 'vp' ? 'Score quest VP' : 'Draw two cards',
        ids: [],
      }
    case 'strike':
      return {
        headline: `Strike the ${FACTION_SHORT[a.target]}`,
        why: 'Crossbow removes one piece',
        ids: [],
      }
    case 'repair':
      return { headline: 'Repair an item', why: 'Damaged items are useless', ids: [] }
    case 'special':
      return { headline: 'Use your special', why: 'Character power, costs Torch', ids: [] }
    case 'useEffect':
      return {
        headline: `Use ${card(a.cardId).name}`,
        why: card(a.cardId).subtitle,
        ids: a.clearingId ? [a.clearingId] : [],
      }
    case 'activateDominance':
      return { headline: 'Play your Dominance!', why: 'Win by Rule next turn', ids: [] }
    case 'takeDominance':
      return { headline: 'Take a Dominance card', why: 'A new way to win', ids: [] }
    case 'endPhase': {
      const t = s.turn
      if (f === 'eyrie' && t.phase === 'daylight' && eyrie.currentDecree(s) !== null)
        return { headline: 'Accept Turmoil', why: 'Decree cannot be finished', ids: [] }
      return {
        headline:
          t.phase === 'birdsong'
            ? 'Go to Daylight'
            : t.phase === 'daylight'
              ? 'Go to Evening'
              : 'End your turn',
        why: 'Nothing better left now',
        ids: [],
      }
    }
    case 'ambush':
      return a.cardId === null
        ? { headline: 'Hold your Ambush', why: 'Save it for later', ids: [] }
        : { headline: 'Spring an Ambush!', why: 'Deal 2 hits first', ids: [s.battle?.clearingId ?? 0] }
    case 'counterAmbush':
      return a.cardId === null
        ? { headline: 'Take the Ambush', why: 'No counter played', ids: [] }
        : { headline: 'Counter the Ambush!', why: 'Cancel their 2 hits', ids: [] }
    case 'battleModifiers':
      return { headline: 'Choose battle cards', why: 'Boost or block hits', ids: [] }
    case 'assignHits':
      return {
        headline: 'Choose your losses',
        why: 'Keep your best pieces',
        ids: [s.battle?.clearingId ?? 0],
      }
    case 'discardCards':
      return { headline: 'Discard down to 5', why: 'Keep Ambush and Birds', ids: [] }
    case 'discardItems':
      return { headline: 'Drop extra items', why: 'Satchel is too full', ids: [] }
    case 'outragePay':
      return { headline: 'Pay the Outrage', why: 'Card goes to the Alliance', ids: [] }
    case 'fieldHospitals':
      return a.cardId === null
        ? { headline: 'Skip Field Hospitals', why: 'Keep your card', ids: [] }
        : { headline: 'Use Field Hospitals', why: 'Fallen cats return home', ids: [] }
    case 'chooseClearing':
      return {
        headline: `Pick clearing ${a.clearingId}`,
        why: 'Best spot available',
        ids: [a.clearingId],
      }
    case 'chooseLeader':
      return { headline: `Crown the ${cap(a.leader)}`, why: 'Safest Viziers right now', ids: [] }
    default:
      return { headline: 'Make your choice', why: 'Follow the highlights', ids: [] }
  }
}

function warningFor(s: GameState, f: Faction, a: Action | null): string | undefined {
  if (f === 'eyrie' && s.turn.faction === 'eyrie' && !s.battle && !s.prompts.length) {
    if (s.turn.phase === 'birdsong') {
      const extra = a && a.type === 'addToDecree' ? [{ column: a.column, cardId: a.cardId }] : []
      const risk = eyrie.decreeRisks(s, extra).find((r) => !r.ok)
      if (risk) return `Turmoil risk: ${cap(risk.column)} (${risk.suit})`
    }
    if (s.turn.phase === 'daylight' && eyrie.currentDecree(s) && eyrie.decreeStuck(s))
      return 'Turmoil now: Decree blocked'
  }
  if (a && f !== 'alliance' && s.alliance) {
    const to = a.type === 'move' ? a.to : a.type === 'slip' && a.to.kind === 'clearing' ? a.to.id : null
    if (to !== null && clearing(s, to).tokens.some((t) => t.type === 'sympathy'))
      return 'Outrage: costs a card'
  }
  for (const o of s.order) {
    if (o === f) continue
    if (s.players[o]!.activeDominance !== null) return `${FACTION_SHORT[o]} play Dominance!`
  }
  for (const o of s.order)
    if (o !== f && s.players[o]!.vp >= 25) return `${FACTION_SHORT[o]} near 30 VP!`
  if (a && a.type === 'battle' && a.defender !== f && (s.players[a.defender]?.hand.length ?? 0) > 0)
    return 'Watch for an Ambush'
  return undefined
}

export function getCoachHint(s: GameState): CoachHint {
  if (s.winner)
    return {
      headline: `${s.winner.factions.map((f) => FACTION_SHORT[f]).join(' + ')} win!`,
      shortWhy: s.winner.reason === 'dominance' ? 'Dominance achieved' : 'Reached 30 VP',
      highlightClearingIds: [],
      suggestedAction: null,
    }
  const f = getDecider(s)
  if (!f)
    return {
      headline: 'Setting up',
      shortWhy: 'Place starting pieces',
      highlightClearingIds: [],
      suggestedAction: null,
    }
  const a = chooseBotAction(s)
  const d = a ? describe(s, f, a) : { headline: 'Nothing to do', why: 'Waiting for others', ids: [] }
  const hint: CoachHint = {
    headline: d.headline,
    shortWhy: d.why,
    highlightClearingIds: d.ids.filter((x) => x > 0),
    suggestedAction: a,
  }
  const warning = warningFor(s, f, a)
  if (warning) hint.warning = warning
  return hint
}
