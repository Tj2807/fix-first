export type Impact = 'critical' | 'serious' | 'moderate' | 'minor'

export type Box = {
  x: number
  y: number
  width: number
  height: number
}

export type ViolationNode = {
  selector: string
  html: string
  failureSummary: string
  global: boolean
  box: Box
}

/** One axe-core rule that failed, with every failing element it found. */
export type Violation = {
  id: string
  impact: Impact
  help: string
  description: string
  helpUrl: string
  tags: string[]
  /** 1 trivial, 2 moderate, 3 structural. From the table in scripts/capture.mjs. */
  effort: 1 | 2 | 3
  /** True when the rule was not in the effort table and was assumed moderate. */
  effortAssumed: boolean
  /** How many times axe-core saw this rule fail on the page. */
  instances: number
  /** How many of those could be drawn on the capture. */
  drawable: number
  /** The rule applies to the document itself, so there is no single element to mark. */
  documentScoped: boolean
  /** The failing element sits in a header, nav or footer, so it repeats site wide. */
  global: boolean
  /** Present only when there is no box to draw. */
  html: string | null
  selector: string | null
  nodes: ViolationNode[]
}

export type SectorData = {
  sector: string
  label: string
  capturedAt: string
  engine: string
  engineVersion: string
  viewport: { width: number; height: number }
  image: { src: string; width: number; height: number }
  totals: { rules: number; instances: number; critical: number }
  violations: Violation[]
}
