import type { Impact, SectorData, Violation } from './types'

/**
 * The ranking model. Three inputs, all of them either taken from axe-core or written
 * down here in the open, so a reader can disagree with the answer on the evidence.
 *
 *   score = impact x reach x (1 / effort)
 */

/** Straight from axe-core's own impact field. Not invented here. */
export const IMPACT_WEIGHT: Record<Impact, number> = {
  critical: 4,
  serious: 3,
  moderate: 2,
  minor: 1,
}

/**
 * A violation in a header, nav or footer is on every page of the site, not just this one.
 * Three is a deliberately conservative stand in for "the rest of the site".
 */
export const GLOBAL_REACH_MULTIPLIER = 3

export const EFFORT_LABEL: Record<1 | 2 | 3, string> = {
  1: 'trivial',
  2: 'moderate',
  3: 'structural',
}

export const EFFORT_DESCRIPTION: Record<1 | 2 | 3, string> = {
  1: 'a content or attribute change',
  2: 'a design or component change',
  3: 'a markup or architecture change',
}

export type Scored = Violation & {
  impactWeight: number
  reach: number
  score: number
  rank: number
  bucket: Bucket
}

export type Bucket = 'first' | 'next' | 'later'

export const BUCKET_LABEL: Record<Bucket, string> = {
  first: 'Fix first',
  next: 'Next',
  later: 'Later',
}

export function reachOf(violation: Violation): number {
  return violation.instances * (violation.global ? GLOBAL_REACH_MULTIPLIER : 1)
}

export function scoreOf(violation: Violation): number {
  const impactWeight = IMPACT_WEIGHT[violation.impact]
  return (impactWeight * reachOf(violation)) / violation.effort
}

/** Ranks every violation in a sector and cuts the list into the three buckets. */
export function rank(data: SectorData): Scored[] {
  return [...data.violations]
    .map((violation) => ({
      ...violation,
      impactWeight: IMPACT_WEIGHT[violation.impact],
      reach: reachOf(violation),
      score: scoreOf(violation),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      // Ties break towards the more severe issue, then alphabetically so the order is
      // stable between renders rather than dependent on the capture order.
      if (b.impactWeight !== a.impactWeight) return b.impactWeight - a.impactWeight
      return a.id.localeCompare(b.id)
    })
    .map((violation, index) => ({
      ...violation,
      rank: index + 1,
      bucket: bucketFor(index),
    }))
}

function bucketFor(index: number): Bucket {
  if (index < 3) return 'first'
  if (index < 7) return 'next'
  return 'later'
}

/** Rounded for display. Scores span a wide range, so whole numbers read better. */
export function formatScore(score: number): string {
  return score >= 10 ? String(Math.round(score)) : score.toFixed(1)
}
