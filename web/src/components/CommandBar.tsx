import { useEffect, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { Button } from '@/components/ui/button'
import { openDetails, runReview } from '@/lib/api'
import { useStore, type Status } from '@/lib/store'

const HINT = 'Try: Run our Q3 review'
const LOOP = { duration: 1.2, repeat: Infinity, ease: 'easeInOut' } as const
const WORKBOOK_NAMES: Record<string, string> = { clean: 'Clean', with_issues: 'With issues' }
const workbookLabel = (w: string): string => WORKBOOK_NAMES[w] ?? w
const STATUS_COLOR: Record<Status, string> = {
  idle: 'text-total',
  working: 'text-guide',
  ready: 'text-up',
  error: 'text-down',
}
// aria-disabled (not disabled) keeps the buttons focusable, so focus survives a click. Handlers guard instead.
const AD_STYLE = 'aria-disabled:pointer-events-none aria-disabled:opacity-50'

// Fixed 56 px row (h-14): every state uses the same height, so nothing shifts when the status changes.
// Button names start with the visible text: below md the short word shows, from md the full one (display:none is left out of the name).
export function CommandBar({ keysOn }: { keysOn: boolean }) {
  const storeStatus = useStore((s) => s.status)
  const tool = useStore((s) => s.tool)
  const error = useStore((s) => s.error)
  const review = useStore((s) => s.review)
  const selectedMetric = useStore((s) => s.selectedMetric)
  const retry = useStore((s) => s.retry)
  const workbook = useStore((s) => s.workbook)
  const workbooks = useStore((s) => s.workbooks)
  const setWorkbook = useStore((s) => s.setWorkbook)
  const reviewWorkbook = useStore((s) => s.reviewWorkbook)
  // A hydrated review (reload) leaves status idle; show its ready state instead of the idle hint.
  const status: Status = storeStatus === 'idle' && review ? 'ready' : storeStatus
  const [changed, setChanged] = useState(false) // the note is for a user choice, not the initial default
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
  const note = changed && workbook !== reviewWorkbook ? `Workbook set to ${workbookLabel(workbook)}. Run review to load it.` : null
  // Same row as shortcut 2: the selected row, else the engine's first exception.
  const target = review ? (selectedMetric ?? review.exceptions[0]) : undefined
  const onSources = () => {
    if (!working && target) void openDetails(target)
  }

  return (
    <section
      ref={barRef}
      onClickCapture={() => (actedInBar.current = true)}
      className="mx-auto flex h-14 w-full max-w-5xl items-center gap-2 rounded-full border border-[rgba(255,255,255,0.1)] bg-card px-3 shadow-[0_6px_24px_rgba(0,0,0,0.35)] md:gap-4 md:px-4"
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
            // Full headline stays in the DOM; `truncate` only clips it visually.
            <p className="flex min-w-0 items-center gap-1.5 text-sm text-fg">
              <Check aria-hidden className="size-4 shrink-0 text-up" />
              <span className="truncate">{review?.headline ?? 'Ready'}</span>
            </p>
          )}
          {status === 'error' && (
            <p className="flex min-w-0 items-center gap-1.5 text-sm text-down">
              <X aria-hidden className="size-4 shrink-0" />
              <span className="truncate">{error ?? 'Something went wrong.'}</span>
            </p>
          )}
          {note && <p className="truncate text-xs text-fg-muted">{note}</p>}
        </div>
        {status === 'error' && (
          <Button variant="outline" size="sm" className="shrink-0 rounded-md" onClick={() => retry?.()} disabled={!retry}>
            Retry
          </Button>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
        <label htmlFor="demo-workbook" className="sr-only shrink-0 text-xs text-fg-muted md:not-sr-only">
          Load demo workbook
        </label>
        <select
          id="demo-workbook"
          value={workbook}
          aria-disabled={working}
          onChange={(e) => {
            if (working) return // aria-disabled keeps focus; the change is ignored while a command runs
            setWorkbook(e.target.value)
            setChanged(true)
          }}
          className={`h-8 max-w-36 shrink-0 rounded-md border border-border bg-card-2 px-2 text-sm text-fg ${AD_STYLE}`}
        >
          {workbooks.map((w) => (
            <option key={w} value={w}>
              {workbookLabel(w)}
            </option>
          ))}
        </select>
        <Button className={`rounded-md ${AD_STYLE}`} aria-disabled={working} onClick={onRun}>
          <span className="md:hidden">Run</span>
          <span className="hidden md:inline">Run review</span>
          {keysOn && <kbd className="num rounded border border-current/30 px-1 text-xs opacity-80">1</kbd>}
        </Button>
        <Button
          variant="outline"
          className={`rounded-md ${AD_STYLE}`}
          aria-disabled={!target || working}
          title={target || working ? undefined : 'No exception to open'}
          onClick={onSources}
        >
          <span className="md:hidden">Sources</span>
          <span className="hidden md:inline">Show sources</span>
          {keysOn && <kbd className="num rounded border border-border px-1 text-xs text-fg-muted">2</kbd>}
        </Button>
      </div>
    </section>
  )
}
