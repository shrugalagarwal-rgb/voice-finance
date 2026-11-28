// Pure poll decisions (HANDOFF §9). No React, zustand or '@/' imports, so Node runs poll.check.ts.
// The snapshot is the source of truth for review, report and drawer. `event` only drives transient UI.
import type { EventMap, Report, Review, Details, StateSnapshot } from './types.ts'

export interface Prev {
  seq: number | null
  // Snapshot held for the 400 ms "Working" delay; a newer snapshot replaces it.
  pending: StateSnapshot | null
}

// What the store shows now. The store object satisfies this structurally.
export interface Current {
  tool: string | null
  dismissedSeq: number | null
  review: Review | null
  report: Report | null
  drawerMetric: string | null
  details: Details | null
}

export type Action =
  | { kind: 'listening'; tool: string }
  | { kind: 'refusal'; payload: EventMap['refusal'] }
  | { kind: 'error'; payload: EventMap['error'] }
  // clear: lower seq (restart) or first snapshot; forget the dismissal.
  | { kind: 'reconcile'; snap: StateSnapshot; clear: boolean }
  | { kind: 'hold' } // the caller runs flush() after MIN_WORKING_MS

export interface Step {
  actions: Action[]
  next: Prev
}

// Result events whose durable state gets the 400 ms "Working" flash, and the tool that flash shows.
const DELAYED: Partial<Record<string, string>> = {
  'review.ready': 'run_variance_review',
  'details.open': 'get_variance_details',
  'report.ready': 'generate_review_report',
}

export const reportKey = (r: Report): string => r.bullets.map((b) => b.text).join('\n')

// A drawer the user dismissed stays closed for this seq. Only a newer details.open reopens it.
export function drawerAllowed(snap: StateSnapshot, cur: Current, clear: boolean): boolean {
  const dismissed = clear ? null : cur.dismissedSeq
  return dismissed === null || (snap.seq > dismissed && snap.event?.type === 'details.open')
}

// Would reconciling change what the store shows?
function changed(snap: StateSnapshot, cur: Current): boolean {
  if ((snap.review?.review_id ?? null) !== (cur.review?.review_id ?? null)) return true
  const report = snap.report ? reportKey(snap.report) : null
  if (report !== (cur.report ? reportKey(cur.report) : null)) return true
  const want = snap.details && snap.drawer_metric ? snap.drawer_metric : null
  const have = cur.details && cur.drawerMetric ? cur.drawerMetric : null
  const shown = want !== null && (want === have || drawerAllowed(snap, cur, false)) ? want : null
  return shown !== have
}

function eventActions(snap: StateSnapshot): Action[] {
  const ev = snap.event
  if (!ev) return []
  if (ev.type === 'listening') return [{ kind: 'listening', tool: ev.payload.tool }]
  if (ev.type === 'refusal') return [{ kind: 'refusal', payload: ev.payload }]
  if (ev.type === 'error') return [{ kind: 'error', payload: ev.payload }]
  return []
}

export function decide(prev: Prev, snap: StateSnapshot, cur: Current): Step {
  // Same seq: nothing new. Keep a held snapshot waiting.
  if (prev.seq !== null && snap.seq === prev.seq) return { actions: [], next: prev }
  const next: Prev = { seq: snap.seq, pending: null }

  // First snapshot, or a lower seq (server restarted): restore the screen at once.
  if (prev.seq === null || snap.seq < prev.seq) {
    return { actions: [{ kind: 'reconcile', snap, clear: true }, ...eventActions(snap)], next }
  }
  const tool = snap.event ? DELAYED[snap.event.type] : undefined

  // Same screen as already shown (e.g. a repeated review): nothing to redraw, but a "Working" from its listening must still end.
  if (!changed(snap, cur)) {
    const settle: Action[] = tool !== undefined ? [{ kind: 'reconcile', snap, clear: false }] : []
    return { actions: [...settle, ...eventActions(snap)], next }
  }

  // A result that changed the screen, without its "Working" shown first: flash it for 400 ms, then reconcile.
  if (tool !== undefined && cur.tool !== tool) {
    return { actions: [{ kind: 'listening', tool }, { kind: 'hold' }], next: { seq: snap.seq, pending: snap } }
  }
  return { actions: [{ kind: 'reconcile', snap, clear: false }, ...eventActions(snap)], next }
}

// The 400 ms passed: apply the held snapshot.
export function flush(prev: Prev): Step {
  if (!prev.pending) return { actions: [], next: prev }
  return { actions: [{ kind: 'reconcile', snap: prev.pending, clear: false }], next: { seq: prev.seq, pending: null } }
}

// A local action (click, reset) was in flight: record the seq as seen, apply nothing, drop the held snapshot.
export function skip(prev: Prev, snap: StateSnapshot): Prev {
  if (prev.seq !== null && snap.seq === prev.seq) return prev
  return { seq: snap.seq, pending: null }
}
