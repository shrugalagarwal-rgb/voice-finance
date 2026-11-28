import { CircleHelp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { isMock } from '@/lib/poll'
import { useStore, type StoreState } from '@/lib/store'
import type { Review } from '@/lib/types'

// T12f sets the final chip text (`{company} · {compare_period}→{period} · {currency}`).
function periodLabel(r: Review | null): string {
  if (!r) return 'Demo Company · pick two quarters'
  return `${r.company} · ${r.compare_period ?? ''}→${r.period} · ${r.currency}`
}

const DOT: Record<'listening' | 'ready' | 'offline', { text: string; dot: string }> = {
  listening: { text: 'Listening', dot: 'bg-guide' },
  ready: { text: 'Ready', dot: 'bg-up' },
  offline: { text: 'Offline', dot: 'bg-down' },
}

// Offline wins over Listening: the poll decides the connection (poll.ts), not request errors or navigator.onLine.
function indicator(status: StoreState['status'], connection: StoreState['connection']): keyof typeof DOT {
  if (connection === 'offline') return 'offline'
  return status === 'working' ? 'listening' : 'ready'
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
