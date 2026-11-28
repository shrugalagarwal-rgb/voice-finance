import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { scaleBand, scaleLinear } from 'd3-scale'
import type { ScaleBand, ScaleLinear } from 'd3-scale'
import { motion, useReducedMotion } from 'motion/react'
import { openDetails } from '@/lib/api'
import { arrow, bn, fmtPct, money, segmentMetric } from '@/lib/format'
import { useStore } from '@/lib/store'
import type { BridgeStep } from '@/lib/types'

type Dir = 'up' | 'down' | 'flat'

interface Bar {
  label: string
  metric: string
  isTotal: boolean
  value: number // total level, or signed change for a delta
  from: number
  to: number // running total after this bar
  dir: Dir
}

interface Geo {
  x: ScaleBand<number>
  y: ScaleLinear<number, number>
  left: number
  right: number
  top: number
  bottom: number
}

const TOP = 28 // room for value labels above the tallest bar
const BOTTOM = 40 // room for x labels
const SIDE = 8
const GUIDE_GUTTER = 112 // right gutter for the "Guidance 45.0" label
const CHAR_PX = 7 // approximate advance of 12px Fira Code
const GHOST = [0.5, 0.58, 0.62, 0.56, 0.6, 0.52, 0.64] // placeholder bar heights (fraction of plot)
const GROW = 0.24 // seconds per bar
const STAGGER_MAX = 0.06 // seconds between bar starts
const ALL_DONE = 0.6 // every bar has finished by this many seconds, for any bar count

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi))

function buildBars(steps: BridgeStep[]): Bar[] {
  let run = 0
  return steps.map((s) => {
    const v = Number(s.value)
    const isTotal = s.kind === 'total'
    const from = isTotal ? 0 : run
    run = isTotal ? v : run + v
    const dir: Dir = isTotal || v === 0 ? 'flat' : v > 0 ? 'up' : 'down'
    return { label: s.label, metric: isTotal ? 'revenue' : segmentMetric(s.label), isTotal, value: v, from, to: run, dir }
  })
}

// Y domain: a nice minimum below the lowest running value, so the axis need not start at zero.
function layout(bars: Bar[], guide: number | null, w: number, h: number): Geo {
  const levels = bars.flatMap((b) => (b.isTotal ? [b.value] : [b.from, b.to]))
  if (guide !== null) levels.push(guide)
  const lo = levels.length ? Math.min(...levels) : 0
  const hi = levels.length ? Math.max(...levels) : 1
  const span = hi - lo || Math.abs(hi) * 0.1 || 1
  const bottom = h - BOTTOM
  const y = scaleLinear()
    .domain([lo - span * 0.5, hi + span * 0.15])
    .nice()
    .range([bottom, TOP])
  const count = bars.length || GHOST.length
  const x = scaleBand<number>()
    .domain(Array.from({ length: count }, (_, i) => i))
    .range([SIDE, w - SIDE - (guide === null ? 0 : GUIDE_GUTTER)])
    .padding(0.3)
  return { x, y, left: SIDE, right: w - SIDE - (guide === null ? 0 : GUIDE_GUTTER), top: TOP, bottom }
}

const barTop = (b: Bar, g: Geo) => g.y(b.isTotal ? b.value : Math.max(b.from, b.to))

function barLabel(b: Bar): string {
  if (b.isTotal) return `${b.label} total ${money(b.value)}`
  if (b.dir === 'flat') return `${b.label}, no change`
  return `${b.label}, ${b.dir} ${money(Math.abs(b.value))}`
}

function emptyMessage(hasReview: boolean, status: string): string | null {
  if (hasReview) return null
  if (status === 'error') return 'Chart unavailable. Retry from the command bar.'
  if (status === 'working') return null
  return 'Say “Compare Q3 with Q2” to build the bridge.'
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
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [hover, setHover] = useState<number | null>(null)
  const [focus, setFocus] = useState<number | null>(null)
  const [tipBox, setTipBox] = useState({ w: 0, h: 0 })
  const tip = focus ?? hover // keyboard focus wins, so a mouse-leave never hides it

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

  // Measure the tooltip before paint so it can be clamped inside the card; the guard stops update loops.
  useLayoutEffect(() => {
    const el = tipEl.current
    if (el && (el.offsetWidth !== tipBox.w || el.offsetHeight !== tipBox.h)) {
      setTipBox({ w: el.offsetWidth, h: el.offsetHeight })
    }
  }, [tip, review, size, tipBox])

  const bars = review ? buildBars(review.bridge) : []
  const guideVariance = review?.vs_guidance.find((v) => v.metric === 'revenue')
  const guide = guideVariance ? Number(guideVariance.base.value) : null
  const base = bars[0]?.value ?? 0
  const share = (b: Bar) => fmtPct(base ? String((b.value / base) * 100) : null, !b.isTotal)
  const title = review ? `Revenue bridge · ${review.q_base} → ${review.q_actual}` : 'Revenue bridge'
  const geo = size.w > 0 && size.h > 0 ? layout(bars, guide, size.w, size.h) : null
  const message = emptyMessage(review !== null, status)
  const working = status === 'working'
  const stagger = bars.length > 1 ? Math.min(STAGGER_MAX, (ALL_DONE - GROW) / (bars.length - 1)) : 0

  const at = (g: Geo, i: number) => g.x(i) ?? 0

  const tipBar = geo && tip !== null ? bars[tip] : undefined
  const tipPos =
    geo && tipBar && tip !== null
      ? {
          left: clamp(at(geo, tip) + geo.x.bandwidth() / 2 - tipBox.w / 2, 0, size.w - tipBox.w),
          top: clamp(barTop(tipBar, geo) - tipBox.h - 6, 0, size.h - tipBox.h),
        }
      : null

  return (
    <section className="flex h-full w-full min-h-0 flex-col rounded-lg border border-border bg-card p-4">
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
                  const h = f * (geo.bottom - geo.top)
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

            {review && (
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

                {guide !== null && (
                  <g aria-hidden="true">
                    <line
                      x1={geo.left}
                      x2={geo.right + GUIDE_GUTTER - SIDE}
                      y1={geo.y(guide)}
                      y2={geo.y(guide)}
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                      style={{ stroke: 'var(--guide)' }}
                    />
                    <text x={geo.right + 6} y={geo.y(guide) + 4} fontSize={12} style={{ fill: 'var(--guide)' }}>
                      Guidance {bn(guide, false)}
                    </text>
                  </g>
                )}

                {bars.map((b, i) => {
                  const bw = geo.x.bandwidth()
                  const xi = at(geo, i)
                  const yTop = barTop(b, geo)
                  const yBot = b.isTotal ? geo.bottom : geo.y(Math.min(b.from, b.to))
                  const r = { x: xi, y: yTop, w: bw, h: Math.max(2, yBot - yTop) }
                  const linked = drawerMetric === b.metric
                  const focused = focus === i
                  const fill = b.isTotal ? 'var(--total)' : b.dir === 'down' ? 'var(--down)' : 'var(--up)'
                  const labelFill = b.dir === 'down' ? 'var(--down)' : b.dir === 'up' ? 'var(--up)' : 'var(--fg)'
                  const short = fit(b.label, geo.x.step())
                  // Grow from the baseline: up and total bars from their bottom edge, down deltas from their top edge.
                  const growUp = b.isTotal || b.dir !== 'down'
                  const open = () => void openDetails(b.metric)
                  return (
                    <g
                      key={i}
                      role="button"
                      tabIndex={0}
                      aria-label={barLabel(b)}
                      aria-describedby={`${id}-d${i}`}
                      className="cursor-pointer"
                      onClick={open}
                      onKeyDown={(e: KeyboardEvent<SVGGElement>) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          open()
                        }
                      }}
                      onFocus={() => {
                        select(b.metric)
                        setFocus(i)
                      }}
                      onBlur={() => setFocus(null)}
                      onMouseEnter={() => {
                        select(b.metric)
                        setHover(i)
                      }}
                      onMouseLeave={() => setHover(null)}
                    >
                      <motion.rect
                        x={r.x}
                        width={r.w}
                        strokeWidth={2}
                        initial={reduce ? false : { y: growUp ? r.y + r.h : r.y, height: 0 }}
                        animate={{ y: r.y, height: r.h }}
                        transition={{ duration: GROW, ease: 'easeOut', delay: i * stagger }}
                        style={{
                          fill,
                          stroke: linked || focused ? 'var(--ring)' : 'none',
                        }}
                      />
                      {linked && !reduce && (
                        <motion.rect
                          key={`${review.review_id}-${drawerMetric}`}
                          x={r.x - 3}
                          y={r.y - 3}
                          width={r.w + 6}
                          height={r.h + 6}
                          rx={4}
                          fill="none"
                          strokeWidth={2}
                          initial={{ opacity: 1 }}
                          animate={{ opacity: 0 }}
                          transition={{ duration: 0.4 }}
                          style={{ stroke: 'var(--ring)' }}
                        />
                      )}
                      <text
                        x={xi + bw / 2}
                        y={r.y - 6}
                        textAnchor="middle"
                        fontSize={12}
                        className="num"
                        aria-hidden="true"
                        style={{ fill: labelFill }}
                      >
                        {b.isTotal ? bn(b.value, false) : `${arrow(b.dir)} ${bn(b.value)}`}
                      </text>
                      <text
                        x={xi + bw / 2}
                        y={geo.bottom + 16}
                        textAnchor="middle"
                        fontSize={12}
                        aria-hidden="true"
                        style={{ fill: 'var(--fg-muted)' }}
                      >
                        {short}
                      </text>
                    </g>
                  )
                })}
              </motion.g>
            )}
          </svg>
        )}

        {review && (
          <div className="sr-only">
            {guide !== null && <p>Guidance {money(guide)}</p>}
            {bars.map((b, i) => (
              <p key={i} id={`${id}-d${i}`}>
                {`${b.label}: ${money(b.value, { signed: !b.isTotal })}, ${share(b)} of base revenue`}
              </p>
            ))}
          </div>
        )}

        {tipPos && tipBar && (
          <div
            ref={tipEl}
            aria-hidden="true"
            className="pointer-events-none absolute z-10 whitespace-nowrap rounded-md border border-border bg-card-2 px-2 py-1 text-xs text-fg num"
            style={tipPos}
          >
            <div>{tipBar.label}</div>
            <div>
              {money(tipBar.value, { signed: !tipBar.isTotal })} · {share(tipBar)} of base revenue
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
        <p className="mt-2 text-xs text-fg-muted">Axis starts at {money(geo.y.domain()[0])}</p>
      )}
    </section>
  )
}

// Shorten a bar label to the band width; the full text stays in the bar's aria-label.
function fit(s: string, px: number): string {
  const max = Math.max(3, Math.floor(px / CHAR_PX))
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}
