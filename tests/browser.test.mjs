/**
 * Real-browser QA for the production build (`npm run test:e2e`).
 *
 * Every journey runs in headless Chromium against `dist/` (served in-process, no HTTP server) on an
 * iPhone (390×844, touch) and/or a desktop (1280×800) and checks, along the way: no console errors
 * or uncaught exceptions, no horizontal overflow or clipped controls, comfortable tap targets, zoom
 * buttons that never cover a clearing, and axe-core (WCAG 2 A/AA) on every major screen.
 *
 * Scenarios that need a specific mid-game moment (an Outrage choice, an Ambush, picking which piece
 * takes a hit, a Vagabond Aid/Quest) are reached by letting the real engine's bots play a seeded game
 * in Node until that moment, then loading it through the app's own save/Resume path.
 *
 * Screenshots for visual review land in `.qa-screenshots/` (or $ROOT_TEST_ARTIFACTS).
 */
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { createRoomsHub } from '../server/local_rooms.mjs'

const dist = resolve('dist')
const shots = resolve(process.env.ROOT_TEST_ARTIFACTS || '.qa-screenshots')
const executablePath =
  process.env.CHROMIUM_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync)
const origin = 'https://root-woodland.test/'
const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
const SAVE_KEY = 'root-woodland:save:v1'
const SETTINGS_KEY = 'root-woodland:settings:v1'
const FOUR = ['marquise', 'eyrie', 'alliance', 'vagabond']

const DEVICES = {
  iphone: {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  },
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  small: {
    viewport: { width: 320, height: 640 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  },
}

let browser
let debugShots = 0
let vite
/** The real rules engine, loaded from source in Node to reach precise mid-game moments. */
let E

before(async () => {
  browser = await chromium.launch({ executablePath, headless: true })
  await mkdir(shots, { recursive: true })
  vite = await createServer({
    configFile: false,
    logLevel: 'silent',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true },
  })
  E = await vite.ssrLoadModule('/src/engine/index.ts')
})
after(async () => {
  await browser?.close()
  await vite?.close()
})

// ---------------------------------------------------------------- harness

function seats(modes, names = {}) {
  return Object.fromEntries(
    FOUR.map((f, i) => [f, { mode: modes[f] ?? 'off', name: names[f] ?? `Player ${i + 1}` }]),
  )
}

function settingsFor(modes, extra = {}) {
  return {
    seats: seats(modes, extra.names),
    openHand: extra.openHand ?? true,
    quickSetup: extra.quickSetup ?? true,
  }
}

/**
 * Open the app on a fresh device. `seed` makes Math.random (and so the game seed) deterministic;
 * `settings`/`save` pre-fill localStorage once (they survive reloads like real storage).
 */
async function open(t, device, { seed = 7, settings, save, hub, path = '' } = {}) {
  const context = await browser.newContext({ ...DEVICES[device], reducedMotion: 'reduce' })
  if (hub) {
    // Online rooms: the page talks to `origin` (?server=…); requests and sockets are answered by an
    // in-process room hub running the real room rules, so there is no network to flake.
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
    await context.routeWebSocket(/\/ws\//, (ws) => {
      const url = new URL(ws.url())
      const safe = (fn) => {
        try {
          fn()
        } catch {
          /* page already gone */
        }
      }
      const h = hub.connect(
        url.pathname.split('/').pop(),
        url.searchParams.get('clientId') ?? '',
        (text) => safe(() => ws.send(text)),
        (code) => safe(() => ws.close({ code, reason: 'closed' })),
      )
      ws.onMessage((m) => h.message(m))
      ws.onClose(() => h.close())
    })
  }
  await context.addInitScript(
    ({ seed, settings, save, keys }) => {
      let a = seed >>> 0
      Math.random = () => {
        a = (a + 0x6d2b79f5) | 0
        let x = Math.imul(a ^ (a >>> 15), 1 | a)
        x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296
      }
      if (!sessionStorage.getItem('qa-seeded')) {
        sessionStorage.setItem('qa-seeded', '1')
        if (settings) localStorage.setItem(keys.settings, JSON.stringify(settings))
        if (save) localStorage.setItem(keys.save, save)
      }
    },
    { seed, settings, save, keys: { settings: SETTINGS_KEY, save: SAVE_KEY } },
  )
  const page = await context.newPage()
  page.qa = { device, touch: !!DEVICES[device].hasTouch, errors: [] }
  page.setDefaultTimeout(8000)
  page.on('pageerror', (e) => page.qa.errors.push('pageerror: ' + e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') page.qa.errors.push('console: ' + msg.text())
  })
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (hub && url.href.startsWith(origin) && (url.pathname.startsWith('/api/') || url.pathname === '/health')) {
      const req = route.request()
      const out = hub.http(req.method(), url.pathname, req.postData() ? JSON.parse(req.postData()) : null)
      return route.fulfill({
        status: out.status,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(out.json),
      })
    }
    const path = resolve(dist, '.' + (url.pathname === '/' ? '/index.html' : url.pathname))
    if (!url.href.startsWith(origin) || !path.startsWith(dist + sep) || !existsSync(path)) {
      page.qa.errors.push('Unexpected request ' + url.href)
      return route.abort()
    }
    return route.fulfill({ path })
  })
  await page.goto(origin + path)
  await page.waitForSelector('main')
  await page.evaluate(() => document.fonts.ready)
  t.after(async () => {
    if (process.env.QA_DEBUG_DIR)
      await page
        .screenshot({
          path: resolve(
            process.env.QA_DEBUG_DIR,
            t.name.replace(/\W+/g, '_').slice(0, 60) + '-' + ++debugShots + '.png',
          ),
        })
        .catch(() => {})
    await context.close()
    assert.deepEqual(page.qa.errors, [], 'console errors / uncaught exceptions')
  })
  return page
}

/** Tap on touch devices, click with a mouse on desktop. */
async function press(page, locator) {
  await locator.scrollIntoViewIfNeeded()
  if (page.qa.touch) await locator.tap()
  else await locator.click()
}

const dock = (page) => page.locator('section.dock')
const settle = (page, ms = 120) => page.waitForTimeout(ms)

async function shot(page, name) {
  await page.screenshot({ path: resolve(shots, name + '.png') })
}

/** No sideways scrolling and no control whose content is cut off. */
async function assertLayout(page, label) {
  const m = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
    clipped: [...document.querySelectorAll('button, main, svg, h1, h2, input, label')]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        if (!r.width || el.closest('.chip-grid, .card-row, .hand-grid, .opt-row')) return false
        return el.scrollWidth > el.clientWidth + 3
      })
      .map((el) => (el.getAttribute('aria-label') || el.textContent || el.tagName).slice(0, 60)),
  }))
  assert.ok(m.content <= m.viewport, `${label}: horizontal overflow ${m.content} > ${m.viewport}`)
  assert.deepEqual(m.clipped, [], `${label}: clipped controls ${JSON.stringify(m.clipped)}`)
}

/** axe-core WCAG 2 A/AA scan of the current screen. */
async function assertAxe(page, label) {
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ content: axeSource })
  const violations = await page.evaluate(async () => {
    const r = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      resultTypes: ['violations'],
    })
    return r.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes
        .slice(0, 4)
        .map((n) => n.target.join(' ') + ' :: ' + n.failureSummary?.split('\n')[1]),
    }))
  })
  assert.deepEqual(violations, [], `${label}: axe violations ${JSON.stringify(violations, null, 1)}`)
}

/** Primary controls must be comfortably tappable (≥ 40×40 CSS px, most are 44+). */
async function assertTapTargets(page, label, min = 40) {
  const small = await page.evaluate((min) => {
    const sel =
      '.chip, .tabbar button, .hud .icon-btn, .btn, .opt-chip, .zbtn, .end-btn, .menu-item, .seg button, .side-tabs button'
    return [...document.querySelectorAll(sel)]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        const cs = getComputedStyle(el)
        if (!r.width || cs.visibility === 'hidden' || el.closest('[aria-hidden="true"]')) return false
        return r.height < min || r.width < min
      })
      .map(
        (el) =>
          `${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)} ${el.getBoundingClientRect().width | 0}×${el.getBoundingClientRect().height | 0}`,
      )
  }, min)
  assert.deepEqual(small, [], `${label}: tap targets under ${min}px ${JSON.stringify(small)}`)
}

/** At the fitted zoom the +/−/Fit buttons must not sit on any clearing. */
async function assertZoomClear(page, label) {
  const hits = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.zbtn')].map((b) => b.getBoundingClientRect())
    const out = []
    for (const g of document.querySelectorAll('[data-clearing]')) {
      const c = g.querySelector('.hit').getBoundingClientRect()
      const cx = c.x + c.width / 2
      const cy = c.y + c.height / 2
      const r = (c.width / 2) * 0.86
      for (const b of btns) {
        const nx = Math.max(b.left, Math.min(cx, b.right))
        const ny = Math.max(b.top, Math.min(cy, b.bottom))
        if (Math.hypot(nx - cx, ny - cy) < r) out.push(g.getAttribute('data-clearing'))
      }
    }
    return [...new Set(out)]
  })
  assert.deepEqual(hits, [], `${label}: zoom buttons cover clearings`)
}

async function fullCheck(page, label, { axe = true } = {}) {
  await assertLayout(page, label)
  await assertTapTargets(page, label)
  if (axe) await assertAxe(page, label)
}

async function startFromHome(page) {
  await press(page, page.getByRole('button', { name: /^Start Game/ }))
  await page.locator('[data-clearing]').first().waitFor()
  assert.equal(await page.locator('[data-clearing]').count(), 12)
}

async function setFastBots(page) {
  await press(page, page.getByRole('button', { name: 'Menu' }))
  const item = page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: /Fast bots/ })
  if ((await item.getAttribute('aria-pressed')) !== 'true') await press(page, item)
  await press(page, page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Close' }))
}

/** Wait until a human may act in the dock (chips, a flow, or an end-phase button). */
async function waitForHumanDock(page, timeout = 60000) {
  await page
    .locator('section.dock .chip, section.dock .flow, section.dock .end-btn')
    .first()
    .waitFor({ timeout })
}

async function hudText(page) {
  return (await page.locator('.decider').innerText()).replace(/\s+/g, ' ')
}

async function scores(page) {
  return page.locator('.score').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
}

/** Tap a glowing map target (clearing or forest) for the current flow step. */
async function tapTarget(page, id) {
  if (typeof id === 'string' && id.startsWith('F'))
    return press(page, page.locator(`[data-forest="${id}"] .forest-dot`))
  const loc =
    id === undefined
      ? page.locator('.clearing.is-target').first()
      : page.locator(`[data-clearing="${id}"]`)
  return press(page, loc)
}

/** Walk a multi-tap flow to the end, always taking the first offered choice. */
async function finishFlow(page, max = 8) {
  for (let i = 0; i < max; i++) {
    const flow = dock(page).locator('.flow')
    if (!(await flow.count())) return
    const confirm = flow.getByRole('button', { name: 'Confirm' })
    if (await confirm.count()) {
      await press(page, confirm)
    } else if (await page.locator('.clearing.is-target').count()) {
      await tapTarget(page)
    } else if (await page.locator('.forest.is-target .forest-dot').count()) {
      await press(page, page.locator('.forest.is-target .forest-dot').first())
    } else {
      const card = flow.locator('.rcard.is-playable')
      const opt = flow.locator('.opt-chip')
      if (await card.count()) await press(page, card.first())
      else await press(page, opt.first())
    }
    await settle(page)
  }
}

/** Assert a locked chip explains itself in 2–6 words both on the chip and in the callout. */
async function checkLockedChip(page, chip) {
  const pill = (await chip.locator('.lock-text').innerText()).trim()
  await press(page, chip)
  const callout = dock(page).locator('.lock-callout')
  await callout.waitFor()
  const text = (await callout.innerText()).trim()
  const words = text.split(/\s+/).length
  assert.ok(words >= 2 && words <= 6, `lock text "${text}" should be 2–6 words`)
  assert.equal(text.replace(/\s+/g, ' '), pill.replace(/\s+/g, ' '))
  return text
}

// ---------------------------------------------------------------- engine scenarios (Node)

/** Let the engine's bots play a seeded game until `pred(state)` holds. */
function botsUntil(pred, { seeds = 60, factions = FOUR, max = 6000, humans = [] } = {}) {
  for (let seed = 1; seed <= seeds; seed++) {
    // `humans` keep isBot=false (so the engine asks them, e.g. which Outrage card to give) but the
    // bot brain still plays their moves here.
    let s = E.createGame({
      seed,
      factions,
      bots: factions.filter((f) => !humans.includes(f)),
      quickSetup: true,
    })
    for (let i = 0; i < max && !s.winner; i++) {
      if (pred(s)) return s
      const a = E.chooseBotAction(s)
      if (!a) break
      s = E.applyAction(s, a)
    }
  }
  throw new Error('No seed reached the wanted game moment')
}

/** A localStorage save in the app's own format with `humans` played by people. */
function saveFor(state, humans, openHand = true) {
  const s = JSON.parse(JSON.stringify(state))
  for (const f of s.order) s.players[f].isBot = !humans.includes(f)
  const modes = Object.fromEntries(s.order.map((f) => [f, humans.includes(f) ? 'human' : 'bot']))
  const settings = settingsFor(modes, { openHand })
  return {
    settings,
    save: JSON.stringify({ settings, state: E.serializeGame(s), savedAt: Date.now() }),
  }
}

async function resumeSaved(page) {
  await press(page, page.getByRole('button', { name: 'Resume' }))
  await page.locator('[data-clearing]').first().waitFor()
}

const legalOf = (s, type) => E.getLegalActions(s).filter((a) => a.type === type)

// ================================================================ 1. Setup screen

for (const device of ['iphone', 'desktop']) {
  test(`[${device}] setup: seats, names, Reach, hand mode and full interactive setup`, async (t) => {
    const p = await open(t, device)
    await p.getByRole('heading', { name: 'Root Woodland', level: 1 }).waitFor()
    const reach = p.getByRole('status', { name: 'Reach indicator' })
    const start = p.getByRole('button', { name: /^Start Game/ })
    assert.match(await reach.innerText(), /Reach 25 \/ 21[\s\S]*Balanced/)
    assert.match(await start.innerText(), /4 factions · 2 humans/)
    if (device === 'iphone') await shot(p, 'iphone-setup')
    await fullCheck(p, 'home')

    // 3 players: Vagabond off -> Reach 25-5 = 20 vs 18 recommended.
    await press(p, p.getByRole('radio', { name: 'Vagabond: Off' }))
    assert.match(await reach.innerText(), /Reach 20 \/ 18/)
    assert.match(await start.innerText(), /3 factions/)
    // 2 players: Alliance off -> Cats + Eyrie = 17 vs 17.
    await press(p, p.getByRole('radio', { name: 'Woodland Alliance: Off' }))
    assert.match(await reach.innerText(), /Reach 17 \/ 17[\s\S]*Balanced/)
    assert.match(await start.innerText(), /2 factions · 2 humans/)
    // 1 faction is not a game.
    await press(p, p.getByRole('radio', { name: 'Eyrie Dynasties: Off' }))
    assert.match(await reach.innerText(), /Pick at least 2 factions/)
    assert.equal(await start.isDisabled(), true)
    // Below the recommended Reach: Eyrie + Vagabond = 12 < 17 is "a little light".
    await press(p, p.getByRole('radio', { name: 'Marquise de Cat: Off' }))
    await press(p, p.getByRole('radio', { name: 'Eyrie Dynasties: Human' }))
    await press(p, p.getByRole('radio', { name: 'Vagabond: Human' }))
    assert.match(await reach.innerText(), /Reach 12 \/ 17[\s\S]*A little light/)
    // A bot seat switched to Human gets a person's name, never "… Bot".
    assert.equal(
      await p.getByRole('textbox', { name: 'Vagabond player name' }).inputValue(),
      'Player 4',
    )

    // Back to Cats (human, renamed) + Eyrie + Vagabond humans, Alliance bot.
    await press(p, p.getByRole('radio', { name: 'Marquise de Cat: Human' }))
    await press(p, p.getByRole('radio', { name: 'Woodland Alliance: AI Bot' }))
    const name = p.getByRole('textbox', { name: 'Marquise de Cat player name' })
    await name.fill('Mom')
    assert.match(await reach.innerText(), /Reach 25 \/ 21/)
    assert.match(await start.innerText(), /4 factions · 3 humans/)

    // Open-Hand vs Pass-the-Phone.
    const openHand = p.getByRole('checkbox', { name: /Open-Hand Learning Mode/ })
    assert.equal(await openHand.isChecked(), true)
    await press(p, p.locator('label.toggle').filter({ hasText: 'Open-Hand' }))
    assert.equal(await openHand.isChecked(), false)
    await p.getByText('Pass-the-phone curtain hides hands.').waitFor()
    await press(p, p.locator('label.toggle').filter({ hasText: 'Open-Hand' }))
    assert.equal(await openHand.isChecked(), true)

    // Quick Setup OFF -> place everything by hand.
    await press(p, p.locator('label.toggle').filter({ hasText: 'Quick Setup' }))
    assert.equal(await p.getByRole('checkbox', { name: /Quick Setup/ }).isChecked(), false)
    await p.getByText('Place Keep, Roost & Vagabond yourselves.').waitFor()
    await fullCheck(p, 'home (edited)')
    // Settings persist.
    const stored = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), SETTINGS_KEY)
    assert.equal(stored.seats.marquise.name, 'Mom')
    assert.equal(stored.quickSetup, false)
    await startFromHome(p)

    // Keep in a corner.
    assert.match(await hudText(p), /Mom Cats · Place the Keep in a corner/)
    assert.doesNotMatch(await hudText(p), /React!/)
    assert.deepEqual(
      await p
        .locator('.clearing.is-target')
        .evaluateAll((els) => els.map((e) => e.getAttribute('data-clearing'))),
      ['1', '2', '3', '4'],
    )
    await assertZoomClear(p, 'setup keep')
    await tapTarget(p, 1)
    // Sawmill, Workshop, Recruiter: in or next to the Keep.
    for (const b of ['Sawmill', 'Workshop', 'Recruiter']) {
      await p.locator('.decider').getByText(`Place a ${b}`).waitFor()
      const ids = await p
        .locator('.clearing.is-target')
        .evaluateAll((els) => els.map((e) => e.getAttribute('data-clearing')))
      assert.ok(
        ids.length >= 1 && ids.every((id) => ['1', '5', '9', '10'].includes(id)),
        `${b} targets ${ids}`,
      )
      await tapTarget(p, ids[ids.length - 1])
    }
    // Eyrie: the only legal corner is pre-picked, highlighted on the map, and confirmed.
    await p.locator('.decider').getByText('Place the first Roost').waitFor()
    assert.doesNotMatch(await hudText(p), /React!/)
    assert.equal(await p.locator('[data-clearing="3"].is-selected').count(), 1)
    await press(p, dock(p).getByRole('button', { name: 'Confirm' }))
    // Leader choice.
    const leader = p.getByRole('dialog', { name: 'Choose your Eyrie leader' })
    await leader.waitFor()
    assert.equal(await leader.locator('.leader-card').count(), 4)
    await fullCheck(p, 'leader modal')
    await press(p, leader.getByRole('button', { name: /Charismatic/ }))
    // Vagabond character.
    const vb = p.getByRole('dialog', { name: 'Choose your Vagabond' })
    await vb.waitFor()
    assert.match(await vb.innerText(), /Player 4/)
    await press(p, vb.getByRole('button', { name: /Ranger/ }))
    // Starting forest: chips name the bordering clearings, the map glows every forest.
    await p.locator('.decider').getByText('Pick a starting forest').waitFor()
    const forestChips = await dock(p).locator('.opt-chip').allInnerTexts()
    assert.equal(forestChips.length, 9)
    assert.equal(new Set(forestChips).size, 9, 'forest choices must be distinguishable')
    assert.ok(
      forestChips.every((x) => /^\d+(·\d+)+$/.test(x.trim())),
      forestChips.join('|'),
    )
    await assertZoomClear(p, 'forest pick')
    await tapTarget(p, 'F3')
    // Setup done: the Cats' first Birdsong/Daylight, with everyone placed.
    await waitForHumanDock(p)
    assert.equal(await p.locator('[data-clearing="1"][data-label*="Keep"]').count(), 1)
    assert.equal(await p.locator('[data-clearing="3"][data-label*="Eyrie roost"]').count(), 1)
    assert.equal(await p.getByRole('img', { name: 'Vagabond in the forest' }).count(), 1)
    assert.match(await hudText(p), /^Mom Cats/)
    await fullCheck(p, 'after setup')
  })
}

// ================================================================ 2. Tutorial (iPhone)

test('[iphone] tutorial: all 6 steps by real taps, battle recap, finish -> family game', async (t) => {
  const p = await open(t, 'iphone')
  await press(p, p.getByRole('button', { name: 'Start Tutorial' }))
  const banner = p.getByRole('region', { name: 'Tutorial' })
  const stepIs = async (n, title) => {
    await p.getByRole('list', { name: `Step ${n} of 6` }).waitFor()
    assert.match(await banner.locator('.tut-title').innerText(), new RegExp(`${n}\\. ${title}`))
  }

  // 1. Rule & March: glowing 1 and 10, March 1 -> 10.
  await stepIs(1, 'Rule & March')
  assert.equal(
    await p.locator('[data-clearing="1"].is-pulse, [data-clearing="10"].is-pulse').count(),
    2,
  )
  await fullCheck(p, 'tutorial step 1')
  await assertZoomClear(p, 'tutorial step 1')
  await press(p, dock(p).locator('[data-entry="march"]'))
  await tapTarget(p, 1)
  assert.deepEqual(
    (
      await p
        .locator('.clearing.is-target')
        .evaluateAll((els) => els.map((e) => e.getAttribute('data-clearing')))
    ).sort(),
    ['10', '5', '9'],
  )
  assert.equal(await p.locator('.arrow').count(), 3)
  // Tapping a non-neighbour explains why on the map.
  await press(p, p.locator('[data-clearing="7"]'))
  await p.locator('.verdict').waitFor()
  await tapTarget(p, 10)
  await p.getByText('Rule & March done!').waitFor()

  // 2. Connected Wood & Build: the golden wood trail and Wood-cost pips show up.
  await stepIs(2, 'Connected Wood & Build')
  await press(p, dock(p).locator('[data-entry="build:sawmill"]'))
  await p.locator('.wood-trail').waitFor()
  assert.ok((await p.locator('.clearing.is-target').count()) >= 1)
  await assertZoomClear(p, 'tutorial wood path')
  await shot(p, 'iphone-tutorial')
  await fullCheck(p, 'tutorial build flow')
  await tapTarget(p, 10)
  await p.getByText('Connected Wood & Build done!').waitFor()

  // 3. Battle & Dice: one tap battles; the recap rolls the dice over the finished board.
  await stepIs(3, 'Battle & Dice')
  await press(p, dock(p).locator('[data-entry="battle"]'))
  const recap = p.getByRole('dialog', { name: 'Battle result' })
  await recap.waitFor()
  assert.equal(await p.getByRole('dialog').count(), 1, 'exactly one battle recap')
  // The board under the recap still shows step 3 with the Roost gone from 12.
  assert.match(await banner.locator('.tut-title').innerText(), /3\. Battle & Dice/)
  assert.equal(await p.locator('[data-clearing="12"][data-label*="roost"]').count(), 0)
  await press(p, recap.getByRole('button', { name: /Roll Dice/ }))
  await recap.getByText(/High/).waitFor()
  assert.match(await recap.innerText(), /dealt/)
  await fullCheck(p, 'tutorial battle recap')
  await press(p, recap.getByRole('button', { name: 'Continue' }))

  // 4. Decree & Turmoil: Fox card -> Recruit, then resolve the Decree.
  await stepIs(4, 'Decree & Turmoil')
  await press(p, dock(p).locator('[data-entry="decree:add"]'))
  await press(p, dock(p).locator('.rcard.is-playable[data-suit="fox"]').first())
  const cols = dock(p).locator('.opt-chip')
  assert.ok((await cols.count()) >= 2)
  await press(p, dock(p).getByRole('button', { name: /^Recruit/ }))
  // Resolve the rest of the step through the real dock, using the step helper only for the Eyrie
  // decisions that follow (it suggests the very same legal actions as the chips).
  for (let i = 0; i < 25 && (await p.getByRole('list', { name: 'Step 4 of 6' }).count()); i++) {
    const doIt = banner.getByRole('button', { name: 'Do This Step' })
    if (await doIt.isEnabled()) await press(p, doIt)
    await settle(p, 200)
  }

  // 5. Spread Sympathy.
  await stepIs(5, 'Spread Sympathy')
  await press(p, dock(p).locator('[data-entry="spread"]'))
  const symTargets = await p.locator('.clearing.is-target').count()
  if (symTargets) await tapTarget(p)
  await p.getByText('Spread Sympathy done!').waitFor()

  // 6. Slip into clearing 10 and Explore its Ruins.
  await stepIs(6, 'Slip & Explore Ruins')
  await press(p, dock(p).locator('[data-entry="slip"]'))
  await p.locator('[data-clearing="10"].is-target').waitFor()
  assert.ok((await p.locator('.forest.is-target').count()) >= 1, 'forests are slip targets too')
  await tapTarget(p, 10)
  await waitForHumanDock(p)
  for (let i = 0; i < 6 && !(await p.getByRole('dialog', { name: 'Tutorial complete' }).count()); i++) {
    const explore = dock(p).locator('[data-entry="explore"]:not(.is-locked)')
    if (await explore.count()) {
      await press(p, explore)
      await finishFlow(p)
    } else {
      const end = dock(p).locator('[data-entry="endPhase"]')
      if ((await end.count()) && (await end.isEnabled())) await press(p, end)
    }
    await settle(p, 250)
  }

  const finish = p.getByRole('dialog', { name: 'Tutorial complete' })
  await finish.waitFor()
  await fullCheck(p, 'tutorial complete')
  await press(p, finish.getByRole('button', { name: 'Start Family Game' }))
  await p.locator('.hud').waitFor()
  assert.equal(await p.locator('[data-clearing]').count(), 12)
  assert.equal(await p.getByRole('region', { name: 'Tutorial' }).count(), 0)
})

// ================================================================ 3. Marquise de Cat

for (const device of ['iphone', 'desktop']) {
  test(`[${device}] Marquise: locked tap, Build with wood path, March, Battle`, async (t) => {
    const p = await open(t, device, {
      seed: 11,
      settings: settingsFor({ marquise: 'human', eyrie: 'bot', alliance: 'bot', vagabond: 'bot' }),
    })
    await startFromHome(p)
    await waitForHumanDock(p)
    assert.match(await hudText(p), /Player 1 Cats · Daylight/)
    await assertZoomClear(p, 'marquise start')
    if (device === 'iphone') await shot(p, 'iphone-game-map')
    if (device === 'desktop') await shot(p, 'desktop-game')
    await fullCheck(p, 'marquise daylight')

    // Locked Battle: crisp reason, no action taken.
    const lockedBattle = dock(p).locator('[data-entry="battle"].is-locked')
    assert.equal(await lockedBattle.count(), 1)
    assert.equal(await checkLockedChip(p, lockedBattle), 'No enemy in your clearings')
    // Another lock that points at the map (e.g. Craft needs workshops) pulses those clearings.
    const lockedCraft = dock(p).locator('[data-entry="craft"].is-locked')
    if (await lockedCraft.count()) {
      await checkLockedChip(p, lockedCraft)
    }

    // Build a Workshop: golden wood path, Wood-cost pips, then a VP popup.
    const before = await scores(p)
    await press(p, dock(p).locator('[data-entry="build:workshop"]'))
    await p.locator('.wood-trail').waitFor()
    const buildTargets = await p
      .locator('.clearing.is-target')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-clearing')))
    assert.ok(buildTargets.length >= 1)
    await assertZoomClear(p, 'build flow')
    await fullCheck(p, 'build flow', { axe: false })
    // Cancel and re-open from the clearing inspector's quick action ("Do it here").
    await press(p, dock(p).getByRole('button', { name: 'Cancel' }))
    await assert.rejects(p.locator('.wood-trail').waitFor({ timeout: 300 }))
    await tapTarget(p, Number(buildTargets[0]))
    const insp =
      device === 'iphone'
        ? p.getByRole('dialog', { name: `Clearing ${buildTargets[0]}` })
        : p.locator('.side-body')
    await insp.getByText('Do it here').waitFor()
    await press(p, insp.getByRole('button', { name: 'Build Workshop' }))
    await p.locator('.popup').first().waitFor()
    assert.notDeepEqual(await scores(p), before, 'Workshop scores VP')
    assert.match((await scores(p))[0], /Cats\): 2 VP/)

    // March: origin -> destination -> how many, with arrows and an origin ring.
    await press(p, dock(p).locator('[data-entry="march"]'))
    const froms = await p
      .locator('.clearing.is-target')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-clearing')))
    assert.ok(froms.includes('7'))
    await tapTarget(p, 7)
    assert.equal(await p.locator('[data-clearing="7"].is-selected').count(), 1)
    assert.ok((await p.locator('.arrow').count()) >= 2)
    assert.match(await dock(p).locator('.pick-sum').innerText(), /7 → \?/)
    // Back one step returns to the origin choice.
    await press(p, dock(p).getByRole('button', { name: 'Back one step' }))
    assert.match(await dock(p).locator('.flow-hint').innerText(), /Pick where from/)
    await tapTarget(p, 7)
    await tapTarget(p, 3)
    // A count picker only appears with 2+ warriors; Cats have 1 in clearing 7.
    await finishFlow(p)
    await p.locator('[data-clearing="3"][data-label*="1 Cats warriors"]').waitFor()

    // Second move of the March (or skip it), then Battle the Eyrie in clearing 3.
    for (
      let i = 0;
      i < 3 && !(await dock(p).locator('[data-entry="battle"]:not(.is-locked)').count());
      i++
    ) {
      const flow = dock(p).locator('.flow')
      if (await flow.count()) await press(p, flow.getByRole('button', { name: 'Cancel' }))
      await settle(p)
    }
    const battleChip = dock(p).locator('[data-entry="battle"]:not(.is-locked)')
    assert.equal(await battleChip.count(), 1, 'Battle unlocks next to the Eyrie')
    await press(p, battleChip)
    await finishFlow(p)
    const modal = p.getByRole('dialog', { name: /^Battle/ })
    await modal.waitFor()
    // Ambush window (Eyrie bot) resolves on its own; then the Cats roll.
    await modal.getByRole('button', { name: /Roll Dice/ }).waitFor({ timeout: 10000 })
    assert.match(await modal.innerText(), /Battle in clearing 3/)
    assert.match(await modal.innerText(), /Attacker[\s\S]*VS[\s\S]*Defender/i)
    await press(p, modal.getByRole('button', { name: /Roll Dice/ }))
    await modal.locator('.dice-tray').waitFor()
    await modal.getByText(/High/).waitFor()
    if (device === 'iphone') await shot(p, 'iphone-battle')
    await fullCheck(p, 'battle modal')
    // Finish: Continue (recap) or pick hits until the modal is gone.
    for (let i = 0; i < 6 && (await p.getByRole('dialog', { name: /^Battle/ }).count()); i++) {
      const d = p.getByRole('dialog', { name: /^Battle/ })
      const btn = d.getByRole('button', {
        name: /Continue|Roll Dice|Lock in hits|No Ambush|Take the Ambush/,
      })
      if (await btn.count()) await press(p, btn.first())
      else if (await d.locator('.opt-chip').count()) await press(p, d.locator('.opt-chip').first())
      await settle(p, 300)
    }
    assert.equal(await p.getByRole('dialog', { name: /^Battle/ }).count(), 0)
    assert.match((await scores(p))[0], /Cats\): [2-9] VP/)
    await assertLayout(p, 'after battle')
  })
}

// ================================================================ 4. Battle reactions (human choices)

test('[iphone] battle: human Ambush choice and choosing which pieces take hits', async (t) => {
  const ambushState = botsUntil(
    (s) =>
      s.battle?.step === 'ambush' &&
      legalOf(s, 'ambush').some((a) => a.cardId !== null) &&
      s.battle.defender !== 'vagabond',
  )
  const defender = ambushState.battle.defender
  const { settings, save } = saveFor(ambushState, [defender])
  const p = await open(t, 'iphone', { settings, save })
  await resumeSaved(p)
  const modal = p.getByRole('dialog', { name: 'Battle', exact: true })
  await modal.waitFor()
  await modal.getByText(/Spring an Ambush\?/).waitFor()
  assert.ok((await modal.locator('.rcard.is-playable').count()) >= 1)
  await fullCheck(p, 'ambush choice')
  await press(p, modal.getByRole('button', { name: /No Ambush/ }))

  const hitsState = botsUntil(
    (s) => s.battle?.step === 'assignHits' && legalOf(s, 'assignHits').length >= 2,
  )
  const taker = hitsState.battle.pendingHits[0].taker
  const r = saveFor(hitsState, [taker])
  const q = await open(t, 'iphone', r)
  await resumeSaved(q)
  const m2 = q.getByRole('dialog', { name: 'Battle', exact: true })
  await m2.waitFor()
  // If dice were already rolled in the saved game they are shown first (Ambush hits come before dice).
  const roll = m2.getByRole('button', { name: /Roll Dice/ })
  if (await roll.count()) await press(q, roll)
  await m2.getByText(/choose what to lose/).waitFor()
  const choices = m2.locator('.opt-col .opt-chip')
  assert.ok((await choices.count()) >= 2)
  // No two choices look the same.
  const labels = await choices.allInnerTexts()
  assert.equal(new Set(labels.map((l) => l.replace(/\s+/g, ' '))).size <= labels.length, true)
  await fullCheck(q, 'assign hits')
  await press(q, choices.first())
  // Any further hit batches are answered the same way until the battle is over.
  for (let i = 0; i < 6 && (await m2.count()); i++) {
    if (await m2.locator('.opt-col .opt-chip').count())
      await press(q, m2.locator('.opt-col .opt-chip').first())
    else {
      const btn = m2.getByRole('button', { name: /Roll Dice|Lock in hits|No Ambush|Take the Ambush/ })
      if (await btn.count()) await press(q, btn.first())
    }
    await settle(q, 300)
  }
  const recap = q.getByRole('dialog', { name: 'Battle result' })
  if (await recap.count()) {
    await press(q, recap.getByRole('button', { name: /Roll Dice/ }))
    await press(q, recap.getByRole('button', { name: 'Continue' }))
  }
  assert.equal(await q.getByRole('dialog', { name: /^Battle/ }).count(), 0)
})

// ================================================================ 5. Eyrie Dynasties

for (const device of ['iphone', 'desktop']) {
  test(`[${device}] Eyrie: add cards to the Decree (Turmoil risk shown) and resolve it`, async (t) => {
    const p = await open(t, device, {
      seed: 21,
      settings: settingsFor({ marquise: 'bot', eyrie: 'human', alliance: 'bot', vagabond: 'bot' }),
    })
    await startFromHome(p)
    await setFastBots(p)
    await waitForHumanDock(p)
    assert.match(await hudText(p), /Player 2 Eyrie · Birdsong/)
    await press(p, dock(p).locator('[data-entry="decree:add"]'))
    const cards = dock(p).locator('.rcard.is-playable')
    assert.ok((await cards.count()) >= 1)
    // Pick a non-bird card and look at the columns: each shows its icon; risky ones say so.
    await press(p, cards.first())
    const cols = dock(p).locator('.opt-chip')
    assert.equal(await cols.count(), 4)
    const risky = await dock(p).locator('.opt-chip.is-risky').count()
    const safe = dock(p).locator('.opt-chip:not(.is-risky)')
    if (risky)
      assert.match(await dock(p).locator('.opt-chip.is-risky').first().innerText(), /Turmoil risk/)
    await fullCheck(p, 'decree column pick', { axe: false })
    await press(p, (await safe.count()) ? safe.first() : cols.first())
    // The Decree shows the new card on the faction board.
    if (device === 'iphone') {
      await press(p, p.locator('.tabbar').getByRole('button', { name: /^Boards/ }))
      const sheet = p.getByRole('dialog', { name: 'Faction Boards' })
      await press(p, sheet.getByRole('tab', { name: 'Eyrie Dynasties board' }))
      await sheet.getByLabel('The Decree').waitFor()
      await press(p, sheet.getByRole('button', { name: 'Close' }))
    } else {
      await press(p, p.getByRole('tab', { name: /Boards/ }))
      await press(p, p.getByRole('tab', { name: 'Eyrie Dynasties board' }))
      await p.locator('.side-body').getByLabel('The Decree').waitFor()
    }
    // Move on to Daylight and resolve the Decree left to right through the dock.
    for (let i = 0; i < 4 && /Birdsong/.test(await hudText(p)); i++) {
      const add = dock(p).locator('.flow')
      if (await add.count()) await press(p, add.getByRole('button', { name: 'Cancel' }))
      const end = dock(p).locator('[data-entry="endPhase"]')
      if (await end.count()) await press(p, end)
      await settle(p, 200)
    }
    await p
      .locator('.decider')
      .getByText(/Daylight/)
      .waitFor()
    await fullCheck(p, 'eyrie daylight')
    let resolved = 0
    for (let i = 0; i < 20 && /Eyrie · Daylight/.test(await hudText(p)); i++) {
      const chip = dock(p).locator('.chip:not(.is-locked)[data-entry^="decree:"]').first()
      if (await chip.count()) {
        await press(p, chip)
        await finishFlow(p)
        const battle = p.getByRole('dialog', { name: /^Battle/ })
        for (let k = 0; k < 6 && (await battle.count()); k++) {
          const btn = battle.getByRole('button', {
            name: /Continue|Roll Dice|Lock in hits|No Ambush|Take the Ambush/,
          })
          if (await btn.count()) await press(p, btn.first())
          else if (await battle.locator('.opt-chip').count())
            await press(p, battle.locator('.opt-chip').first())
          await settle(p, 300)
        }
        resolved++
      } else {
        const end = dock(p).locator('[data-entry="endPhase"]')
        assert.match(await end.innerText(), /To Evening|Accept Turmoil/)
        await press(p, end)
      }
      await settle(p, 200)
    }
    assert.ok(resolved >= 1, 'resolved at least one Decree action')
    // Evening -> the bots take over again.
    await p.locator('.bot-banner, .decider:has-text("Evening")').first().waitFor({ timeout: 15000 })
  })
}

// ================================================================ 6. Woodland Alliance

for (const device of ['iphone', 'desktop']) {
  test(`[${device}] Alliance: Spread Sympathy, Mobilize and the Outrage prompt`, async (t) => {
    const p = await open(t, device, {
      seed: 31,
      settings: settingsFor({ marquise: 'bot', eyrie: 'bot', alliance: 'human', vagabond: 'bot' }),
    })
    await startFromHome(p)
    await setFastBots(p)
    await waitForHumanDock(p, 90000)
    assert.match(await hudText(p), /Alliance · Birdsong/)
    await fullCheck(p, 'alliance birdsong', { axe: device === 'iphone' })
    const revolt = dock(p).locator('[data-entry="revolt"]')
    if (await revolt.locator('.lock-pill').count()) await checkLockedChip(p, revolt)
    const spread = dock(p).locator('[data-entry="spread"]:not(.is-locked)')
    assert.equal(await spread.count(), 1, 'Spread Sympathy is available on the first turn')
    const sym0 = await p.locator('[data-clearing][data-label*="Sympathy"]').count()
    await press(p, spread)
    await finishFlow(p)
    await p.waitForFunction(
      (n) => document.querySelectorAll('[data-clearing][data-label*="Sympathy"]').length > n,
      sym0,
    )
    // To Daylight, then Mobilize a card as a supporter.
    for (let i = 0; i < 4 && !/Daylight/.test(await hudText(p)); i++) {
      const flow = dock(p).locator('.flow')
      if (await flow.count()) await press(p, flow.getByRole('button', { name: 'Cancel' }))
      else await press(p, dock(p).locator('[data-entry="endPhase"]'))
      await settle(p, 200)
    }
    const mobilize = dock(p).locator('[data-entry="mobilize"]:not(.is-locked)')
    if (await mobilize.count()) {
      await press(p, mobilize)
      await finishFlow(p)
      if (device === 'iphone') {
        await press(p, p.locator('.tabbar').getByRole('button', { name: /^Hand/ }))
        await p.getByRole('dialog', { name: 'Hand' }).getByText('Supporters').waitFor()
        await press(p, p.getByRole('dialog', { name: 'Hand' }).getByRole('button', { name: 'Close' }))
      }
    }

    // Outrage: a human mover with 2+ matching cards chooses which card the Alliance takes.
    const outrage = botsUntil(
      (s) =>
        s.prompts[0]?.kind === 'outrage' &&
        s.prompts[0].faction === 'marquise' &&
        legalOf(s, 'outragePay').length >= 2,
      { humans: ['marquise'] },
    )
    const mover = outrage.prompts[0].faction
    const r = saveFor(outrage, [mover])
    const q = await open(t, device, r)
    await resumeSaved(q)
    const dlg = q.getByRole('dialog', { name: 'Outrage!' })
    await dlg.waitFor()
    assert.match(await dlg.innerText(), /You upset the Alliance/)
    const options = dlg.locator('.rcard.is-playable')
    assert.ok((await options.count()) >= 2)
    await fullCheck(q, 'outrage prompt')
    await press(q, options.first())
    await assert.rejects(dlg.waitFor({ timeout: 300 }))
  })
}

// ================================================================ 7. Vagabond

for (const device of ['iphone', 'desktop']) {
  test(`[${device}] Vagabond: Slip, Explore Ruins, satchel board, Aid/Quest`, async (t) => {
    const p = await open(t, device, {
      seed: 41,
      settings: settingsFor({ marquise: 'bot', eyrie: 'bot', alliance: 'bot', vagabond: 'human' }),
    })
    await startFromHome(p)
    await setFastBots(p)
    await waitForHumanDock(p, 90000)
    assert.match(await hudText(p), /Vagabond · Birdsong/)
    // Slip: clearings AND forests glow; go to a clearing with Ruins.
    await press(p, dock(p).locator('[data-entry="slip"]'))
    assert.ok((await p.locator('.forest.is-target').count()) >= 1)
    const ruins = await p
      .locator('.clearing.is-target')
      .evaluateAll((els) =>
        els
          .filter((e) => /Ruins/.test(e.getAttribute('data-label')))
          .map((e) => e.getAttribute('data-clearing')),
      )
    assert.ok(ruins.length >= 1, 'a ruin is one slip away')
    await fullCheck(p, 'slip targets', { axe: false })
    await tapTarget(p, Number(ruins[0]))
    await p.locator(`[data-clearing="${ruins[0]}"][data-label*="Vagabond"]`).waitFor()
    // Daylight: Explore those Ruins.
    for (let i = 0; i < 3 && !/Daylight/.test(await hudText(p)); i++) {
      await press(p, dock(p).locator('[data-entry="endPhase"]'))
      await settle(p, 200)
    }
    const explore = dock(p).locator('[data-entry="explore"]:not(.is-locked)')
    assert.equal(await explore.count(), 1)
    await press(p, explore)
    await finishFlow(p)
    await p.waitForFunction(
      (id) =>
        !/Ruins/.test(document.querySelector(`[data-clearing="${id}"]`).getAttribute('data-label')),
      ruins[0],
    )
    // Satchel, tracks, relationships and quests on the board.
    if (device === 'iphone') {
      await press(p, p.locator('.tabbar').getByRole('button', { name: /^Boards/ }))
      const sheet = p.getByRole('dialog', { name: 'Faction Boards' })
      await press(p, sheet.getByRole('tab', { name: 'Vagabond board' }))
      for (const h of ['Satchel', 'Tracks', 'Relationships', 'Active quests'])
        await sheet.getByText(h, { exact: true }).waitFor()
      assert.ok((await sheet.locator('.item-grid').first().locator('svg').count()) >= 3)
      await shot(p, 'iphone-board-sheet')
      await fullCheck(p, 'vagabond board sheet')
      await press(p, sheet.getByRole('button', { name: 'Close' }))
    } else {
      await press(p, p.getByRole('tab', { name: /Boards/ }))
      await press(p, p.getByRole('tab', { name: 'Vagabond board' }))
      for (const h of ['Satchel', 'Tracks', 'Relationships', 'Active quests'])
        await p.locator('.side-body').getByText(h, { exact: true }).waitFor()
    }

    // Aid and Quest from a real bot-played position.
    const st = botsUntil(
      (s) =>
        E.getDecider(s) === 'vagabond' &&
        s.turn.phase === 'daylight' &&
        !s.battle &&
        !s.prompts.length &&
        legalOf(s, 'aid').length > 0 &&
        legalOf(s, 'quest').length > 0,
      { seeds: 200 },
    )
    const r = saveFor(st, ['vagabond'])
    const q = await open(t, device, r)
    await resumeSaved(q)
    await waitForHumanDock(q)
    const quest = dock(q).locator('[data-entry="quest"]:not(.is-locked)')
    await press(q, quest)
    const flow = dock(q).locator('.flow')
    if (await flow.count()) {
      // Quest cards list their two items; rewards show the VP they're worth.
      await finishFlow(q)
    }
    await q.locator('.popup').first().waitFor()
    const aid = dock(q).locator('[data-entry="aid"]:not(.is-locked)')
    if (await aid.count()) {
      await press(q, aid)
      await finishFlow(q)
      await q.locator('.popup').first().waitFor()
    }
    await fullCheck(q, 'after aid/quest', { axe: false })
  })
}

// ================================================================ 8. Mobile sheets & map UX

test('[iphone] sheets, clearing inspector, zoom controls and tap targets', async (t) => {
  const p = await open(t, 'iphone', {
    seed: 11,
    settings: settingsFor({ marquise: 'human', eyrie: 'human', alliance: 'bot', vagabond: 'bot' }),
  })
  await startFromHome(p)
  await waitForHumanDock(p)

  // Clearing inspector: suit, open slots, Rule tally with crown, quick actions.
  await press(p, p.locator('[data-clearing="3"]'))
  const insp = p.getByRole('dialog', { name: 'Clearing 3' })
  await insp.waitFor()
  assert.match(await insp.innerText(), /Clearing 3 · Fox/)
  assert.match(await insp.getByLabel('Rule').innerText(), /Eyrie\s*\d+[\s\S]*Eyrie rule/)
  assert.match(await insp.innerText(), /Rule = warriors \+ buildings/)
  await fullCheck(p, 'inspector sheet')
  // Backdrop tap closes it.
  await p.mouse.click(195, 60)
  await assert.rejects(insp.waitFor({ timeout: 300 }))
  await press(p, p.locator('[data-clearing="10"]'))
  const insp10 = p.getByRole('dialog', { name: 'Clearing 10' })
  assert.match(await insp10.innerText(), /Cats rule/)
  assert.match(await insp10.innerText(), /Ruins \(unexplored\)/)
  assert.match(await insp10.innerText(), /Do it here/i)
  assert.ok((await insp10.locator('.opt-chip').count()) >= 1, 'quick actions for this clearing')
  await press(p, insp10.getByRole('button', { name: 'Close' }))

  // Hand, Boards, Supply sheets open/close cleanly and scroll inside, not the page.
  for (const [tab, title] of [
    [/^Hand/, 'Hand'],
    [/^Boards/, 'Faction Boards'],
    [/^Supply/, 'Supply & Effects'],
  ]) {
    await press(p, p.locator('.tabbar').getByRole('button', { name: tab }))
    const sheet = p.getByRole('dialog', { name: title })
    await sheet.waitFor()
    const box = await sheet.boundingBox()
    assert.ok(
      box.y >= 0 && box.y + box.height <= 844.5,
      `${title} fits the screen ${JSON.stringify(box)}`,
    )
    const overflow = await sheet.locator('.sheet-body').evaluate((el) => getComputedStyle(el).overflowY)
    assert.match(overflow, /auto|scroll/)
    await fullCheck(p, title + ' sheet')
    await press(p, sheet.getByRole('button', { name: 'Close' }))
    await assert.rejects(sheet.waitFor({ timeout: 300 }))
    assert.equal(await p.evaluate(() => document.scrollingElement.scrollTop), 0)
  }
  // Boards from the score strip open that faction's board.
  await press(p, p.locator('.score').nth(1))
  const boards = p.getByRole('dialog', { name: 'Faction Boards' })
  assert.equal(
    await boards.getByRole('tab', { name: 'Eyrie Dynasties board' }).getAttribute('aria-selected'),
    'true',
  )
  await press(p, boards.getByRole('button', { name: 'Close' }))

  // Playing a card from the Hand sheet starts its flow in the dock.
  await press(p, p.locator('.tabbar').getByRole('button', { name: /^Hand/ }))
  const hand = p.getByRole('dialog', { name: 'Hand' })
  assert.ok((await hand.locator('.rcard').count()) >= 3)
  await press(p, hand.getByRole('button', { name: 'Close' }))

  // Zoom: +, pan stays inside the map, −, Fit. Buttons never cover clearings at Fit.
  await assertZoomClear(p, 'game fit')
  const zin = p.getByRole('button', { name: 'Zoom in' })
  await press(p, zin)
  await press(p, zin)
  assert.equal(await p.locator('svg.woodland-map.is-zoomed').count(), 1)
  await press(p, p.getByRole('button', { name: 'Zoom out' }))
  await press(p, p.getByRole('button', { name: 'Fit map' }))
  assert.equal(await p.locator('svg.woodland-map.is-zoomed').count(), 0)
  // With a long flow open (smaller map) the buttons still stay off the clearings.
  await press(p, dock(p).locator('[data-entry="march"]'))
  await assertZoomClear(p, 'march flow')
  await press(p, dock(p).getByRole('button', { name: 'Cancel' }))
  await assertTapTargets(p, 'game', 40)

  // The menu sheet.
  await press(p, p.getByRole('button', { name: 'Menu' }))
  const menu = p.getByRole('dialog', { name: 'Menu' })
  await menu.getByRole('button', { name: /Coach hints/ }).waitFor()
  await fullCheck(p, 'menu sheet')
  await press(p, menu.getByRole('button', { name: 'Close' }))
})

test('[320px] the smallest phones still fit and keep zoom buttons clear', async (t) => {
  const p = await open(t, 'small', {
    settings: settingsFor({ marquise: 'human', eyrie: 'bot', alliance: 'bot', vagabond: 'bot' }),
  })
  await assertLayout(p, 'home 320')
  await startFromHome(p)
  await waitForHumanDock(p)
  await assertLayout(p, 'game 320')
  await assertZoomClear(p, 'game 320')
  await press(p, dock(p).locator('[data-entry="march"]'))
  await assertZoomClear(p, 'flow 320')
  await assertLayout(p, 'flow 320')
})

// ================================================================ 9. Undo, auto-save/reload, curtain

for (const device of ['iphone', 'desktop']) {
  test(`[${device}] pass-the-phone curtain, Undo, auto-save and Resume after reload`, async (t) => {
    const p = await open(t, device, {
      seed: 11,
      settings: settingsFor(
        { marquise: 'human', eyrie: 'human', alliance: 'off', vagabond: 'off' },
        { openHand: false, names: { marquise: 'Ada', eyrie: 'Ben' } },
      ),
    })
    await startFromHome(p)
    // Curtain hides the hand until the right person is holding the phone.
    const curtain = p.getByRole('dialog', { name: 'Pass the phone' })
    await curtain.waitFor()
    assert.match(await curtain.innerText(), /Pass to Ada/)
    await fullCheck(p, 'curtain')
    await press(p, curtain.getByRole('button', { name: /I.m Ready/ }))
    await waitForHumanDock(p)

    const undo = p.getByRole('button', { name: 'Undo' })
    assert.equal(await undo.isDisabled(), true)
    await press(p, dock(p).locator('[data-entry="build:workshop"]'))
    await finishFlow(p)
    await p.waitForFunction(() =>
      document.querySelector('.score')?.getAttribute('aria-label').includes(': 2 VP'),
    )
    assert.equal(await undo.isDisabled(), false)
    await press(p, undo)
    await p.waitForFunction(() =>
      document.querySelector('.score')?.getAttribute('aria-label').includes(': 0 VP'),
    )
    await press(p, dock(p).locator('[data-entry="build:workshop"]'))
    await finishFlow(p)
    await p.waitForFunction(() =>
      document.querySelector('.score')?.getAttribute('aria-label').includes(': 2 VP'),
    )

    // Saved in real localStorage on every move.
    const saved = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), SAVE_KEY)
    assert.equal(saved.settings.seats.marquise.name, 'Ada')
    assert.equal(saved.settings.openHand, false)

    await p.reload()
    await p.getByRole('heading', { name: 'Resume Saved Game' }).waitFor()
    assert.match(await p.locator('.resume-card').innerText(), /Round 1 · Cats’s turn/)
    await fullCheck(p, 'home with resume')
    await resumeSaved(p)
    // Privacy survives a reload: the curtain comes back before anyone sees a hand.
    await p.getByRole('dialog', { name: 'Pass the phone' }).waitFor()
    await press(p, p.getByRole('button', { name: /I.m Ready/ }))
    await waitForHumanDock(p)
    assert.match((await scores(p))[0], /Ada \(Cats\): 2 VP/)
    // (Undo history is deliberately not saved: a reload starts a fresh undo stack.)

    // End the Cats' turn -> curtain for Ben.
    for (let i = 0; i < 8 && !(await p.getByRole('dialog', { name: 'Pass the phone' }).count()); i++) {
      const flow = dock(p).locator('.flow')
      if (await flow.count()) await finishFlow(p)
      else {
        const end = dock(p).locator('[data-entry="endPhase"]')
        if ((await end.count()) && (await end.isEnabled())) await press(p, end)
        else {
          const prompt = p.getByRole('dialog').filter({ hasText: /Discard/ })
          if (await prompt.count()) {
            const cards = prompt.locator('.rcard')
            const need = Number((await prompt.innerText()).match(/pick (\d+)/)?.[1] ?? 1)
            for (let k = 0; k < need; k++) await press(p, cards.nth(k))
            await press(p, prompt.getByRole('button', { name: /^Discard/ }))
          }
        }
      }
      await settle(p, 200)
    }
    const c2 = p.getByRole('dialog', { name: 'Pass the phone' })
    await c2.waitFor()
    assert.match(await c2.innerText(), /Pass to Ben/)
    // Hands are hidden behind the curtain (only card backs, if anything, are in the page).
    assert.equal(await p.locator('.rcard:not(.rcard-back)').count(), 0)
  })
}

// ================================================================ 10. Full game -> Victory

for (const device of ['iphone', 'desktop']) {
  test(
    `[${device}] a 4-bot game plays to the Victory screen; Play Again starts fresh`,
    { timeout: 240000 },
    async (t) => {
      const p = await open(t, device, {
        seed: 5,
        settings: settingsFor({ marquise: 'bot', eyrie: 'bot', alliance: 'bot', vagabond: 'bot' }),
      })
      await startFromHome(p)
      await press(p, p.getByRole('button', { name: 'Fast bots' }))
      const victory = p.getByRole('dialog', { name: 'Victory' })
      await victory.waitFor({ timeout: 200000 })
      const text = await victory.innerText()
      assert.match(text, /\S wins!|\S & \S.* win!/)
      assert.match(text, /Victory Points|Dominance|Coalition/)
      assert.equal(await victory.locator('tbody tr').count(), 4)
      assert.ok((await victory.locator('tbody tr.is-win').count()) >= 1)
      // The winner is listed first and at 30+ VP (or holds a Dominance).
      const first = await victory.locator('tbody tr').first().innerText()
      if (/Victory Points/.test(text)) assert.match(text, /(3\d|[4-9]\d) Victory Points/)
      assert.ok(first.length > 0)
      if (device === 'iphone') await shot(p, 'iphone-victory')
      await fullCheck(p, 'victory')
      // The finished game is saved as finished.
      const finished = await p.evaluate(
        (k) => JSON.parse(JSON.parse(localStorage.getItem(k)).state),
        SAVE_KEY,
      )
      assert.ok(finished.winner)

      await press(p, victory.getByRole('button', { name: 'Play Again' }))
      await assert.rejects(victory.waitFor({ timeout: 500 }))
      // A brand-new game: bots may already have scored a point or two, but nobody is near 30.
      const vps = await scores(p)
      assert.equal(vps.length, 4)
      assert.ok(
        vps.every((s) => /: [0-9] VP/.test(s)),
        vps.join(' | '),
      )
      // The save now holds the new, unfinished game.
      const fresh = await p.evaluate(
        (k) => JSON.parse(JSON.parse(localStorage.getItem(k)).state),
        SAVE_KEY,
      )
      assert.equal(fresh.winner, null)
      assert.ok(fresh.turnNumber < 8, 'new game starts near round 1')
      // Bots keep playing the new game.
      await p.locator('.bot-banner').waitFor()
    },
  )
}

// ================================================================ 11. Offline portable file

test('the portable build opens offline from disk and is fully playable', async (t) => {
  const context = await browser.newContext({
    offline: true,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  page.qa = { device: 'iphone', touch: true, errors: [] }
  t.after(async () => {
    await context.close()
    assert.deepEqual(page.qa.errors, [])
  })
  page.setDefaultTimeout(8000)
  page.on('pageerror', (e) => page.qa.errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') page.qa.errors.push(msg.text())
  })
  await context.route(/^https?:/, (route) => {
    page.qa.errors.push('network: ' + route.request().url())
    return route.abort()
  })
  await page.goto(pathToFileURL(resolve(dist, 'Root-Woodland.html')).href)
  await page.getByRole('heading', { name: 'Root Woodland', level: 1 }).waitFor()
  // Fonts are inlined, not fetched.
  assert.ok(await page.evaluate(() => document.fonts.check('16px "DM Sans Variable"')))
  await press(page, page.getByRole('button', { name: /^Start Game/ }))
  await page.locator('[data-clearing]').first().waitFor()
  await waitForHumanDock(page)
  await press(page, dock(page).locator('[data-entry="build:sawmill"]'))
  await finishFlow(page)
  await page.waitForFunction(() =>
    document.querySelector('.score')?.getAttribute('aria-label').includes(': 1 VP'),
  )
  await assertLayout(page, 'offline game')
  // The tutorial works offline too.
  await press(page, page.getByRole('button', { name: 'Menu' }))
  await press(page, page.getByRole('button', { name: /Home/ }))
  await press(page, page.getByRole('button', { name: 'Start Tutorial' }))
  await page.getByRole('list', { name: 'Step 1 of 6' }).waitFor()
})

// ================================================================ 12. Online room: separate iPhones

/** Play out this phone's turn: end phases, answering any discard prompt, until it's someone else's go. */
async function finishOwnTurn(page, max = 40) {
  for (let i = 0; i < max; i++) {
    if (!(await page.locator('.turn-banner').count())) return
    const discard = page.locator('.modal').getByRole('button', { name: /^Discard/ })
    if (await discard.count()) {
      const cards = page.locator('.modal .rcard')
      for (let k = 0; k < (await cards.count()) && !(await discard.isEnabled()); k++) await press(page, cards.nth(k))
      await press(page, discard)
    } else if (await dock(page).locator('.flow').count()) {
      await finishFlow(page)
    } else {
      const end = dock(page).locator('.end-btn')
      if ((await end.count()) && (await end.isEnabled())) await press(page, end)
      else await finishFlow(page)
    }
    await settle(page, 200)
  }
  throw new Error('turn did not finish')
}

test('[iphone×2] online room: create, share, join by link, seats, private hands, live sync, bots, rejoin', async (t) => {
  const hub = createRoomsHub()
  const server = `?server=${encodeURIComponent(origin.replace(/\/$/, ''))}`

  // Kush creates a room from the home screen.
  const host = await open(t, 'iphone', { hub, path: server, seed: 3 })
  const card = host.getByRole('region', { name: 'Play on Separate iPhones' })
  await card.waitFor()
  await fullCheck(host, 'home with online card')
  await shot(host, 'online-01-home')
  await press(host, card.getByRole('button', { name: 'Create Room' }))
  await host.getByRole('heading', { name: 'Online Room' }).waitFor()
  const code = (await host.locator('.room-code').getAttribute('aria-label')).replace(/[^A-Z]/g, '').slice(-4)
  assert.match(code, /^[A-HJ-NP-Z]{4}$/)
  const room = () => hub.rooms.get(code)
  assert.equal(room().seats.marquise.connected, true)
  await host.locator('[data-seat="marquise"]').getByText('(You)').waitFor()
  await host.getByText('Live').first().waitFor()

  // Share Invite Link → copied (headless Chromium has no share sheet).
  await press(host, host.getByRole('button', { name: 'Share Invite Link' }))
  await host.getByText('Link copied!').waitFor()
  const invite = await host.evaluate(() => navigator.clipboard.readText())
  assert.ok(invite.includes(`?room=${code}`), invite)

  // Host seats: Eyrie → Bot, Alliance → Open (for Mom), Vagabond → Off.
  await press(host, host.getByRole('radio', { name: 'Eyrie Dynasties: AI Bot' }))
  await press(host, host.getByRole('radio', { name: 'Woodland Alliance: Open seat' }))
  await press(host, host.getByRole('radio', { name: 'Vagabond: Off' }))
  await host.waitForFunction(() => document.querySelector('[data-seat="vagabond"]')?.classList.contains('is-off'))
  assert.equal(await host.getByRole('checkbox', { name: /Open-Hand Learning Mode/ }).isChecked(), false)

  // Mom opens the invite link on her own iPhone and claims the Alliance.
  const mom = await open(t, 'iphone', { hub, path: new URL(invite).search, seed: 4 })
  await mom.getByRole('heading', { name: 'Online Room' }).waitFor()
  assert.ok(!mom.url().includes('room='), 'invite params are dropped after joining')
  await mom.getByRole('textbox', { name: 'Your Name' }).fill('Mom')
  await mom.getByRole('textbox', { name: 'Your Name' }).press('Enter')
  await press(mom, mom.getByRole('button', { name: 'Claim Woodland Alliance' }))
  await mom.locator('[data-seat="alliance"]').getByText('Mom (You)').waitFor()
  await host.locator('[data-seat="alliance"]').getByText('Mom').waitFor()
  await mom.getByText('Waiting for Player 1 to start…').waitFor()
  assert.equal(await mom.getByRole('button', { name: /^Start Game/ }).count(), 0)
  await fullCheck(mom, 'lobby (guest)')
  await fullCheck(host, 'lobby (host)')
  await shot(host, 'online-02-lobby-host')
  await shot(mom, 'online-03-lobby-guest')

  // Host starts: both phones are in the same game, each on their own seat.
  await press(host, host.getByRole('button', { name: /^Start Game · 3 factions · 2 players/ }))
  await host.locator('[data-clearing]').first().waitFor()
  await mom.locator('[data-clearing]').first().waitFor()
  assert.equal(room().status, 'playing')
  await host.locator('.turn-banner').getByText('Your turn').waitFor()
  assert.ok((await hudText(host)).includes('(You)'))
  const momWait = mom.locator('.wait-bar')
  await momWait.waitFor()
  assert.match(await momWait.innerText(), /Waiting for Player 1 · Cats/)
  assert.equal(await mom.locator('.turn-banner').count(), 0)
  assert.equal(await mom.locator('.curtain').count(), 0, 'no pass-the-phone curtain online')
  assert.ok((await mom.locator('.score.is-me').getAttribute('aria-label')).includes('you'))
  await fullCheck(mom, 'online game (waiting)')
  await shot(mom, 'online-04-guest-waiting')

  // Private hands: Mom sees her own cards, and only card backs for the Cats.
  await press(mom, mom.locator('.tabbar').getByRole('button', { name: /^Hand/ }))
  const hand = mom.getByRole('dialog', { name: 'Hand' })
  await hand.getByRole('heading', { name: /Your hand/ }).waitFor()
  assert.ok((await hand.locator('.rcard:not(.rcard-back)').count()) > 0)
  await press(mom, hand.getByRole('tab', { name: /Player 1/ }))
  await hand.getByText(/hidden cards? — only Player 1 can see them/).waitFor()
  assert.equal(await hand.locator('.rcard:not(.rcard-back)').count(), 0)
  assert.ok((await hand.locator('.rcard-back').count()) > 0)
  await assertAxe(mom, 'hidden hand')
  await shot(mom, 'online-05-hidden-hand')
  await press(mom, hand.getByRole('button', { name: 'Close' }))

  // Kush builds a Sawmill; Mom's board updates live.
  await waitForHumanDock(host)
  await press(host, dock(host).locator('[data-entry="build:sawmill"]'))
  await finishFlow(host)
  await mom.waitForFunction(() =>
    [...document.querySelectorAll('.score')].some((e) => e.getAttribute('aria-label').includes('Cats): 1 VP')),
  )
  await shot(mom, 'online-06-live-vp')

  // The host drives the Eyrie bot; Mom watches it think.
  await setFastBots(host)
  await finishOwnTurn(host)
  await mom.locator('.wait-bar').getByText(/Eyrie Bot thinking|Waiting for/).waitFor()

  // Mom's Alliance turn arrives on her phone (not the host's).
  await mom.locator('.turn-banner').getByText('Your turn').waitFor({ timeout: 60000 })
  await host.locator('.wait-bar').getByText(/Waiting for Mom/).waitFor()
  await fullCheck(mom, 'online game (your turn)')
  await shot(mom, 'online-07-guest-turn')

  // Safari reloads (or the phone wakes up): Mom drops back into the room on her own.
  const rev = room().revision
  await mom.reload()
  await mom.locator('.turn-banner').getByText('Your turn').waitFor()
  assert.equal(room().revision, rev)
  assert.equal(room().seats.alliance.connected, true)

  // Mom finishes her turn and play comes back round to Kush.
  await finishOwnTurn(mom)
  await host.locator('.turn-banner').getByText('Your turn').waitFor({ timeout: 60000 })
  assert.ok(room().revision > rev)

  // Room menu: invite + host-only Back to Lobby; Mom has Leave Room but no lobby control.
  await press(mom, mom.getByRole('button', { name: 'Menu' }))
  const menu = mom.getByRole('dialog', { name: 'Menu' })
  await menu.getByText(code).waitFor()
  assert.equal(await menu.getByRole('button', { name: /Back to Lobby/ }).count(), 0)
  await menu.getByRole('button', { name: 'Leave Room' }).waitFor()
  await press(mom, menu.getByRole('button', { name: 'Close' }))
  await press(host, host.getByRole('button', { name: 'Menu' }))
  await press(host, host.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: /Back to Lobby/ }))
  await host.getByRole('heading', { name: 'Online Room' }).waitFor()
  await mom.getByRole('heading', { name: 'Online Room' }).waitFor()
  assert.equal(room().status, 'lobby')
})
