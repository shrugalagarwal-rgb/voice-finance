_Claude review (`feature-dev:code-reviewer`, read-only, quick pass), plus the manager's browser check._

| Priority | Finding | Outcome |
|---|---|---|
| P2 | The KPI delta is `whitespace-nowrap` at every width, so it overflows the narrow lg tiles. | **Confirmed at 1280** ("+17.14%" ran into "of 11 lines"). Manager fix: `max-lg:whitespace-nowrap`. Re-measured: 0 cross-tile overlaps, 0 tiles overflowing at 1280 and 1440; one line at 768. |
| P2 | Below lg, DOM order (KPI, chart, rules, **table**, aside) differs from visual order (… aside, table): focus order mismatch (WCAG 2.4.3 / 1.3.2). | Confirmed. **Follow-up, not fixed** (code freeze): needs the table wrapper after `<aside>` in the DOM with explicit lg grid placement. |
| P3 | Favourability under the line name keeps label-in-name; it's announced as part of the row header. | OK |
| P3 | At lg the table has no overflow handling; check 1024. | At 1280 the table ends at x=830, before the rail at 854, with no cell overflow. Money cells also got `whitespace-nowrap` (they wrapped to "CAD / 100,000"). 1024 not measured. |
| P3 | `tableOverflows` is recomputed only on resize/review/report. | Pre-existing; low risk. |
