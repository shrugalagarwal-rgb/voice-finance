// Mock-only review and drawer data (MOCK DATA). Lines the sample file covers come from it verbatim.
import { favLabel, money, pct, rowLabel } from '../lib/format'
import type { Details, Review, ReviewRow } from '../lib/types'
import review from './review.json'
import reviewWithIssues from './review_with_issues.json'
import sample from './details_marketing_advertising.json'

const SAMPLE = sample as unknown as Details
const REVIEWS: Partial<Record<string, Review>> = {
  clean: review as unknown as Review,
  with_issues: reviewWithIssues as unknown as Review,
}

// The engine's sample review for a demo workbook name; null for a name the mock has no sample for.
export const mockReview = (workbook: string): Review | null => REVIEWS[workbook] ?? null

// Same shape as the engine's EngineError body; api.ts turns it into a 404 (refusal).
export interface MockEngineError {
  code: string
  message: string
}

// One sentence, built only from this row's own fields.
function explain(row: ReviewRow, period: string, currency: string): string {
  if (row.actual === null || row.budget === null || row.variance === null) {
    return `${rowLabel(row)} in ${period} has no variance (${row.status}).`
  }
  return (
    `${rowLabel(row)} in ${period}: actual ${money(row.actual, currency)} vs budget ${money(row.budget, currency)}, ` +
    `variance ${money(row.variance, currency, { signed: true })} (${pct(row.variance_percent, { signed: true })}), ` +
    `${favLabel(row.favourability).toLowerCase()}.`
  )
}

// Drawer payload for a row_key of the current review, or the engine's error for anything it refuses.
export function mockDetails(rowKey: string, current: Review | null): Details | MockEngineError {
  // The sample belongs to the clean review only; another workbook's review builds from its own rows.
  if (rowKey === SAMPLE.row.row_key && (!current || current.review_id === SAMPLE.review_id)) return SAMPLE
  const row = current?.rows.find((r) => r.row_key === rowKey)
  if (!current || !row) return { code: 'row_not_found', message: `No line "${rowKey}" in this review (MOCK).` }
  // Excluded lines have no calculation; the engine explains why in the row's validation.
  if (row.status === 'excluded') {
    return { code: 'row_excluded', message: row.validation[0]?.message ?? `${rowLabel(row)} is excluded from this review.` }
  }
  return {
    review_id: current.review_id,
    company: current.company,
    period: current.period,
    compare_period: current.compare_period,
    currency: current.currency,
    row,
    rule: current.rules_applied.find((r) => r.rule_id === row.rule_id) ?? null,
    explanation: explain(row, current.period, current.currency),
  }
}
