import { useStore, retryByTool } from './store'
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

export async function runReview(): Promise<void> {
  start('run_variance_review')
  try {
    const r = isMock()
      ? await wait(review as Review)
      : await post<Review>('/review', { company: 'NVDA', base: 'Q2 FY2027', actual: 'Q3 FY2027' })
    useStore.getState().apply('review.ready', r)
  } catch (e) {
    fail(e)
  }
}

export async function openDetails(metric: string): Promise<void> {
  const seq = ++detailsSeq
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
    if (seq !== detailsSeq) return // a newer openDetails call wins
    if ('status' in r) {
      useStore.getState().apply('refusal', { metric: r.metric, message: r.message ?? 'no XBRL mapping or manual source' })
    } else {
      useStore.getState().apply('details.open', r)
    }
  } catch (e) {
    if (seq !== detailsSeq) return
    useStore.getState().closeDrawer() // a skeleton must not stay up after a failed request
    fail(e)
  }
}

export async function runReport(audience = 'CFO'): Promise<void> {
  start('generate_review_report')
  try {
    const r = isMock()
      ? await wait(report as Report)
      : await post<Report>('/report', { review_id: useStore.getState().review?.review_id ?? '', audience })
    useStore.getState().apply('report.ready', r)
  } catch (e) {
    fail(e)
  }
}

// Restores what the backend remembers after a page refresh. Errors are swallowed: the backend may be down.
export async function loadState(): Promise<void> {
  if (isMock()) return
  try {
    const res = await fetch(`${BASE}/state`)
    if (!res.ok) return
    const s = (await res.json()) as {
      review?: Review | null
      drawer_metric?: string | null
      details?: Details | null
      report?: Report | null
    }
    const st = useStore.getState()
    if (s.review) st.apply('review.ready', s.review)
    if (s.report) st.apply('report.ready', s.report)
    if (s.details) st.apply('details.open', s.details)
    else if (s.drawer_metric) void openDetails(s.drawer_metric)
  } catch {
    // backend down; the page stays in its empty state
  }
}

retryByTool.run_variance_review = () => void runReview()
retryByTool.get_variance_details = () => void openDetails(lastMetric)
retryByTool.generate_review_report = () => void runReport()
