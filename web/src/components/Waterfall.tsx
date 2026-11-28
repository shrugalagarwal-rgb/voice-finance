import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { scaleBand, scaleLinear } from 'd3-scale'
import type { ScaleBand, ScaleLinear } from 'd3-scale'
import { motion, useReducedMotion } from 'motion/react'
import { openDetails } from '@/lib/api'
import { arrow, favLabel, money } from '@/lib/format'
import { useStore } from '@/lib/store'
import type { Favourability, Review, ReviewRow, RuleApplied } from '@/lib/types'

// One bar per step. Totals are the engine's; department deltas are the one UI aggregation (integer cents).
interface Bar {
  label: string // department: first-seen spelling; totals: "Budget" / "Actual"
  isTotal: boolean
  cents: number // the total, or the department's summed variance
  from: number // scale levels, in currency units
  to: number
  fav: Favourability | null // departments only, under the expense rule
  rowKey: string | null // department: its largest |variance| row (drawer target); totals: none
  desc: string // departments: included rows with their engine variances, for aria-describedby
}

interface Group {
  label: string
  sum: number
  top: ReviewRow
  topAbs: number
  descs: string[]
}

interface Geo {
  x: ScaleBand<number>
  y: ScaleLinear<number, number>
  bottom: number
}

const TOP = 28 // room for value labels above the tallest bar
const BOTTOM = 52 // room for up to three lines of x label
const SIDE = 8
const CHAR_PX = 7 // approximate advance of 12px Fira Code
const GHOST = [0.5, 0.58, 0.62, 0.56, 0.6, 0.52, 0.64] // placeholder bar heights (fraction of plot)
const GROW = 0.24 // seconds per bar
const STAGGER_MAX = 0.06 // seconds between bar starts
const ALL_DONE = 0.6 // every bar has finished by this many seconds, for any bar count

// The engine rule says which direction is unfavourable; same helper as KpiTile (kept local so neither file exports a non-component).
function favOf(v: number, rule: RuleApplied | undefined): Favourability | null {
  if (!rule) return null
  if (v === 0) return 'on_budget'
  const bad = rule.unfavourable_when === 'positive' ? v > 0 : v < 0
  return bad ? 'unfavourable' : 'favourable'
}

const cents = (v: number) => Math.round(v * 100)
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi))

// Sums expense rows by department and checks the bridge against the engine totals. Excluded rows and
// null variances are already out of the engine totals, so they stay out of the sums. Any mismatch
// means no bars are drawn; the table below stays the full record.
function buildBridge(review: Review): { bars: Bar[]; reconciles: boolean } {
  const s = review.summary
  const rule = review.rules_applied.find((r) => r.applies_to === 'expense')
  const groups = new Map<string, Group>()
  for (const r of review.rows) {
    if (r.line_type !== 'expense' || r.status === 'excluded' || r.variance === null) continue
    const v = cents(r.variance)
    const label = r.department?.trim() || r.row_key
    const key = label.toLowerCase()
    const desc = `${r.category ?? r.row_key} ${money(r.variance, review.currency, { signed: true })}`
    const g = groups.get(key)
    if (!g) groups.set(key, { label, sum: v, top: r, topAbs: Math.abs(v), descs: [desc] })
    else {
      g.sum += v
      g.descs.push(desc)
      if (Math.abs(v) > g.topAbs) {
        g.top = r
        g.topAbs = Math.abs(v)
      }
    }
  }

  const budget = cents(s.total_budget)
  const actual = cents(s.total_actual)
  const sum = [...groups.values()].reduce((a, g) => a + g.sum, 0)
  const reconciles = sum === cents(s.total_variance) && budget + sum === actual

  const bars: Bar[] = [{ label: 'Budget', isTotal: true, cents: budget, from: 0, to: budget / 100, fav: null, rowKey: null, desc: '' }]
  let run = budget
  for (const g of groups.values()) {
    const next = run + g.sum
    bars.push({
      label: g.label,
      isTotal: false,
      cents: g.sum,
      from: run / 100,
      to: next / 100,
      fav: favOf(g.sum / 100, rule),
      rowKey: g.top.row_key,
      desc: g.descs.join(', '),
    })
    run = next
  }
  bars.push({ label: 'Actual', isTotal: true, cents: actual, from: 0, to: actual / 100, fav: null, rowKey: null, desc: '' })
  return { bars, reconciles }
}

// Y domain starts a little below the lowest level, so the axis need not start at zero.
function layout(levels: number[], count: number, w: number, h: number): Geo {
  const lo = Math.min(...levels)
  const hi = Math.max(...levels)
  const span = hi - lo || Math.abs(hi) * 0.1 || 1
  const bottom = h - BOTTOM
  const y = scaleLinear()
    .domain([lo - span * 0.5, hi + span * 0.15])
    .nice()
    .range([bottom, TOP])
  const x = scaleBand<number>()
    .domain(Array.from({ length: count }, (_, i) => i))
    .range([SIDE, w - SIDE])
    .padding(0.3)
  return { x, y, bottom }
}

const FILL: Record<string, string> = { up: 'var(--up)', down: 'var(--down)', flat: 'var(--total)' }
const LABEL: Record<string, string> = { up: 'var(--up)', down: 'var(--down-fg)', flat: 'var(--fg-muted)' }
const dirOf = (fav: Favourability | null) => (fav === 'unfavourable' ? 'down' : fav === 'favourable' ? 'up' : 'flat')

function emptyMessage(status: string): string | null {
  if (status === 'error') return 'Chart unavailable. Retry from the command bar.'
  if (status === 'working') return null
  return 'Say “Run our Q3 review” to build the bridge.'
}

// The full label, wrapped onto lines that fit its band. Never truncated: the visible text is the accessible name's start.
function wrap(s: string, px: number): string[] {
  const max = Math.max(4, Math.floor(px / CHAR_PX))
  const lines: string[] = []
  let line = ''
  for (const w of s.split(' ')) {
    const next = line ? `${line} ${w}` : w
    if (next.length > max && line) {
      lines.push(line)
      line = w
    } else line = next
  }
  lines.push(line)
  return lines
}

export function Waterfall() {
  const review = useStore((s) => s.review)
  const status = useStore((s) => s.status)
  const drawerMetric = useStore((s) => s.drawerMetric)
  const select = useStore((s) => s.select)
  const reduce = useReducedMotion() ?? false
  const id = useId()
  const boxRef = useRef<HTMLDivElement>(null)
  const tipEl = useRef<HTMLDivElement>(null)
  const warned = useRef(false)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [hover, setHover] = useState<number | null>(null)
  const [focus, setFocus] = useState<number | null>(null)
  const [ring, setRing] = useState<number | null>(null) // focus ring: keyboard focus only (:focus-visible)
  const [tipBox, setTipBox] = useState({ w: 0, h: 0 })
  const tip = focus ?? hover // keyboard focus wins, so a mouse-leave never hides it

  const cur = review?.currency ?? ''
  const bridge = review ? buildBridge(review) : null
  const bars = bridge?.bars ?? []
  const reconciles = bridge?.reconciles ?? true
  const working = status === 'working'
  const stagger = bars.length > 1 ? Math.min(STAGGER_MAX, (ALL_DONE - GROW) / (bars.length - 1)) : 0

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      if (r) setSize({ w: r.width, h: r.height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (review && !reconciles && !warned.current) {
      warned.current = true
      console.warn('Waterfall: department bars do not reconcile with the engine totals; bars not drawn.')
    }
  }, [review, reconciles])

  // Measure the tooltip before paint so it can be clamped inside the card; the guard stops update loops.
  useLayoutEffect(() => {
    const el = tipEl.current
    if (el && (el.offsetWidth !== tipBox.w || el.offsetHeight !== tipBox.h)) {
      setTipBox({ w: el.offsetWidth, h: el.offsetHeight })
    }
  }, [tip, review, size, tipBox])

  const hasSize = size.w > 0 && size.h > 0
  const geo =
    !hasSize
      ? null
      : review
        ? reconciles
          ? layout(
              bars.flatMap((b) => (b.isTotal ? [b.to] : [b.from, b.to])),
              bars.length,
              size.w,
              size.h,
            )
          : null
        : layout([0, 1], GHOST.length, size.w, size.h)
  const message = review ? (reconciles ? null : "Bridge doesn't reconcile with the engine total; see the table.") : emptyMessage(status)

  const at = (g: Geo, i: number) => g.x(i) ?? 0
  const barTop = (b: Bar, g: Geo) => g.y(Math.max(b.from, b.to))
  const signed = (c: number) => money(c / 100, cur, { signed: true })

  const tipBar = geo && review && tip !== null ? bars[tip] : undefined
  const tipPos =
    geo && tipBar && tip !== null
      ? {
          left: clamp(at(geo, tip) + geo.x.bandwidth() / 2 - tipBox.w / 2, 0, size.w - tipBox.w),
          top: clamp(barTop(tipBar, geo) - tipBox.h - 6, 0, size.h - tipBox.h),
        }
      : null

  const title = review ? `Expense budget to actual · ${review.period}` : 'Expense bridge'

  return (
    <section
      aria-busy={working || undefined}
      className="flex h-full w-full min-h-0 flex-col rounded-lg border border-border bg-card p-4"
    >
      <h2 className="text-sm font-medium text-fg">{title}</h2>
      <div ref={boxRef} className="relative mt-3 min-h-0 flex-1">
        {geo && (
          <svg
            className="absolute inset-0 h-full w-full overflow-visible"
            viewBox={`0 0 ${size.w} ${size.h}`}
            role="group"
            aria-labelledby={`${id}-t`}
          >
            <title id={`${id}-t`}>{title}</title>

            {!review && (
              <motion.g
                animate={working && !reduce ? { opacity: [0.4, 0.9, 0.4] } : undefined}
                transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
              >
                {GHOST.map((f, i) => {
                  const h = f * (geo.bottom - TOP)
                  return (
                    <rect
                      key={i}
                      x={at(geo, i)}
                      y={geo.bottom - h}
                      width={geo.x.bandwidth()}
                      height={h}
                      rx={3}
                      style={{ fill: 'var(--card-2)' }}
                    />
                  )
                })}
              </motion.g>
            )}

            {review && reconciles && (
              <motion.g key={review.review_id}>
                {bars.slice(0, -1).map((b, i) => (
                  <line
                    key={`c${i}`}
                    x1={at(geo, i) + geo.x.bandwidth()}
                    x2={at(geo, i + 1)}
                    y1={geo.y(b.to)}
                    y2={geo.y(b.to)}
                    strokeWidth={1}
                    opacity={0.6}
                    style={{ stroke: 'var(--fg-muted)' }}
                  />
                ))}

                {bars.map((b, i) => {
                  const bw = geo.x.bandwidth()
                  const xi = at(geo, i)
                  const yTop = barTop(b, geo)
                  const yBot = b.isTotal ? geo.bottom : geo.y(Math.min(b.from, b.to))
                  const h = Math.max(2, yBot - yTop)
                  const neutral = !b.isTotal && b.cents === 0 // zero-sum department: not a total, not a movement
                  const dir = b.isTotal ? 'flat' : dirOf(b.fav)
                  const linked = b.rowKey !== null && drawerMetric === b.rowKey
                  const lines = wrap(b.label, geo.x.step())
                  const valueText = b.isTotal ? money(b.cents / 100, cur) : neutral ? 'On budget' : `${arrow(b.cents)} ${signed(b.cents)}`
                  const visual = (
                    <>
                      <motion.rect
                        x={xi}
                        width={bw}
                        strokeWidth={2}
                        initial={reduce ? false : { y: yBot, height: 0 }}
                        animate={{ y: yTop, height: h }}
                        transition={reduce ? { duration: 0 } : { duration: GROW, ease: 'easeOut', delay: i * stagger }}
                        style={{
                          fill: b.isTotal ? 'var(--total)' : neutral ? 'var(--card-2)' : FILL[dir],
                          stroke: linked || ring === i ? 'var(--ring)' : neutral ? 'var(--border)' : 'none',
                        }}
                      />
                      <text
                        x={xi + bw / 2}
                        y={geo.bottom + 16}
                        textAnchor="middle"
                        fontSize={12}
                        aria-hidden="true"
                        style={{ fill: 'var(--fg-muted)' }}
                      >
                        {lines.map((t, k) => (
                          <tspan key={k} x={xi + bw / 2} dy={k === 0 ? 0 : 14}>
                            {t}
                          </tspan>
                        ))}
                      </text>
                      <text
                        x={xi + bw / 2}
                        y={yTop - 6}
                        textAnchor="middle"
                        fontSize={12}
                        className="num"
                        aria-hidden="true"
                        style={{ fill: b.isTotal ? 'var(--fg)' : LABEL[neutral ? 'flat' : dir] }}
                      >
                        {valueText}
                      </text>
                    </>
                  )

                  // Totals are not controls: no tab stop, no drawer.
                  if (b.isTotal) {
                    return (
                      <g
                        key={i}
                        role="img"
                        aria-label={`${b.label} ${money(b.cents / 100, cur)}`}
                        onMouseEnter={() => setHover(i)}
                        onMouseLeave={() => setHover(null)}
                      >
                        {visual}
                      </g>
                    )
                  }

                  const open = () => void openDetails(b.rowKey as string)
                  // Name: visible department, then the value label as shown, then favourability (omitted when on budget).
                  const fav = b.fav && !neutral ? `, ${favLabel(b.fav).toLowerCase()}` : ''
                  return (
                    <g
                      key={i}
                      role="button"
                      tabIndex={0}
                      aria-label={`${b.label} ${valueText}${fav}. Open sources.`}
                      aria-describedby={`${id}-d${i}`}
                      className="cursor-pointer"
                      style={{ outline: 'none' }}
                      onClick={open}
                      onKeyDown={(e: KeyboardEvent<SVGGElement>) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          open()
                        }
                      }}
                      onFocus={(e) => {
                        select(b.rowKey)
                        setFocus(i)
                        setRing(e.currentTarget.matches(':focus-visible') ? i : null)
                      }}
                      onBlur={() => {
                        setFocus(null)
                        setRing(null)
                      }}
                      onMouseEnter={() => {
                        select(b.rowKey)
                        setHover(i)
                      }}
                      onMouseLeave={() => setHover(null)}
                    >
                      {visual}
                    </g>
                  )
                })}
              </motion.g>
            )}
          </svg>
        )}

        {review && geo && reconciles &&
          bars.map((b, i) =>
            b.isTotal ? null : (
              <span key={i} id={`${id}-d${i}`} className="sr-only">
                {b.desc}
              </span>
            ),
          )}

        {review && geo && tipPos && tipBar && (
          <div
            ref={tipEl}
            aria-hidden="true"
            className="pointer-events-none absolute z-10 whitespace-nowrap rounded-md border border-border bg-card-2 px-2 py-1 text-xs text-fg num"
            style={tipPos}
          >
            <div>{tipBar.label}</div>
            <div>
              {tipBar.isTotal ? money(tipBar.cents / 100, cur) : signed(tipBar.cents)}
              {tipBar.fav ? ` · ${favLabel(tipBar.fav)}` : ''}
            </div>
          </div>
        )}

        {message && (
          <p className="absolute inset-0 flex items-center justify-center px-4 text-center text-sm text-fg-muted">
            {message}
          </p>
        )}
      </div>

      {review && geo && (
        <p className="mt-2 text-xs text-fg-muted">
          Department bars sum engine row variances; totals are the engine&apos;s. Axis starts at{' '}
          {money(geo.y.domain()[0], cur)}.
        </p>
      )}
    </section>
  )
}
