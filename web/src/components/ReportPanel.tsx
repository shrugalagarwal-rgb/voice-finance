import { motion, useReducedMotion } from 'motion/react'
import { openDetails } from '@/lib/api'
import { metricLabel } from '@/lib/format'
import { useStore } from '@/lib/store'
import type { Report } from '@/lib/types'
import { focusTableOnMount } from '@/components/VarianceTable'

const TYPE_CAP_S = 1.2 // all bullets must land within this
const FADE_S = 0.3

// Each report.ready delivers a new Report object; a fresh id per object replays the bullet reveal.
let reportSeq = 0
const reportIds = new WeakMap<Report, number>()
function reportId(r: Report): number {
  let id = reportIds.get(r)
  if (id === undefined) {
    id = ++reportSeq
    reportIds.set(r, id)
  }
  return id
}

// "revenue:Q3 FY2027" -> chip "Revenue · Q3 FY2027", opens the drawer for "revenue".
function SourceChip({ id }: { id: string }) {
  const i = id.indexOf(':')
  const metric = i < 0 ? id : id.slice(0, i)
  const period = i < 0 ? '' : id.slice(i + 1)
  const label = period ? `${metricLabel(metric)} · ${period}` : metricLabel(metric)
  return (
    <button
      type="button"
      onClick={() => void openDetails(metric)}
      className="ml-1.5 inline-flex items-center rounded-md border border-border bg-card-2 px-1.5 py-0.5 text-xs text-fg-muted hover:text-fg"
    >
      {label}
    </button>
  )
}

export function ReportPanel() {
  const report = useStore((s) => s.report)
  const clearReport = useStore((s) => s.clearReport)
  const reduce = useReducedMotion()

  if (!report) return null

  const rid = reportId(report)
  const n = report.bullets.length
  const step = n > 1 ? Math.min(0.3, (TYPE_CAP_S - FADE_S) / (n - 1)) : 0

  return (
    <section aria-labelledby="report-title" className="flex h-full min-h-0 flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <header className="flex items-center justify-between gap-3">
        <h2 id="report-title" className="text-sm font-medium text-fg">Review for CFO</h2>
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
          <motion.li
            key={`${rid}-${i}`}
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: FADE_S, delay: reduce ? 0 : i * step, ease: 'easeOut' }}
            className="text-sm leading-relaxed text-fg"
          >
            {b.text}
            {b.fact_ids.map((id) => (
              <SourceChip key={id} id={id} />
            ))}
          </motion.li>
        ))}
      </ul>
    </section>
  )
}
