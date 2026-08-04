// Throwaway helper. Tries a wide candidate list per sector and reports which sites
// actually render for a headless browser and how much axe-core finds on them, so the
// four in capture.mjs are chosen from evidence rather than hope.
// Usage: node scripts/probe.mjs
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'

import { readFile } from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const config = JSON.parse(
  await readFile(path.join(ROOT, 'sites.config.json'), 'utf8').catch(() => {
    console.error('Missing sites.config.json. Copy sites.config.example.json first.')
    process.exit(1)
  })
)

// Every candidate the config knows about, per sector.
const CANDIDATES = Object.fromEntries(
  config.sectors.map((sector) => [
    sector.id,
    [...sector.candidates, ...(config.probeExtraCandidates?.[sector.id] ?? [])],
  ])
)

const BLOCK_SIGNS = /access denied|attention required|just a moment|pardon our interruption|are you a robot|verify you are human|request blocked|forbidden|unusual traffic|enable javascript/i

const browser = await chromium.launch({ channel: 'chromium', headless: true })

for (const [sector, urls] of Object.entries(CANDIDATES)) {
  console.log(`\n=== ${sector} ===`)
  for (const url of urls) {
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'en-GB',
      timezoneId: 'Europe/London',
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
      extraHTTPHeaders: { 'Accept-Language': 'en-GB,en;q=0.9' },
    })
    const page = await ctx.newPage()
    const host = new URL(url).hostname
    try {
      const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 40000 })
      await page.waitForTimeout(3000)
      const info = await page.evaluate(() => ({
        title: document.title,
        text: (document.body?.innerText || '').length,
        nodes: document.querySelectorAll('*').length,
        height: document.documentElement.scrollHeight,
      }))
      const blocked = BLOCK_SIGNS.test(info.title) || info.nodes < 250 || info.text < 500
      let rules = '-'
      let instances = '-'
      if (!blocked) {
        const r = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
          .analyze()
        rules = r.violations.length
        instances = r.violations.reduce((s, v) => s + v.nodes.length, 0)
      }
      console.log(
        `${blocked ? 'BLOCKED' : '  ok   '} ${host.padEnd(34)} http=${resp?.status()} nodes=${String(info.nodes).padEnd(5)} h=${String(info.height).padEnd(6)} rules=${String(rules).padEnd(4)} inst=${instances}`
      )
    } catch (e) {
      console.log(`  ERR   ${host.padEnd(34)} ${e.message.split('\n')[0].slice(0, 60)}`)
    }
    await ctx.close()
  }
}

await browser.close()
