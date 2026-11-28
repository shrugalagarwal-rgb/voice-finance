import { motion, useReducedMotion } from 'motion/react'
import { useId } from 'react'
import { CountUp } from '@/components/ui/count-up'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { openDetails } from '@/lib/api'
import { arrow, fmtChange, fmtPct, fmtValue, metricLabel, toNum } from '@/lib/format'
import { useStore } from '@/lib/store'
import type { Variance } from '@/lib/types'

const TONE: Record<Variance['direction'], string> = {
  up: 'text-up',
  down: 'text-down-fg', // red text uses -fg: --down fails 4.5:1 on card-2 (hover)
  flat: 'text-fg-muted',
}

export function KpiTile({ metric }: { metric: string }) {
  const review = useStore((s) => s.review)
  const status = useStore((s) => s.status)
  const active = useStore((s) => s.drawerMetric === metric)
  const reduce = useReducedMotion()
  const tipId = useId()
  const v = review?.kpis.find((k) => k.metric === metric)

  // EBITDA's label already carries the Computed chip, so the name is plain here.
  const name = metric === 'ebitda' ? 'EBITDA' : metricLabel(metric)

  // Active: 2px accent border; padding shrinks by 1px so the content does not move.
  const shell = `flex w-full min-w-0 flex-col gap-1 rounded-lg bg-card text-left ${
    active ? 'border-2 border-accent p-[15px]' : 'border border-border p-4'
  }`
  const label = (
    <span className="flex items-center gap-2 text-sm font-medium text-fg-muted">
      {name}
      {metric === 'ebitda' && (
        <span className="inline-flex items-center rounded-md border border-computed/40 px-1.5 py-0.5 text-xs text-computed">
          Computed
        </span>
      )}
    </span>
  )

  if (!review || !v) {
    // No review yet: skeleton (idle) or shimmer (working). A review without this metric, or an
    // error, shows the "—" unavailable state with a focusable name and tooltip.
    const missing = !!review
    if (missing || status === 'error') {
      const tip = missing
        ? 'Not in this review. Retry from the command bar.'
        : "Couldn't load. Retry from the command bar."
      return (
        <div className={shell}>
          {label}
          <Tooltip>
            <TooltipTrigger
              render={<span tabIndex={0} role="img" />}
              aria-label={`${name} unavailable, retry from the command bar`}
              aria-describedby={tipId}
              className="num text-4xl font-semibold leading-none text-fg-muted"
            >
              —
            </TooltipTrigger>
            <TooltipContent>{tip}</TooltipContent>
          </Tooltip>
          <span id={tipId} className="sr-only">
            {tip}
          </span>
        </div>
      )
    }
    const body =
      status === 'working' ? (
        <motion.div
          aria-hidden
          className="h-9 w-32 rounded-md bg-card-2 opacity-60"
          animate={reduce ? undefined : { opacity: [0.35, 0.9, 0.35] }}
          transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
        />
      ) : (
        <div aria-hidden className="h-9 w-32 rounded-md bg-card-2" />
      )
    return (
      <div className={shell} aria-busy={status === 'working'}>
        {label}
        {body}
      </div>
    )
  }

  const change = fmtChange(v)
  const pct = fmtPct(v.pct_change)
  const tip = `${change} · ${pct} vs ${review.q_base}`
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        onClick={() => void openDetails(metric)}
        aria-label={`${name} ${fmtValue(v.actual.value, v.actual.unit)}, ${v.direction} ${change.replace(/^[+−]/, '')}, ${pct} vs ${review.q_base}. Open sources.`}
        aria-describedby={tipId}
        className={`${shell} hover:bg-card-2`}
      >
        {label}
        <span className="num text-4xl font-semibold leading-none text-fg">
          <CountUp value={toNum(v.actual.value)} format={(n) => fmtValue(n, v.actual.unit)} />
        </span>
        <span className={`num text-sm ${TONE[v.direction]}`}>
          {arrow(v.direction)} {change} {pct}
        </span>
        <span id={tipId} className="sr-only">
          {tip}
        </span>
      </TooltipTrigger>
      <TooltipContent>
        <span className="num">{change}</span> · <span className="num">{pct}</span> vs {review.q_base}
      </TooltipContent>
    </Tooltip>
  )
}
