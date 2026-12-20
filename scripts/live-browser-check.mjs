#!/usr/bin/env node
/**
 * Two headless iPhones running the production build against the REAL deployed
 * room server (DEFAULT_ROOMS_URL, or the URL given as argv[2]):
 *
 *   npm run build && node scripts/live-browser-check.mjs [https://…modal.run]
 *
 * Kush creates a room, Mom joins by the invite link and claims the Alliance,
 * Kush starts and builds a Sawmill, Mom's phone shows the VP live.
 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { chromium } from 'playwright-core'

const dist = resolve('dist')
const origin = 'https://root-woodland.test/'
const server = process.argv[2]
const executablePath =
  process.env.CHROMIUM_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync)
const browser = await chromium.launch({ executablePath, headless: true })
const t0 = Date.now()
const log = (...a) => console.log(`[${String(Date.now() - t0).padStart(6)}ms]`, ...a)

async function phone(path = '') {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
  const page = await context.newPage()
  page.setDefaultTimeout(30_000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (!url.href.startsWith(origin)) return route.continue() // the real room server
    const file = resolve(dist, '.' + (url.pathname === '/' ? '/index.html' : url.pathname))
    return file.startsWith(dist + sep) && existsSync(file)
      ? route.fulfill({ path: file })
      : route.abort()
  })
  await page.goto(origin + path)
  await page.waitForSelector('main')
  page.errors = errors
  return page
}

const serverQuery = server ? `?server=${encodeURIComponent(server)}` : ''
const host = await phone(serverQuery)
await host.getByRole('button', { name: 'Create Room' }).tap()
await host.getByRole('heading', { name: 'Online Room' }).waitFor()
const code = (await host.locator('.room-code').getAttribute('aria-label'))
  .replace(/[^A-Z]/g, '')
  .slice(-4)
await host.getByText('Live').first().waitFor()
log('host created room', code, 'and is Live')

await host.getByRole('button', { name: 'Share Invite Link' }).tap()
await host.getByText('Link copied!').waitFor()
const invite = await host.evaluate(() => navigator.clipboard.readText())
log('invite link', invite)

const mom = await phone(new URL(invite).search)
await mom.getByRole('heading', { name: 'Online Room' }).waitFor()
await mom.getByRole('textbox', { name: 'Your Name' }).fill('Mom')
await mom.getByRole('textbox', { name: 'Your Name' }).press('Enter')
await host.getByRole('radio', { name: 'Woodland Alliance: Open seat' }).tap()
await mom.getByRole('button', { name: 'Claim Woodland Alliance' }).tap()
let t = Date.now()
await host.locator('[data-seat="alliance"]').getByText('Mom').waitFor()
log(`mom claimed the Alliance; host saw it in ${Date.now() - t}ms`)

await host.getByRole('button', { name: /^Start Game/ }).tap()
await mom.locator('.wait-bar').waitFor()
await host.locator('.turn-banner').getByText('Your turn').waitFor()
log('game started on both phones')

await host.locator('section.dock [data-entry="build:sawmill"]').tap()
for (let i = 0; i < 6 && (await host.locator('section.dock .flow').count()); i++) {
  const confirm = host.locator('section.dock .flow').getByRole('button', { name: 'Confirm' })
  if (await confirm.count()) await confirm.tap()
  else await host.locator('.clearing.is-target').first().tap()
  await host.waitForTimeout(150)
}
t = Date.now()
await mom.waitForFunction(() =>
  [...document.querySelectorAll('.score')].some((e) =>
    e.getAttribute('aria-label').includes('Cats): 1 VP'),
  ),
)
log(`host built a Sawmill; mom's phone showed +1 VP ${Date.now() - t}ms later`)

await mom.reload()
await mom.locator('.wait-bar').waitFor()
log('mom reloaded and rejoined the live game')

assert.deepEqual(host.errors, [])
assert.deepEqual(mom.errors, [])
await browser.close()
console.log(`\nLive browser check passed (room ${code}).`)
