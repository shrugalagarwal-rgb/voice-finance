import { CircleHelp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { isMock } from '@/lib/poll'
import { useStore, type StoreState } from '@/lib/store'
import type { Review } from '@/lib/types'

function periodLabel(r: Review | null): string {
  if (!r) return 'Demo Company · pick two quarters'
  const period = r.compare_period ? `${r.period} vs ${r.compare_period}` : r.period
  return `${r.company} · ${period} · ${r.currency}`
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
    // Sticky: the page scrolls under it, so a focus-driven scroll (drawer close) cannot push MOCK or status off the top.
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 bg-bg px-3 md:px-4">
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
        {isMock() && (
          <span className="num flex items-center gap-1.5 text-xs text-fg-muted">
            <span aria-hidden className="size-1.5 rounded-full bg-manual" />
            MOCK
          </span>
        )}
        <p className="flex items-center gap-1.5 text-sm text-fg-muted">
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
