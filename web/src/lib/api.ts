import { beginLocal, currentEpoch, endLocal, retryByTool, useStore, type StoreState } from './store'
import { isMock } from './poll'
import { mockDetails, mockReview } from '../mocks/details'
import report from '../mocks/report.json'
import type { Details, Report, Review } from './types'

const BASE = '/api'
const MOCK_DELAY_MS = 400

// A non-2xx response. The message is the engine's EngineError.to_dict() message, else the status text.
export class HttpError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const wait = <T>(v: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(v), MOCK_DELAY_MS))

async function request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const res = await fetch(BASE + path, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { message?: string } | null
    throw new HttpError(res.status, err?.message ?? (res.statusText || `HTTP ${res.status}`))
  }
  return (await res.json()) as T
}

// Every command shows up as the same "listening" state whether it came from voice or a click.
// The store sets `retry` from the tool name (see retryByTool below).
function start(tool: string): void {
  useStore.getState().apply('listening', { tool })
}

// 404 is a refusal (the engine has no such thing); anything else is an error. Same mapping for review and details.
function refuseOrFail(e: unknown, metric: string): void {
  if (e instanceof HttpError && e.status === 404) {
    useStore.getState().apply('refusal', { metric, message: e.message })
    return
  }
  useStore.getState().apply('error', { message: e instanceof Error ? e.message : String(e) })
}

let detailsSeq = 0

// A request that outlives reset() must not repopulate the screen. Compare the epoch before applying.
// beginLocal/endLocal keep poll snapshots from overwriting the result while the request is in flight.
// POST /api/review: `workbook` picks the engine's demo workbook ("clean" | "with_issues").
export async function runReview(): Promise<void> {
  start('run_variance_review')
  const e0 = currentEpoch()
  const workbook = useStore.getState().workbook
  beginLocal()
  try {
    const r = isMock()
      ? await mockReviewResult(workbook)
      : await request<Review>('POST', '/review', { company_id: 'demo_co', period: 'Q3', compare_period: 'Q2', workbook })
    if (currentEpoch() === e0) {
      useStore.setState({ reviewWorkbook: workbook })
      useStore.getState().apply('review.ready', r)
    }
  } catch (e) {
    // A review 404 is an error here (not a refusal): the review itself failed, not a question the engine declined.
    if (currentEpoch() === e0) useStore.getState().apply('error', { message: e instanceof Error ? e.message : String(e) })
  } finally {
    endLocal()
  }
}

// Mock path: the sample for the selected workbook, after the same delay as the HTTP path.
function mockReviewResult(workbook: string): Promise<Review> {
  const r = mockReview(workbook)
  if (r === null) throw new Error(`No sample for workbook "${workbook}" (MOCK).`)
  return wait(r)
}

// Drawer identity is the row_key ("marketing|advertising"), the same key voice and the table use.
export async function openDetails(rowKey: string): Promise<void> {
  const seq = ++detailsSeq
  const e0 = currentEpoch()
  start('get_variance_details')
  useStore.getState().openDrawer(rowKey) // also sets selectedMetric, which the voice retry reads as "last requested row"
  beginLocal()
  try {
    const current = useStore.getState().review
    const r = isMock()
      ? await mockDetailsResult(rowKey, current)
      : await detailsRequest(current?.review_id ?? '', current?.rows.find((x) => x.row_key === rowKey))
    if (seq !== detailsSeq || currentEpoch() !== e0) return // a newer openDetails call wins; reset() wins over both
    useStore.getState().apply('details.open', r)
  } catch (e) {
    if (seq !== detailsSeq || currentEpoch() !== e0) return
    // a skeleton must not stay up after a failed request (a 404 shows its refusal inside the drawer instead)
    if (!(e instanceof HttpError && e.status === 404)) useStore.getState().closeDrawer()
    refuseOrFail(e, rowKey)
  } finally {
    endLocal()
  }
}

// GET /api/review/{review_id}/details?department=&category= (HANDOFF §5). A row not in the current review is a 404.
function detailsRequest(reviewId: string, row: Review['rows'][number] | undefined): Promise<Details> {
  if (!row) throw new HttpError(404, 'That line is not in the current review.')
  const q = `department=${encodeURIComponent(row.department ?? '')}&category=${encodeURIComponent(row.category ?? '')}`
  return request<Details>('GET', `/review/${encodeURIComponent(reviewId)}/details?${q}`)
}

// Mock path: built from the current review. Unknown and excluded rows raise the 404 the HTTP path gives (a refusal).
function mockDetailsResult(rowKey: string, current: Review | null): Promise<Details> {
  const r = mockDetails(rowKey, current)
  if ('code' in r) throw new HttpError(404, r.message)
  return wait(r)
}

// POST /api/report. Not called by default (report is P1); kept exported for later.
export async function runReport(audience = 'CFO'): Promise<void> {
  start('generate_review_report')
  const e0 = currentEpoch()
  beginLocal()
  try {
    const r = isMock()
      ? await wait(report as Report)
      : await request<Report>('POST', '/report', { review_id: useStore.getState().review?.review_id ?? '', audience })
    if (currentEpoch() === e0) useStore.getState().apply('report.ready', r)
  } catch (e) {
    if (currentEpoch() === e0) useStore.getState().apply('error', { message: e instanceof Error ? e.message : String(e) })
  } finally {
    endLocal()
  }
}

// The row a details retry opens: the drawer's row, else the last requested (selected) row, else the first exception.
const retryRow = (s: StoreState): string | null => s.drawerMetric ?? s.selectedMetric ?? s.review?.exceptions[0] ?? null
const again = (run: () => Promise<void>): (() => void) => () => void run()

// Voice tool names and the click path share one handler per command.
retryByTool.run_variance_review = () => again(runReview)
retryByTool.run_budget_variance_review = () => again(runReview)
retryByTool.get_variance_details = (s) => {
  const row = retryRow(s)
  return row === null ? null : () => void openDetails(row)
}
