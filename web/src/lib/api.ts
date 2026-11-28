import { currentClock, currentEpoch, useStore, retryByTool } from './store'
import { isMock } from './events'
import { mockDetails, type NotInFiling } from '../mocks/details'
import review from '../mocks/review.json'
import report from '../mocks/report.json'
import type { Details, Report, Review } from './types'

const BASE = '/api'
const MOCK_DELAY_MS = 400

const wait = <T>(v: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(v), MOCK_DELAY_MS))

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${path}`)
  return (await res.json()) as T
}

// Every command shows up as the same "listening" state whether it came from voice or a click.
// The store sets `retry` from the tool name (see retryByTool below).
function start(tool: string): void {
  useStore.getState().apply('listening', { tool })
}

function fail(e: unknown): void {
  useStore.getState().apply('error', { message: e instanceof Error ? e.message : String(e) })
}

let detailsSeq = 0
let lastMetric = 'data_center_revenue'

// A request that outlives reset() must not repopulate the screen. Compare the epoch before applying.
export async function runReview(): Promise<void> {
  start('run_variance_review')
  const e0 = currentEpoch()
  try {
    const r = isMock()
      ? await wait(review as Review)
      : await post<Review>('/review', { company: 'NVDA', base: 'Q2 FY2027', actual: 'Q3 FY2027' })
    if (currentEpoch() === e0) useStore.getState().apply('review.ready', r)
  } catch (e) {
    if (currentEpoch() === e0) fail(e)
  }
}

export async function openDetails(metric: string): Promise<void> {
  const seq = ++detailsSeq
  const e0 = currentEpoch()
  lastMetric = metric
  start('get_variance_details')
  useStore.getState().openDrawer(metric)
  try {
    const r: Details | NotInFiling = isMock()
      ? await wait(mockDetails(metric))
      : await post<Details | NotInFiling>('/details', {
          review_id: useStore.getState().review?.review_id ?? '',
          metric,
        })
    if (seq !== detailsSeq || currentEpoch() !== e0) return // a newer openDetails call wins; reset() wins over both
    if ('status' in r) {
      useStore.getState().apply('refusal', { metric: r.metric, message: r.message ?? 'no XBRL mapping or manual source' })
    } else {
      useStore.getState().apply('details.open', r)
    }
  } catch (e) {
    if (seq !== detailsSeq || currentEpoch() !== e0) return
    useStore.getState().closeDrawer() // a skeleton must not stay up after a failed request
    fail(e)
  }
}

export async function runReport(audience = 'CFO'): Promise<void> {
  start('generate_review_report')
  const e0 = currentEpoch()
  try {
    const r = isMock()
      ? await wait(report as Report)
      : await post<Report>('/report', { review_id: useStore.getState().review?.review_id ?? '', audience })
    if (currentEpoch() === e0) useStore.getState().apply('report.ready', r)
  } catch (e) {
    if (currentEpoch() === e0) fail(e)
  }
}

// Restores what the backend remembers after a page refresh. Errors are swallowed: the backend may be down.
// The snapshot is dropped if any review/details/report was applied (SSE or click) or reset() ran while it loaded.
export async function loadState(signal?: AbortSignal): Promise<void> {
  if (isMock()) return
  const clock = currentClock()
  try {
    const res = await fetch(`${BASE}/state`, { signal })
    if (!res.ok) return
    const s = (await res.json()) as {
      review?: Review | null
      drawer_metric?: string | null
      details?: Details | null
      report?: Report | null
    }
    if (signal?.aborted || currentClock() !== clock) return
    const st = useStore.getState()
    if (s.review) st.apply('review.ready', s.review)
    // A report closes the drawer (see store), so the drawer restore only runs without one.
    if (s.report) st.apply('report.ready', s.report)
    else if (s.details) st.apply('details.open', s.details)
    else if (s.drawer_metric) void openDetails(s.drawer_metric)
  } catch {
    // backend down or aborted on unmount; the page stays in its empty state
  }
}

retryByTool.run_variance_review = () => void runReview()
retryByTool.get_variance_details = () => void openDetails(lastMetric)
retryByTool.generate_review_report = () => void runReport()
