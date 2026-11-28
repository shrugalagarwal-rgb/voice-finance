import { useEffect, useState } from 'react'
import { ChecksPanel } from '@/components/ChecksPanel'
import { CommandBar } from '@/components/CommandBar'
import { KpiTile } from '@/components/KpiTile'
import { ReportPanel } from '@/components/ReportPanel'
import { ShortcutsOverlay } from '@/components/ShortcutsOverlay'
import { SourceDrawer } from '@/components/SourceDrawer'
import { Toasts } from '@/components/Toasts'
import { TopBar } from '@/components/TopBar'
import { VarianceTable } from '@/components/VarianceTable'
import { Waterfall } from '@/components/Waterfall'
import { TooltipProvider } from '@/components/ui/tooltip'
import { loadState, openDetails, runReport, runReview } from '@/lib/api'
import { connectEvents } from '@/lib/events'
import { useStore } from '@/lib/store'

const KPIS = ['revenue', 'gross_margin_pct', 'operating_income', 'ebitda']
const SHORTCUT_PREF = 'voice-finance.shortcuts'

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
  const [helpOpen, setHelpOpen] = useState(false)
  const [keysOn, setKeysOn] = useState(readShortcutPref)

  useEffect(() => {
    const ac = new AbortController()
    void loadState(ac.signal)
    const stop = connectEvents()
    return () => {
      ac.abort()
      stop()
    }
  }, [])

  // Same guards as the command bar buttons, so keys and clicks agree.
  useEffect(() => {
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

  return (
    <TooltipProvider>
      <div className="flex h-screen flex-col overflow-y-auto bg-bg text-fg lg:overflow-hidden">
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
            {report ? <ReportPanel /> : <VarianceTable />}
          </div>
        </main>

        <ShortcutsOverlay open={helpOpen} onOpenChange={setHelpOpen} keysOn={keysOn} onKeysOnChange={changeKeysOn} />
        <SourceDrawer />
        <Toasts />
      </div>
    </TooltipProvider>
  )
}
