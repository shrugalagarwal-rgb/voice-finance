// Mock-only drawer data built from review.json (MOCK DATA). Lines the sample file covers come from it verbatim.
import { favLabel, money, pct, rowLabel } from '../lib/format'
import type { Details, Review, ReviewRow } from '../lib/types'
import review from './review.json'
import sample from './details_marketing_advertising.json'

const R = review as unknown as Review
const SAMPLE = sample as unknown as Details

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

// Returns the drawer payload for a row_key, or the engine's not-found error for anything not in review.json.
export function mockDetails(rowKey: string): Details | MockEngineError {
  if (rowKey === SAMPLE.row.row_key) return SAMPLE
  const row = R.rows.find((r) => r.row_key === rowKey)
  if (!row) return { code: 'row_not_found', message: `No line "${rowKey}" in this review (MOCK).` }
  return {
    review_id: R.review_id,
    company: R.company,
    period: R.period,
    compare_period: R.compare_period,
    currency: R.currency,
    row,
    rule: R.rules_applied.find((r) => r.rule_id === row.rule_id) ?? null,
    explanation: explain(row, R.period, R.currency),
  }
}
