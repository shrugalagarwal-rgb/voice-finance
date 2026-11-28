import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { XIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { arrow, favLabel, money, pct, rowLabel, ruleLine } from '@/lib/format'
import { useStore } from '@/lib/store'
import type { CalculationStep, EngineWarning, Favourability, ReviewRow, SourceRef } from '@/lib/types'

// Built on the Base UI Dialog, not on SheetContent: SheetContent always renders a dimming, blurred backdrop,
// and the waterfall bar must stay visible. Classes mirror the Sheet's right side.
// Width: 32vw on desktop (max 440px), never narrower than min(100vw, 360px) so a 320px viewport fits.
// translate is in the transition list because Tailwind 4's translate-* utilities use the `translate` property.
const POPUP =
  'fixed inset-y-0 right-0 z-50 flex h-full w-[max(min(100vw,360px),min(440px,32vw))] flex-col gap-4 overflow-y-auto border-l border-border bg-card p-4 text-sm text-fg shadow-lg outline-none transition-[transform,opacity,translate] duration-[250ms] ease-out sm:p-5 data-ending-style:translate-x-6 data-ending-style:opacity-0 data-ending-style:duration-[180ms] data-starting-style:translate-x-6 data-starting-style:opacity-0 motion-reduce:transition-none motion-reduce:data-ending-style:translate-x-0 motion-reduce:data-starting-style:translate-x-0'

const FAV_TEXT: Record<Favourability, string> = {
  favourable: 'text-up',
  unfavourable: 'text-down-fg',
  on_budget: 'text-fg-muted',
}

const SEV: Record<EngineWarning['severity'], { icon: string; text: string }> = {
  error: { icon: '✗', text: 'text-down-fg' },
  warning: { icon: '!', text: 'text-manual' },
  info: { icon: 'i', text: 'text-fg-muted' },
}

// Engine values are money in cents or percent units; null means the engine had no value.
const m = (v: number | null, cur: string, signed = false) => (v === null ? '—' : money(v, cur, { signed }))
const p = (v: number | null, signed = false) => (v === null ? '—' : pct(v, { signed }))

// Percent keys via pct, known money keys via money, anything else raw. Keys are the engine's input names.
const inputText = (key: string, v: number | null, cur: string) => {
  if (v === null) return '—'
  if (key.includes('percent')) return pct(v)
  if (/budget|actual|variance|_amount$/.test(key)) return money(v, cur)
  return String(v)
}

function Chip({ className, children }: { className: string; children: string }) {
  return <span className={`rounded-md border border-current px-2 py-0.5 text-xs font-medium ${className}`}>{children}</span>
}

function Step({ step, cur }: { step: CalculationStep; cur: string }) {
  const inputs = Object.entries(step.inputs)
  const result = step.result === null ? null : step.metric.includes('percent') ? p(step.result) : m(step.result, cur)
  return (
    <section className="flex flex-col gap-2 border-t border-border pt-3">
      <h4 className="text-sm font-medium text-fg">{step.metric.replace(/_/g, ' ')}</h4>
      <p className="num text-xs text-fg-muted">{`rule ${step.rule_id}`}</p>
      <p className="num break-words text-xs text-fg-muted">{step.formula}</p>
      {inputs.length > 0 && (
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Inputs for {step.metric.replace(/_/g, ' ')}</caption>
          <thead className="text-xs text-fg-muted">
            <tr>
              <th scope="col" className="pb-1 font-medium">Input</th>
              <th scope="col" className="pb-1 text-right font-medium">Value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {inputs.map(([k, v]) => (
              <tr key={k}>
                <th scope="row" className="py-1 pr-2 text-left font-normal text-fg-muted">{k.replace(/_/g, ' ')}</th>
                <td className="num py-1 text-right">{inputText(k, v, cur)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="num break-words text-xs text-fg">{step.expression}</p>
      {(result !== null || step.outcome !== null) && (
        <p className="text-sm text-fg">
          {result !== null && <>Result <span className="num">{result}</span></>}
          {step.outcome !== null && <>{result !== null ? ' · ' : ''}{step.outcome}</>}
        </p>
      )}
    </section>
  )
}

// Optional engine Transactions sheet. Columns are the union of keys in first-seen order; money-like numbers are formatted.
function Transactions({ rows, cur }: { rows: Record<string, string | number | null>[]; cur: string }) {
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  const numeric = (k: string) => rows.some((r) => typeof r[k] === 'number')
  const text = (k: string, v: string | number | null | undefined) => {
    if (v === null || v === undefined) return '—'
    return typeof v === 'number' && /amount|budget|actual/i.test(k) ? money(v, cur) : String(v)
  }
  // Scrollable only when the table overflows; then it needs a keyboard stop and a name.
  const wrapRef = useRef<HTMLDivElement>(null)
  const [scrolls, setScrolls] = useState(false)
  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const check = () => setScrolls(el.scrollWidth > el.clientWidth)
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [rows])
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium text-fg-muted">Transactions</h3>
      <div
        ref={wrapRef}
        className="overflow-x-auto rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        tabIndex={scrolls ? 0 : undefined}
        role={scrolls ? 'region' : undefined}
        aria-label={scrolls ? 'Transactions' : undefined}
      >
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Transactions for this line</caption>
          <thead className="text-xs text-fg-muted">
            <tr>
              {cols.map((k) => (
                <th key={k} scope="col" className={`pb-1 pr-3 font-medium ${numeric(k) ? 'text-right' : ''}`}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r, i) => (
              <tr key={i}>
                {cols.map((k) => (
                  <td key={k} className={`num whitespace-nowrap py-1 pr-3 ${numeric(k) ? 'text-right' : ''}`}>{text(k, r[k])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function SourceBlock({ title, src, onCopy }: { title: string; src: SourceRef; onCopy: (tag: string) => void }) {
  const cells = [
    { label: 'Budget cell', tag: `${src.sheet}!${src.budget_cell}` },
    { label: 'Actual cell', tag: `${src.sheet}!${src.actual_cell}` },
  ]
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium text-fg-muted">{title}</h3>
      <p className="num break-all text-xs text-fg">{`${src.file} · ${src.sheet} · row ${src.row}`}</p>
      <ul className="flex flex-col gap-1">
        {cells.map((c) => (
          <li key={c.label} className="flex items-center justify-between gap-2">
            <span className="num text-sm">{`${c.label}: ${c.tag}`}</span>
            <Button size="xs" variant="outline" aria-label={`Copy ${c.tag}`} onClick={() => onCopy(c.tag)}>
              Copy
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function SourceDrawer() {
  const metric = useStore((s) => s.drawerMetric)
  const details = useStore((s) => s.details)
  const loading = useStore((s) => s.detailsLoading)
  const refusal = useStore((s) => s.drawerRefusal)
  const review = useStore((s) => s.review)
  const closeDrawer = useStore((s) => s.closeDrawer)
  // Copy announcement, scoped to the metric and review it was made for, so a stale message never shows.
  const reviewId = review?.review_id ?? null
  const scope = `${metric ?? ''}|${reviewId ?? ''}`
  const [copy, setCopy] = useState<{ scope: string; text: string }>({ scope: '', text: '' })
  const copySeq = useRef(0)
  const opener = useRef<Element | null>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)

  // Keep the last rendered content so the exiting popup does not lose its title or flash the skeleton.
  const current = { details, refusal, loading }
  const [held, setHeld] = useState(current)
  if (metric !== null && (held.details !== details || held.refusal !== refusal || held.loading !== loading)) {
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
    setCopy({ scope, text: '' }) // clear first so each copy is a fresh change for screen readers
    try {
      await navigator.clipboard.writeText(tag)
      if (seq === copySeq.current) setCopy({ scope, text: `✓ Copied ${tag}` })
    } catch {
      if (seq === copySeq.current) setCopy({ scope, text: '✗ Copy failed' })
    }
  }

  const closeAndReset = () => {
    copySeq.current++ // drop any copy still in flight
    setCopy({ scope: '', text: '' })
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
  const copyMsg = copy.scope === scope ? copy.text : ''

  const d = shown.details
  const row: ReviewRow | undefined = d?.row
  const cur = d?.currency ?? ''
  const prior = row?.prior ?? null
  // Show the rules version only when it belongs to the review these details came from.
  const rulesVersion = review && d && review.review_id === d.review_id ? review.inputs.rules_version : null
  const rowKey = row?.row_key ?? null

  // A voice follow-up can switch rows while the drawer is open: bring the new heading into view and announce it.
  const lastRowKey = useRef<string | null>(null)
  useEffect(() => {
    if (!isOpen) {
      lastRowKey.current = null
      return
    }
    if (rowKey === null) return
    const prev = lastRowKey.current
    lastRowKey.current = rowKey
    if (prev === null || prev === rowKey) return
    popupRef.current?.scrollTo({ top: 0 })
    titleRef.current?.focus()
  }, [isOpen, rowKey])

  return (
    <Dialog.Root
      open={metric !== null}
      modal="trap-focus"
      onOpenChange={(open) => {
        if (!open) closeAndReset()
      }}
    >
      <Dialog.Portal>
        <Dialog.Popup ref={popupRef} className={POPUP} finalFocus={returnFocus}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Dialog.Title ref={titleRef} tabIndex={-1} className="text-sm font-medium text-fg-muted outline-none">
                {row ? rowLabel(row) : 'Source'}
              </Dialog.Title>
              {row && (
                <>
                  <p className="mt-1 text-xs text-fg-muted">Variance</p>
                  <p className="num text-4xl font-semibold text-fg">{`${arrow(row.variance)} ${m(row.variance, cur, true)}`}</p>
                  <p className="num text-sm text-fg">{`${p(row.variance_percent, true)} vs budget`}</p>
                  <p className="num mt-1 text-xs text-fg-muted">{`Actual ${m(row.actual, cur)}`}</p>
                </>
              )}
            </div>
            <Dialog.Close aria-label="Close sources" render={<Button variant="ghost" size="icon-sm" />}>
              <XIcon />
            </Dialog.Close>
          </div>

          {shown.refusal ? (
            <section role="status" className="rounded-lg border border-manual bg-manual/10 p-4">
              <p className="font-medium text-manual">Not in the workbook</p>
              <p className="mt-1 text-fg">{shown.refusal.message}</p>
            </section>
          ) : !d || !row || shown.loading ? (
            <div role="status" className="flex flex-col gap-3">
              <span className="sr-only">Loading sources</span>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className={`h-4 animate-pulse rounded-md bg-card-2 motion-reduce:animate-none ${i % 2 ? 'w-2/3' : 'w-full'}`} />
              ))}
            </div>
          ) : (
            <>
              <p className="text-sm text-fg">{d.explanation}</p>

              {row.calculations.length > 0 && (
                <section className="flex flex-col gap-3">
                  <h3 className="text-sm font-medium text-fg-muted">Calculations</h3>
                  {row.calculations.map((step, i) => (
                    <Step key={`${step.metric}-${i}`} step={step} cur={cur} />
                  ))}
                </section>
              )}

              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-medium text-fg-muted">Inputs</h3>
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">Inputs for {rowLabel(row)}</caption>
                  <tbody className="divide-y divide-border">
                    <tr>
                      <th scope="row" className="py-1.5 pr-2 font-normal text-fg-muted">Budget</th>
                      <td className="num py-1.5 text-right">{m(row.budget, cur)}</td>
                    </tr>
                    <tr>
                      <th scope="row" className="py-1.5 pr-2 font-normal text-fg-muted">Actual</th>
                      <td className="num py-1.5 text-right">{m(row.actual, cur)}</td>
                    </tr>
                    <tr>
                      <th scope="row" className="py-1.5 pr-2 font-normal text-fg-muted">{`${prior?.period ?? 'Prior'} actual`}</th>
                      <td className="num py-1.5 text-right">{m(prior?.actual ?? null, cur)}</td>
                    </tr>
                    <tr>
                      <th scope="row" className="py-1.5 pr-2 font-normal text-fg-muted">Change vs prior</th>
                      <td className="num py-1.5 text-right">{`${m(prior?.actual_change ?? null, cur, true)} (${p(prior?.actual_change_percent ?? null, true)})`}</td>
                    </tr>
                  </tbody>
                </table>
              </section>

              {d.transactions && d.transactions.length > 0 && <Transactions rows={d.transactions} cur={cur} />}

              <SourceBlock title="Source" src={row.source} onCopy={(tag) => void copyTag(tag)} />
              {prior?.source && <SourceBlock title={`Prior source (${prior.period})`} src={prior.source} onCopy={(tag) => void copyTag(tag)} />}
              <p role="status" className="-mt-2 text-xs text-fg-muted">
                {copyMsg}
              </p>

              {(d.rule || row.exception_reason) && (
                <section className="flex flex-col gap-1 text-sm">
                  <h3 className="text-sm font-medium text-fg-muted">Rule</h3>
                  {d.rule && (
                    <>
                      <p className="text-fg">{`${d.rule.name} (${d.rule.rule_id})`}</p>
                      <p className="text-fg-muted">{ruleLine(d.rule, cur)}</p>
                      <p className="text-fg-muted">{`Unfavourable when ${d.rule.unfavourable_when}`}</p>
                    </>
                  )}
                  {rulesVersion && <p className="num text-xs text-fg-muted">{`rules_version ${rulesVersion}`}</p>}
                  {row.exception_reason && <p className="num break-words text-xs text-fg">{row.exception_reason}</p>}
                </section>
              )}

              {row.validation.length > 0 && (
                <ul className="flex flex-col gap-1 text-xs">
                  {row.validation.map((w, i) => (
                    <li key={`${w.code}-${i}`} className={SEV[w.severity].text}>
                      <span aria-hidden="true">{`${SEV[w.severity].icon} `}</span>
                      <span className="sr-only">{`${w.severity}: `}</span>
                      {w.message}
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap gap-2">
                {row.is_exception && <Chip className="text-down-fg">Exception</Chip>}
                {row.favourability && <Chip className={FAV_TEXT[row.favourability]}>{favLabel(row.favourability)}</Chip>}
                {row.status === 'warning' && <Chip className="text-manual">Warning</Chip>}
                {row.status === 'excluded' && <Chip className="text-fg-muted">Excluded</Chip>}
              </div>
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
