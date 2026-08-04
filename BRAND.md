# BRAND.md

## Where these colours came from

This tool runs on `axe-core`, so it borrows the palette of the people who make `axe-core`.

Read directly off the rendered `deque.com` home page with Playwright, via
`getComputedStyle(document.documentElement)`. They ship a real design token set as CSS
custom properties on `:root`, so these are published values rather than colours picked off
a screenshot by eye. The reader script is `scripts/brand.mjs` (run `node scripts/brand.mjs`
to reproduce the table below).

Borrowed, not affiliated: this is an independent project and nobody at Deque had anything
to do with it.

## Tokens taken from deque.com

| Deque token | Value | Used here as |
| --- | --- | --- |
| `--color-deque-gray-900` | `#282A26` | `--ink`, primary text |
| `--color-surface-raised` | `#FFFFFF` | `--surface`, panels |
| `--color-surface-base` | `#F6F3EE` | `--canvas`, page background |
| `--color-deque-gray-700` | `#59534A` | `--muted`, secondary text |
| `--color-deque-gray-200` | `#D6D1C7` | `--line`, borders |
| `--color-deque-blue-700` | `#2E5F7A` | `--accent`, interactive and selected states |
| `--color-deque-orange-500` | `#CC463B` | `--brand`, the wordmark mark only |
| `--color-deque-gray-50` | `#F6F3ED` | `--canvas-alt`, hover rows |

## One deliberate departure

Deque's own `--color-action-primary` is `#CC463B`, a red. Using red for interactive
controls would collide with the critical severity colour, and severity is the one thing
on this page that must never be ambiguous. So the red is kept for the wordmark only, and
`--color-deque-blue-700` (`#2E5F7A`, also a Deque token) carries every interactive state.

## Severity ramp

Severity is never carried by colour alone. Every severity indicator also carries its text
label. Values are contrast tuned against `--surface` (`#FFFFFF`).

| Severity | Colour | Contrast on white |
| --- | --- | --- |
| critical | `#B3261E` | 6.2:1 |
| serious | `#A85400` | 5.0:1 |
| moderate | `#6E5900` | 6.1:1 |
| minor | `#59534A` | 7.7:1 (Deque `--color-deque-gray-700`) |

Overlay boxes use a 2px solid border in the severity colour plus an 8 percent fill of the
same colour. The selected box gets a 3px border and one 600ms pulse, then stops.

## Type

System font stack. No web font is imported. Their `Graphik` is licensed, and borrowing a
typeface is a different thing from borrowing a colour value, so the type is just the
system stack. It is also faster.

Minimum font size anywhere on the page is 12px, and 12px is reserved for badge text.
Body text is 15px, list row titles 15px, metadata 13px.
