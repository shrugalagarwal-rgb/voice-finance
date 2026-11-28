import { useEffect, useRef } from 'react'
import { BookOpen, Check, FileText, Play, X } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { Button } from '@/components/ui/button'
import { openDetails, runReport, runReview } from '@/lib/api'
import { useStore, type Status } from '@/lib/store'

const HINT = 'Try: “Compare Q3 with Q2 and show key financial numbers”'
const LOOP = { duration: 1.2, repeat: Infinity, ease: 'easeInOut' } as const
const STATUS_COLOR: Record<Status, string> = {
  idle: 'text-total',
  working: 'text-guide',
  ready: 'text-up',
  error: 'text-down',
}
// aria-disabled (not disabled) keeps the buttons focusable, so focus survives a click. Handlers guard instead.
const AD_STYLE = 'aria-disabled:pointer-events-none aria-disabled:opacity-50'

// Fixed 64 px row: every state uses the same height, so nothing shifts when the status changes.
export function CommandBar() {
  const status = useStore((s) => s.status)
  const tool = useStore((s) => s.tool)
  const lastUtterance = useStore((s) => s.lastUtterance)
  const error = useStore((s) => s.error)
  const review = useStore((s) => s.review)
  const selectedMetric = useStore((s) => s.selectedMetric)
  const retry = useStore((s) => s.retry)
  const reduce = useReducedMotion()
  const working = status === 'working'
  const animate = working && !reduce
  const barRef = useRef<HTMLElement>(null)
  const actedInBar = useRef(false)

  // Retry unmounts while working; if focus fell to <body> after the user acted here, return it to the bar.
  useEffect(() => {
    if (working || !actedInBar.current) return
    actedInBar.current = false
    const active = document.activeElement
    if (active === null || active === document.body) barRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
  }, [status, working])

  const onRun = () => !working && void runReview()
  const onSources = () => !working && review && void openDetails(selectedMetric ?? 'data_center_revenue')
  const onReport = () => !working && review && void runReport()

  return (
    <section
      ref={barRef}
      onClickCapture={() => (actedInBar.current = true)}
      className="flex h-16 w-full items-center gap-2 rounded-lg border border-border bg-card px-3 md:gap-4 md:px-4"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <motion.span
          aria-hidden
          className={`size-3 shrink-0 rounded-full bg-current ${STATUS_COLOR[status]}`}
          animate={animate ? { scale: [1, 1.08, 1] } : { scale: 1 }}
          transition={animate ? LOOP : { duration: 0 }}
        />
        <div aria-live="polite" className="flex min-w-0 flex-1 flex-col justify-center">
          {status === 'idle' && <p className="truncate text-sm text-fg-muted">{HINT}</p>}
          {status === 'working' && (
            <p className="truncate text-sm text-fg">
              <motion.span animate={animate ? { opacity: [0.5, 1, 0.5] } : { opacity: 1 }} transition={animate ? LOOP : { duration: 0 }}>
                Working… {tool}
              </motion.span>
            </p>
          )}
          {status === 'ready' && (
            <>
              <p className="flex min-w-0 items-center gap-1.5 text-sm text-fg">
                <Check aria-hidden className="size-4 shrink-0 text-up" />
                <span className="truncate">{lastUtterance ? `“${lastUtterance}”` : (review?.spoken_summary ?? 'Ready')}</span>
              </p>
              {lastUtterance && review && <p className="truncate text-xs text-fg-muted">{review.spoken_summary}</p>}
            </>
          )}
          {status === 'error' && (
            <p className="flex min-w-0 items-center gap-1.5 text-sm text-down">
              <X aria-hidden className="size-4 shrink-0" />
              <span className="truncate">{error ?? 'Something went wrong.'}</span>
            </p>
          )}
        </div>
        {status === 'error' && (
          <Button variant="outline" size="sm" className="shrink-0 rounded-md" onClick={() => retry?.()} disabled={!retry}>
            Retry
          </Button>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
        <Button className={`rounded-md ${AD_STYLE}`} aria-disabled={working} onClick={onRun}>
          <Play aria-hidden className="size-4 md:hidden" />
          <span className="sr-only md:not-sr-only">Run review</span>
          <kbd className="num rounded border border-current/30 px-1 text-xs opacity-80">1</kbd>
        </Button>
        <Button
          variant="outline"
          className={`rounded-md ${AD_STYLE}`}
          aria-disabled={!review || working}
          onClick={onSources}
        >
          <BookOpen aria-hidden className="size-4 md:hidden" />
          <span className="sr-only md:not-sr-only">Show sources</span>
          <kbd className="num rounded border border-border px-1 text-xs text-fg-muted">2</kbd>
        </Button>
        <Button
          variant="outline"
          className={`rounded-md ${AD_STYLE}`}
          aria-disabled={!review || working}
          onClick={onReport}
        >
          <FileText aria-hidden className="size-4 md:hidden" />
          <span className="sr-only md:not-sr-only">Draft report</span>
          <kbd className="num rounded border border-border px-1 text-xs text-fg-muted">3</kbd>
        </Button>
      </div>
    </section>
  )
}
