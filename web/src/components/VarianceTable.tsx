import { useEffect, useRef } from 'react'
import { openDetails } from '@/lib/api'
import { arrow, fmtChange, fmtPct, fmtValue, metricLabel, money } from '@/lib/format'
import { useStore } from '@/lib/store'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { Variance } from '@/lib/types'

// ReportPanel sets this before clearReport(); the table takes focus on its next mount, then it resets.
export const focusTableOnMount = { current: false }

// "Q2 FY2027" -> "Q2"; the full quarters go in the sr-only caption.
const short = (q: string) => q.replace(/ FY\d+$/, '')

const dirClass = (d: Variance['direction']) => (d === 'up' ? 'text-up' : d === 'down' ? 'text-down-fg' : 'text-fg-muted')

// Every number is a button so keyboard and screen-reader users reach the same drawer as voice.
function Num({ metric, col, value, tip }: { metric: string; col: string; value: string; tip: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        onClick={() => void openDetails(metric)}
        aria-label={`${metricLabel(metric)}, ${col}, ${value}. Open sources.`}
        className="num block w-full rounded-sm text-right hover:underline underline-offset-4"
      >
        {value}
      </TooltipTrigger>
      <TooltipContent className="num">{tip}</TooltipContent>
    </Tooltip>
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
    return (
      <table className="w-full text-sm">
        <caption className="sr-only">Variance table, no review yet</caption>
        <tbody>
          <tr>
            <td className="px-3 py-3 text-fg-muted">{'Say "Compare Q3 with Q2" or press 1.'}</td>
          </tr>
        </tbody>
      </table>
    )
  }

  const qb = short(review.q_base)
  const qa = short(review.q_actual)

  return (
    <>
      <table ref={tableRef} tabIndex={-1} className="w-full text-sm text-fg">
        <caption className="sr-only">{`Variance, ${review.q_base} to ${review.q_actual}`}</caption>
        <thead>
          <tr className="border-b border-border text-xs text-fg-muted">
            <th scope="col" className="px-3 py-1 text-left font-medium">Metric</th>
            <th scope="col" className="px-3 py-1 text-right font-medium">{qb}</th>
            <th scope="col" className="px-3 py-1 text-right font-medium">{qa}</th>
            <th scope="col" className="px-3 py-1 text-right font-medium">Δ</th>
            <th scope="col" className="px-3 py-1 text-right font-medium">Δ%</th>
            <th scope="col" className="px-3 py-1 text-right font-medium">vs guide</th>
            <th scope="col" className="px-3 py-1 text-left font-medium">Flag</th>
          </tr>
        </thead>
        <tbody>
          {review.kpis.map((k) => {
            const g = review.vs_guidance.find((v) => v.metric === k.metric)
            const active = k.metric === drawerMetric
            const tip = `${fmtChange(k)} · ${fmtPct(k.pct_change)}`
            return (
              <tr key={k.metric} aria-current={active ? 'true' : undefined} className={active ? 'bg-card-2' : ''}>
                <th scope="row" className="px-3 py-0.5 text-left font-normal">{metricLabel(k.metric)}</th>
                <td className="px-3 py-0.5">
                  <Num metric={k.metric} col={qb} value={fmtValue(k.base.value, k.base.unit)} tip={tip} />
                </td>
                <td className="px-3 py-0.5">
                  <Num metric={k.metric} col={qa} value={fmtValue(k.actual.value, k.actual.unit)} tip={tip} />
                </td>
                <td className={`px-3 py-0.5 ${dirClass(k.direction)}`}>
                  <Num metric={k.metric} col="Δ" value={`${arrow(k.direction)} ${fmtChange(k)}`} tip={tip} />
                </td>
                <td className={`px-3 py-0.5 ${dirClass(k.direction)}`}>
                  <Num metric={k.metric} col="Δ%" value={fmtPct(k.pct_change)} tip={tip} />
                </td>
                <td className="px-3 py-0.5">
                  {g ? (
                    <Num metric={k.metric} col="vs guide" value={fmtChange(g)} tip={`${fmtChange(g)} vs guidance`} />
                  ) : (
                    <span className="block text-right text-fg-muted">—</span>
                  )}
                </td>
                <td className="px-3 py-0.5">
                  {k.material && (
                    <span className="rounded-md border border-manual px-1.5 text-xs text-manual">Material</span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {/* The waterfall's numbers, for screen readers. Plain text: focusable controls inside sr-only would get invisible focus; the bars open the drawer. */}
      <table className="sr-only">
        <caption>{`Revenue bridge, ${qb} to ${qa}`}</caption>
        <thead>
          <tr>
            <th scope="col">Step</th>
            <th scope="col">Change</th>
          </tr>
        </thead>
        <tbody>
          {review.bridge.map((s, i) => (
            <tr key={`${i}-${s.label}`}>
              <th scope="row" className="font-normal">{s.label}</th>
              <td>{s.kind === 'total' ? money(s.value) : money(s.value, { signed: true })}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
