// Assert-based self-check for poll-logic.ts. Run with: npm run check (node src/lib/poll.check.ts).
import { decide, drawerAllowed, flush, skip, type Action, type Current, type Prev, type Step } from './poll-logic.ts'
import type { Details, Refusal, Report, Review, StateSnapshot } from './types.ts'

let count = 0
const failures: string[] = []

function check(label: string, actual: unknown, expected: unknown): void {
  count++
  if (actual !== expected) {
    failures.push(`${label}: got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`)
  }
}

// Each action reads as a short label, so each case shows its expected actions.
const parts = (s: StateSnapshot): string =>
  (s.review ? ' review' : '') + (s.report ? ' report' : '') + (s.drawer_metric && s.details ? ' drawer' : '')
const describe = (actions: Action[]): string =>
  actions
    .map((a) => {
      switch (a.kind) {
        case 'reconcile':
          return `reconcile${a.clear ? '(clear)' : ''}${parts(a.snap)}`
        case 'listening':
          return `listening:${a.tool}`
        default:
          return a.kind
      }
    })
    .join(', ')

const review = { review_id: 'r1' } as Review
const review2 = { review_id: 'r2' } as Review
const details = { row: { row_key: 'marketing|advertising' } } as unknown as Details
const report = { markdown: '', bullets: [{ text: 'Revenue up', fact_ids: [] }] } as Report
const refusal: Refusal = { metric: 'eps_diluted', message: 'row not in the workbook' }

function snap(seq: number, event: StateSnapshot['event'], extra: Partial<StateSnapshot> = {}): StateSnapshot {
  return { seq, event, review: null, drawer_metric: null, ...extra }
}

// What the store shows before the poll decides.
const cur = (over: Partial<Current> = {}): Current => ({
  tool: null,
  dismissedSeq: null,
  review: null,
  report: null,
  drawerMetric: null,
  details: null,
  ...over,
})

const fresh: Prev = { seq: null, pending: null }
const at = (seq: number): Prev => ({ seq, pending: null })

// First snapshot restores the screen with no delay.
let d = decide(fresh, snap(5, null, { review }), cur())
check('first snapshot restores review', describe(d.actions), 'reconcile(clear) review')
check('first snapshot seq', d.next.seq, 5)
check('empty first snapshot clears', describe(decide(fresh, snap(5, null), cur()).actions), 'reconcile(clear)')

// Restart with review=null clears review, report and drawer (the snapshot carries none of them).
d = decide({ seq: 9, pending: null }, snap(2, null), cur({ review, report, drawerMetric: 'marketing|advertising', details }))
check('restart clears review, report and drawer', describe(d.actions), 'reconcile(clear)')
check('restart resets seq', d.next.seq, 2)

// Skipped poll: one snapshot holds review and drawer. The store applies review, then drawer.
d = decide(at(5), snap(6, null, { review, details, drawer_metric: 'marketing|advertising' }), cur())
check('skipped poll reconciles review then drawer', describe(d.actions), 'reconcile review drawer')
check('skipped poll is not delayed', d.next.pending, null)

// Same seq: no-op, and a held snapshot stays held.
const held = decide(at(5), snap(6, { type: 'review.ready', payload: review }, { review }), cur())
check('review.ready is held behind listening', describe(held.actions), 'listening:run_variance_review, hold')
check('held snapshot kept', held.next.pending?.seq, 6)
check('same seq is a no-op', describe(decide(held.next, snap(6, null, { review }), cur()).actions), '')
check('same seq keeps the held snapshot', decide(held.next, snap(6, null), cur()).next.pending?.seq, 6)

// Identical state: no Working flash, but the result still settles (ends any Working from its listening).
check(
  'identical review.ready shows no Working',
  describe(decide(at(5), snap(6, { type: 'review.ready', payload: review }, { review }), cur({ review })).actions),
  'reconcile review',
)
check(
  'click already applied the result: no Working',
  describe(
    decide(at(5), snap(6, { type: 'details.open', payload: details }, { review, details, drawer_metric: 'marketing|advertising' }), cur({ review, details, drawerMetric: 'marketing|advertising' })).actions,
  ),
  'reconcile review drawer',
)

// Regression (stuck "Working…"): a listening, then a repeated review.ready or details.open for the state already shown,
// must end with a reconcile action, since the store only leaves "working" on a reconcile.
// The store after the listening: tool set, status working. Then the repeated result arrives.
const listened = decide(at(5), snap(6, { type: 'listening', payload: { tool: 'run_variance_review' } }), cur()).next
const endsWorking = (step: Step): boolean => step.actions.some((a) => a.kind === 'reconcile')
check(
  'repeated review.ready ends working',
  endsWorking(decide(listened, snap(7, { type: 'review.ready', payload: review }, { review }), cur({ tool: 'run_variance_review', review }))),
  true,
)
check(
  'repeated details.open ends working',
  endsWorking(
    decide(
      listened,
      snap(7, { type: 'details.open', payload: details }, { review, details, drawer_metric: 'marketing|advertising' }),
      cur({ tool: 'get_variance_details', review, details, drawerMetric: 'marketing|advertising' }),
    ),
  ),
  true,
)

// A matching tool that was already shown needs no second flash.
check(
  'matching listening tool applies at once',
  describe(decide(at(5), snap(6, { type: 'review.ready', payload: review }, { review }), cur({ tool: 'run_variance_review' })).actions),
  'reconcile review',
)

// Reports wait for their own flash.
check(
  'report.ready is held behind its listening',
  describe(decide(at(5), snap(6, { type: 'report.ready', payload: report }, { report }), cur()).actions),
  'listening:generate_review_report, hold',
)

// The newest snapshot wins during the 400 ms delay: the held one is never reconciled.
const heldA = decide(at(5), snap(6, { type: 'review.ready', payload: review }, { review }), cur())
const newerB = decide(heldA.next, snap(7, { type: 'review.ready', payload: review2 }, { review: review2 }), cur())
check('newer snapshot replaces the held one', describe(newerB.actions), 'listening:run_variance_review, hold')
check('newer snapshot is the one held', newerB.next.pending?.seq, 7)
const flushedB = flush(newerB.next)
check('only the newest result is flushed', describe(flushedB.actions), 'reconcile review')
check('flushed result is the newest review', (flushedB.actions[0] as { snap: StateSnapshot }).snap.review?.review_id, 'r2')
check('nothing left pending', flushedB.next.pending, null)
// A newer snapshot that matches the store drops the held one without applying it.
const newerSame = decide(heldA.next, snap(7, null, { review }), cur({ review: { review_id: 'r0' } as Review }))
check('newer snapshot drops held result', newerSame.next.pending, null)
check('held result not applied after newer snapshot', describe(flush(newerSame.next).actions), '')

// A request in flight during a reset is not applied: its seq is recorded and nothing else happens.
const stale = skip(at(5), snap(6, { type: 'review.ready', payload: review }, { review }))
check('stale snapshot records its seq', stale.seq, 6)
check('stale snapshot is not applied', describe(decide(stale, snap(6, null, { review }), cur()).actions), '')
check('stale snapshot drops a held result', skip({ seq: 5, pending: snap(6, null) }, snap(6, null)).pending, null)
check('same-seq stale snapshot keeps the hold', skip({ seq: 6, pending: snap(6, null) }, snap(6, null)).pending?.seq, 6)

// A dismissed drawer is not reopened at the same seq, but a newer details.open reopens it.
const dismissed = cur({ dismissedSeq: 6, review })
check('dismissed seq does not reopen', drawerAllowed(snap(6, { type: 'details.open', payload: details }, { drawer_metric: 'x' }), dismissed, false), false)
check('newer details.open reopens', drawerAllowed(snap(7, { type: 'details.open', payload: details }, { drawer_metric: 'x' }), dismissed, false), true)
check('newer non-details event does not reopen', drawerAllowed(snap(7, null, { drawer_metric: 'x' }), dismissed, false), false)
check('restart reopens', drawerAllowed(snap(2, null, { drawer_metric: 'x' }), dismissed, true), true)
check(
  'dismissed drawer, same state: no flash, drawer stays closed',
  describe(decide(at(6), snap(7, { type: 'review.ready', payload: review }, { review, drawer_metric: 'marketing|advertising', details }), dismissed).actions),
  'reconcile review drawer',
)
check(
  'dismissed drawer, newer details.open: flashed then reconciled',
  describe(decide(at(6), snap(7, { type: 'details.open', payload: details }, { review, drawer_metric: 'marketing|advertising', details }), dismissed).actions),
  'listening:get_variance_details, hold',
)

// Listening applies at once. A null event with a changed state hydrates at once.
check('listening applies at once', describe(decide(at(5), snap(6, { type: 'listening', payload: { tool: 'get_variance_details' } }), cur()).actions), 'listening:get_variance_details')
check('null event hydrates', describe(decide(at(5), snap(6, null, { review }), cur()).actions), 'reconcile review')

// Refusals and errors toast at once, with no delay.
check('refusal applies at once', describe(decide(at(5), snap(6, { type: 'refusal', payload: refusal }), cur()).actions), 'refusal')
check('error applies at once', describe(decide(at(5), snap(6, { type: 'error', payload: { message: 'boom' } }), cur()).actions), 'error')

// Nothing held: flush does nothing.
check('flush with nothing held is empty', describe(flush(at(5)).actions), '')

if (failures.length > 0) {
  throw new Error(`poll.check: ${failures.length}/${count} failed\n${failures.join('\n')}`)
}
console.log(`poll.check: ${count}/${count} passed`)
