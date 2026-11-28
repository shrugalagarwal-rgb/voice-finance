import { useId, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Check, Info, X } from 'lucide-react'
import { useStore } from '@/lib/store'
import type { Dec, TieOut } from '@/lib/types'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

// Shown before any review exists. Same five tie-outs as HANDOFF §8.3.
const PLACEHOLDERS = ['Rev − COGS = GP', 'Segments sum', 'GP − Opex = OI', 'R&D + SG&A = Opex', 'YTD − H1 = Q3']
const STEP_S = 0.08

// Full dollars with separators, so the detail shows why a check passed or failed.
function exact(v: Dec, signed = false): string {
  const n = Number(v)
  const body = `$${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}`
  if (n < 0) return `−${body}`
  return signed && n > 0 ? `+${body}` : body
}

// Fades and scales in, one item after another (80 ms apart). Reduced motion: instant.
function Stagger({ i, reduce, children }: { i: number; reduce: boolean | null; children: ReactNode }) {
  return (
    <motion.span
      className="inline-flex size-4 shrink-0 items-center justify-center"
      initial={reduce ? false : { opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: reduce ? 0 : i * STEP_S, duration: reduce ? 0 : 0.2, ease: 'easeOut' }}
    >
      {children}
    </motion.span>
  )
}

function CheckRow({ t, i, reduce }: { t: TieOut; i: number; reduce: boolean | null }) {
  const detailId = useId()
  const diff = exact(t.diff, true)
  const within = Math.abs(Number(t.diff)) <= Number(t.tolerance)
  const details = `lhs ${exact(t.lhs)} · rhs ${exact(t.rhs)} · difference ${diff} · tolerance ${exact(t.tolerance)} (${within ? 'within' : 'exceeds'})`
  const outcome = t.passed ? 'passed' : 'failed'
  // The focus stop carries the outcome and signed difference; details are its description.
  const name = t.passed ? `${t.name}: passed` : `${t.name}: failed, difference ${diff}`
  return (
    <li>
      <Tooltip>
        <TooltipTrigger
          render={
            <div
              role="group"
              tabIndex={0}
              aria-label={name}
              aria-describedby={detailId}
              className="flex items-center gap-2 rounded-sm text-fg outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          }
        >
          <Stagger i={i} reduce={reduce}>
            {t.passed ? <Check className="size-4 text-up" aria-hidden /> : <X className="size-4 text-down" aria-hidden />}
          </Stagger>
          <span className="sr-only">{outcome}</span>
          <span className="min-w-0 truncate">{t.name}</span>
          {!t.passed && <span className="num ml-auto shrink-0 text-down-fg">{diff}</span>}
        </TooltipTrigger>
        <TooltipContent className="num">{details}</TooltipContent>
      </Tooltip>
      <span id={detailId} className="sr-only">
        {details}
      </span>
    </li>
  )
}

export function ChecksPanel() {
  const review = useStore((s) => s.review)
  const status = useStore((s) => s.status)
  const reduce = useReducedMotion()
  // Loading dots only while a review runs with no results yet; a prior review stays visible.
  const loading = status === 'working' && !review

  const passed = review ? review.tieouts.filter((t) => t.passed).length : 0

  let body: ReactNode
  if (review) {
    body = review.tieouts.map((t, i) => <CheckRow key={t.name} t={t} i={i} reduce={reduce} />)
  } else {
    // No review: grey dots; while loading they fill one by one.
    body = PLACEHOLDERS.map((name, i) => (
      <li key={name} className="flex items-center gap-2 text-fg-muted">
        {loading ? (
          <Stagger i={i} reduce={reduce}>
            <span className="size-2 rounded-full bg-fg-muted" />
          </Stagger>
        ) : (
          <span className="inline-flex size-4 shrink-0 items-center justify-center">
            <span className="size-2 rounded-full bg-total" />
          </span>
        )}
        <span>{name}</span>
      </li>
    ))
  }

  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium text-fg">Checks</h2>
        {review && (
          <p className="num text-xs text-fg-muted">
            {passed} of {review.tieouts.length} checks passed
          </p>
        )}
      </div>
      <TooltipProvider>
        <ul className="mt-3 flex flex-col gap-2">
          {body}
          {review?.flags.map((f) => (
            <li key={f} className="flex items-center gap-2 text-fg-muted">
              <Info className="size-4 shrink-0 text-manual" aria-hidden />
              <span>{f}</span>
            </li>
          ))}
        </ul>
      </TooltipProvider>
      {!review && !loading && <p className="mt-3 text-fg-muted">Run a review to reconcile the filing.</p>}
    </section>
  )
}
