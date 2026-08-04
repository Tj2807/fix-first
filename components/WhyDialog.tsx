'use client'

import { useEffect, useRef } from 'react'

/**
 * The opening note. Native <dialog> with showModal(), which the platform already gets
 * right: focus moves in, focus is trapped, Escape closes, the background is inert, and
 * focus returns to whatever opened it. Reimplementing any of that by hand would be a way
 * to introduce the exact bug this page is arguing against.
 *
 * It opens on first load and is reopenable from the header. Dismissal is deliberately not
 * remembered, because different people will open this link and each should see it once.
 */
export default function WhyDialog() {
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  // showModal() returns focus to the opener on close by itself, but only when the opener
  // was focused. On first load nothing opened it, so focus is placed deliberately.
  function handleClose() {
    if (document.activeElement === document.body) trigger.current?.focus()
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="rounded-full border border-line bg-surface px-3 py-1 text-[var(--text-meta)] font-medium hover:border-line-strong hover:bg-canvas-alt"
      >
        Why I built this
      </button>

      <dialog
        ref={dialog}
        aria-labelledby="why-heading"
        onClose={handleClose}
        onClick={(event) => {
          // Backdrop clicks land on the dialog element itself, never on its content.
          if (event.target === dialog.current) dialog.current?.close()
        }}
        className="m-auto max-w-[34rem] rounded-lg border border-line bg-surface p-0 text-ink backdrop:bg-ink/55"
      >
        <div className="p-6">
          <h2 id="why-heading" className="text-[1.125rem] font-semibold">
            Why I built this
          </h2>

          <div className="mt-3 space-y-3 text-[var(--text-body)]">
            <p>
              axe MCP Server gives an agent two tools. <code className="font-mono">analyze</code>{' '}
              finds the issues. <code className="font-mono">remediate</code> explains how to fix
              one of them.
            </p>
            <p>
              Between those two steps sits a decision nobody has made yet: which issue first.
            </p>
            <p>
              A scan of a real page returns dozens of violations. A team has one sprint. Ranking
              them is not a technical problem, it is a product one, and it turns on three things
              the scan already knows: how badly the issue hurts a user, how much of the site it
              touches (a broken control in the nav is on every page), and how expensive the fix
              is.
            </p>
            <p>
              This demo does that ranking on four real sites, scanned with axe-core. The maths is
              on screen so you can disagree with it.
            </p>
            <p>
              You may already solve this inside axe Monitor. I built it to understand the
              problem, and I would like to hear how you actually handle it.
            </p>
            <p className="font-semibold">Tejas Niphadkar</p>
          </div>

          <div className="mt-5">
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="rounded-full bg-accent px-4 py-2 text-[var(--text-body)] font-medium text-white hover:bg-accent-dark"
            >
              Show me
            </button>
          </div>
        </div>
      </dialog>
    </>
  )
}
