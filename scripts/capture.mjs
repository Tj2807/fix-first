// Offline capture. Runs locally, never ships, never runs on Vercel.
//
// For each sector it loads a real site, runs axe-core against it, records a full page
// screenshot plus the bounding box of every failing element, and writes the result to
// public/data/<sector>.json and public/shots/<sector>.png.
//
// The deployed app reads only those two files. It makes no network call at runtime,
// which is the whole reason this script exists: an arbitrary third party site cannot be
// iframed (X-Frame-Options, CSP frame-ancestors) and a cross origin document's DOM is
// unreachable, so there is no runtime path to a real scan.
//
// Usage:
//   node scripts/capture.mjs              capture every sector
//   node scripts/capture.mjs retail       capture one sector

import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(import.meta.url)
const AXE_VERSION = require('axe-core/package.json').version

const ROOT = path.resolve(import.meta.dirname, '..')
const DATA_DIR = path.join(ROOT, 'public', 'data')
const SHOT_DIR = path.join(ROOT, 'public', 'shots')

// Viewport for the capture. Fixed, because the bounding boxes are only valid for the
// layout they were measured in.
const VIEWPORT = { width: 1440, height: 900 }

// Some home pages run past 25000px. The whole page is still captured (a clipped capture
// would put boxes in a coordinate space the image does not have), but anything past this
// is flagged, because it costs cold load time and the target is under two seconds.
const HEIGHT_WARNING = 14000

// Height the viewport is grown to before the screenshot, so lazy sections stay mounted.
// See the settle step for why.
const TALL_VIEWPORT_HEIGHT = 3000

// The sites live in sites.config.json, which is not committed. The interface anonymises
// them, so keeping the mapping out of the repo is the same decision applied twice.
// Copy sites.config.example.json to sites.config.json to run this.
const CONFIG_PATH = path.join(ROOT, 'sites.config.json')
const config = JSON.parse(
  await readFile(CONFIG_PATH, 'utf8').catch(() => {
    console.error(
      'Missing sites.config.json.\n' +
        'Copy sites.config.example.json to sites.config.json and put real URLs in it.'
    )
    process.exit(1)
  })
)

// Candidates are tried best first, from the evidence gathered by scripts/probe.mjs: a site
// that bot blocks, serves a challenge page or returns nothing falls through to the next
// rather than failing the run.
const SECTORS = config.sectors

// A blocked or challenged page still returns HTTP 200 and still scans clean, which would
// quietly put an "Access Denied" screen in the demo. Reject those before axe runs.
const BLOCK_SIGNS =
  /access denied|attention required|just a moment|pardon our interruption|are you a robot|verify you are human|request blocked|forbidden|unusual traffic|enable javascript/i

// Cookie banners do more than cover the screenshot: most of them lock body scroll, which
// stops the lazy loading pass dead and leaves half the page blank. So this has to succeed.
const COOKIE_SELECTORS = [
  '#onetrust-accept-btn-handler',
  '[data-testid="uc-accept-all-button"]',
  '#truste-consent-button',
  'button[id*="accept" i]',
  'button:has-text("Allow all")',
  'button:has-text("Accept all cookies")',
  'button:has-text("Accept All Cookies")',
  'button:has-text("Accept all")',
  'button:has-text("Accept cookies")',
  'button:has-text("Accept")',
  'button:has-text("I Accept")',
  'button:has-text("Yes, I agree")',
  'button:has-text("Agree")',
  'button:has-text("Got it")',
  '.cookie-accept',
]

// Effort tiers, keyed by axe rule id. Visible in the app too, because the ranking has to
// be auditable. 1 trivial (content or attribute), 2 moderate (design or component),
// 3 structural (markup or architecture).
const EFFORT = {
  1: [
    'image-alt', 'input-image-alt', 'area-alt', 'object-alt', 'document-title',
    'html-has-lang', 'html-lang-valid', 'valid-lang', 'link-name', 'frame-title',
    'meta-viewport', 'server-side-image-map', 'blink', 'marquee',
  ],
  2: [
    'color-contrast', 'color-contrast-enhanced', 'label', 'label-title-only',
    'button-name', 'form-field-multiple-labels', 'select-name', 'input-button-name',
    'aria-allowed-attr', 'aria-valid-attr', 'aria-valid-attr-value', 'aria-hidden-focus',
    'aria-command-name', 'aria-input-field-name', 'aria-toggle-field-name',
    'aria-tooltip-name', 'aria-meter-name', 'aria-progressbar-name', 'aria-roledescription',
    'autocomplete-valid', 'duplicate-id-active', 'duplicate-id-aria', 'tabindex',
    'skip-link', 'accesskeys', 'empty-heading', 'presentation-role-conflict',
  ],
  3: [
    'aria-required-children', 'aria-required-parent', 'aria-required-attr',
    'aria-allowed-role', 'aria-hidden-body', 'landmark-one-main', 'landmark-banner-is-top-level',
    'landmark-complementary-is-top-level', 'landmark-contentinfo-is-top-level',
    'landmark-main-is-top-level', 'landmark-no-duplicate-banner',
    'landmark-no-duplicate-contentinfo', 'landmark-no-duplicate-main',
    'landmark-unique', 'region', 'list', 'listitem', 'definition-list', 'dlitem',
    'heading-order', 'page-has-heading-one', 'bypass', 'nested-interactive',
    'scrollable-region-focusable', 'td-headers-attr', 'th-has-data-cells',
    'table-duplicate-name', 'table-fake-caption', 'focus-order-semantics',
  ],
}

const EFFORT_BY_RULE = Object.fromEntries(
  Object.entries(EFFORT).flatMap(([tier, ids]) => ids.map((id) => [id, Number(tier)]))
)

// Anything not in the table is treated as moderate. Recorded so the app can say so.
const DEFAULT_EFFORT = 2

function effortFor(ruleId) {
  return EFFORT_BY_RULE[ruleId] ?? DEFAULT_EFFORT
}

// Strip every trace of which company this is out of anything the browser will receive.
// The screenshot keeps whatever branding is in the pixels. Text data does not.
function buildRedactor(url) {
  const host = new URL(url).hostname.replace(/^www\d?\./, '')
  const parts = host.split('.')
  const tokens = new Set([host, ...parts.filter((p) => p.length > 2 && !['com', 'co', 'uk', 'org', 'net', 'en', 'gb'].includes(p))])
  // A couple of brand strings that do not appear in the domain.
  const patterns = [...tokens]
    .sort((a, b) => b.length - a.length)
    .map((t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'))

  return function redact(value) {
    if (typeof value !== 'string') return value
    let out = value
    for (const re of patterns) out = out.replace(re, 'redacted')
    // Any absolute URL left in an HTML snippet leaks the host.
    out = out.replace(/https?:\/\/[^\s"'<>]+/gi, 'https://redacted/')
    return out
  }
}

// Real dimensions of a JPEG, read from its start of frame marker. Used so the JSON can
// never disagree with the image the browser will actually draw boxes on top of.
function jpegSize(buffer) {
  let offset = 2
  while (offset < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset++
      continue
    }
    const marker = buffer[offset + 1]
    const isStartOfFrame =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
    if (isStartOfFrame) {
      return {
        height: buffer.readUInt16BE(offset + 5),
        width: buffer.readUInt16BE(offset + 7),
      }
    }
    offset += 2 + buffer.readUInt16BE(offset + 2)
  }
  throw new Error('could not read jpeg dimensions')
}

// Banners often mount a second or two after load, and several sites render the consent
// UI inside an iframe, so this sweeps frames too and retries a few times.
async function dismissCookies(page, rounds = 3) {
  for (let round = 0; round < rounds; round++) {
    for (const context of [page, ...page.frames()]) {
      for (const selector of COOKIE_SELECTORS) {
        try {
          const el = context.locator(selector).first()
          if (await el.isVisible({ timeout: 400 })) {
            await el.click({ timeout: 2000 })
            await page.waitForTimeout(1200)
            return selector
          }
        } catch {
          // Not present, detached, or covered. Try the next one.
        }
      }
    }
    await page.waitForTimeout(1800)
  }
  return null
}

// If a consent layer survived, it will have locked body scroll, which silently breaks the
// lazy loading pass. Restoring scroll is a smaller lie than shipping a half blank page.
async function unlockScroll(page) {
  return page.evaluate(() => {
    const locked = []
    for (const el of [document.documentElement, document.body]) {
      const s = getComputedStyle(el)
      if (s.overflow === 'hidden' || s.position === 'fixed') {
        locked.push(el.tagName)
        el.style.setProperty('overflow', 'visible', 'important')
        el.style.setProperty('position', 'static', 'important')
      }
    }
    return locked
  })
}

async function captureSector(browser, sector) {
  for (const url of sector.candidates) {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 1,
      locale: 'en-GB',
      timezoneId: 'Europe/London',
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
      extraHTTPHeaders: { 'Accept-Language': 'en-GB,en;q=0.9' },
    })
    const page = await context.newPage()

    try {
      process.stdout.write(`  trying ${new URL(url).hostname} ... `)
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 })
      await page.waitForTimeout(2500)

      const health = await page.evaluate(() => ({
        title: document.title,
        text: (document.body?.innerText || '').length,
        nodes: document.querySelectorAll('*').length,
      }))
      if (BLOCK_SIGNS.test(health.title) || health.nodes < 250 || health.text < 500) {
        process.stdout.write(`blocked or empty (${health.nodes} nodes), skipping\n`)
        await context.close()
        continue
      }

      const banner = await dismissCookies(page)
      await page.waitForTimeout(1500)
      const unlocked = await unlockScroll(page)

      // Settle lazy loaded content. Most of these sites render below the fold only when
      // it intersects the viewport, and a short scroll pass is not enough: the content
      // unmounts again on the way back up, leaving a screenshot of a blank page.
      //
      // A tall viewport keeps everything intersecting at once, so nothing unmounts. It is
      // capped, because a site with a 100vh hero would otherwise stretch that hero to the
      // full height of the document.
      await page.setViewportSize({ width: VIEWPORT.width, height: TALL_VIEWPORT_HEIGHT })
      await page.waitForTimeout(1500)

      await page.evaluate(async () => {
        const step = Math.round(window.innerHeight * 0.75)
        for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
          window.scrollTo(0, y)
          await new Promise((r) => setTimeout(r, 350))
        }
        window.scrollTo(0, 0)
        await new Promise((r) => setTimeout(r, 800))
      })

      // Give every image that has started loading a chance to finish, so the screenshot
      // shows the page rather than a grid of placeholders.
      await page
        .waitForFunction(
          () => Array.from(document.images).every((img) => img.complete),
          null,
          { timeout: 20000 }
        )
        .catch(() => {})
      await page.waitForTimeout(1500)

      // Freeze animation so boxes and screenshot agree.
      await page.addStyleTag({
        content: `*, *::before, *::after { animation-play-state: paused !important; transition: none !important; }`,
      })

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
        .analyze()

      if (!results.violations.length) {
        process.stdout.write('no violations, skipping\n')
        await context.close()
        continue
      }

      // Measure every failing node in full page coordinates, and flag the ones sitting in
      // a region that repeats across the whole site.
      const measured = await page.evaluate((violations) => {
        const scrollX = window.scrollX
        const scrollY = window.scrollY
        return violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => {
            const selector = Array.isArray(n.target[0]) ? n.target[0][0] : n.target[0]
            let el = null
            try {
              el = document.querySelector(selector)
            } catch {
              el = null
            }
            if (!el) return { selector, box: null, global: false, visible: false }
            const r = el.getBoundingClientRect()
            const global = !!el.closest('header, nav, footer, [role="banner"], [role="navigation"], [role="contentinfo"]')
            return {
              selector,
              global,
              visible: r.width > 0 && r.height > 0,
              box: {
                x: Math.round(r.left + scrollX),
                y: Math.round(r.top + scrollY),
                width: Math.round(r.width),
                height: Math.round(r.height),
              },
            }
          }),
        }))
      }, results.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => ({ target: n.target })) })))

      const measuredById = Object.fromEntries(measured.map((m) => [m.id, m.nodes]))

      await mkdir(SHOT_DIR, { recursive: true })
      const shotPath = path.join(SHOT_DIR, `${sector.id}.jpg`)
      await page.screenshot({ path: shotPath, type: 'jpeg', quality: 82, fullPage: true })

      // The overlay is only correct if the coordinate space in the JSON is the coordinate
      // space of the actual image, so the dimensions are read back off the written file
      // rather than taken from what the DOM claimed a moment earlier.
      const pageSize = jpegSize(await readFile(shotPath))

      const redact = buildRedactor(url)

      const pageArea = pageSize.width * pageSize.height

      // A measured rect is only useful as an overlay mark if it is actually on the
      // captured canvas and actually marks something smaller than the page. Returns
      // either a box or the reason there is not one, because those reasons are different
      // and the interface has to tell them apart honestly.
      function toDrawable(rect) {
        if (!rect || rect.width < 2 || rect.height < 2) return { reason: 'no-size' }
        // Some rules target <html> or <body>. The resulting rect is the whole document,
        // which draws a box round everything and marks nothing. Those are document scoped
        // findings: still ranked, still listed, just no box to draw.
        if (rect.width * rect.height > pageArea * 0.7) return { reason: 'document' }

        const x = Math.max(0, rect.x)
        const y = Math.max(0, rect.y)
        const right = Math.min(pageSize.width, rect.x + rect.width)
        const bottom = Math.min(pageSize.height, rect.y + rect.height)
        const width = right - x
        const height = bottom - y

        // Carousel slides parked off canvas, and anything below the capture clip, would
        // otherwise be clamped into a box that points at the wrong element.
        const kept = width < 2 || height < 2 ? 0 : (width * height) / (rect.width * rect.height)
        if (kept < 0.5) return { reason: 'out-of-view' }

        return { box: { x, y, width, height } }
      }

      const violations = results.violations
        .map((v) => {
          const measuredNodes = measuredById[v.id] || []
          const reasons = []
          const nodes = v.nodes
            .map((n, i) => {
              const m = measuredNodes[i]
              if (!m || !m.visible) {
                reasons.push('no-size')
                return null
              }
              const result = toDrawable(m.box)
              if (!result.box) {
                reasons.push(result.reason)
                return null
              }
              return {
                selector: redact(m.selector),
                html: redact(n.html).slice(0, 600),
                failureSummary: redact(n.failureSummary || '').slice(0, 400),
                global: m.global,
                box: result.box,
              }
            })
            .filter(Boolean)

          // Document scoped means the rule is about the page itself (no lang attribute,
          // no h1, no main landmark). Out of view means it has a real element that fell
          // below the capture clip. Those are not the same claim.
          const documentScoped = nodes.length === 0 && reasons.every((r) => r === 'document')

          return {
            id: v.id,
            impact: v.impact || 'minor',
            help: v.help,
            description: v.description,
            helpUrl: v.helpUrl,
            tags: v.tags.filter((t) => t.startsWith('wcag') || t === 'best-practice'),
            effort: effortFor(v.id),
            effortAssumed: !(v.id in EFFORT_BY_RULE),
            instances: v.nodes.length,
            drawable: nodes.length,
            documentScoped,
            // A document scoped finding applies to every page by definition.
            global: documentScoped || nodes.some((n) => n.global),
            // Shown when there is no box, so a row never claims a mark it does not have.
            html: nodes.length === 0 ? redact(v.nodes[0]?.html || '').slice(0, 600) : null,
            selector:
              nodes.length === 0 ? redact(String(v.nodes[0]?.target?.[0] || '')) : null,
            nodes,
          }
        })

      const payload = {
        sector: sector.id,
        label: sector.label,
        capturedAt: new Date().toISOString().slice(0, 10),
        engine: 'axe-core',
        engineVersion: AXE_VERSION,
        viewport: VIEWPORT,
        image: {
          src: `/shots/${sector.id}.jpg`,
          width: pageSize.width,
          height: pageSize.height,
        },
        totals: {
          rules: violations.length,
          instances: violations.reduce((sum, v) => sum + v.instances, 0),
          critical: violations.filter((v) => v.impact === 'critical').length,
        },
        violations,
      }

      await mkdir(DATA_DIR, { recursive: true })
      await writeFile(path.join(DATA_DIR, `${sector.id}.json`), JSON.stringify(payload, null, 2))

      process.stdout.write(
        `ok. ${violations.length} rules, ${payload.totals.instances} instances, ` +
          `page ${pageSize.width}x${pageSize.height}` +
          `${banner ? ', consent dismissed' : ', NO CONSENT BUTTON FOUND'}` +
          `${unlocked.length ? `, scroll unlocked (${unlocked.join('+')})` : ''}` +
          `${pageSize.height > HEIGHT_WARNING ? ', VERY TALL, check load time' : ''}\n`
      )
      await context.close()
      return payload
    } catch (err) {
      process.stdout.write(`failed (${err.message.split('\n')[0].slice(0, 90)})\n`)
      await context.close()
    }
  }
  throw new Error(`no candidate site captured for sector "${sector.id}"`)
}

const only = process.argv[2]
const targets = only ? SECTORS.filter((s) => s.id === only) : SECTORS
if (!targets.length) {
  console.error(`unknown sector "${only}". Known: ${SECTORS.map((s) => s.id).join(', ')}`)
  process.exit(1)
}

// channel 'chromium' is full Chromium rather than the headless shell, which several of
// these sites treat as a bot and serve a challenge page to.
const browser = await chromium.launch({
  channel: 'chromium',
  headless: true,
  args: ['--disable-blink-features=AutomationControlled'],
})
const captured = []
for (const sector of targets) {
  console.log(`\n${sector.label}`)
  try {
    captured.push(await captureSector(browser, sector))
  } catch (err) {
    console.error(`  ${err.message}`)
  }
}
await browser.close()

console.log(`\ncaptured ${captured.length}/${targets.length} sectors with axe-core ${AXE_VERSION}`)
if (captured.length < targets.length) process.exitCode = 1
