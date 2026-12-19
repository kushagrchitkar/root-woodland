# Root Woodland

An iPhone-first web app for learning and playing **Root** (base game, Autumn map) with family.

**Phase 1:** a complete, pure, deterministic rules engine with explanations, a coach, a 6-step tutorial,
AI bots and a large test suite (`src/engine/`).

**Phase 2:** the storybook UI on top of it (`src/App.tsx`, `src/ui/`): an installable PWA with a pan/pinch
SVG Autumn map, a thumb-zone action dock with locked-action explanations, multi-tap flows, battle/dice and
prompt modals, faction boards, the interactive tutorial, bots, Undo, auto-save/resume and a pass-the-phone
curtain. Desktop (≥1024px) shows the map with a side panel.

| UI module                                                             | Purpose                                         |
| --------------------------------------------------------------------- | ----------------------------------------------- |
| `ui/GameScreen.tsx`                                                   | HUD, coach, map wiring, sheets, curtain, modals |
| `ui/WoodlandMap.tsx`                                                  | Interactive SVG map, targets, arrows, popups    |
| `ui/ActionDock.tsx`, `ui/flow.ts`                                     | Action chips and the multi-step targeting flow  |
| `ui/BattleModal.tsx`, `ui/PromptModal.tsx`                            | Battle, dice recap, reactions and prompts       |
| `ui/Panels.tsx`, `ui/Cards.tsx`                                       | Hand, faction boards, supply & effects          |
| `ui/SetupScreen.tsx`, `ui/TutorialBanner.tsx`, `ui/VictoryScreen.tsx` | Home/setup, tutorial, victory                   |
| `ui/session.ts`, `ui/theme.ts`, `ui/icons.tsx`                        | Seats/save/undo, palette, custom SVG art        |

```bash
npm install
npm test            # 97 Vitest tests (engine + React Testing Library UI), incl. 25+ bot games
npm run typecheck   # engine (no DOM/Node types) + app
npm run build       # typecheck + Vite build + dist/Root-Woodland.html (offline single file)
npm run test:e2e    # build + 19 real-Chromium journeys on iPhone 390×844 (touch) & desktop 1280×800 (needs a local Chromium)
```

### Browser QA (`tests/browser.test.mjs`)

Every journey runs against the production build with zero console errors, no horizontal overflow or clipped
controls, ≥40px tap targets, zoom buttons that never cover a clearing, and an axe-core WCAG 2.1 A/AA scan:
setup (seats, names, Reach, hand mode, full manual setup), the 6-step tutorial, Marquise / Eyrie / Alliance /
Vagabond turns, Ambush and hit choices, Outrage, sheets & inspector, curtain + Undo + reload/Resume, a 4-bot game
to the Victory screen and Play Again, and the offline `Root-Woodland.html`. Rare mid-game moments are reached by
letting the real engine's bots play in Node and loading the result through the app's save/Resume.
Screenshots go to `.qa-screenshots/` (`ROOT_TEST_ARTIFACTS` to override; `QA_DEBUG_DIR` adds one per test).

## Engine layout (`src/engine/`)

| File                                             | What it does                                                                                                    |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `types.ts`                                       | All state, action, prompt, battle and event types (plain JSON).                                                 |
| `rng.ts`                                         | Seeded mulberry32 PRNG stored on the state (`state.rng`).                                                       |
| `map.ts`                                         | 12 clearings, roads, 9 forests (planar faces), ruins, river, 1000×680 coordinates, Rule, connected Wood, reach. |
| `deck.ts`                                        | The 54-card deck, 12-item craft supply, ruin items, 15 quests, icons.                                           |
| `core.ts`                                        | Draft helpers: VP & win, drawing, discarding, supply, removal (Outrage, Field Hospitals, Base loss, Hostility). |
| `battle.ts`                                      | Step-by-step battle state machine.                                                                              |
| `shared.ts`                                      | Movement, crafting, Dominance, persistent card effects.                                                         |
| `factions/{marquise,eyrie,alliance,vagabond}.ts` | Faction setup, phases, actions, `*Problem()` lock-reason checks and legal-action generators.                    |
| `game.ts`                                        | `createGame`, `applyAction`, turn flow, prompts, `getLegalActions`, undo, serialization.                        |
| `explain.ts`                                     | `getActionOverview`, `explainClearing`, `battlePreview`.                                                        |
| `coach.ts`                                       | `getCoachHint` (suggestion, reason, highlights, Turmoil/Outrage/Dominance warnings).                            |
| `tutorial.ts`                                    | `createTutorialGame` and the 6-step walkthrough.                                                                |
| `ai.ts`                                          | `chooseBotAction` / `runBots` heuristic bots for every decision.                                                |

The engine has no React, DOM, timer or Node imports (`tsconfig.engine.json` uses `lib: ES2023`, `types: []`,
and a test scans the sources).

## Core API

```ts
import {
  createGame,
  applyAction,
  tryApplyAction,
  getDecider,
  getLegalActions,
  undoLastAction,
  serializeGame,
  deserializeGame,
  getActionOverview,
  explainClearing,
  getCoachHint,
  chooseBotAction,
  createTutorialGame,
  tutorialApply,
} from './engine'

let s = createGame({
  seed: 1,
  factions: ['marquise', 'eyrie', 'alliance', 'vagabond'],
  bots: ['eyrie'],
  quickSetup: true,
})
getDecider(s) // who must act now (turn player, battle participant, or prompt owner)
getLegalActions(s) // every concrete legal Action for that decider
s = applyAction(s, action) // pure; throws RuleError { code, shortText } when illegal
tryApplyAction(s, action) // { ok: true, state } | { ok: false, code, reason }
s.lastEvents // [{ type: 'vp', faction, clearingId, amount, label: '+2 ⭐ sawmill' }, ...]
s = undoLastAction(s) // flat history (config.undoLimit, default 60)
```

### Decisions

The decider is resolved in this order:

1. **Battle** (`state.battle`): `ambush` (defender) → `counterAmbush` (attacker) → dice roll →
   `attackerModifiers` (Armorers / Brutal Tactics) → `defenderModifiers` (Armorers / Sappers) →
   `assignHits` (the taker picks buildings/tokens or Vagabond items) → done. Windows with no real choice are
   skipped automatically.
2. **Prompts** (`state.prompts[0]`): setup choices, `discardHand`, `discardItems`, `outrage`,
   `fieldHospitals`, `emergencyRoost`, `woodPlacement`, `chooseLeader` (after Turmoil). Field Hospitals and
   Outrage caused during a battle are resolved right after it.
3. **Turn** (`state.turn`): the turn faction's Birdsong / Daylight / Evening actions plus `endPhase`.
   A phase whose only legal action is `endPhase` advances automatically, so play stays snappy.

### Rules notes

- Rule = warriors + buildings (tokens and the Vagabond pawn don't count); the Eyrie win ties.
- Marquise build costs `[0,1,2,3,3,4]` Wood reached only through Marquise-ruled clearings
  (`getConnectedWood` also returns the path for highlighting). The Keep blocks other factions' placement.
- Eyrie Decree resolves left to right; a card that can't be done triggers Turmoil automatically
  (`endPhase` is offered as "Accept Turmoil" when the Decree is stuck).
- Woodland Alliance take the high die when defending (Guerrilla War). Outrage auto-resolves when there is no
  real choice (0 or 1 matching card) and prompts otherwise.
- Vagabond relationship: 1 aid → +1 VP, 2 more aids in one turn → +2 VP, 2 more → Allied (+2 VP), then +2 VP
  per aid. Removing a faction's warriors (battle or Strike) makes it Hostile; Infamy scores +1 per Hostile
  warrior removed in battle on the Vagabond's turn.

## Tests (`src/engine/__tests__/`)

`map`, `deck`, `battle`, `factions`, `explain` (overview, clearing verdicts, coach, tutorial, short-text
limits), `engine` (purity, determinism, immutability, serialization, undo) and `soak`: 25 seeded 4-player
games, every 2- and 3-player combination, and a check that every generated legal action really applies.
The soak verifies no crashes or deadlocks, 54 cards conserved, piece supplies in bounds, and a valid winner
(30 VP or Dominance).
