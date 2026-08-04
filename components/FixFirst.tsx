'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import PageCanvas, { type CanvasHandle } from './PageCanvas'
import ViolationList from './ViolationList'
import WhyDialog from './WhyDialog'
import { rank } from '@/lib/scoring'
import type { SectorData } from '@/lib/types'

export default function FixFirst({ sectors }: { sectors: SectorData[] }) {
  const [activeSector, setActiveSector] = useState(sectors[0].sector)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [showMarks, setShowMarks] = useState(true)
  const canvas = useRef<CanvasHandle>(null)

  const data = sectors.find((s) => s.sector === activeSector) ?? sectors[0]
  const ranked = useMemo(() => rank(data), [data])

  const handleSelect = useCallback((id: string) => {
    setSelectedId((current) => {
      const next = current === id ? null : id
      if (next) canvas.current?.revealMark(next)
      return next
    })
  }, [])

  const handleSector = useCallback((sector: string) => {
    setActiveSector(sector)
    setSelectedId(null)
    setHoveredId(null)
    canvas.current?.scrollToTop()
  }, [])

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-3 border-b border-line bg-surface px-5 py-3">
        <h1 className="text-[1.0625rem] font-semibold tracking-tight">
          Fix First
          <span className="ml-2 font-normal text-muted">accessibility triage</span>
        </h1>

        <div role="group" aria-label="Sector" className="flex flex-wrap gap-1">
          {sectors.map((sector) => {
            const isActive = sector.sector === activeSector
            return (
              <button
                key={sector.sector}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleSector(sector.sector)}
                className={
                  'rounded-full border px-3 py-1 text-[var(--text-meta)] font-medium transition-colors ' +
                  (isActive
                    ? 'border-accent bg-accent text-white'
                    : 'border-line bg-surface text-ink hover:border-line-strong hover:bg-canvas-alt')
                }
              >
                {sector.label}
              </button>
            )
          })}
        </div>

        <div className="ms-auto flex items-center gap-4">
          <label className="flex cursor-pointer items-center gap-2 text-[var(--text-meta)]">
            <input
              type="checkbox"
              checked={showMarks}
              onChange={(event) => setShowMarks(event.target.checked)}
              className="size-4 accent-[var(--color-accent)]"
            />
            Show all boxes
          </label>
          <WhyDialog />
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <ViolationList
          data={data}
          ranked={ranked}
          selectedId={selectedId}
          onSelect={handleSelect}
          onHover={setHoveredId}
        />
        <PageCanvas
          ref={canvas}
          data={data}
          ranked={ranked}
          selectedId={selectedId}
          hoveredId={hoveredId}
          showMarks={showMarks}
        />
      </main>
    </div>
  )
}
