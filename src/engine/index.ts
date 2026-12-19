/**
 * Root (Base Game, Autumn map) rules engine — public API.
 * Pure TypeScript: no React, DOM, timers or Node dependencies.
 */
export * from './types'
export * from './map'
export * from './deck'
export * from './game'
export * from './ai'
export * from './explain'
export * from './coach'
export * from './tutorial'
export { RuleError, totalWarriorsAccounted } from './core'
export { ambushOptions, battleStrength, battleTargets, hasEffect } from './battle'
export {
  activateDominance,
  craftingPieces,
  craftProblem,
  dominanceAchieved,
  moveProblem,
  payCraftCost,
} from './shared'
export * as factionData from './factions/data'
export * as marquiseRules from './factions/marquise'
export * as eyrieRules from './factions/eyrie'
export * as allianceRules from './factions/alliance'
export * as vagabondRules from './factions/vagabond'
export * as vagabondItems from './factions/vagabondItems'
export * from './rng'
