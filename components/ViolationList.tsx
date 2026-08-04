'use client'

import { useState } from 'react'
import {
  BUCKET_LABEL,
  EFFORT_DESCRIPTION,
  EFFORT_LABEL,
  GLOBAL_REACH_MULTIPLIER,
  formatScore,
  type Bucket,
  type Scored,
} from '@/lib/scoring'
import type { SectorData } from '@/lib/types'

type Props = {
  data: SectorData
  ranked: Scored[]
  selectedId: string | null
  onSelect: (id: string) => void
  onHover: (id: string | null) => void
}

const BUCKETS: Bucket[] = ['first', 'next', 'later']

export default function ViolationList({ data, ranked, selectedId, onSelect, onHover }: Props) {
  const [showLater, setShowLater] = useState(false)
  const laterCount = ranked.filter((v) => v.bucket === 'later').length

  return (
    <section
      aria-label="Ranked findings"
      className="flex min-h-0 shrink-0 basis-2/5 flex-col bg-surface lg:max-w-[34rem]"
    >
      <div className="shrink-0 border-b border-line px-5 py-3">
        <h2 className="text-[1rem] font-semibold">
          {data.totals.instances} violations, {data.totals.rules} rules
        </h2>
        <p className="text-[var(--text-meta)] text-muted">
          Ranked by impact x reach x (1 / effort).
        </p>
      </div>

      <div
        tabIndex={0}
        role="group"
        aria-label="Findings, scrollable"
        className="min-h-0 flex-1 overflow-auto"
      >
        {BUCKETS.map((bucket) => {
          const rows = ranked.filter((v) => v.bucket === bucket)
          if (rows.length === 0) return null
          const collapsed = bucket === 'later' && !showLater

          return (
            <div key={bucket} className="border-b border-line last:border-b-0">
              <h3 className="bg-canvas-alt px-5 py-2 text-[var(--text-badge)] font-semibold tracking-wider text-muted uppercase">
                {BUCKET_LABEL[bucket]}
              </h3>

              {collapsed ? (
                <div className="px-5 py-3">
                  <button
                    type="button"
                    onClick={() => setShowLater(true)}
                    className="text-[var(--text-meta)] font-medium text-accent underline underline-offset-2 hover:no-underline"
                  >
                    Show {laterCount} more
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-line">
                  {rows.map((violation) => (
                    <Row
                      key={violation.id}
                      violation={violation}
                      isSelected={violation.id === selectedId}
                      onSelect={onSelect}
                      onHover={onHover}
                    />
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

function Row({
  violation,
  isSelected,
  onSelect,
  onHover,
}: {
  violation: Scored
  isSelected: boolean
  onSelect: (id: string) => void
  onHover: (id: string | null) => void
}) {
  const panelId = `detail-${violation.id}`

  return (
    <li
      onMouseEnter={() => onHover(violation.id)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(violation.id)}
      onBlur={() => onHover(null)}
    >
      <button
        type="button"
        onClick={() => onSelect(violation.id)}
        aria-expanded={isSelected}
        aria-controls={panelId}
        className={
          'block w-full px-5 py-3 text-start transition-colors ' +
          (isSelected ? 'bg-canvas-alt' : 'hover:bg-canvas-alt')
        }
      >
        <span className="flex items-baseline gap-2">
          <span className="text-[var(--text-meta)] tabular-nums text-muted">
            {violation.rank}
          </span>
          <span className="font-medium">{violation.help}</span>
        </span>

        <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <ImpactBadge impact={violation.impact} />
          <span className="text-[var(--text-meta)] text-muted">
            {violation.instances} {violation.instances === 1 ? 'instance' : 'instances'}
          </span>
          {violation.global ? (
            <span className="rounded-sm border border-line bg-canvas px-1.5 py-px text-[var(--text-badge)] text-muted">
              site wide x{GLOBAL_REACH_MULTIPLIER}
            </span>
          ) : null}
          <span className="text-[var(--text-meta)] text-muted">
            effort {violation.effort} ({EFFORT_LABEL[violation.effort]})
          </span>
          <span className="ms-auto text-[var(--text-meta)] font-semibold tabular-nums">
            {formatScore(violation.score)}
          </span>
        </span>

        {/* The maths, in the open, so a reader can see why this row beat the next one. */}
        <span className="mt-1 block text-[var(--text-badge)] text-muted tabular-nums">
          {violation.impactWeight} impact x {violation.reach} reach
          {violation.global ? ` (${violation.instances} x ${GLOBAL_REACH_MULTIPLIER})` : ''} /{' '}
          {violation.effort} effort = {formatScore(violation.score)}
        </span>
      </button>

      {isSelected ? <Detail id={panelId} violation={violation} /> : null}
    </li>
  )
}

function Detail({ id, violation }: { id: string; violation: Scored }) {
  const snippet = violation.nodes[0]?.html ?? violation.html ?? ''

  return (
    <div id={id} className="border-t border-line bg-canvas px-5 py-3">
      <p className="text-[var(--text-meta)]">
        <span className="font-mono">{violation.id}</span>
        <span className="text-muted"> . {violation.description}</span>
      </p>

      {snippet ? (
        <pre className="mt-2 overflow-x-auto rounded-sm border border-line bg-surface p-2 font-mono text-[var(--text-badge)] leading-relaxed">
          <code>{snippet}</code>
        </pre>
      ) : null}

      <p className="mt-2 text-[var(--text-meta)]">
        <a
          href={violation.helpUrl}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-accent underline underline-offset-2 hover:no-underline"
        >
          axe rule documentation for {violation.id}
        </a>
      </p>

      {violation.drawable === 0 ? (
        <p className="mt-2 text-[var(--text-meta)] text-muted">
          {violation.documentScoped
            ? 'This rule applies to the document, so there is no single element to mark.'
            : 'The failing elements are hidden or outside the captured view, so there is nothing to mark.'}
        </p>
      ) : violation.drawable < violation.instances ? (
        <p className="mt-2 text-[var(--text-meta)] text-muted">
          {violation.drawable} of {violation.instances} marked. The rest are hidden or
          outside the captured view, and still count towards reach.
        </p>
      ) : null}

      {violation.effortAssumed ? (
        <p className="mt-2 text-[var(--text-meta)] text-muted">
          Effort assumed moderate: this rule is not in the effort table.
        </p>
      ) : (
        <p className="mt-2 text-[var(--text-meta)] text-muted">
          Effort {violation.effort}: {EFFORT_DESCRIPTION[violation.effort]}.
        </p>
      )}
    </div>
  )
}

const IMPACT_CLASS = {
  critical: 'border-critical text-critical',
  serious: 'border-serious text-serious',
  moderate: 'border-moderate text-moderate',
  minor: 'border-minor text-minor',
} as const

/** Severity always carries its label. Colour is never the only signal. */
function ImpactBadge({ impact }: { impact: keyof typeof IMPACT_CLASS }) {
  return (
    <span
      className={`rounded-sm border px-1.5 py-px text-[var(--text-badge)] font-semibold ${IMPACT_CLASS[impact]}`}
    >
      {impact}
    </span>
  )
}
