import { CountUp } from '@/components/ui/count-up'
import { openDetails } from '@/lib/api'
import { arrow, favLabel, money, pct } from '@/lib/format'
import { useStore } from '@/lib/store'
import type { Favourability, RuleApplied } from '@/lib/types'

const TONE: Record<Favourability, string> = {
  favourable: 'text-up',
  unfavourable: 'text-down-fg', // red text uses -fg (4.5:1 on every surface); --down is for bars only
  on_budget: 'text-fg-muted',
}

// The engine's rule says which direction is unfavourable; totals have no engine favourability of their own.
function favOf(v: number, rule: RuleApplied | undefined): Favourability | null {
  if (!rule) return null
  if (v === 0) return 'on_budget'
  const bad = rule.unfavourable_when === 'positive' ? v > 0 : v < 0
  return bad ? 'unfavourable' : 'favourable'
}

interface TileProps {
  label: string
  value: number | null // null = skeleton (no review yet)
  format: (n: number) => string
  sub?: string
  tone?: string
  open?: { aria: string; onOpen: () => void }
  active?: boolean // the drawer is open on this tile's source: 2 px accent underline
}

function Tile({ label, value, format, sub, tone, open, active }: TileProps) {
  // @container: the value scales with its tile (12cqi), so 13 Fira Code chars (0.6em each) fit at any width.
  const shell = '@container kpi-tile relative flex w-full min-w-0 flex-col gap-1 px-3 first:pl-0 text-left'
  const body = (
    <>
      <span className="text-xs tracking-wide text-fg-muted uppercase">{label}</span>
      {value === null ? (
        <span aria-hidden className="h-9 w-full max-w-32 rounded-md bg-card-2" />
      ) : (
        <span
          className="num whitespace-nowrap text-[clamp(12px,12cqi,28px)] font-semibold leading-none text-fg"
          aria-hidden={open ? true : undefined}
        >
          <CountUp value={value} format={format} />
        </span>
      )}
      {/* one line where tiles are wide (stacked < lg); wraps in the narrow 8-col lg strip instead of overlapping the next tile */}
      {sub && <span className={`num max-lg:whitespace-nowrap text-sm ${tone ?? 'text-fg-muted'}`}>{sub}</span>}
      {active && <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" />}
    </>
  )
  if (open) {
    return (
      <button type="button" onClick={open.onOpen} aria-label={open.aria} className={`${shell} hover:bg-[rgba(255,255,255,0.03)]`}>
        {body}
      </button>
    )
  }
  return <div className={shell}>{body}</div>
}

// Five engine figures: expense budget, actual, variance, exceptions, revenue variance. Only the
// exceptions tile opens sources (its first exception); totals have no drawer.
export function KpiStrip() {
  const review = useStore((s) => s.review)
  const status = useStore((s) => s.status)
  const drawerMetric = useStore((s) => s.drawerMetric)
  const cur = review?.currency ?? ''
  const sum = review?.summary
  const revenue = sum?.by_line_type.revenue
  const expenseRule = review?.rules_applied.find((r) => r.applies_to === 'expense')
  const revenueRule = review?.rules_applied.find((r) => r.applies_to === 'revenue')
  const first = review?.exceptions[0]
  const moneyFmt = (n: number) => money(n, cur)
  const signedFmt = (n: number) => money(n, cur, { signed: true })
  const varSub = (v: number, vp: number | null, rule: RuleApplied | undefined) => {
    const fav = favOf(v, rule)
    return { sub: `${arrow(v)} ${fav ? `${favLabel(fav)} · ` : ''}${pct(vp, { signed: true })}`, tone: fav ? TONE[fav] : undefined }
  }

  if (!review || !sum) {
    const waiting = status === 'working'
    return (
      <div className="grid grid-cols-2 gap-y-4 md:grid-cols-5 md:gap-y-0" role="group" aria-label="Key figures" aria-busy={waiting || undefined}>
        {['Expense budget', 'Expense actual', 'Expense variance', 'Exceptions', 'Revenue variance'].map((l) => (
          <Tile key={l} label={l} value={null} format={String} />
        ))}
      </div>
    )
  }

  const exp = varSub(sum.total_variance, sum.total_variance_percent, expenseRule)
  const rev = revenue ? varSub(revenue.variance, revenue.variance_percent, revenueRule) : null

  return (
    <div className="grid grid-cols-2 gap-y-4 md:grid-cols-5 md:gap-y-0" role="group" aria-label="Key figures">
      <Tile label="Expense budget" value={sum.total_budget} format={moneyFmt} />
      <Tile label="Expense actual" value={sum.total_actual} format={moneyFmt} />
      <Tile label="Expense variance" value={sum.total_variance} format={signedFmt} sub={exp.sub} tone={exp.tone} />
      <Tile
        label="Exceptions"
        value={sum.exceptions_count}
        format={(n) => String(Math.round(n))}
        sub={`of ${sum.rows_count} lines`}
        active={first !== undefined && drawerMetric === first}
        open={
          first
            ? {
                aria: `Exceptions ${sum.exceptions_count}, of ${sum.rows_count} lines. Open sources.`,
                onOpen: () => void openDetails(first),
              }
            : undefined
        }
      />
      {revenue && rev && (
        <Tile label="Revenue variance" value={revenue.variance} format={signedFmt} sub={rev.sub} tone={rev.tone} />
      )}
    </div>
  )
}
