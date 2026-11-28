import { lazy, Suspense, useEffect, useState } from 'react'
import { ExceptionsPanel, RulesLine } from '@/components/ChecksPanel'
import { CommandBar } from '@/components/CommandBar'
import { KpiStrip } from '@/components/KpiTile'
import { NotFound } from '@/components/NotFound'
import { ShortcutsOverlay } from '@/components/ShortcutsOverlay'
import { Toasts } from '@/components/Toasts'
import { TopBar } from '@/components/TopBar'
import { VarianceTable } from '@/components/VarianceTable'
import { Waterfall } from '@/components/Waterfall'
import { TooltipProvider } from '@/components/ui/tooltip'
import { openDetails, runReview } from '@/lib/api'
import { startPolling } from '@/lib/poll'
import { useStore } from '@/lib/store'

// Both sit off the first paint: the drawer opens on a click, the report after a review.
// A failed chunk load falls back locally so it cannot blank the page.
const SourceDrawer = lazy(() =>
  import('@/components/SourceDrawer')
    .then((m) => ({ default: m.SourceDrawer }))
    .catch(() => ({ default: DrawerFailed })),
)
const ReportPanel = lazy(() =>
  import('@/components/ReportPanel')
    .then((m) => ({ default: m.ReportPanel }))
    .catch(() => ({ default: ReportFailed })),
)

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
      Report failed to load. Reload the page.
    </p>
  )
}

// Mounted only after a drawer was requested (drawerUsed), so the message shows once per failure.
function DrawerFailed() {
  return (
    <p
      role="status"
      className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-md border border-border bg-card px-3 py-2 text-sm text-fg shadow-lg"
    >
      Sources failed to load. Reload the page.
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

// Desktop (lg+) fits one screen (720 px minimum, then the root scrolls). Below lg the regions stack and the root scrolls.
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
      if (!keysOn || helpOpen) return
      const { status, review, selectedMetric } = useStore.getState()
      const working = status === 'working'
      // e.code keeps 1/2 on the number row and numpad for any layout, with or without Shift.
      const digit = e.code.replace(/^(Digit|Numpad)/, '')
      if (digit === '1') {
        if (!working) void runReview()
      } else if (digit === '2') {
        // Same row as the command bar's Sources button: the selected row, else the first exception.
        const row = selectedMetric ?? review?.exceptions[0]
        if (!working && review && row) void openDetails(row)
      } else if (e.key === 'r' && !e.shiftKey) {
        // Reset is destructive: plain R only (T08 decision), so Shift+R or caps-lock R can't wipe the screen.
        useStore.getState().reset()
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
      <div className="flex h-dvh flex-col overflow-auto bg-bg text-fg lg:min-h-[720px]">
        <h1 className="sr-only">Voice Finance: hands-free earnings analyst</h1>
        <TopBar onHelp={() => setHelpOpen(true)} />

        <div className="shrink-0 px-3 pt-2 md:px-4 md:pt-3">
          <CommandBar keysOn={keysOn} />
        </div>

        <main className="grid grid-cols-1 gap-2 px-3 py-2 md:gap-3 md:px-4 md:py-3 lg:min-h-0 lg:flex-1 lg:grid-cols-12 lg:grid-rows-[auto_minmax(260px,1fr)_clamp(180px,26vh,240px)] lg:gap-x-6 lg:gap-y-6">
          <div className="reveal lg:col-span-8 lg:row-start-1">
            <KpiStrip />
          </div>

          <div className="reveal reveal-2 ambient flex min-h-0 flex-col gap-2 lg:col-span-8 lg:row-start-2 lg:min-h-[260px]">
            <div className="h-80 min-h-0 lg:h-auto lg:flex-1">
              <Waterfall />
            </div>
            <RulesLine />
          </div>

          <aside className="reveal reveal-3 flex min-h-0 flex-col lg:col-span-4 lg:row-span-2 lg:row-start-1">
            <ExceptionsPanel />
          </aside>

          {/* One or the other, never both: VarianceTable's focus-on-mount relies on remounting after the report. */}
          {/* lg+: this box scrolls and its sticky header sits on top, so focus scrolls to clear it (scroll-pt = header height). */}
          <div className="reveal reveal-4 min-h-0 overflow-x-auto lg:col-span-12 lg:row-start-3 lg:scroll-pt-10 lg:overflow-auto">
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
