/** Exercise production artifacts with Chromium and in-process local assets. No HTTP server needed. */
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { chromium } from 'playwright-core'

const dist = resolve('dist')
const artifactDir = process.env.ROOT_TEST_ARTIFACTS
const executablePath =
  process.env.CHROMIUM_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync)
const origin = 'https://root-woodland.test/'
let browser
before(async () => {
  browser = await chromium.launch({ executablePath, headless: true })
  if (artifactDir) await mkdir(artifactDir, { recursive: true })
})
after(async () => {
  await browser?.close()
})

async function open(t, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
  const errors = []
  page.setDefaultTimeout(5000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    const path = resolve(dist, '.' + (url.pathname === '/' ? '/index.html' : url.pathname))
    if (!url.href.startsWith(origin) || !path.startsWith(dist + sep) || !existsSync(path)) {
      errors.push('Unexpected request ' + url.href)
      return route.abort()
    }
    return route.fulfill({ path })
  })
  await page.goto(origin)
  await page.waitForSelector('main')
  await page.evaluate(() => document.fonts.ready)
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [])
  })
  return page
}

async function layout(page, name) {
  const width = page.viewportSize().width
  const metrics = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
    overflow: [...document.querySelectorAll('button, main, svg')]
      .filter((el) => el.scrollWidth > el.clientWidth + 3 && !el.classList.contains('island'))
      .map((el) => el.textContent.slice(0, 64)),
  }))
  if (artifactDir)
    await page.screenshot({ path: resolve(artifactDir, name + '-' + width + '.png'), fullPage: true })
  assert.ok(metrics.content <= metrics.viewport, JSON.stringify(metrics))
  assert.deepEqual(metrics.overflow, [], name + ' clipped controls at ' + width + 'px')
}
for (const [width, height] of [
  [1366, 900],
  [390, 844],
  [320, 710],
]) {
  test('home and game screens fit at ' + width + 'px', async (t) => {
    const p = await open(t, width, height)
    await p.getByRole('heading', { name: 'Root Woodland', level: 1 }).waitFor()
    await layout(p, 'home')
    await p.getByRole('button', { name: /^Start Game/ }).click()
    await p.locator('[data-clearing]').first().waitFor()
    assert.equal(await p.locator('[data-clearing]').count(), 12)
    await layout(p, 'game')
  })
}

test('the portable build opens offline directly from disk', async (t) => {
  const { pathToFileURL } = await import('node:url')
  const page = await browser.newPage({ offline: true, viewport: { width: 1024, height: 768 } })
  t.after(() => page.close())
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) errors.push(req.url())
  })
  await page.goto(pathToFileURL(resolve(dist, 'Root-Woodland.html')).href)
  await page.getByRole('heading', { name: 'Root Woodland', level: 1 }).waitFor()
  assert.deepEqual(errors, [])
})
