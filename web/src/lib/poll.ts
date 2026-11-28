import { currentClock, currentEpoch, localBusy, useStore, type Store } from './store'
import { decide, flush, skip, type Action, type Prev } from './poll-logic'
import { mockDetails, mockReview } from '../mocks/details'
import type { StateSnapshot } from './types'

const POLL_MS = 1000
const OFFLINE_POLL_MS = 2000
const REQUEST_TIMEOUT_MS = 3000
const MIN_WORKING_MS = 400

export function isMock(): boolean {
  // VITE_FORCE_MOCK=1 at build time (Vercel demo) = always mock; otherwise only ?mock=… turns it on.
  return import.meta.env.VITE_FORCE_MOCK === '1' || new URLSearchParams(location.search).has('mock')
}

let prev: Prev = { seq: null, pending: null }
let holdTimer: ReturnType<typeof setTimeout> | undefined
let holdEpoch = 0

// Runs the actions decide() or flush() returned against the store.
function run(actions: Action[]): void {
  for (const a of actions) {
    const st = useStore.getState()
    switch (a.kind) {
      case 'listening':
        st.apply('listening', { tool: a.tool })
        break
      case 'refusal':
        st.apply('refusal', a.payload)
        break
      case 'error':
        st.apply('error', a.payload)
        break
      case 'reconcile':
        st.reconcile(a.snap, a.clear)
        break
      case 'hold':
        clearTimeout(holdTimer)
        holdEpoch = currentEpoch()
        holdTimer = setTimeout(onHoldEnd, MIN_WORKING_MS)
        break
    }
  }
}

// A held snapshot that a newer one replaced (or that was flushed) must not fire its timer.
function advance(next: Prev, actions: Action[]): void {
  if (prev.pending && !next.pending) clearTimeout(holdTimer)
  prev = next
  useStore.setState({ seq: next.seq })
  run(actions)
}

function onSnapshot(snap: StateSnapshot): void {
  const step = decide(prev, snap, useStore.getState())
  advance(step.next, step.actions)
}

function onHoldEnd(): void {
  holdTimer = undefined
  const step = flush(prev)
  const dropped = currentEpoch() !== holdEpoch // reset() overtook the held result
  advance(step.next, dropped ? [] : step.actions)
}

async function fetchState(signal: AbortSignal): Promise<StateSnapshot | null> {
  try {
    const res = await fetch('/api/state', { signal })
    return res.ok ? ((await res.json()) as StateSnapshot) : null
  } catch {
    return null // backend down, timed out or stopped; the caller decides what that means
  }
}

// Fills the demo workbook choice. On failure the store keeps its fallback list ['clean', 'with_issues'].
async function loadWorkbooks(): Promise<void> {
  try {
    const res = await fetch('/api/workbooks')
    if (!res.ok) return
    const list = (await res.json()) as unknown
    if (Array.isArray(list) && list.length > 0 && list.every((w) => typeof w === 'string')) {
      // The choice must be one the list offers, or the select would show a name the store does not send.
      useStore.setState((s) => ({ workbooks: list, workbook: list.includes(s.workbook) ? s.workbook : list[0] }))
    }
  } catch {
    // keep the fallback list
  }
}

// One request in flight at a time: the next poll is scheduled after this one settles.
export function startPolling(): () => void {
  if (isMock()) return replayMock()
  prev = { seq: null, pending: null }
  void loadWorkbooks()
  let stopped = false
  let fails = 0
  let pollTimer: ReturnType<typeof setTimeout> | undefined
  let inflight: AbortController | undefined

  const tick = async (): Promise<void> => {
    const ctl = new AbortController()
    inflight = ctl
    const clock = currentClock() // a click or reset that starts or ends while this request is in flight makes its snapshot stale
    const guard = setTimeout(() => ctl.abort(), REQUEST_TIMEOUT_MS)
    const snap = await fetchState(ctl.signal)
    clearTimeout(guard)
    if (stopped) return
    if (snap) {
      fails = 0
      useStore.setState({ connection: 'open' })
      if (localBusy() || currentClock() !== clock) advance(skip(prev, snap), [])
      else onSnapshot(snap)
    } else if (++fails === 2) {
      // Offline wins over a pending command, so the click fallback is enabled again.
      useStore.setState((s) => ({ connection: 'offline', status: s.status === 'working' ? 'ready' : s.status }))
    }
    pollTimer = setTimeout(tick, fails >= 2 ? OFFLINE_POLL_MS : POLL_MS)
  }

  void tick()
  return () => {
    stopped = true
    clearTimeout(pollTimer)
    clearTimeout(holdTimer)
    inflight?.abort()
    prev = { ...prev, pending: null }
  }
}

// ?mock=1 (clean) or ?mock=issues (with issues): replay the event sequence from HANDOFF §14 on timers, no network.
function replayMock(): () => void {
  useStore.setState({ connection: 'open' })
  const sample = mockReview(useStore.getState().workbook)
  if (sample === null) return () => undefined
  // reset() bumps the epoch; late replay steps from the old run are then dropped.
  const e0 = currentEpoch()
  const apply: Store['apply'] = (event, payload) => {
    if (currentEpoch() === e0) useStore.getState().apply(event, payload)
  }
  // The drawer data comes from the replayed review, so ?mock=issues shows its own file, not the clean sample.
  const drill = mockDetails('marketing|advertising', sample)
  const timers = [
    setTimeout(
      () =>
        apply('listening', {
          tool: 'run_variance_review',
          utterance: 'Run our Q3 budget-versus-actual review and compare it with Q2',
        }),
      500,
    ),
    setTimeout(() => apply('review.ready', sample), 1500),
    setTimeout(
      () =>
        apply('listening', {
          tool: 'get_variance_details',
          utterance: 'Why is Marketing Advertising over budget? Show me the source figures.',
        }),
      4000,
    ),
    setTimeout(() => {
      if (!('code' in drill)) apply('details.open', drill)
    }, 4600),
  ]
  return () => timers.forEach((t) => clearTimeout(t))
}
