// Pure formatting helpers. No React, no "@/" imports, so format.check.ts runs under plain Node.
import type { Unit, Variance } from './types.ts'

const MINUS = '−'

export function toNum(v: string | number): number {
  return typeof v === 'number' ? v : Number(v)
}

// Sign is decided after rounding: a value that displays as zero is never signed.
function sign(body: string, n: number, signed: boolean): string {
  if (Number(body.replace(/[^\d.]/g, '')) === 0) return body
  if (n < 0) return MINUS + body
  return signed ? '+' + body : body
}

export function money(v: string | number, opts: { signed?: boolean } = {}): string {
  const n = toNum(v)
  const a = Math.abs(n)
  const m = Math.round(a / 1e6)
  // shortcut: the zero case is special-cased to match the spec's "$0.0B" example
  const body = m === 0 ? '$0.0B' : m >= 1000 ? `$${(a / 1e9).toFixed(1)}B` : `$${m}M`
  return sign(body, n, opts.signed ?? false)
}

export function bn(v: string | number, signed = true): string {
  const n = toNum(v)
  return sign((Math.abs(n) / 1e9).toFixed(1), n, signed)
}

export function pct(v: string | number): string {
  const n = toNum(v)
  return sign(`${Math.abs(n).toFixed(1)}%`, n, false)
}

export function fmtPct(v: string | null, signed = true): string {
  if (v === null) return '—'
  const n = toNum(v)
  return sign(`${Math.abs(n).toFixed(1)}%`, n, signed)
}

export function pts(v: string | number): string {
  const n = toNum(v)
  return sign(`${Math.abs(n).toFixed(1)} pts`, n, true)
}

export function perShare(v: string | number, signed = false): string {
  const n = toNum(v)
  return sign(`$${Math.abs(n).toFixed(2)}`, n, signed)
}

export function fmtValue(value: string | number, unit: Unit): string {
  switch (unit) {
    case 'USD':
      return money(value)
    case 'pct':
      return pct(value)
    case 'USD/share':
      return perShare(value)
  }
}

// abs_change is in the unit of the actual fact: USD -> money, pct -> margin points, USD/share -> per share.
export function fmtChange(v: Variance): string {
  switch (v.actual.unit) {
    case 'USD':
      return money(v.abs_change, { signed: true })
    case 'pct':
      return pts(v.abs_change)
    case 'USD/share':
      return perShare(v.abs_change, true)
  }
}

export function arrow(direction: Variance['direction']): string {
  switch (direction) {
    case 'up':
      return '▲'
    case 'down':
      return '▼'
    case 'flat':
      return '–'
  }
}

const LABELS: Partial<Record<string, string>> = {
  revenue: 'Revenue',
  gross_margin_pct: 'Gross margin',
  operating_income: 'Operating income',
  ebitda: 'EBITDA (computed)',
  net_income: 'Net income',
  eps_diluted: 'Diluted EPS',
  data_center_revenue: 'Data Center revenue',
}

export function metricLabel(id: string): string {
  const known = LABELS[id]
  if (known !== undefined) return known
  const s = id.replace(/_/g, ' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

// 'Data Center' -> 'data_center_revenue'
export function segmentMetric(label: string): string {
  return `${(label.toLowerCase().match(/[a-z0-9]+/g) ?? []).join('_')}_revenue`
}
