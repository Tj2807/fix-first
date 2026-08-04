// The section 14 checklist, automated where automation is possible.
// Usage: node scripts/verify.mjs [url]     (needs the app running)

import { chromium } from 'playwright'
import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const url = process.argv[2] || 'http://localhost:3941/'
const SECTORS = ['retail', 'banking', 'travel', 'news']

// Brand strings to grep public/data for. They live in sites.config.json, which is not
// committed, so this check reports SKIP rather than a false PASS when it is absent.
const config = JSON.parse(
  await readFile(path.join(ROOT, 'sites.config.json'), 'utf8').catch(() => 'null')
)
const COMPANY_TERMS = config?.companyTerms ?? null

const SKIP_DIRS = new Set(['node_modules', '.next', '.git', '.vercel', 'public'])

let failures = 0
let checks = 0

function report(ok, name, detail = '') {
  checks++
  if (!ok) failures++
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `: ${detail}` : ''}`)
}

async function walk(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') && entry.name !== '.gitignore') continue
    if (SKIP_DIRS.has(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await walk(full)))
    else out.push(full)
  }
  return out
}

console.log(`\nfix-first verification against ${url}\n`)

// 1. No en dashes and no em dashes anywhere in the source.
// The pattern is built from code points so this file does not trip its own check.
const DASHES = new RegExp('[\\u2013\\u2014]', 'g')
{
  const files = await walk(ROOT)
  const offenders = []
  for (const file of files) {
    const text = await readFile(file, 'utf8').catch(() => '')
    const hits = [...text.matchAll(DASHES)]
    if (hits.length) offenders.push(`${path.relative(ROOT, file)} (${hits.length})`)
  }
  report(offenders.length === 0, 'no en or em dashes in source', offenders.join(', '))
}

// 2. Same check over the captured data, which comes from third party pages.
{
  const offenders = []
  for (const sector of SECTORS) {
    const text = await readFile(path.join(ROOT, 'public', 'data', `${sector}.json`), 'utf8')
    const hits = [...text.matchAll(DASHES)]
    if (hits.length) offenders.push(`${sector}.json (${hits.length})`)
  }
  report(offenders.length === 0, 'no en or em dashes in captured data', offenders.join(', '))
}

// 3. No company name reaches the browser.
if (!COMPANY_TERMS) {
  console.log('  SKIP  no company name in browser reachable data: sites.config.json absent')
} else {
  const offenders = []
  for (const sector of SECTORS) {
    const text = (
      await readFile(path.join(ROOT, 'public', 'data', `${sector}.json`), 'utf8')
    ).toLowerCase()
    for (const term of COMPANY_TERMS) {
      if (text.includes(term.toLowerCase())) offenders.push(`${sector}.json contains "${term}"`)
    }
  }
  report(offenders.length === 0, 'no company name in browser reachable data', offenders.join(', '))
}

// 4. Every sector has data, an image, and dimensions that agree with each other.
{
  const problems = []
  for (const sector of SECTORS) {
    const data = JSON.parse(
      await readFile(path.join(ROOT, 'public', 'data', `${sector}.json`), 'utf8')
    )
    const imagePath = path.join(ROOT, 'public', data.image.src.replace(/^\//, ''))
    const info = await stat(imagePath).catch(() => null)
    if (!info) {
      problems.push(`${sector}: image missing`)
      continue
    }
    const size = jpegSize(await readFile(imagePath))
    if (size.width !== data.image.width || size.height !== data.image.height) {
      problems.push(
        `${sector}: json says ${data.image.width}x${data.image.height}, image is ${size.width}x${size.height}`
      )
    }
    for (const violation of data.violations) {
      for (const node of violation.nodes) {
        const { x, y, width, height } = node.box
        if (x < 0 || y < 0 || x + width > size.width || y + height > size.height) {
          problems.push(`${sector}: ${violation.id} box outside the image`)
        }
      }
    }
    if (data.violations.length === 0) problems.push(`${sector}: no violations captured`)
  }
  report(problems.length === 0, 'captured data is internally consistent', problems.join('; '))
}

// 5. Everything above is static. Now the running page.
const browser = await chromium.launch({ channel: 'chromium' })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await context.newPage()

const consoleErrors = []
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text())
})
page.on('pageerror', (error) => consoleErrors.push(error.message))

const started = Date.now()
await page.goto(url, { waitUntil: 'load' })
const loadMs = Date.now() - started
await page.waitForTimeout(800)

report(loadMs < 2000, 'cold load under two seconds', `${loadMs}ms`)

// 6. Nothing below 12px, measured rather than eyeballed.
{
  const small = await page.evaluate(() => {
    const out = []
    for (const el of document.querySelectorAll('*')) {
      if (!el.textContent?.trim()) continue
      const size = parseFloat(getComputedStyle(el).fontSize)
      if (size < 12) out.push(`${el.tagName.toLowerCase()} at ${size}px`)
    }
    return [...new Set(out)]
  })
  report(small.length === 0, 'no font below 12px', small.slice(0, 6).join(', '))
}

// 7. The opening dialog behaves.
{
  const dialogOpen = await page.evaluate(() => document.querySelector('dialog')?.open === true)
  report(dialogOpen, 'opening dialog shows on first load')

  const focusInside = await page.evaluate(() =>
    document.querySelector('dialog')?.contains(document.activeElement)
  )
  report(!!focusInside, 'focus moves into the dialog')

  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  const closedByEscape = await page.evaluate(
    () => document.querySelector('dialog')?.open === false
  )
  report(closedByEscape, 'Escape closes the dialog')

  await page.getByRole('button', { name: 'Why I built this' }).click()
  await page.waitForTimeout(300)
  const reopened = await page.evaluate(() => document.querySelector('dialog')?.open === true)
  report(reopened, 'header button reopens the dialog')

  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  const focusReturned = await page.evaluate(
    () => document.activeElement?.textContent?.trim() === 'Why I built this'
  )
  report(focusReturned, 'focus returns to the trigger on close')
}

// 8. Every sector switches, and the marks land inside the image.
{
  const problems = []
  for (const label of ['Retail', 'Banking', 'Travel', 'News']) {
    await page.getByRole('button', { name: label, exact: true }).click()
    await page.waitForTimeout(900)
    const result = await page.evaluate(() => {
      const image = document.querySelector('main img')
      if (!image) return { marks: 0, outside: 1 }
      const bounds = image.getBoundingClientRect()
      const marks = [...document.querySelectorAll('.mark')]
      const outside = marks.filter((mark) => {
        const r = mark.getBoundingClientRect()
        return (
          r.left < bounds.left - 1 ||
          r.top < bounds.top - 1 ||
          r.right > bounds.right + 1 ||
          r.bottom > bounds.bottom + 1
        )
      }).length
      return { marks: marks.length, outside }
    })
    if (result.marks === 0) problems.push(`${label}: no marks drawn`)
    if (result.outside > 0) problems.push(`${label}: ${result.outside} marks outside the image`)
  }
  report(problems.length === 0, 'every sector draws marks inside the image', problems.join('; '))
}

// 9. Marks stay aligned across widths.
{
  const problems = []
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    await page.waitForTimeout(500)
    const outside = await page.evaluate(() => {
      const image = document.querySelector('main img')
      if (!image) return 1
      const bounds = image.getBoundingClientRect()
      return [...document.querySelectorAll('.mark')].filter((mark) => {
        const r = mark.getBoundingClientRect()
        return (
          r.left < bounds.left - 1 ||
          r.top < bounds.top - 1 ||
          r.right > bounds.right + 1 ||
          r.bottom > bounds.bottom + 1
        )
      }).length
    })
    if (outside) problems.push(`${width}px: ${outside} marks off the image`)
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  report(problems.length === 0, 'marks aligned at 1280, 1440 and 1920', problems.join('; '))
}

// 10. Keyboard reaches everything that does something.
{
  await page.goto(url, { waitUntil: 'load' })
  await page.waitForTimeout(600)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)

  const reached = new Set()
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab')
    const info = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body) return null
      const style = getComputedStyle(el)
      return {
        key: `${el.tagName.toLowerCase()}:${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}`,
        outlineNone: style.outlineStyle === 'none',
      }
    })
    if (info) reached.add(info.key)
  }
  const interactive = await page.evaluate(
    () => document.querySelectorAll('button, a[href], input, [tabindex="0"]').length
  )
  report(
    reached.size >= interactive * 0.9,
    'keyboard reaches the interactive controls',
    `${reached.size} reached, ${interactive} present`
  )
}

// 11. Clicking a row scrolls the canvas and marks the row selected.
{
  const before = await page.evaluate(
    () => document.querySelector('main [role="group"][aria-label*="Screenshot"]')?.scrollTop ?? -1
  )
  await page.locator('main button[aria-expanded]').nth(2).click()
  await page.waitForTimeout(1400)
  const after = await page.evaluate(() => ({
    scroll:
      document.querySelector('main [role="group"][aria-label*="Screenshot"]')?.scrollTop ?? -1,
    expanded: document.querySelectorAll('main button[aria-expanded="true"]').length,
  }))
  report(after.expanded === 1, 'clicking a row expands exactly one detail panel')
  report(after.scroll !== before, 'clicking a row scrolls the canvas', `${before} to ${after.scroll}`)
}

report(consoleErrors.length === 0, 'no console errors', consoleErrors.slice(0, 3).join(' | '))

await browser.close()

console.log(`\n${checks - failures}/${checks} checks passed`)
process.exitCode = failures === 0 ? 0 : 1

function jpegSize(buffer) {
  let offset = 2
  while (offset < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset++
      continue
    }
    const marker = buffer[offset + 1]
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) }
    }
    offset += 2 + buffer.readUInt16BE(offset + 2)
  }
  throw new Error('could not read jpeg dimensions')
}
