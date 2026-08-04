// Runs axe-core against this demo itself. The claim in the footer has to be true.
// Checks the page in three states, because a violation that only exists while the opening
// dialog is open is still a violation.
//
// Usage: node scripts/audit-self.mjs [url]

import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const AXE_VERSION = require('axe-core/package.json').version
const url = process.argv[2] || 'http://localhost:3941/'
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']

const browser = await chromium.launch({ channel: 'chromium' })
let failures = 0

async function audit(name, prepare, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  await prepare(page)
  await page.waitForTimeout(400)

  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze()

  if (results.violations.length === 0) {
    console.log(`  PASS  ${name}`)
  } else {
    failures += results.violations.length
    console.log(`  FAIL  ${name}: ${results.violations.length} violations`)
    for (const v of results.violations) {
      console.log(`          ${v.impact} ${v.id}: ${v.help}`)
      for (const n of v.nodes.slice(0, 4)) {
        console.log(`            ${JSON.stringify(n.target)}`)
      }
    }
  }

  await context.close()
}

const closeDialog = async (page) => {
  await page.getByRole('button', { name: 'Show me' }).click()
  await page.waitForTimeout(300)
}

console.log(`axe-core ${AXE_VERSION} against ${url}\n`)

await audit('opening dialog open', async () => {})
await audit('dialog closed, retail', closeDialog)
await audit('violation row expanded', async (page) => {
  await closeDialog(page)
  await page.locator('main button[aria-expanded]').first().click()
  await page.waitForTimeout(400)
})
await audit('later bucket expanded', async (page) => {
  await closeDialog(page)
  const more = page.getByRole('button', { name: /Show \d+ more/ })
  if (await more.count()) await more.first().click()
  await page.waitForTimeout(400)
})
for (const sector of ['Banking', 'Travel', 'News']) {
  await audit(`sector ${sector}`, async (page) => {
    await closeDialog(page)
    await page.getByRole('button', { name: sector, exact: true }).click()
    await page.waitForTimeout(600)
  })
}
await audit('narrow, 820px stacked', closeDialog, { width: 820, height: 900 })

await browser.close()

console.log(
  failures === 0
    ? `\n0 violations, axe-core ${AXE_VERSION}`
    : `\n${failures} violations across the states above`
)
process.exitCode = failures === 0 ? 0 : 1
