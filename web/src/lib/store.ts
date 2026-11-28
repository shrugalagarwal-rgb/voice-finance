import { create } from 'zustand'
import type { Details, EventMap, EventName, Refusal, Report, Review, StateSnapshot, WorkbookName } from './types'
import { drawerAllowed } from './poll-logic'

export type Status = 'idle' | 'working' | 'ready' | 'error'

export interface Toast {
  id: string
  kind: 'refusal' | 'error'
  message: string
  retry?: () => void
}

export interface StoreState {
  status: Status
  tool: string | null
  lastUtterance: string | null
  error: string | null
  review: Review | null
  drawerMetric: string | null
  details: Details | null
  detailsLoading: boolean
  drawerRefusal: Refusal | null
  report: Report | null
  selectedMetric: string | null
  toasts: Toast[]
  retry: (() => void) | null
  connection: 'connecting' | 'open' | 'offline'
  // Demo workbook for the next review. workbooks is filled from GET /api/workbooks (fallback: the two demo names).
  workbook: WorkbookName
  workbooks: string[]
  // Workbook the displayed review was run with (set by runReview); null until one runs in this session.
  reviewWorkbook: WorkbookName | null
  // Internal (not in the contract). seq of the last snapshot poll.ts decided on, and the seq at which the user closed the drawer.
  seq: number | null
  dismissedSeq: number | null
}

export interface StoreActions {
  apply: <E extends EventName>(event: E, payload: EventMap[E]) => void
  // Makes the screen match a snapshot: review, report, then drawer. clear = restart or first snapshot.
  reconcile: (snap: StateSnapshot, clear: boolean) => void
  openDrawer: (metric: string) => void
  closeDrawer: () => void
  select: (metric: string | null) => void
  clearReport: () => void
  dismissToast: (id: string) => void
  setWorkbook: (workbook: WorkbookName) => void
  reset: () => void
}

export type Store = StoreState & StoreActions

// The workbook a review ran on, read from its input file name, so the select matches the screen.
export const workbookOf = (r: Review): WorkbookName => (r.inputs.workbook_file.includes('with_issues') ? 'with_issues' : 'clean')

// A review that is newly shown sets the select to its workbook. The same review_id keeps the user's pending choice.
const syncWorkbook = (s: StoreState, r: Review): Partial<StoreState> =>
  s.review?.review_id === r.review_id ? {} : { workbook: workbookOf(r), reviewWorkbook: workbookOf(r) }

// `?mock=issues` opens the with-issues workbook by default; everything else starts on clean.
const startWorkbook = (): WorkbookName =>
  new URLSearchParams(location.search).get('mock') === 'issues' ? 'with_issues' : 'clean'

const initial: StoreState = {
  status: 'idle',
  tool: null,
  lastUtterance: null,
  error: null,
  review: null,
  drawerMetric: null,
  details: null,
  detailsLoading: false,
  drawerRefusal: null,
  report: null,
  selectedMetric: null,
  toasts: [],
  retry: null,
  connection: 'connecting',
  seq: null,
  dismissedSeq: null,
  workbook: startWorkbook(),
  workbooks: ['clean', 'with_issues'],
  reviewWorkbook: null,
}

// Filled by api.ts at import time. Store never imports api, which imports store.
// A handler reads the state at failure time and returns null when there is nothing to retry (no row to retry).
export type RetryFor = (s: StoreState) => (() => void) | null
export const retryByTool: Record<string, RetryFor | undefined> = {}
export const retryFor = (tool: string | null, s: StoreState): (() => void) | null =>
  (tool && retryByTool[tool]?.(s)) || null

// Internal (not in the contract). `requested` is the metric of the newest click-driven details
// request; `suppressed` is set when the drawer closes and cleared by the next command.
let requested: string | null = null
let suppressed = false
const accepts = (metric: string) => (requested !== null ? metric === requested : !suppressed)

// `epoch` bumps on reset(); api.ts and mock replay compare it to drop results a reset has overtaken.
let epoch = 0
export const currentEpoch = (): number => epoch

// Local (click) requests in flight. Polls that overlap one, or start before one ends, are not applied.
let localPending = 0
let localClock = 0
export const beginLocal = (): void => {
  localPending++
  localClock++
}
export const endLocal = (): void => {
  localPending = Math.max(0, localPending - 1)
  localClock++
}
export const localBusy = (): boolean => localPending > 0
export const currentClock = (): number => localClock

let toastSeq = 0
const TOAST_DEDUPE_MS = 1500
const recentToasts = new Map<string, number>()

// The poll and the REST response can both report the same failure, so one identical toast within TOAST_DEDUPE_MS is skipped.
function pushToast(toasts: Toast[], kind: Toast['kind'], message: string, retry?: () => void): Toast[] {
  const key = `${kind}|${message}`
  const now = Date.now()
  const last = recentToasts.get(key)
  if (last !== undefined && now - last < TOAST_DEDUPE_MS) return toasts
  recentToasts.set(key, now)
  return [...toasts, { id: `toast-${++toastSeq}`, kind, message, ...(retry ? { retry } : {}) }]
}

export const useStore = create<Store>()((set) => ({
  ...initial,

  apply: (event, payload) => {
    switch (event) {
      case 'listening': {
        const p = payload as EventMap['listening']
        requested = null
        suppressed = false
        set((s) => ({
          status: 'working',
          tool: p.tool,
          lastUtterance: p.utterance ?? p.tool,
          error: null,
          retry: retryFor(p.tool, s),
        }))
        return
      }
      case 'review.ready': {
        const r = payload as EventMap['review.ready']
        set((s) => ({ review: r, status: 'ready', ...syncWorkbook(s, r) }))
        return
      }
      case 'details.open': {
        const p = payload as EventMap['details.open']
        if (!accepts(p.row.row_key)) return
        set({
          details: p,
          drawerMetric: p.row.row_key,
          selectedMetric: p.row.row_key,
          detailsLoading: false,
          drawerRefusal: null,
          status: 'ready',
        })
        return
      }
      case 'report.ready':
        // The report takes the full width, so a drawer left open would cover it.
        requested = null
        suppressed = true
        set({
          report: payload as EventMap['report.ready'],
          status: 'ready',
          drawerMetric: null,
          details: null,
          drawerRefusal: null,
          detailsLoading: false,
        })
        return
      case 'refusal': {
        const p = payload as EventMap['refusal']
        set((s) => ({
          toasts: pushToast(s.toasts, 'refusal', `Not in the workbook: ${p.message}`),
          ...(s.detailsLoading && s.drawerMetric === p.metric && accepts(p.metric)
            ? { drawerRefusal: p, detailsLoading: false }
            : {}),
          status: 'ready',
        }))
        return
      }
      case 'error': {
        const p = payload as EventMap['error']
        // The retry is for the most recent command (any seq), so a poll error still gets one when its listening was missed.
        set((s) => {
          const retry = retryFor(s.tool, s)
          return {
            status: 'error',
            error: p.message,
            retry,
            toasts: pushToast(s.toasts, 'error', p.message, retry ?? undefined),
          }
        })
        return
      }
    }
  },

  reconcile: (snap, clear) =>
    set((s) => {
      const want = snap.details && snap.drawer_metric ? snap.drawer_metric : null
      const open = want !== null && (want === s.drawerMetric || drawerAllowed(snap, s, clear))
      const review = snap.review ?? null
      const report = snap.report ?? null
      const hasScreen = review !== null || report !== null || open
      return {
        review,
        report,
        drawerMetric: open ? want : null,
        details: open ? (snap.details ?? null) : null,
        selectedMetric: open ? want : s.selectedMetric,
        detailsLoading: false,
        drawerRefusal: open && s.drawerMetric === want ? s.drawerRefusal : null,
        dismissedSeq: clear ? null : s.dismissedSeq,
        // A snapshot ends a working state, unless a local click is still running.
        status: s.status === 'working' && !localBusy() ? (hasScreen ? 'ready' : 'idle') : s.status,
        ...(review ? syncWorkbook(s, review) : {}),
      }
    }),

  openDrawer: (metric) => {
    requested = metric
    suppressed = false
    localClock++
    set({ drawerMetric: metric, selectedMetric: metric, detailsLoading: true, details: null, drawerRefusal: null })
  },

  closeDrawer: () => {
    requested = null
    suppressed = true
    localClock++
    set((s) => ({ drawerMetric: null, details: null, drawerRefusal: null, detailsLoading: false, dismissedSeq: s.seq }))
  },

  select: (metric) => set({ selectedMetric: metric }),

  clearReport: () => set({ report: null }),

  // Changing the workbook does not run anything; the next review uses it.
  setWorkbook: (workbook) => set({ workbook }),

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  reset: () => {
    epoch++
    localClock++
    requested = null
    suppressed = false
    recentToasts.clear()
    // The connection is not screen state: polling continues across a reset. The seq is kept, so only a newer snapshot repopulates.
    // The chosen workbook and its list are user choices, not screen state, so reset keeps them.
    set((s) => ({ ...initial, connection: s.connection, seq: s.seq, dismissedSeq: s.seq, workbook: s.workbook, workbooks: s.workbooks }))
  },
}))
