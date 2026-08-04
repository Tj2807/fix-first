# Fix First

Live: [fix-first.vercel.app](https://fix-first.vercel.app)

Accessibility violations from four websites, drawn on top of the page they came from and
ranked.

The left pane lists the violations in rank order and shows the arithmetic for each one.
The right pane shows the page with a box on every failing element. Clicking a row scrolls
the page to that element.

## What it does

`axe-core` finds accessibility violations. It does not say which one to fix first. A scan
of a home page returns dozens of them.

This ranks them, using three inputs the scan already provides.

## Ranking

```
score = impact x reach x (1 / effort)
```

| Input | Source | Values |
| --- | --- | --- |
| Impact | `axe-core`'s `impact` field | critical 4, serious 3, moderate 2, minor 1 |
| Reach | instances on the page, times 3 if the element is inside `header`, `nav` or `footer` | integer |
| Effort | lookup table by rule id, in `scripts/capture.mjs` | 1 content or attribute change, 2 design or component change, 3 markup or architecture change |

Sorted by score, then split into Fix first (top 3), Next (next 4) and Later (the rest).

Each row displays its impact, instance count, effort tier and resulting score, so the
order can be checked.

The effort table is the only judgement in the model. Rules missing from the table default
to 2 and are labelled as assumed.

### Limits

- Effort is a fixed number per rule. The real cost depends on the codebase.
- Reach is counted on one page. The x3 for header, nav and footer stands in for the rest
  of the site rather than measuring it.
- Impact is `axe-core`'s severity for the rule. It does not know which element matters to
  the business.

## Why the data is captured ahead of time

A third party site cannot be loaded in an iframe. Most send `X-Frame-Options: DENY` or a
CSP `frame-ancestors` directive. Where one does load, `axe-core` still cannot run against
it, because a cross origin document's DOM is not reachable from the parent page.

So `scripts/capture.mjs` runs locally, once per site:

1. Load the site in Playwright at a 1440px viewport.
2. Dismiss the consent banner.
3. Increase the viewport height so lazy loaded sections stay mounted, scroll through the
   page, wait for images.
4. Run `axe-core` and keep the results.
5. Record `getBoundingClientRect()` for every failing element, in full page coordinates.
6. Take a full page screenshot, then read the written file's dimensions back out of the
   JPEG header.
7. Write `public/data/<sector>.json` and `public/shots/<sector>.jpg`.

The app reads those two files. There are no API routes, no database and no requests at
runtime.

Boxes are positioned as percentages of the capture rather than scaled pixels, so they stay
aligned at any container width without a resize listener.

### Problems found while building this

- Consent banners set `overflow: hidden` on the body. That stops the scroll pass, so lazy
  loaded sections never render and the screenshot is blank below the fold. The script
  retries the banner across frames and restores scroll if one survives.
- `page.screenshot({ clip })` limits the capture to the viewport. The JSON recorded a
  14000px page while the file written was 3000px, which put every box in the wrong
  coordinate space. Dimensions are now read from the written file.
- Some rules target `<html>`, so the rect covers the whole document. These are recorded as
  document scoped and get no box. Elements that are hidden or off canvas are recorded as
  out of view. The interface states which applies instead of drawing a box.

Where a rule has more instances than the capture can show, the row says so. Those
instances still count towards reach.

## Sites

Four sectors: retail, banking, travel, news. These are categories covered by the European
Accessibility Act.

The sites are not named. No domain appears in the interface or in any file the browser
loads, and the capture script removes the brand from the HTML snippets it stores. The URLs
are in `sites.config.json`, which is not committed.

The screenshots still contain logos, so this is anonymised in the data and not in the
images.

`scripts/probe.mjs` tries a list of candidates per sector and reports which ones render in
a headless browser and how many violations `axe-core` returns. About a fifth of the sites
tried returned a bot challenge page instead.

Banking returned the fewest violations of the four sectors. Most banks tried returned zero
or a small number of moderate issues.

## Accessibility of this app

`npm run audit-self` runs `axe-core` against the app in eight states: dialog open, dialog
closed, a row expanded, the Later group expanded, each of the four sectors, and at 820px
wide.

Result: 0 violations, `axe-core` 4.10.3, in all eight states, against the deployed URL.

The opening dialog uses a native `<dialog>` with `showModal()`, so focus handling, the
focus trap, Escape and background inertness come from the browser.

Also: semantic HTML, one `h1`, severity shown as text as well as colour, overlay boxes set
to `aria-hidden` since the same information is in the list, scrollable regions reachable by
keyboard, a focus ring that is not removed, and no pulse animation under
`prefers-reduced-motion`.

## Verification

`npm run verify` runs 17 checks against a running instance: box alignment at 1280, 1440
and 1920, dialog focus behaviour, minimum font size read from computed styles, a check for
en and em dashes across the repo, a check that no company name is present in
`public/data`, load time, and console errors.

Result: 17/17 against the deployed URL. Load time 1082ms.

## Running it

```bash
npm install
npx playwright install chromium

cp sites.config.example.json sites.config.json   # add URLs

npm run build && npx next start -p 3941
```

Other scripts:

```bash
npm run capture        # scan every sector
npm run capture news   # scan one sector
npm run probe          # report which candidate sites render
npm run audit-self     # axe-core against this app
npm run verify         # the checklist above
```

The capture scripts run locally and are not deployed. Playwright and
`@axe-core/playwright` are devDependencies. The captures in `public/` are committed, so
the app runs without scanning anything.

## Stack

Next.js 16 (App Router), TypeScript, Tailwind 4, deployed on Vercel. No component library.

Colours are read from `deque.com` by `scripts/brand.mjs`, since the app runs on their
engine. `BRAND.md` records the mapping. This project is not affiliated with Deque.

## Scope

This does not scan a URL you type in, and there is no backend. `axe-core` does the
detection. The ranking is the part this adds.

## License

MIT. See `LICENSE`.
