import { create } from 'zustand'
import type { Details, EventMap, EventName, Refusal, Report, Review } from './types'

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
}

export interface StoreActions {
  apply: <E extends EventName>(event: E, payload: EventMap[E]) => void
  openDrawer: (metric: string) => void
  closeDrawer: () => void
  select: (metric: string | null) => void
  clearReport: () => void
  dismissToast: (id: string) => void
  reset: () => void
}

export type Store = StoreState & StoreActions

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
}

// Filled by api.ts at import time. Store never imports api, which imports store.
export const retryByTool: Record<string, (() => void) | undefined> = {}

// Internal (not in the contract). `requested` is the metric of the newest click-driven details
// request; `suppressed` is set when the drawer closes and cleared by the next command.
let requested: string | null = null
let suppressed = false
const accepts = (metric: string) => (requested !== null ? metric === requested : !suppressed)

// `epoch` bumps on reset(); `dataVersion` bumps when a review, details or report is applied.
// api.ts and events.ts compare these to drop results that a reset or a newer event has overtaken.
let epoch = 0
let dataVersion = 0
export const currentEpoch = (): number => epoch
export const currentClock = (): string => `${epoch}:${dataVersion}`

let toastSeq = 0
const TOAST_DEDUPE_MS = 1500
const recentToasts = new Map<string, number>()

// The backend sends each event over SSE and in the REST response, so one failure can arrive twice.
// Only an identical toast within TOAST_DEDUPE_MS is skipped; a later repeat failure still shows.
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
        set({
          status: 'working',
          tool: p.tool,
          lastUtterance: p.utterance ?? p.tool,
          error: null,
          retry: retryByTool[p.tool] ?? null,
        })
        return
      }
      case 'review.ready':
        dataVersion++
        set({ review: payload as EventMap['review.ready'], status: 'ready' })
        return
      case 'details.open': {
        const p = payload as EventMap['details.open']
        if (!accepts(p.variance.metric)) return
        dataVersion++
        set({
          details: p,
          drawerMetric: p.variance.metric,
          selectedMetric: p.variance.metric,
          detailsLoading: false,
          drawerRefusal: null,
          status: 'ready',
        })
        return
      }
      case 'report.ready':
        // The report takes the full width, so a drawer left open would cover it.
        dataVersion++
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
        if (!accepts(p.metric)) return
        set((s) => ({
          toasts: pushToast(s.toasts, 'refusal', `Not in filing: ${p.message}`),
          ...(s.detailsLoading && s.drawerMetric === p.metric ? { drawerRefusal: p, detailsLoading: false } : {}),
          status: 'ready',
        }))
        return
      }
      case 'error': {
        const p = payload as EventMap['error']
        set((s) => ({
          status: 'error',
          error: p.message,
          toasts: pushToast(s.toasts, 'error', p.message, s.retry ?? undefined),
        }))
        return
      }
    }
  },

  openDrawer: (metric) => {
    requested = metric
    suppressed = false
    set({ drawerMetric: metric, selectedMetric: metric, detailsLoading: true, details: null, drawerRefusal: null })
  },

  closeDrawer: () => {
    requested = null
    suppressed = true
    set({ drawerMetric: null, details: null, drawerRefusal: null, detailsLoading: false })
  },

  select: (metric) => set({ selectedMetric: metric }),

  clearReport: () => set({ report: null }),

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  reset: () => {
    epoch++
    requested = null
    suppressed = false
    recentToasts.clear()
    // The connection is not screen state: the stream stays open across a reset.
    set((s) => ({ ...initial, connection: s.connection }))
  },
}))
