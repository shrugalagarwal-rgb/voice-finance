import { currentEpoch, useStore, type Store } from './store'
import { mockDetails } from '../mocks/details'
import review from '../mocks/review.json'
import report from '../mocks/report.json'
import type { EventName, Report, Review } from './types'

const NAMES: EventName[] = ['listening', 'review.ready', 'details.open', 'report.ready', 'refusal', 'error']

export function isMock(): boolean {
  return new URLSearchParams(location.search).has('mock')
}

export function connectEvents(): () => void {
  return isMock() ? replayMock() : streamSse()
}

function streamSse(): () => void {
  let es: EventSource | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let delay = 1000

  const open = () => {
    es = new EventSource('/api/events')
    es.onopen = () => {
      delay = 1000
      useStore.setState({ connection: 'open' })
    }
    for (const name of NAMES) {
      es.addEventListener(name, (e) => {
        // The transport error event shares these names but has no data; only parse string payloads.
        const data = (e as MessageEvent<unknown>).data
        if (typeof data !== 'string') return
        let payload: unknown
        try {
          payload = JSON.parse(data)
        } catch {
          return
        }
        useStore.getState().apply(name, payload as never)
      })
    }
    // The browser retries on its own while CONNECTING; we only restart when it gives up (CLOSED).
    es.onerror = () => {
      // Offline while the browser retries (CONNECTING) and after it gives up (CLOSED).
      useStore.setState({ connection: 'offline' })
      if (es?.readyState !== EventSource.CLOSED) return
      timer = setTimeout(open, delay)
      delay = Math.min(delay * 2, 10_000)
    }
  }

  open()
  return () => {
    clearTimeout(timer)
    es?.close()
  }
}

// ?mock=1: replay the SSE sequence from HANDOFF §14 on timers, no network.
function replayMock(): () => void {
  useStore.setState({ connection: 'open' })
  // reset() bumps the epoch; late replay steps from the old run are then dropped.
  const e0 = currentEpoch()
  const apply: Store['apply'] = (event, payload) => {
    if (currentEpoch() === e0) useStore.getState().apply(event, payload)
  }
  const dc = mockDetails('data_center_revenue')
  const timers = [
    setTimeout(
      () => apply('listening', { tool: 'run_variance_review', utterance: 'Compare Q3 with Q2 and show key financial numbers' }),
      500,
    ),
    setTimeout(() => apply('review.ready', review as Review), 1500),
    setTimeout(
      () => apply('listening', { tool: 'get_variance_details', utterance: 'Show the underlying numbers for data center revenue' }),
      4000,
    ),
    setTimeout(() => {
      if ('variance' in dc) apply('details.open', dc)
    }, 4600),
    setTimeout(() => apply('listening', { tool: 'generate_review_report', utterance: 'Draft the review for the CFO' }), 8000),
    setTimeout(() => apply('report.ready', report as Report), 8800),
  ]
  return () => timers.forEach((t) => clearTimeout(t))
}
