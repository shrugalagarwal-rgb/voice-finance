// Pure formatting helpers. No React, no "@/" imports, so format.check.ts runs under plain Node.
// The engine does all arithmetic; these only format what it sent (money in cents, percents in percent units).
import type { Favourability, RuleApplied, ReviewRow } from './types.ts'

const MINUS = '−'

// Zero (after rounding) is never signed. The sign sits after the code ("CAD −20,000"), U+2212 not ASCII hyphen.
// The engine value goes to Intl as-is: no multiply or round, so an engine cent is never changed.
// shortcut: whole numbers show no cents, any fraction shows 2 dp (Intl rounds only at display), so a sub-cent value shows "0.00".
export function money(v: number, currency: string, opts: { signed?: boolean } = {}): string {
  const abs = new Intl.NumberFormat('en-CA', {
    style: 'currency',
    currency,
    currencyDisplay: 'code',
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
    maximumFractionDigits: 2,
  })
    .format(Math.abs(v))
    .replace(/ /g, ' ')
  const zero = !/[1-9]/.test(abs) // shown as zero, so never signed
  const sign = zero ? '' : v < 0 ? MINUS : opts.signed ? '+' : ''
  const at = abs.indexOf(' ') + 1
  return abs.slice(0, at) + sign + abs.slice(at)
}

// The engine gives percents as-is (2 dp), so the text is not re-rounded.
export function pct(v: number | null, opts: { signed?: boolean } = {}): string {
  if (v === null) return '—'
  const body = `${Math.abs(v).toFixed(2)}%`
  if (Number(body.slice(0, -1)) === 0) return body
  if (v < 0) return MINUS + body
  return opts.signed ? '+' + body : body
}

export function arrow(v: number | null): string {
  if (v === null || v === 0) return '–'
  return v > 0 ? '▲' : '▼'
}

export function favLabel(f: Favourability | null): string {
  switch (f) {
    case 'favourable':
      return 'Favourable'
    case 'unfavourable':
      return 'Unfavourable'
    case 'on_budget':
      return 'On budget'
    case null:
      return '—'
  }
}

// "Marketing · Advertising". Falls back to the row_key when a row has no department or category.
export function rowLabel(row: Pick<ReviewRow, 'row_key' | 'department' | 'category'>): string {
  const parts = [row.department, row.category].filter((p): p is string => !!p)
  return parts.length > 0 ? parts.join(' · ') : row.row_key
}

// "|variance| ≥ CAD 10,000 AND ≥ 5%". The rule has no currency, so the review's currency is passed in.
export function ruleLine(rule: RuleApplied, currency: string): string {
  const join = rule.materiality_logic === 'any' ? ' OR ' : ' AND '
  return `|variance| ≥ ${money(rule.materiality_amount, currency)}${join}≥ ${rule.materiality_percent}%`
}
