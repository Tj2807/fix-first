'use client'

import { forwardRef, useImperativeHandle, useRef, useState } from 'react'
import type { Scored } from '@/lib/scoring'
import type { SectorData } from '@/lib/types'

export type CanvasHandle = {
  revealMark: (violationId: string) => void
  scrollToTop: () => void
}

type Props = {
  data: SectorData
  ranked: Scored[]
  selectedId: string | null
  hoveredId: string | null
  showMarks: boolean
}

/**
 * The captured page with its violation marks drawn on top.
 *
 * Marks are positioned as percentages of the capture rather than scaled pixels, so they
 * stay on their element at every container width with no resize listener and no layout
 * measurement. The image is the only thing that has to be sized correctly.
 */
const PageCanvas = forwardRef<CanvasHandle, Props>(function PageCanvas(
  { data, ranked, selectedId, hoveredId, showMarks },
  ref
) {
  const scroller = useRef<HTMLDivElement>(null)
  const [pulsingId, setPulsingId] = useState<string | null>(null)
  const pulseTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useImperativeHandle(ref, () => ({
    scrollToTop() {
      scroller.current?.scrollTo({ top: 0 })
    },
    revealMark(violationId: string) {
      const violation = ranked.find((v) => v.id === violationId)
      const node = violation?.nodes[0]
      const element = scroller.current
      if (!node || !element) return

      // The image fills the scroller width, so its rendered height is the capture height
      // scaled by the same factor. Working from scrollHeight keeps this correct whatever
      // that factor happens to be.
      const imageHeight = element.scrollHeight
      const target = (node.box.y / data.image.height) * imageHeight
      const offset = Math.max(0, target - element.clientHeight * 0.3)
      element.scrollTo({ top: offset, behavior: 'smooth' })

      if (pulseTimer.current) clearTimeout(pulseTimer.current)
      setPulsingId(violationId)
      pulseTimer.current = setTimeout(() => setPulsingId(null), 700)
    },
  }))

  const marks = showMarks ? ranked : ranked.filter((v) => v.id === selectedId)

  return (
    <section
      aria-label="Captured page"
      className="flex min-h-0 flex-1 flex-col border-line lg:border-s"
    >
      <div
        ref={scroller}
        // A scrollable region has to be reachable by keyboard, since its content is not.
        tabIndex={0}
        role="group"
        aria-label={`Screenshot of the ${data.label.toLowerCase()} site, scrollable`}
        className="min-h-0 flex-1 overflow-auto bg-sunken"
      >
        <div className="relative mx-auto w-full" style={{ maxWidth: data.image.width }}>
          {/*
            Plain img, not next/image: this is one large static asset per sector and the
            optimiser adds a build step and a runtime hop for no gain here.
          */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={data.image.src}
            width={data.image.width}
            height={data.image.height}
            alt={`Full page screenshot of an anonymised ${data.label.toLowerCase()} website. Every accessibility violation found on it is listed, with its ranking, in the panel beside this image.`}
            className="block h-auto w-full"
            fetchPriority="high"
          />

          {/* Decorative: everything these marks convey is in the list beside them. */}
          <div aria-hidden="true">
            {marks.flatMap((violation) =>
              violation.nodes.map((node, index) => (
                <span
                  key={`${violation.id}-${index}`}
                  className="mark"
                  data-impact={violation.impact}
                  data-state={
                    violation.id === selectedId
                      ? 'selected'
                      : violation.id === hoveredId
                        ? 'hovered'
                        : undefined
                  }
                  data-pulse={violation.id === pulsingId ? 'true' : undefined}
                  style={{
                    left: `${(node.box.x / data.image.width) * 100}%`,
                    top: `${(node.box.y / data.image.height) * 100}%`,
                    width: `${(node.box.width / data.image.width) * 100}%`,
                    height: `${(node.box.height / data.image.height) * 100}%`,
                    color:
                      violation.impact === 'critical'
                        ? 'var(--color-critical)'
                        : violation.impact === 'serious'
                          ? 'var(--color-serious)'
                          : violation.impact === 'moderate'
                            ? 'var(--color-moderate)'
                            : 'var(--color-minor)',
                  }}
                />
              ))
            )}
          </div>
        </div>
      </div>

      <p className="shrink-0 border-t border-line bg-surface px-5 py-2 text-[var(--text-meta)] text-muted">
        Sites anonymised. Scanned with {data.engine} {data.engineVersion},{' '}
        {formatDate(data.capturedAt)}. This page: 0 violations, {data.engine}{' '}
        {data.engineVersion}.
      </p>
    </section>
  )
})

function formatDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ]
  return `${day} ${months[month - 1]} ${year}`
}

export default PageCanvas
