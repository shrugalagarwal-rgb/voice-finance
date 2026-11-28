# Frontend build summary (T01–T08)

Date: 2026-11-28. Manager: Claude. Implementers: `frontend-coder` subagents. Reviewer: `codex exec -s read-only`.

## Commits
| Commit | What |
|---|---|
| 697d254 | Scaffold `web/`: Vite 8, React 18.3.1, TS 7, Tailwind 4, shadcn (Base UI), motion, zustand, d3-scale, lucide; §12 tokens + Fira fonts; `types.ts`; `mocks/review.json` |
| 7be5fed | `tasks/README.md`, `tasks/T01–T08.md`, `reports/decisions.md` |
| 52aa7cd | T01 lib (format/store/events/api) + mocks |
| e276797 | T05 CommandBar; `--down-fg` contrast token |
| fe14319 | T03 ChecksPanel + Toasts (per-toast retry in store) |
| 95efb97 | T02 KpiTile + count-up |
| 8d76e55 | T04 VarianceTable + ReportPanel |
| 00687bb | T06 Waterfall |
| a870cfc | T07 SourceDrawer |
| ab07b19 | T08 App, TopBar, ShortcutsOverlay; Button `forwardRef` for React 18 |

Each task went through implement → codex review (`reports/Txx-review.md`) → fresh fixer (`## Fixes` in `reports/Txx.md`) → manager check → commit.

## Review findings
| Task | Findings | Fixed | Skipped (manager decision) |
|---|---|---|---|
| T01 | 8 | 7 | $999.6M shows as `$1.0B` (better than `$1000M`) |
| T02 | 6 | 5 | runtime reduced-motion toggle |
| T03 | 8 | 8 | — |
| T04 | 6 | 6 | (+1 manager fix: sr-only bridge table made non-focusable) |
| T05 | 4 | 3 | runtime reduced-motion toggle |
| T06 | 7 | 6 | sub-$1B tooltip in $M (follows §14) |
| T07 | 6 | 6 | — |
| T08 | 8 | 8 | (+1 manager fix: guidance label overlap; Button ref) |

## Verified in Chrome (dev server, `?mock=1`)
- Hands-free replay: review → Data Center drawer → CFO report. The drawer closes when the report arrives.
- No page overflow at 1440 and 1280 wide (viewport height capped at 766 px by the window, stricter than the 900/800 targets). Below `lg` the layout stacks and scrolls.
- Keyboard: Enter on a waterfall bar opens the drawer with focus inside, Esc returns focus to the bar. `?` overlay opens and closes and returns focus to an SVG bar. Shift+R does not reset, R does. A reset during the replay is not undone.
- Console clean after the Button fix.
- `npm run check` 57/57, `npm run build` passes, oxlint has 2 fast-refresh warnings only.

## Not verified / open
- No real backend run. `/api/state`, `/api/details` refusal shape and SSE are assumptions (see decisions.md).
- No screen-reader pass; a11y is from code review plus focus checks.
- Once, a run showed the tool name instead of the utterance in the command bar after a resize sequence. Not reproducible in 3 later runs.
- **HANDOFF.md was changed during the build (uncommitted, not by the manager):** SSE → 1 s polling of `/api/state` with `seq`, a new §13b/T09 polish checklist, and Excel/currency label changes. The current code still uses SSE (`lib/events.ts`). Needs a plan decision.
