// One time helper: read the rendered brand palette off deque.com so the colour
// choices in BRAND.md are auditable rather than guessed.
// Usage: node scripts/brand.mjs
import { chromium } from 'playwright'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })

try {
  await page.goto('https://www.deque.com/', { waitUntil: 'domcontentloaded', timeout: 45000 })
  await page.waitForTimeout(3000)

  const palette = await page.evaluate(() => {
    const seen = new Map()
    const bump = (key, value) => {
      if (!value || value === 'rgba(0, 0, 0, 0)' || value === 'transparent') return
      const entry = seen.get(key) || new Map()
      entry.set(value, (entry.get(value) || 0) + 1)
      seen.set(key, entry)
    }

    document.querySelectorAll('header, header *').forEach((el) => {
      const s = getComputedStyle(el)
      bump('header-bg', s.backgroundColor)
      bump('header-text', s.color)
    })
    document.querySelectorAll('a').forEach((el) => bump('link', getComputedStyle(el).color))
    document
      .querySelectorAll('button, .btn, [class*="button"], [class*="cta"]')
      .forEach((el) => {
        const s = getComputedStyle(el)
        bump('button-bg', s.backgroundColor)
        bump('button-text', s.color)
      })
    document.querySelectorAll('body, p, li').forEach((el) => bump('body-text', getComputedStyle(el).color))

    const out = {}
    for (const [key, counts] of seen) {
      out[key] = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)
    }
    // CSS custom properties declared on the root, if any.
    const root = getComputedStyle(document.documentElement)
    out.customProps = Array.from(root)
      .filter((name) => name.startsWith('--'))
      .slice(0, 60)
      .map((name) => [name, root.getPropertyValue(name).trim()])
    return out
  })

  console.log(JSON.stringify(palette, null, 2))
} catch (err) {
  console.error('FAILED:', err.message)
  process.exitCode = 1
} finally {
  await browser.close()
}
