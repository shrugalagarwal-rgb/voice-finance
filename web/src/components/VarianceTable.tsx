import { useEffect, useRef } from 'react'
import { openDetails } from '@/lib/api'
import { arrow, favLabel, money, pct, rowLabel } from '@/lib/format'
import { useStore } from '@/lib/store'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { EngineWarning, Favourability, ReviewRow, Totals } from '@/lib/types'

// ReportPanel sets this before clearReport(); the table takes focus on its next mount, then it resets.
export const focusTableOnMount = { current: false }

const toneClass = (f: Favourability | null) =>
  f === 'favourable' ? 'text-up' : f === 'unfavourable' ? 'text-down-fg' : 'text-fg-muted'

// First column sits on the page's left edge (shared with the KPI strip and chart).
const HEAD = 'px-3 py-1 font-medium first:pl-0 shadow-[inset_0_-1px_0_var(--border)]'

const cash = (v: number | null, cur: string, signed = false) => (v === null ? '—' : money(v, cur, { signed }))

// Duplicate worksheet rows share a row_key, so React keys and the highlight add the source cell.
const copyKey = (r: ReviewRow) => `${r.row_key}|${r.source.sheet}|${r.source.row}`

// Focus selects the row (shortcut 2 targets it); activation opens the drawer.
function useDrill(row: ReviewRow) {
  const select = useStore((s) => s.select)
  return { onFocus: () => select(row.row_key), onClick: () => void openDetails(row.row_key) }
}
type Drill = ReturnType<typeof useDrill>

// Excluded rows are not drill-down: the engine excluded them, so the drawer must never show one.
// The accessible name starts with the visible text (WCAG 2.5.3).
function ValueButton({ row, drill, col, text, tip, tone }: { row: ReviewRow; drill: Drill; col: string; text: string; tip: string; tone: string }) {
  if (row.status === 'excluded') return <span className={`num block whitespace-nowrap text-right ${tone}`}>{text}</span>
  return (
    <Tooltip>
      <TooltipTrigger
        {...drill}
        aria-label={`${text}, ${rowLabel(row)}, ${col}. Open sources.`}
        className={`num block w-full whitespace-nowrap rounded-sm text-right hover:underline underline-offset-4 ${tone}`}
      >
        {text}
      </TooltipTrigger>
      <TooltipContent className="num">{tip}</TooltipContent>
    </Tooltip>
  )
}

function TableRow({ row, cur, active, warnings }: { row: ReviewRow; cur: string; active: boolean; warnings: EngineWarning[] }) {
  const drill = useDrill(row)
  const excluded = row.status === 'excluded'
  // Why an excluded row is out, verbatim: its first error in validation[], else its first warning for this row_key.
  const reason = excluded ? (row.validation.find((v) => v.severity === 'error') ?? warnings.find((w) => w.row_key === row.row_key))?.message : undefined
  const label = rowLabel(row)
  const tone = toneClass(row.favourability)
  const tip = `Variance ${cash(row.variance, cur, true)} · ${pct(row.variance_percent, { signed: true })}`
  const variance = row.variance === null ? '—' : `${arrow(row.variance)} ${money(row.variance, cur, { signed: true })}`
  return (
    <tr
      aria-current={active ? 'true' : undefined}
      className={`hover:bg-[rgba(255,255,255,0.03)] ${active ? 'bg-card-2' : ''} ${excluded ? 'text-fg-muted' : ''}`}
    >
      <th scope="row" className="px-3 py-1 text-left font-normal first:pl-0">
        {excluded ? (
          label
        ) : (
          <button
            type="button"
            {...drill}
            aria-label={`${label}. Open sources.`}
            className="rounded-sm text-left hover:underline underline-offset-4"
          >
            {label}
          </button>
        )}
        {row.line_type === 'revenue' && (
          <span className="ml-2 text-xs text-fg-muted">Revenue</span>
        )}
        {/* lg+: favourability sits under the name (the column is hidden there); below lg the column shows it. */}
        <span className={`hidden lg:block ${tone}`}>{favLabel(row.favourability)}</span>
      </th>
      <td className="px-3 py-1">
        <ValueButton row={row} drill={drill} col="Budget" text={cash(row.budget, cur)} tip={tip} tone="" />
      </td>
      <td className="px-3 py-1">
        <ValueButton row={row} drill={drill} col="Actual" text={cash(row.actual, cur)} tip={tip} tone="" />
      </td>
      <td className="px-3 py-1">
        <ValueButton row={row} drill={drill} col="Variance" text={variance} tip={tip} tone={tone} />
      </td>
      <td className="px-3 py-1">
        <ValueButton row={row} drill={drill} col="Variance %" text={pct(row.variance_percent, { signed: true })} tip={tip} tone={tone} />
      </td>
      <td className={`px-3 py-1 lg:hidden ${tone}`}>{favLabel(row.favourability)}</td>
      <td className="px-3 py-1">
        {excluded ? (
          <>
            <span className="text-fg-muted">Excluded</span>
            {reason && <span className="block text-xs text-fg-muted">{reason}</span>}
          </>
        ) : row.is_exception ? (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-down" />
            Exception
          </span>
        ) : null}
      </td>
    </tr>
  )
}

// Engine totals only (no sums in the UI). Totals are not rows, so they have no drawer.
function TotalRow({ label, t, cur }: { label: string; t: Pick<Totals, 'budget' | 'actual' | 'variance' | 'variance_percent'>; cur: string }) {
  return (
    <tr className="border-t border-border">
      <th scope="row" className="px-3 py-1 text-left font-medium first:pl-0">{label}</th>
      <td className="num whitespace-nowrap px-3 py-1 text-right">{cash(t.budget, cur)}</td>
      <td className="num whitespace-nowrap px-3 py-1 text-right">{cash(t.actual, cur)}</td>
      <td className="num whitespace-nowrap px-3 py-1 text-right">{`${arrow(t.variance)} ${money(t.variance, cur, { signed: true })}`}</td>
      <td className="num whitespace-nowrap px-3 py-1 text-right">{pct(t.variance_percent, { signed: true })}</td>
      <td className="px-3 py-1 lg:hidden" />
      <td className="px-3 py-1" />
    </tr>
  )
}

export function VarianceTable() {
  const review = useStore((s) => s.review)
  const drawerMetric = useStore((s) => s.drawerMetric)
  const tableRef = useRef<HTMLTableElement>(null)

  useEffect(() => {
    if (!focusTableOnMount.current) return
    focusTableOnMount.current = false
    tableRef.current?.focus()
  }, [])

  if (!review) {
    return <p className="px-3 py-3 text-sm text-fg-muted">Say “Run our Q3 review” or press 1.</p>
  }

  const cur = review.currency
  // Exceptions first, in the engine's order; the rest keep file order (Array.sort is stable).
  const rank = (key: string) => {
    const i = review.exceptions.indexOf(key)
    return i < 0 ? review.exceptions.length : i
  }
  const rows = [...review.rows].sort((a, b) => rank(a.row_key) - rank(b.row_key))
  // The drawer shows the included copy of drawerMetric, so only that copy is highlighted.
  const drawerRow = review.rows.find((r) => r.row_key === drawerMetric && r.status !== 'excluded')
  const drawerCopy = drawerRow ? copyKey(drawerRow) : null
  const vs = review.compare_period ? ` (compared with ${review.compare_period})` : ''
  const s = review.summary
  const rev = s.by_line_type.revenue

  return (
    <table ref={tableRef} tabIndex={-1} className="w-full text-sm text-fg">
      <caption className="sr-only">{`Budget vs actual, ${review.period}${vs}, ${cur}`}</caption>
      {/* Not sticky: a sticky header would sit under the sticky top bar. Hairline on each th (borders do not show under border-collapse). */}
      <thead>
        <tr className="text-xs text-fg-muted">
          <th scope="col" className={`${HEAD} text-left`}>Line</th>
          <th scope="col" className={`${HEAD} text-right`}>Budget</th>
          <th scope="col" className={`${HEAD} text-right`}>Actual</th>
          <th scope="col" className={`${HEAD} text-right`}>Variance</th>
          <th scope="col" className={`${HEAD} text-right`}>Variance %</th>
          <th scope="col" className={`${HEAD} text-left lg:hidden`}>Favourability</th>
          <th scope="col" className={`${HEAD} text-left`}>Exception</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <TableRow key={copyKey(row)} row={row} cur={cur} active={copyKey(row) === drawerCopy} warnings={review.warnings} />
        ))}
      </tbody>
      <tfoot>
        <TotalRow
          label="Expense total"
          cur={cur}
          t={{ budget: s.total_budget, actual: s.total_actual, variance: s.total_variance, variance_percent: s.total_variance_percent }}
        />
        {rev && <TotalRow label="Revenue total" cur={cur} t={rev} />}
      </tfoot>
    </table>
  )
}
