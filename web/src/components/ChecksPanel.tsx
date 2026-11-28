import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { AlertTriangle, Info, X } from 'lucide-react'
import { openDetails } from '@/lib/api'
import { useStore } from '@/lib/store'
import { arrow, favLabel, money, pct, rowLabel, ruleLine } from '@/lib/format'
import type { EngineWarning, Favourability, ReviewRow } from '@/lib/types'

const STEP_S = 0.08

const FAV_CLASS: Record<Favourability, string> = {
  favourable: 'text-up',
  unfavourable: 'text-down-fg',
  on_budget: 'text-fg-muted',
}

const SEV_WORD: Record<EngineWarning['severity'], string> = { error: 'Error', warning: 'Warning', info: 'Note' }

// Outline, not box-shadow: forced-colors mode drops shadows but keeps outlines.
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:ring-2 focus-visible:ring-ring'

// True while the scroll container's content is taller than its box (re-checked each render and on resize).
function useOverflows(ref: RefObject<HTMLElement | null>): boolean {
  const [over, setOver] = useState(false)
  useEffect(() => {
    const check = () => setOver(ref.current !== null && ref.current.scrollHeight > ref.current.clientHeight)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  })
  return over
}

// One list item that fades in, STEP_S after the previous one. Reduced motion: instant.
// seg: the connector from this marker down to the next one, so the line stops at the last marker.
function Tick({ i, reduce, seg, children }: { i: number; reduce: boolean | null; seg?: boolean; children: ReactNode }) {
  return (
    <motion.li
      className="relative flex gap-3 pb-3 last:pb-0"
      initial={reduce ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: reduce ? 0 : i * STEP_S, duration: reduce ? 0 : 0.2, ease: 'easeOut' }}
    >
      {seg && (
        <span
          aria-hidden
          className="rail-fill absolute top-[18px] bottom-0 left-[7.5px] w-px bg-[rgba(255,255,255,0.06)]"
          style={{ animationDelay: `${i * STEP_S * 1000}ms` }}
        />
      )}
      {children}
    </motion.li>
  )
}

// Marker column: a 16 px slot so the connecting hairline lines up with every item.
const MARK = 'relative z-10 mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-bg'

// Busy (a review or details request is running): stays focusable, ignores activation, dimmed.
function ExceptionItem({
  row,
  currency,
  selected,
  busy,
}: {
  row: ReviewRow
  currency: string
  selected: boolean
  busy: boolean
}) {
  const signed = row.variance === null ? '—' : money(row.variance, currency, { signed: true })
  return (
    <button
      type="button"
      aria-disabled={busy ? 'true' : undefined}
      onClick={() => {
        if (!busy) void openDetails(row.row_key)
      }}
      className={`block w-full min-w-0 rounded-md px-2 py-1 text-left ${FOCUS} ${busy ? 'opacity-50' : 'hover:bg-[rgba(255,255,255,0.03)]'} ${selected ? 'bg-card-2' : ''}`}
    >
      <span className="block truncate text-fg">{rowLabel(row)}</span>
      <span className="num block text-fg">
        {arrow(row.variance)} {signed}
      </span>
      <span className="block">
        <span className={row.favourability ? FAV_CLASS[row.favourability] : 'text-fg-muted'}>
          {favLabel(row.favourability)}
        </span>{' '}
        <span className="num text-fg-muted">{pct(row.variance_percent, { signed: true })}</span>
      </span>
      {row.exception_reason && <span className="num mt-1 block text-xs text-fg-muted">{row.exception_reason}</span>}
      <span className="sr-only">. Open sources.</span>
    </button>
  )
}

function WarningItem({ w }: { w: EngineWarning }) {
  const icon =
    w.severity === 'error' ? (
      <X className="size-4 text-down-fg" aria-hidden />
    ) : w.severity === 'warning' ? (
      <AlertTriangle className="size-4 text-manual" aria-hidden />
    ) : (
      <Info className="size-4 text-fg-muted" aria-hidden />
    )
  // Sheet and row are independent: "Q3 Actuals, row 7", "row 7", or "Q3 Actuals".
  const at = [w.sheet, w.row !== null ? `row ${w.row}` : null].filter(Boolean).join(', ')
  return (
    <>
      <span className={MARK}>{icon}</span>
      <span className="min-w-0 pt-0.5">
        <span className="block text-xs font-medium text-fg-muted">{SEV_WORD[w.severity]}</span>
        <span className="block text-fg">{w.message}</span>
        {at && <span className="num block text-xs text-fg-muted">{at}</span>}
      </span>
    </>
  )
}

// Right rail: exceptions and warnings as one connected list, then the engine headline.
export function ExceptionsPanel() {
  const review = useStore((s) => s.review)
  const status = useStore((s) => s.status)
  const drawerMetric = useStore((s) => s.drawerMetric)
  const reduce = useReducedMotion()
  const scrollRef = useRef<HTMLDivElement>(null)
  const overflows = useOverflows(scrollRef)

  if (!review) {
    return (
      <section aria-labelledby="exceptions-title" className="flex min-h-0 flex-col">
        <h2 id="exceptions-title" className="text-sm font-medium text-fg">
          Exceptions and warnings
        </h2>
        {status === 'working' ? (
          <ul aria-hidden className="mt-3 flex flex-col gap-3">
            {[0, 1, 2].map((i) => (
              <Tick key={i} i={i} reduce={reduce}>
                <span className="block h-8 w-full rounded-sm bg-card-2" />
              </Tick>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-fg-muted">Run a review to see the exceptions and warnings.</p>
        )}
      </section>
    )
  }

  const busy = status === 'working'
  const exceptions = review.exceptions
    .map((key) => review.rows.find((r) => r.row_key === key))
    .filter((r): r is ReviewRow => r !== undefined)

  const total = exceptions.length + review.warnings.length
  const items: ReactNode[] = [
    ...exceptions.map((row, i) => (
      <Tick key={`ex-${row.row_key}`} i={i} reduce={reduce} seg={i < total - 1}>
        <span className={MARK}>
          <span className="size-2 rounded-full bg-down" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <ExceptionItem
            row={row}
            currency={review.currency}
            selected={drawerMetric === row.row_key}
            busy={busy}
          />
        </span>
      </Tick>
    )),
    ...review.warnings.map((w, n) => (
      <Tick key={`w-${w.code}-${n}`} i={exceptions.length + n} reduce={reduce} seg={exceptions.length + n < total - 1}>
        <WarningItem w={w} />
      </Tick>
    )),
  ]

  return (
    <section aria-labelledby="exceptions-title" className="flex h-full min-h-0 flex-col">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="exceptions-title" className="text-sm font-medium text-fg">
          Exceptions and warnings
        </h2>
        <p className="num text-xs text-fg-muted">
          {review.summary.exceptions_count} {review.summary.exceptions_count === 1 ? 'exception' : 'exceptions'} of{' '}
          {review.summary.rows_count} lines
        </p>
      </div>
      {review.status === 'complete_with_warnings' && (
        <p className="mt-2 flex items-center gap-2 text-sm text-manual">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          Completed with warnings.
        </p>
      )}
      {/* p-1 with -mx-1 and mt-2: room for the 4 px focus ring inside the scroll box, same content position. */}
      <div
        ref={scrollRef}
        tabIndex={overflows ? 0 : undefined}
        role={overflows ? 'region' : undefined}
        aria-label={overflows ? 'Exceptions and warnings' : undefined}
        className={`mt-2 -mx-1 min-h-0 flex-1 overflow-y-auto p-1 lg:flex-none lg:overflow-visible ${overflows ? FOCUS : ''}`}
      >
        {/* key: a new review replays the connectors and ticks. */}
        <ol key={review.review_id}>{items}</ol>
      </div>
      {review.warnings.length === 0 && <p className="mt-1 text-sm text-fg-muted">Workbook checks passed: no warnings.</p>}
      <span aria-hidden className="hairline-x mt-4" />
      <p className="mt-3 text-sm text-fg">{review.headline}</p>
    </section>
  )
}

// Active rules: one compact line per rule, under the waterfall. Plain text, not buttons.
export function RulesLine() {
  const review = useStore((s) => s.review)
  if (!review) return <p className="text-xs text-fg-muted">Active rules appear once a review runs.</p>
  return (
    <section aria-label="Active rules" className="text-xs text-fg-muted">
      <span aria-hidden className="hairline-x mb-2" />
      <p className="text-fg">Active rules</p>
      <ul className="mt-1 flex flex-col gap-0.5">
        {review.rules_applied.map((r) => (
          <li key={r.rule_id}>
            <span className="text-fg">{r.name}</span> · {r.applies_to} · <span className="num">{r.formula}</span> ·{' '}
            <span className="num">{ruleLine(r, review.currency)}</span> · unfavourable when {r.unfavourable_when}
          </li>
        ))}
      </ul>
    </section>
  )
}
