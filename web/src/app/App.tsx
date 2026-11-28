import { lazy, Suspense, useEffect, useState } from 'react'
import { ChecksPanel } from '@/components/ChecksPanel'
import { CommandBar } from '@/components/CommandBar'
import { KpiTile } from '@/components/KpiTile'
import { NotFound } from '@/components/NotFound'
import { ShortcutsOverlay } from '@/components/ShortcutsOverlay'
import { Toasts } from '@/components/Toasts'
import { TopBar } from '@/components/TopBar'
import { VarianceTable } from '@/components/VarianceTable'
import { Waterfall } from '@/components/Waterfall'
import { TooltipProvider } from '@/components/ui/tooltip'
import { openDetails, runReport, runReview } from '@/lib/api'
import { startPolling } from '@/lib/poll'
import { useStore } from '@/lib/store'

// Both sit off the first paint: the drawer opens on a click, the report after a review.
// A failed chunk load falls back locally so it cannot blank the page.
const SourceDrawer = lazy(() =>
  import('@/components/SourceDrawer')
    .then((m) => ({ default: m.SourceDrawer }))
    .catch(() => ({ default: () => <></> })),
)
const ReportPanel = lazy(() =>
  import('@/components/ReportPanel')
    .then((m) => ({ default: m.ReportPanel }))
    .catch(() => ({ default: ReportFailed })),
)

const KPIS = ['revenue', 'gross_margin_pct', 'operating_income', 'ebitda']
const SHORTCUT_PREF = 'voice-finance.shortcuts'

// No router: any path except the root (a trailing index.html is ignored) is the not-found screen.
function isRootPath(pathname: string): boolean {
  return pathname.replace(/index\.html$/, '') === '/'
}
const ON_ROOT = isRootPath(window.location.pathname)

function ReportSkeleton() {
  return (
    <div className="h-full min-h-0 animate-pulse rounded-lg border border-border bg-card p-4">
      <p role="status" className="sr-only">
        Loading report…
      </p>
      <div aria-hidden>
        <div className="h-4 w-40 rounded bg-card-2" />
        <div className="mt-4 space-y-3">
          <div className="h-3 w-full rounded bg-card-2" />
          <div className="h-3 w-5/6 rounded bg-card-2" />
          <div className="h-3 w-2/3 rounded bg-card-2" />
        </div>
      </div>
    </div>
  )
}

function ReportFailed() {
  return (
    <p role="alert" className="rounded-lg border border-border bg-card p-4 text-sm text-fg-muted">
      Report failed to load. Retry from the command bar.
    </p>
  )
}

// Remembered per browser. Blocked or private storage falls back to on.
function readShortcutPref(): boolean {
  try {
    return localStorage.getItem(SHORTCUT_PREF) !== 'off'
  } catch {
    return true
  }
}

function saveShortcutPref(on: boolean): void {
  try {
    localStorage.setItem(SHORTCUT_PREF, on ? 'on' : 'off')
  } catch {
    // not remembered; the switch still works for this visit
  }
}

// Desktop (lg+) is one screen with no page scroll. Below lg the regions stack and the root scrolls.
export default function App() {
  const report = useStore((s) => s.report)
  const drawerMetric = useStore((s) => s.drawerMetric)
  const [helpOpen, setHelpOpen] = useState(false)
  const [keysOn, setKeysOn] = useState(readShortcutPref)
  // Once opened, the drawer stays mounted so its close animation still plays.
  const [drawerUsed, setDrawerUsed] = useState(drawerMetric !== null)
  if (drawerMetric !== null && !drawerUsed) setDrawerUsed(true)

  useEffect(() => (ON_ROOT ? startPolling() : undefined), [])

  // SourceDrawer takes no focus-opener prop, so fetch its chunk once idle: the first open mounts at once and focus restores to the KPI.
  useEffect(() => {
    if (!ON_ROOT) return
    const id = window.setTimeout(() => void import('@/components/SourceDrawer').catch(() => undefined), 0)
    return () => window.clearTimeout(id)
  }, [])

  // Same guards as the command bar buttons, so keys and clicks agree.
  useEffect(() => {
    if (!ON_ROOT) return
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      const t = e.target as HTMLElement | null
      const typing =
        !!t &&
        (t.isContentEditable ||
          /^(TEXTAREA|SELECT)$/.test(t.tagName) ||
          (t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'checkbox'))
      if (typing) return
      // `?` always works, so the overlay (and its on/off switch) stays reachable.
      if (e.key === '?') {
        setHelpOpen((open) => !open)
        return
      }
      if (!keysOn || helpOpen || e.shiftKey) return
      const { status, review, selectedMetric } = useStore.getState()
      const working = status === 'working'
      switch (e.key.toLowerCase()) {
        case '1':
          if (!working) void runReview()
          break
        case '2':
          if (!working && review) void openDetails(selectedMetric ?? 'data_center_revenue')
          break
        case '3':
          if (!working && review) void runReport()
          break
        case 'r':
          useStore.getState().reset()
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [helpOpen, keysOn])

  const changeKeysOn = (on: boolean) => {
    setKeysOn(on)
    saveShortcutPref(on)
  }

  if (!ON_ROOT) return <NotFound />

  return (
    <TooltipProvider>
      <div className="flex h-screen flex-col overflow-y-auto bg-bg text-fg lg:overflow-hidden">
        <h1 className="sr-only">Voice Finance: hands-free earnings analyst</h1>
        <TopBar onHelp={() => setHelpOpen(true)} />

        <div className="shrink-0 px-3 pt-2 md:px-4 md:pt-3">
          <CommandBar />
        </div>

        <main className="grid grid-cols-1 gap-2 px-3 py-2 md:gap-3 md:px-4 md:py-3 lg:min-h-0 lg:flex-1 lg:grid-cols-12 lg:grid-rows-[auto_minmax(0,1fr)_clamp(160px,22vh,220px)] lg:gap-4">
          <div className="grid grid-cols-2 gap-2 md:gap-3 lg:col-span-8 lg:row-start-1 lg:grid-cols-4 lg:gap-4">
            {KPIS.map((m) => (
              <KpiTile key={m} metric={m} />
            ))}
          </div>

          <aside aria-label="Checks" className="flex min-h-0 flex-col lg:col-span-4 lg:row-span-2 lg:row-start-1">
            <ChecksPanel />
          </aside>

          <div className="h-80 min-h-0 lg:col-span-8 lg:row-start-2 lg:h-auto">
            <Waterfall />
          </div>

          <div className="min-h-0 lg:col-span-12 lg:row-start-3 lg:overflow-auto">
            {report ? (
              <Suspense fallback={<ReportSkeleton />}>
                <ReportPanel />
              </Suspense>
            ) : (
              <VarianceTable />
            )}
          </div>
        </main>

        <ShortcutsOverlay open={helpOpen} onOpenChange={setHelpOpen} keysOn={keysOn} onKeysOnChange={changeKeysOn} />
        {drawerUsed && (
          <Suspense fallback={null}>
            <SourceDrawer />
          </Suspense>
        )}
        <Toasts />
      </div>
    </TooltipProvider>
  )
}
