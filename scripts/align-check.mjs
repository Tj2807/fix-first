// Alignment proof. Renders the captured screenshot with its violation boxes drawn on top
// and writes the result to a scratch PNG, so box coordinates can be eyeballed against the
// real page before any interface exists. This is the first thing worth proving: if the
// coordinates do not line up, nothing built on top of them matters.
// Usage: node scripts/align-check.mjs <sector> [outPath]
import { chromium } from 'playwright'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const sector = process.argv[2] || 'retail'
const out = process.argv[3] || path.join(ROOT, `align-${sector}.png`)

const data = JSON.parse(await readFile(path.join(ROOT, 'public', 'data', `${sector}.json`), 'utf8'))
const shot = await readFile(path.join(ROOT, 'public', shotName(data.image.src)))

function shotName(src) {
  return src.replace(/^\//, '')
}

const COLOURS = {
  critical: '#B3261E',
  serious: '#A85400',
  moderate: '#6E5900',
  minor: '#59534A',
}

const boxes = data.violations.flatMap((v) =>
  v.nodes.map((n) => ({ ...n.box, colour: COLOURS[v.impact] || COLOURS.minor, id: v.id }))
)

const html = `<!doctype html><meta charset="utf-8"><style>
  body { margin: 0; }
  .wrap { position: relative; width: ${data.image.width}px; }
  img { display: block; width: 100%; }
  .b { position: absolute; box-sizing: border-box; }
</style>
<div class="wrap">
  <img src="data:image/jpeg;base64,${shot.toString('base64')}" alt="">
  ${boxes
    .map(
      (b) =>
        `<div class="b" style="left:${b.x}px;top:${b.y}px;width:${b.width}px;height:${b.height}px;border:2px solid ${b.colour};background:${b.colour}14"></div>`
    )
    .join('')}
</div>`

const browser = await chromium.launch({ channel: 'chromium' })
const page = await browser.newPage({ viewport: { width: data.image.width, height: 900 } })
await page.setContent(html)
await page.waitForTimeout(500)
await page.screenshot({ path: out, fullPage: true })
await browser.close()

console.log(`${sector}: ${boxes.length} boxes drawn over ${data.image.width}x${data.image.height} -> ${out}`)
