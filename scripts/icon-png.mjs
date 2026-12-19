/** One-off helper: render public/icon.svg to the 180×180 apple-touch-icon.png (needs Chromium). */
import { readFileSync } from 'node:fs'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'

const executablePath = process.env.CHROMIUM_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync)
const svg = readFileSync('public/icon.svg', 'utf8')
const browser = await chromium.launch({ executablePath, headless: true })
const page = await browser.newPage({ viewport: { width: 180, height: 180 } })
await page.setContent(`<body style="margin:0;background:#2f4a27">${svg.replace('<svg ', '<svg width="180" height="180" ')}</body>`)
await page.screenshot({ path: 'public/apple-touch-icon.png', omitBackground: false })
await browser.close()
