// Mirrors engine/models.py (pydantic, extra="forbid") and the API/polling contract.
// Numbers are JSON numbers: money whole or cents, percents in percent units (40.0 = 40%) at 2 dp. The UI only formats.

export type Money = number
export type Percent = number
export type Severity = 'info' | 'warning' | 'error'
export type Favourability = 'favourable' | 'unfavourable' | 'on_budget'
export type RowStatus = 'ok' | 'warning' | 'excluded'

export interface EngineWarning {
  code: string
  severity: Severity
  message: string
  sheet: string | null
  row: number | null
  row_key: string | null
}

export interface SourceRef {
  file: string
  sheet: string
  row: number
  budget_cell: string
  actual_cell: string
}

export interface CalculationStep {
  metric: string
  rule_id: string
  formula: string
  inputs: Record<string, Money | null>
  expression: string
  result: Money | null
  outcome: string | null
}

export interface PeriodComparison {
  period: string
  status: 'ok' | 'warning' | 'excluded' | 'missing'
  budget: Money | null
  actual: Money | null
  variance: Money | null
  variance_percent: Percent | null
  actual_change: Money | null
  actual_change_percent: Percent | null
  source: SourceRef | null
}

export interface ReviewRow {
  row_key: string // "department|category", lower case
  department: string | null
  category: string | null
  line_type: string | null // "expense" | "revenue" in practice
  rule_id: string | null
  budget: Money | null
  actual: Money | null
  variance: Money | null
  variance_percent: Percent | null
  favourability: Favourability | null
  is_exception: boolean
  exception_reason: string | null
  status: RowStatus
  source: SourceRef
  prior: PeriodComparison | null
  calculations: CalculationStep[]
  validation: EngineWarning[]
}

export interface RuleApplied {
  rule_id: string
  name: string
  applies_to: string
  formula: string
  variance_percent_formula: string
  unfavourable_when: string
  materiality_amount: Money
  materiality_percent: Percent
  materiality_logic: 'all' | 'any'
}

export interface Totals {
  budget: Money
  actual: Money
  variance: Money
  variance_percent: Percent | null
  prior_actual: Money | null
  actual_change: Money | null
  actual_change_percent: Percent | null
  rows_included: number
}

// One entry per department AND line type, workbook order. Expense entries sum to the summary totals (engine guarantee).
export interface DepartmentTotals {
  department: string
  line_type: string
  budget: Money
  actual: Money
  variance: Money
  variance_percent: Percent | null
  favourability: Favourability | null
  prior_actual: Money | null
  actual_change: Money | null
  actual_change_percent: Percent | null
  exceptions_count: number
  rows_included: number
  rows_excluded: number
  row_keys: string[]
}

export interface Summary {
  totals_basis: 'expense' // total_* are EXPENSE totals; revenue lives in by_line_type.revenue
  total_budget: Money
  total_actual: Money
  total_variance: Money
  total_variance_percent: Percent | null
  exceptions_count: number
  rows_count: number
  rows_excluded: number
  by_line_type: Record<string, Totals>
  by_department: DepartmentTotals[]
}

export interface InputLineage {
  workbook_file: string
  workbook_sha256: string
  rules_file: string
  rules_sha256: string
  rules_version: string
  engine_version: string
}

export interface Review {
  review_id: string
  company_id: string
  company: string
  period: string
  compare_period: string | null
  currency: string // ISO code, e.g. "CAD"; never assume USD
  status: 'complete' | 'complete_with_warnings'
  headline: string // safe to show/speak as-is
  summary: Summary
  rules_applied: RuleApplied[]
  rows: ReviewRow[]
  exceptions: string[] // row_keys, largest |variance| first
  warnings: EngineWarning[]
  inputs: InputLineage
}

// POST /api/details {review_id, row_key}
export interface Details {
  review_id: string
  company: string
  period: string
  compare_period: string | null
  currency: string
  row: ReviewRow
  rule: RuleApplied | null
  explanation: string // safe to show/speak as-is
  // Optional Transactions sheet (engine "not done yet"); shape not fixed, so render keys generically when present.
  transactions?: Record<string, string | number | null>[] | null
}

// GET /api/workbooks (Madhur's API, when live). Mock mode uses ['clean', 'with_issues'].
export type WorkbookName = string

export interface CalculationTrace {
  review_id: string
  row_key: string
  metric: string
  period: string
  step: CalculationStep
  rule: RuleApplied | null
  source: SourceRef
  compare_source: SourceRef | null
}

// POST /api/report: not in the engine yet; fact_ids are row_keys.
export interface Report {
  markdown: string
  bullets: { text: string; fact_ids: string[] }[]
}

// EngineError {code, message, details} maps to refusal (*_not_found) or error (everything else).
export interface Refusal {
  metric: string // the row_key or phrase that was asked for
  message: string
}

// GET /api/state, polled every 1 s. `seq` grows on every action; lower seq = server restarted.
// drawer_metric holds the open row_key.
export interface StateSnapshot {
  seq: number
  event: { [K in EventName]: { type: K; payload: EventMap[K] } }[EventName] | null
  review: Review | null
  drawer_metric: string | null
  details?: Details | null
  report?: Report | null
}

// Event type -> payload
export interface EventMap {
  listening: { tool: string; utterance?: string }
  'review.ready': Review
  'details.open': Details
  'report.ready': Report
  refusal: Refusal
  error: { message: string }
}
export type EventName = keyof EventMap
