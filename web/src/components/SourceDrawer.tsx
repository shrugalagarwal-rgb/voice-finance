import { useLayoutEffect, useRef, useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { XIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { fmtChange, fmtValue, metricLabel } from '@/lib/format'
import { useStore } from '@/lib/store'
import type { Fact, Variance } from '@/lib/types'

// Built on the Base UI Dialog that ui/sheet.tsx wraps, not on SheetContent: SheetContent always renders a
// dimming, blurred backdrop, and the waterfall bar must stay visible. Classes mirror the Sheet's right side.
// Width: 32vw on desktop (max 440px), never narrower than min(100vw, 360px) so a 320px viewport fits.
// translate is in the transition list because Tailwind 4's translate-* utilities use the `translate` property.
const POPUP =
  'fixed inset-y-0 right-0 z-50 flex h-full w-[max(min(100vw,360px),min(440px,32vw))] flex-col gap-4 overflow-y-auto border-l border-border bg-card p-4 text-sm text-fg shadow-lg outline-none transition-[transform,opacity,translate] duration-[250ms] ease-out sm:p-5 data-ending-style:translate-x-6 data-ending-style:opacity-0 data-ending-style:duration-[180ms] data-starting-style:translate-x-6 data-starting-style:opacity-0 motion-reduce:transition-none motion-reduce:data-ending-style:translate-x-0 motion-reduce:data-starting-style:translate-x-0'

function Chip({ className, children }: { className: string; children: string }) {
  return <span className={`rounded-md border border-current px-2 py-0.5 text-xs font-medium ${className}`}>{children}</span>
}

// Text label per input row, so actual and guidance rows differ without relying on color.
function sourceLabel(f: Fact): string {
  if (f.source === 'guidance') return 'Guidance midpoint'
  if (f.formula !== null) return 'Computed'
  if (f.source === 'xbrl') return 'Reported (XBRL)'
  return 'Hand-typed'
}

// Every fact with a formula, base and actual included, keyed so a repeated fact shows once.
function formulaFacts(v: Variance, facts: Fact[]): Fact[] {
  const out = new Map<string, Fact>()
  for (const f of [v.base, v.actual, ...facts]) if (f.formula !== null) out.set(`${f.period}|${f.formula}`, f)
  return [...out.values()]
}

export function SourceDrawer() {
  const metric = useStore((s) => s.drawerMetric)
  const details = useStore((s) => s.details)
  const loading = useStore((s) => s.detailsLoading)
  const refusal = useStore((s) => s.drawerRefusal)
  const closeDrawer = useStore((s) => s.closeDrawer)
  // Copy announcement, tagged with its metric so a new metric never shows the old message.
  const [copy, setCopy] = useState<{ metric: string | null; text: string }>({ metric: null, text: '' })
  const copySeq = useRef(0)
  const opener = useRef<Element | null>(null)

  // Keep the last rendered content so the exiting popup does not lose its title or flash the skeleton.
  const current = { metric, details, refusal, loading }
  const [held, setHeld] = useState(current)
  if (metric !== null && (held.metric !== metric || held.details !== details || held.refusal !== refusal || held.loading !== loading)) {
    setHeld(current)
  }
  const shown = metric !== null ? current : held

  // Remember the element that opened the drawer (a waterfall bar is an SVG element and may be focused).
  const isOpen = metric !== null
  useLayoutEffect(() => {
    if (isOpen) opener.current = document.activeElement
  }, [isOpen])

  const copyTag = async (tag: string) => {
    const seq = ++copySeq.current
    setCopy({ metric, text: '' }) // clear first so each copy is a fresh change for screen readers
    try {
      await navigator.clipboard.writeText(tag)
      if (seq === copySeq.current) setCopy({ metric, text: `✓ Copied ${tag}` })
    } catch {
      if (seq === copySeq.current) setCopy({ metric, text: '✗ Copy failed' })
    }
  }

  const closeAndReset = () => {
    copySeq.current++ // drop any copy still in flight
    setCopy({ metric: null, text: '' })
    closeDrawer()
  }

  // Focus the opener ourselves (SVG elements are not HTMLElements, so Base UI would skip them), then stop Base UI.
  const returnFocus = () => {
    const el = opener.current as HTMLElement | null
    if (el?.isConnected && typeof el.focus === 'function') {
      el.focus()
      return false
    }
    return true
  }
  const copyMsg = copy.metric === metric ? copy.text : ''

  const v = shown.details?.variance
  const facts = shown.details?.facts ?? []
  const xbrl = facts.some((f) => f.xbrl_tag !== null)
  const computed = facts.some((f) => f.formula !== null)
  const handTyped = facts.some((f) => f.source === 'guidance' || (f.source === 'manual' && f.xbrl_tag === null))
  const restated = facts.some((f) => f.restated)

  return (
    <Dialog.Root
      open={metric !== null}
      modal="trap-focus"
      onOpenChange={(open) => {
        if (!open) closeAndReset()
      }}
    >
      <Dialog.Portal>
        <Dialog.Popup className={POPUP} finalFocus={returnFocus}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Dialog.Title className="text-sm font-medium text-fg-muted">{shown.metric ? metricLabel(shown.metric) : ''}</Dialog.Title>
              {v && <p className="num text-4xl font-semibold text-fg">{fmtValue(v.actual.value, v.actual.unit)}</p>}
            </div>
            <Dialog.Close aria-label="Close sources" render={<Button variant="ghost" size="icon-sm" />}>
              <XIcon />
            </Dialog.Close>
          </div>

          {shown.refusal ? (
            <section role="status" className="rounded-lg border border-manual bg-manual/10 p-4">
              <p className="font-medium text-manual">Not in filing</p>
              <p className="mt-1 text-fg">{shown.refusal.message}</p>
            </section>
          ) : !v || shown.loading ? (
            <div role="status" className="flex flex-col gap-3">
              <span className="sr-only">Loading sources</span>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className={`h-4 animate-pulse rounded-md bg-card-2 motion-reduce:animate-none ${i % 2 ? 'w-2/3' : 'w-full'}`} />
              ))}
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-1">
                <p className="num text-sm text-fg">{`${v.actual.period} − ${v.base.period} = ${fmtChange(v)}`}</p>
                {formulaFacts(v, facts).map((f) => (
                  <p key={`${f.period}|${f.formula}`} className="num text-xs text-fg-muted">
                    {f.period}: {f.formula}
                  </p>
                ))}
              </div>

              <table className="w-full text-left text-sm">
                <caption className="sr-only">Inputs for {metricLabel(v.metric)}</caption>
                <thead className="text-xs text-fg-muted">
                  <tr>
                    <th scope="col" className="pb-2 pr-2 font-medium">Period</th>
                    <th scope="col" className="pb-2 pr-2 text-right font-medium">Value</th>
                    <th scope="col" className="pb-2 font-medium">XBRL tag</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {facts.map((f, i) => {
                    const tag = f.xbrl_tag
                    return (
                      <tr key={i}>
                        <td className="py-2 pr-2 align-top">
                          <div>{f.period}</div>
                          <div className="num break-words text-xs text-fg-muted">
                            {f.period_start} – {f.period_end}
                          </div>
                          <div className="text-xs font-medium text-fg-muted">{sourceLabel(f)}</div>
                        </td>
                        <td className="num py-2 pr-2 text-right align-top">{fmtValue(f.value, f.unit)}</td>
                        <td className="py-2 align-top">
                          {tag ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="num break-all">{tag}</span>
                              <Button size="xs" variant="outline" aria-label="Copy XBRL tag" onClick={() => void copyTag(tag)}>
                                Copy
                              </Button>
                            </div>
                          ) : (
                            <span className="text-fg-muted">—</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <p role="status" className="-mt-2 text-xs text-fg-muted">
                {copyMsg}
              </p>

              {v.actual.filing_url && (
                <a
                  href={v.actual.filing_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-fit items-center rounded-md border border-border px-3 py-1.5 text-sm font-medium text-fg hover:bg-card-2"
                >
                  Open in 10-Q ↗<span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}

              {v.driver_quote && (
                <blockquote className="border-l-2 border-fg-muted pl-3 font-serif text-sm italic text-fg">{v.driver_quote}</blockquote>
              )}

              <div className="flex flex-wrap gap-2">
                {xbrl && <Chip className="text-guide">XBRL</Chip>}
                {computed && <Chip className="text-computed">Computed</Chip>}
                {handTyped && <Chip className="text-manual">Hand-typed</Chip>}
                {restated && <Chip className="text-down-fg">Restated</Chip>}
              </div>
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
