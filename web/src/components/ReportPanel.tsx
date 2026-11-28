import { useEffect, useRef } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { openDetails } from '@/lib/api'
import { rowLabel } from '@/lib/format'
import { useStore } from '@/lib/store'
import type { ReviewRow } from '@/lib/types'
import { focusTableOnMount } from '@/components/VarianceTable'

const TYPE_CAP_S = 1.2 // all bullets must land within this
const FADE_S = 0.3

// Totals are not rows, so they are plain chips (no drawer for totals).
const TOTALS: Record<string, string> = { 'summary:expense': 'Expense total', 'summary:revenue': 'Revenue total' }
const chipClass = 'ml-1.5 inline-flex items-center rounded-md border border-border bg-card-2 px-1.5 py-0.5 text-xs text-fg-muted'

// A fact id is a row_key ("marketing|advertising") or a total ("summary:expense").
// Excluded copies are not drill-down: the drawer must never show a row the engine excluded.
function SourceChip({ id, rows }: { id: string; rows: ReviewRow[] }) {
  const hits = rows.filter((r) => r.row_key === id)
  const row = hits.find((r) => r.status !== 'excluded')
  if (!row) return <span className={chipClass}>{hits[0] ? rowLabel(hits[0]) : (TOTALS[id] ?? id)}</span>
  const label = rowLabel(row)
  return (
    <button
      type="button"
      onClick={() => void openDetails(row.row_key)}
      aria-label={`${label}. Open sources.`}
      className={`${chipClass} hover:text-fg`}
    >
      {label}
    </button>
  )
}

export function ReportPanel() {
  const report = useStore((s) => s.report)
  const review = useStore((s) => s.review)
  const clearReport = useStore((s) => s.clearReport)
  const reduce = useReducedMotion()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const shown = report !== null

  // The table this report replaces is unmounted; without a handoff focus would fall to the body.
  useEffect(() => {
    if (!shown) return
    const a = document.activeElement
    if (!a || a === document.body || a.closest('table')) headingRef.current?.focus()
  }, [shown])

  if (!report) return null

  const rows = review?.rows ?? []
  const n = report.bullets.length
  const step = n > 1 ? Math.min(0.3, (TYPE_CAP_S - FADE_S) / (n - 1)) : 0

  return (
    <section aria-labelledby="report-title" className="flex h-full min-h-0 flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <header className="flex items-center justify-between gap-3">
        <h2 ref={headingRef} tabIndex={-1} id="report-title" className="text-sm font-medium text-fg">Review for CFO</h2>
        <button
          type="button"
          onClick={() => {
            focusTableOnMount.current = true
            clearReport()
          }}
          className="rounded-md border border-border px-2.5 py-1 text-sm text-fg-muted hover:text-fg"
        >
          Back to table
        </button>
      </header>
      <ul className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto">
        {report.bullets.map((b, i) => (
          // Keyed by content, so an identical polled report keeps its bullets mounted (no replay, focus kept).
          <motion.li
            key={`${i}|${b.text}`}
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: FADE_S, delay: reduce ? 0 : i * step, ease: 'easeOut' }}
            className="text-sm leading-relaxed text-fg"
          >
            {b.text}
            {b.fact_ids.map((id) => (
              <SourceChip key={id} id={id} rows={rows} />
            ))}
          </motion.li>
        ))}
      </ul>
    </section>
  )
}
