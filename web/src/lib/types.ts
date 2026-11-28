// Mirrors HANDOFF §8.1 (Pydantic) and §9 (API/SSE). Decimals arrive as JSON strings; parse only in lib/format.ts.
export type Dec = string

export type Unit = 'USD' | 'pct' | 'USD/share'
export type Source = 'xbrl' | 'guidance' | 'manual'

export interface Fact {
  metric: string
  value: Dec
  unit: Unit
  period: string
  period_start: string // ISO date
  period_end: string
  source: Source
  xbrl_tag: string | null
  accn: string | null
  filing_url: string | null
  formula: string | null
  inputs: string[]
  restated: boolean
}

export interface Variance {
  metric: string
  base: Fact
  actual: Fact
  abs_change: Dec
  pct_change: Dec | null
  material: boolean
  direction: 'up' | 'down' | 'flat'
  driver_quote: string | null
}

export interface TieOut {
  name: string
  lhs: Dec
  rhs: Dec
  diff: Dec
  passed: boolean
  tolerance: Dec
}

export interface BridgeStep {
  label: string
  value: Dec
  kind: 'total' | 'delta'
}

export interface Review {
  review_id: string
  company: string
  q_base: string
  q_actual: string
  kpis: Variance[]
  vs_guidance: Variance[]
  bridge: BridgeStep[]
  tieouts: TieOut[]
  flags: string[]
  spoken_summary: string
}

export interface Details {
  variance: Variance
  facts: Fact[]
  tieouts: TieOut[]
}

export interface Report {
  markdown: string
  bullets: { text: string; fact_ids: string[] }[]
}

export interface Refusal {
  metric: string
  message: string
}

// SSE event name -> payload (HANDOFF §9)
export interface EventMap {
  listening: { tool: string; utterance?: string }
  'review.ready': Review
  'details.open': Details
  'report.ready': Report
  refusal: Refusal
  error: { message: string }
}
export type EventName = keyof EventMap
