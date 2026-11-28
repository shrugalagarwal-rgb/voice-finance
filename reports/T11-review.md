_Claude review (`feature-dev:code-reviewer`, read-only), plus the manager's browser check against the live API (preview, emulated viewports)._

**Manager browser findings:**
- 1440×900: SVG 253 px, bars 70/54/44/8/5/155 px, no page scroll, live data correct, console clean.
- 1280×800: SVG 182 px, no page scroll. **P2: KPI values overflow 3 of 5 tiles** ("CAD 410,000" runs into "CAD +60,000").
- 768: stacks, scrolls vertically, no horizontal overflow.
- **P2: after a reload, a review hydrated from `/api/state` leaves the command bar on the idle hint** "Try: Run our Q3 review". It should mirror `review.headline`.
- **P2: the workbook select shows "Clean" while the displayed review is with_issues** (hydrated from the server). The store workbook isn't synced from `review.inputs.workbook_file`.

**Reviewer findings:**
| Priority | Finding | file:line |
|---|---|---|
| P2 | transformOrigin in absolute px on `motion.g` (fill-box) may make bars grow from the wrong point. Use originX 0.5 and originY 1. | Waterfall.tsx:305 |
| P2 | Nothing stops the waterfall collapsing as RulesLine grows. Add an lg min-height floor or cap RulesLine. | App.tsx:170-174 |
| P2 | The sticky header can cover a focused row (no scroll-padding-top). | App.tsx:182, VarianceTable.tsx:152 |
| P2 | KPI values overflow at 1024–1280; the skeleton is wider than a tile. | KpiTile.tsx:37,40 |
| P3 | The sticky header does nothing below lg, because the overflow-x wrapper is the scroll container. | App.tsx:182 |
| P3 | With border-collapse, the header hairline doesn't stick with the header. | VarianceTable.tsx:153 |
| P3 | Focus outlines are clipped against overflow edges (table, rail buttons). | App.tsx:182, ChecksPanel.tsx:192 |
| P3 | `rail-fill` lasts 400 ms against an i×80 ms tick stagger; the colour isn't the 6 % hairline; the line overruns the last marker. | ChecksPanel.tsx:197 |
| P3 | "No data warnings." breaks the "never say No data" rule (§14.3). | ChecksPanel.tsx:202 |
| P3 | Stale "64 px" comment; the pill is 56 px. | CommandBar.tsx:21,61 |
