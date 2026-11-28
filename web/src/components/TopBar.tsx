import { CircleHelp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { isMock } from '@/lib/events'
import { useStore, type StoreState } from '@/lib/store'
import type { Review } from '@/lib/types'

const TICKER = 'NVDA'
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' })

// Months come from the actual period's dates (UTC, so no timezone shift), never hard-coded.
function monthSpan(start: string, end: string): string | null {
  const s = new Date(`${start}T00:00:00Z`)
  const e = new Date(`${end}T00:00:00Z`)
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null
  const from = MONTH.format(s)
  const to = MONTH.format(e)
  const sy = s.getUTCFullYear()
  const ey = e.getUTCFullYear()
  return sy === ey ? `${from}–${to} ${ey}` : `${from} ${sy}–${to} ${ey}`
}

function periodLabel(r: Review | null): string {
  if (!r) return `${TICKER} · pick two quarters`
  const [baseQ] = r.q_base.split(' ') // "Q2 FY2027" -> "Q2"
  const fact = (r.kpis.find((k) => k.metric === 'revenue') ?? r.kpis[0])?.actual
  const months = fact ? monthSpan(fact.period_start, fact.period_end) : null
  return `${TICKER} · ${baseQ}→${r.q_actual}${months ? ` (${months})` : ''}`
}

const DOT: Record<'listening' | 'ready' | 'offline', { text: string; dot: string }> = {
  listening: { text: 'Listening', dot: 'bg-guide' },
  ready: { text: 'Ready', dot: 'bg-up' },
  offline: { text: 'Offline', dot: 'bg-down' },
}

// Listening while a command runs; otherwise the SSE stream decides (events.ts), not request errors or navigator.onLine.
function indicator(status: StoreState['status'], connection: StoreState['connection']): keyof typeof DOT {
  if (status === 'working') return 'listening'
  return connection === 'offline' ? 'offline' : 'ready'
}

export function TopBar({ onHelp }: { onHelp: () => void }) {
  const review = useStore((s) => s.review)
  const status = useStore((s) => s.status)
  const connection = useStore((s) => s.connection)

  const conn = DOT[indicator(status, connection)]

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-3 md:px-4">
      <div className="flex shrink-0 items-center gap-2 font-semibold text-fg">
        <span aria-hidden className="size-2.5 rounded-full bg-accent" />
        <span>Voice Finance</span>
      </div>

      <p className="num min-w-0 flex-1 truncate text-center text-sm">
        <span className="inline-block max-w-full truncate rounded-md border border-border bg-card px-3 py-1 text-fg">
          {periodLabel(review)}
        </span>
      </p>

      <div className="flex shrink-0 items-center gap-3">
        {isMock() && <span className="num rounded-md border border-manual px-1.5 py-0.5 text-xs text-manual">MOCK</span>}
        <p aria-live="polite" className="flex items-center gap-1.5 text-sm text-fg-muted">
          <span aria-hidden className={`size-2 rounded-full ${conn.dot}`} />
          <span>{conn.text}</span>
        </p>
        <Button variant="ghost" size="icon-sm" aria-label="Keyboard shortcuts" onClick={onHelp}>
          <CircleHelp />
        </Button>
      </div>
    </header>
  )
}
