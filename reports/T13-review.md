_Claude review (`feature-dev:code-reviewer`, read-only), plus the manager's browser measurements (production preview; live API and `?mock=issues`; 1440×900)._

**Manager browser findings:**
- **P1 layout:** the rail spans grid rows 1–2, and both are auto rows. The rail's full content height (5 exceptions + 4 warnings + headline) stretches the KPI row: a gap of about 300 px between the KPI strip and the chart. The chart then flexes to **530 px** SVG (page 1663 px). The bars are geometrically correct, but the Budget bar sits below the first screen.
- **Pass:** A1 (no inner scrollers in the rail or table), A3 (footnote → "Active rules" 33 px), A4 (`?mock=issues` drawer shows `sample_company_q2_q3_with_issues.xlsx`), A5 (after closing the drawer, MOCK at y=20 and Ready are visible; header top 0), no horizontal overflow, console clean.

**Reviewer findings:**
| Priority | Finding | file:line |
|---|---|---|
| P2 | The table wrapper `overflow-x-auto` clips focus rings, worse now that the first column is flush (`first:pl-0`). | App.tsx:184, VarianceTable.tsx:61,65,153 |
| P2 | The rail spanning two auto rows stretches the KPI row (same as the manager's P1). | App.tsx:166,178 |
| P3 | A5's root cause is inferred; the fix verified OK in the browser. | TopBar.tsx:34 |
| P3 | At viewports under 720 px tall, both the root and the document scroll; the sticky header sticks to the root. | App.tsx:158 |
| P3 | The table's horizontal scroller below lg has no tabIndex/role/label. | App.tsx:184 |
| P3 | The command row scrolls out of view once the page scrolls. | App.tsx:162 |
