import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { scaleBand, scaleLinear } from 'd3-scale'
import type { ScaleBand, ScaleLinear } from 'd3-scale'
import { motion, useReducedMotion } from 'motion/react'
import { openDetails } from '@/lib/api'
import { arrow, favLabel, money } from '@/lib/format'
import { useStore } from '@/lib/store'
import type { Favourability, Review, ReviewRow } from '@/lib/types'

// One bar per step. Every value is the engine's (summary.by_department, expense entries); nothing is summed here.
interface Bar {
  label: string // department: engine spelling; totals: "Budget" / "Actual"
  isTotal: boolean
  cents: number // the total, or the department's engine variance
  from: number // scale levels, in currency units
  to: number
  fav: Favourability | null // departments only, engine favourability
  rowKey: string | null // department: its largest |variance| row (drawer target); totals: none
  desc: string // departments: its rows with their variances, for aria-describedby
  note: string // departments with excluded lines, e.g. "1 line excluded"
}

interface Geo {
  x: ScaleBand<number>
  y: ScaleLinear<number, number>
  bottom: number
}

const TOP = 34 // room for two lines of value label above the tallest bar
const SIDE = 8
const CHAR_PX = 7 // approximate advance of 12px Fira Code
const VALUE_PX = 11 // value label size; advance of 11px Fira Code is about 6.6px
const VALUE_CHAR_PX = 6.6
const X_LINE = 14 // x-label line height
const NOTE_LINE = 14 // excluded-lines note under the x labels
const GHOST = [0.5, 0.58, 0.62, 0.56, 0.6, 0.52, 0.64] // placeholder bar heights (fraction of plot)
const GROW = 0.24 // seconds per bar
const STAGGER_MAX = 0.06 // seconds between bar starts
const ALL_DONE = 0.4 // every bar has finished by this many seconds (+ the 60 ms chart reveal stays under 500 ms)

const cents = (v: number) => Math.round(v * 100)
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi))

// Bars come from the engine's expense entries in workbook order; the only arithmetic is the guard, in integer
// cents. On mismatch no bars are drawn and the table below stays the full record.
function buildBridge(review: Review): { bars: Bar[]; reconciles: boolean } {
  const s = review.summary
  const byKey = new Map(review.rows.map((r) => [r.row_key, r]))
  const depts = s.by_department.filter((d) => d.line_type === 'expense')
  const budget = cents(s.total_budget)
  const actual = cents(s.total_actual)
  const sum = depts.reduce((a, d) => a + cents(d.variance), 0)
  const reconciles = sum === cents(s.total_variance) && budget + sum === actual

  const bars: Bar[] = [{ label: 'Budget', isTotal: true, cents: budget, from: 0, to: budget / 100, fav: null, rowKey: null, desc: '', note: '' }]
  let run = budget
  for (const d of depts) {
    const rows = d.row_keys.flatMap((k) => byKey.get(k) ?? [])
    // Drill target: the row with the largest |variance| (a lookup, not a sum). Excluded rows have no variance.
    let top: ReviewRow | undefined
    for (const r of rows) if (r.status !== 'excluded' && r.variance !== null && (!top || Math.abs(r.variance) > Math.abs(top.variance ?? 0))) top = r
    const note = d.rows_excluded > 0 ? `${d.rows_excluded} ${d.rows_excluded === 1 ? 'line' : 'lines'} excluded` : ''
    const rowsDesc = rows
      .map((r) => `${r.category ?? r.row_key} ${r.variance === null ? 'excluded' : money(r.variance, review.currency, { signed: true })}`)
      .join(', ')
    bars.push({
      label: d.department,
      isTotal: false,
      cents: cents(d.variance),
      from: run / 100,
      to: (run + cents(d.variance)) / 100,
      fav: d.favourability,
      rowKey: top?.row_key ?? null, // all-excluded department: no drill target
      desc: note ? `${rowsDesc} (${note})` : rowsDesc,
      note,
    })
    run += cents(d.variance)
  }
  bars.push({ label: 'Actual', isTotal: true, cents: actual, from: 0, to: actual / 100, fav: null, rowKey: null, desc: '', note: '' })
  return { bars, reconciles }
}

// The axis starts at zero (or lower, for negative levels) so totals read as real bars. The bottom margin is
// measured from the wrapped x labels and the excluded note, not a constant.
function layout(levels: number[], labels: string[], hasNote: boolean, w: number, h: number): Geo {
  const x = scaleBand<number>()
    .domain(labels.map((_, i) => i))
    .range([SIDE, w - SIDE])
    .padding(0.3)
  const lines = Math.max(1, ...labels.map((l) => wrap(l, x.step()).length))
  const bottom = h - (16 + X_LINE * (lines - 1) + (hasNote ? NOTE_LINE : 0) + 6)
  // Floating floor (§15: caption it): from zero, 3–38k deltas on a 410k scale become 2 px slivers.
  const min = Math.min(...levels)
  const hi = Math.max(0, ...levels)
  const lo = min > 0 ? Math.max(0, min - (hi - min) * 0.6) : min
  const y = scaleLinear()
    .domain([lo, hi + (hi - lo) * 0.08])
    .nice()
    .range([bottom, TOP])
  return { x, y, bottom }
}

const FILL: Record<string, string> = { up: 'var(--up)', down: 'var(--down)', flat: 'var(--total)' }
const LABEL: Record<string, string> = { up: 'var(--up)', down: 'var(--down-fg)', flat: 'var(--fg-muted)' }
const dirOf = (fav: Favourability | null) => (fav === 'unfavourable' ? 'down' : fav === 'favourable' ? 'up' : 'flat')

// Top corners rounded (6 px), bottom square on the baseline. A path, not a rect: rect rx would round the base too.
function barPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(6, w / 2, h)
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`
}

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
              bars.map((b) => b.label),
              bars.some((b) => b.note !== ''),
              size.w,
              size.h,
            )
          : null
        : layout([0, 1], GHOST.map(() => ''), false, size.w, size.h)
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
    <section aria-busy={working || undefined} className="flex h-full w-full min-h-0 flex-col">

      <h2 className="text-sm font-medium text-fg">{title}</h2>
      {/* lg: a fixed responsive height (260 to 380 px, 34vh), so the rail never stretches the chart. */}
      <div ref={boxRef} className="relative mt-4 min-h-0 flex-1 lg:h-[clamp(260px,34vh,380px)] lg:flex-none">
        {geo && (
          <svg
            width={size.w}
            height={size.h}
            style={{ width: size.w, height: size.h }}
            className="absolute left-0 top-0 overflow-visible"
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
                {geo.y.ticks(4).map((t) => (
                  <line
                    key={`g${t}`}
                    x1={0}
                    x2={size.w}
                    y1={geo.y(t)}
                    y2={geo.y(t)}
                    strokeWidth={1}
                    style={{ stroke: 'rgba(255,255,255,0.04)' }}
                  />
                ))}

                {bars.slice(0, -1).map((b, i) => (
                  <line
                    key={`c${i}`}
                    x1={at(geo, i) + geo.x.bandwidth()}
                    x2={at(geo, i + 1)}
                    y1={geo.y(b.to)}
                    y2={geo.y(b.to)}
                    strokeWidth={1}
                    strokeDasharray="2 3"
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
                  // Too wide for the band: split before the last word so the amount stays whole. The full text stays in the name.
                  const parts = valueText.split(' ')
                  const valueLines = valueText.length * VALUE_CHAR_PX > bw && parts.length > 1 ? [parts.slice(0, -1).join(' '), parts[parts.length - 1]] : [valueText]
                  const visual = (
                    <>
                      {/* Grows by scaleY from its baseline (transform only). */}
                      <motion.g
                        initial={reduce ? false : { scaleY: 0 }}
                        animate={{ scaleY: 1 }}
                        transition={reduce ? { duration: 0 } : { duration: GROW, ease: 'easeOut', delay: i * stagger }}
                        style={{ originX: 0.5, originY: 1 }}
                      >
                        <path
                          d={barPath(xi, yTop, bw, h)}
                          strokeWidth={2}
                          style={{
                            fill: b.isTotal ? 'var(--total)' : neutral ? 'var(--card-2)' : FILL[dir],
                            stroke: linked || ring === i ? 'var(--ring)' : neutral ? 'var(--border)' : 'none',
                          }}
                        />
                        {/* 1 px lighter top edge. */}
                        <line
                          x1={xi + Math.min(6, bw / 2)}
                          x2={xi + bw - Math.min(6, bw / 2)}
                          y1={yTop + 0.5}
                          y2={yTop + 0.5}
                          strokeWidth={1}
                          style={{ stroke: 'rgba(255,255,255,0.25)' }}
                        />
                      </motion.g>
                      <text
                        x={xi + bw / 2}
                        y={geo.bottom + 16}
                        textAnchor="middle"
                        fontSize={12}
                        aria-hidden="true"
                        style={{ fill: 'var(--fg-muted)' }}
                      >
                        {lines.map((t, k) => (
                          <tspan key={k} x={xi + bw / 2} dy={k === 0 ? 0 : X_LINE}>
                            {t}
                          </tspan>
                        ))}
                        {b.note && (
                          <tspan x={xi + bw / 2} dy={NOTE_LINE} fontSize={11} style={{ fill: 'var(--fg-muted)' }}>
                            {`(${b.note})`}
                          </tspan>
                        )}
                      </text>
                      <text
                        x={xi + bw / 2}
                        y={yTop - 6 - (valueLines.length - 1) * 13}
                        textAnchor="middle"
                        fontSize={VALUE_PX}
                        className="num"
                        aria-hidden="true"
                        style={{ fill: b.isTotal ? 'var(--fg)' : LABEL[neutral ? 'flat' : dir] }}
                      >
                        {valueLines.map((t, k) => (
                          <tspan key={k} x={xi + bw / 2} dy={k === 0 ? 0 : 13}>
                            {t}
                          </tspan>
                        ))}
                      </text>
                    </>
                  )

                  // Totals are not controls: no tab stop, no drawer. A department with no row to open is not one either.
                  if (b.isTotal || b.rowKey === null) {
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
          Department bars and totals come from the engine.
          {geo.y.domain()[0] > 0 && ` Axis starts at ${money(geo.y.domain()[0], review.currency)}.`}
        </p>
      )}
    </section>
  )
}
