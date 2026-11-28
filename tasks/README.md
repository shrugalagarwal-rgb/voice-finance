# Task rules (read before any Txx.md)

> **2026-11-28 decision:** the headline demo is now the engine's budget-vs-actual review (`demo_co`, CAD). `tasks/T12.md` overrides the NVIDIA-specific parts below (metric ids, format helpers, guidance). Types mirror `engine/models.py`.

App lives in `web/`. Spec: HANDOFF.md §11–14. Shared types: `web/src/lib/types.ts` (do not edit; it mirrors the backend contract).

## Ownership
- Edit **only** the files listed in your task. Never edit `types.ts`, `index.css`, `package.json`, `components/ui/button|sheet|tooltip.tsx`, or another task's files.
- Do not install packages or run `shadcn add`. Installed: react 18, motion (`motion/react`), zustand 5, d3-scale, lucide-react, shadcn Button/Sheet/Tooltip (Base UI underneath), `cn` from `@/lib/utils`.
- If you need something another task owns (a store action, a format helper), do **not** add it. Write it under "Needs" in your report.
- Do not commit.

## Order
T01 first (lib + mocks). T02–T07 in parallel after T01. T08 last (wires everything). Then T10 (polling replaces SSE), T12 (engine contract), T11 (flow), T13 (UI pass 2), then the remaining T09 items.

## Contract from T01 (other tasks import these exactly)
`@/lib/store` → `useStore` (zustand hook). State fields:
`status: 'idle'|'working'|'ready'|'error'`, `tool`, `lastUtterance`, `error`, `review: Review|null`,
`drawerMetric: string|null`, `details: Details|null`, `detailsLoading: boolean`, `drawerRefusal: Refusal|null`,
`report: Report|null`, `selectedMetric: string|null`, `toasts: Toast[]`, `retry: (() => void)|null`, `connection: 'connecting'|'open'|'offline'` (T08).
Actions: `apply(event, payload)`, `openDrawer(metric)`, `closeDrawer()`, `select(metric|null)`, `clearReport()`, `dismissToast(id)`, `reset()`.
`Toast = { id: string; kind: 'refusal'|'error'; message: string; retry?: () => void }`.

`@/lib/api` → `runReview()`, `openDetails(metric)`, `runReport(audience = 'CFO')`. They update the store themselves (click fallback = same result as voice). Components call these, never `fetch`. (`loadState` removed in T10: the first poll hydrates.)

`@/lib/poll` (T10, replaces `@/lib/events`) → `startPolling(): () => void` (polls `GET /api/state` every 1 s, or mock replay when `?mock=1`), `isMock(): boolean`, `markApplied(key)` (api.ts only).
`@/lib/poll-logic` (pure, Node-testable) → `decide(prev, snap)`, `keyOf(type, payload)`, types `Prev`, `Action`.

`@/lib/format` → `toNum`, `money`, `bn`, `pct`, `pts`, `perShare`, `fmtValue`, `fmtChange`, `fmtPct`, `arrow`, `metricLabel`, `segmentMetric` (signatures in T01.md).

## Metric ids
KPIs: `revenue`, `gross_margin_pct`, `operating_income`, `ebitda`, `net_income`, `eps_diluted`.
Waterfall segment bars: `segmentMetric(label)` → e.g. `'Data Center'` → `data_center_revenue`. Total bars → `revenue`.
Report `fact_ids` look like `revenue:Q3 FY2027`; the metric is the part before `:`.

## Design rules (HANDOFF §12, enforced in review)
- Use token classes: `bg-bg bg-card bg-card-2 border-border text-fg text-fg-muted text-up text-down text-down-fg text-total text-guide text-computed text-manual`. No raw hex in components. Red **text** uses `text-down-fg` (4.5:1 on every surface); `--down` is for bars, icons and borders.
- All numbers: class `num` (Fira Code, tabular). Minus is U+2212 (format.ts handles it).
- Color never alone: up/down also shows ▲/▼ and a sign; checks show ✓/✗ icons plus text.
- Radius: cards `rounded-lg` (12px), controls `rounded-md` (8px). 1px borders, no card shadows.
- Motion: transform/opacity only, < 500 ms (loops excepted), no overshoot on numbers; honor reduced motion (`useReducedMotion` from `motion/react`).
- A11y: `aria-label` on icon-only buttons, visible focus (global 2px ring already in index.css), min text 12px, every clickable number is a `<button>` or has role/tabIndex/Enter+Space.
- Empty states invite; never "No data".

## Verify before reporting
From `web/`: `npm run typecheck` and `npx oxlint <your files>`. Errors in other tasks' unfinished files: ignore, mention them. T01 also runs `npm run check`.

## Report
Write `reports/<ID>.md`: files changed, what works, what you skipped, "Needs" (if any). Fix rounds append a `## Fixes` section to the same file.
