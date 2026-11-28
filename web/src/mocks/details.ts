// Mock-only drawer data built from review.json. Every number here is fake (MOCK DATA).
import { metricLabel, segmentMetric } from '../lib/format'
import type { Details, Fact, TieOut, Variance } from '../lib/types'
import review from './review.json'

export interface NotInFiling {
  status: 'not_in_filing'
  metric: string
  message: string
}

const R = review as unknown as {
  kpis: Variance[]
  vs_guidance: Variance[]
  bridge: { label: string; value: string; kind: string }[]
  tieouts: TieOut[]
}

// Which tie-outs to show in the drawer for each KPI or segment.
const TIEOUTS: Partial<Record<string, string[]>> = {
  revenue: ['Σ segment revenue = Total revenue', 'Revenue − COGS = Gross profit'],
  gross_margin_pct: ['Revenue − COGS = Gross profit'],
  operating_income: ['Gross profit − Opex = Operating income', 'R&D + SG&A = Total opex'],
  ebitda: ['Q3 YTD − H1 YTD = Q3 (D&A)'],
  data_center_revenue: ['Σ segment revenue = Total revenue'],
}

// Invented Q2 segment levels (MOCK). They sum to the review's Q2 total; the deltas come from review.bridge.
const SEGMENT_BASE: Partial<Record<string, string>> = {
  data_center_revenue: '30000000000',
  gaming_revenue: '3000000000',
  pro_visualization_revenue: '1500000000',
  automotive_revenue: '1000000000',
  other_revenue: '4500000000',
}

const DC_QUOTE = 'MOCK QUOTE: Data Center revenue grew on strong demand for our accelerated computing platform. (10-Q p. 00)'
const Q2_FILING = 'https://www.sec.gov/Archives/edgar/data/1045810/000000000026000002/'
const Q3_FILING = 'https://www.sec.gov/Archives/edgar/data/1045810/000000000026000003/'

function tieoutsFor(metric: string): TieOut[] {
  const names = TIEOUTS[metric] ?? []
  return R.tieouts.filter((t) => names.includes(t.name))
}

function kpiDetails(metric: string): Details | null {
  const variance = R.kpis.find((k) => k.metric === metric)
  if (!variance) return null
  // Guidance facts share the metric:period chip id, so the drawer must carry them for report claims to verify.
  const guidance = R.vs_guidance.find((k) => k.metric === metric)
  const facts = [variance.base, variance.actual, ...(guidance ? [guidance.base] : [])]
  return { variance, facts, tieouts: tieoutsFor(metric) }
}

function segmentDetails(metric: string): Details | null {
  const step = R.bridge.find((b) => b.kind === 'delta' && segmentMetric(b.label) === metric)
  const base = SEGMENT_BASE[metric]
  if (!step || !base) return null

  // BigInt keeps the arithmetic exact, the same reason the backend uses Decimal.
  const delta = step.value
  const actual = (BigInt(base) + BigInt(delta)).toString()
  const pctChange = ((Number(delta) / Number(base)) * 100).toFixed(4)

  const fact = (value: string, period: string, start: string, end: string, accn: string, url: string, formula: string | null): Fact => ({
    metric,
    value,
    unit: 'USD',
    period,
    period_start: start,
    period_end: end,
    source: 'manual',
    xbrl_tag: null,
    accn,
    filing_url: url,
    formula,
    inputs: [],
    restated: false,
  })
  const baseFact = fact(base, 'Q2 FY2027', '2026-04-27', '2026-07-26', '0000000000-26-000002', Q2_FILING, null)
  const actualFact = fact(actual, 'Q3 FY2027', '2026-07-27', '2026-10-25', '0000000000-26-000003', Q3_FILING, 'Q3 − Q2')

  const n = Number(delta)
  const variance: Variance = {
    metric,
    base: baseFact,
    actual: actualFact,
    abs_change: delta,
    pct_change: pctChange,
    material: Math.abs(Number(pctChange)) >= 5 || Math.abs(n) >= 500_000_000,
    direction: n > 0 ? 'up' : n < 0 ? 'down' : 'flat',
    driver_quote: metric === 'data_center_revenue' ? DC_QUOTE : null,
  }
  return { variance, facts: [baseFact, actualFact], tieouts: tieoutsFor(metric) }
}

// Returns the drawer payload for a metric id, or a refusal for anything not in the mock filing.
export function mockDetails(metric: string): Details | NotInFiling {
  return (
    kpiDetails(metric) ??
    segmentDetails(metric) ?? {
      status: 'not_in_filing',
      metric,
      message: `No XBRL mapping or manual source for ${metricLabel(metric)} (MOCK).`,
    }
  )
}
