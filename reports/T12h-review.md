_Claude review (`feature-dev:code-reviewer`, read-only), plus the manager's browser check at 1440×900 `/?mock=issues`._

**Manager browser findings (take precedence):**
- **P1:** The waterfall plot is still squashed. Bars and labels sit in a strip about 40 px tall at the top of a roughly 190 px plot area, and the Budget bar is about 8 px. The hero has to use its height.
- **P2:** The table's `operations|utilities` row (excluded) shows only "Excluded", without its reason ("Actual is empty in Q3 Actuals!D15; line not calculated"). T12g acceptance 2 fails.
- **False alarm:** the reviewer's KPI overflow. All five values fit on one line at 1440.

**Reviewer findings:**
| Priority | Finding | file:line |
|---|---|---|
| P2 | Value labels can collide at narrow band widths: nothing shrinks or hides them. | Waterfall.tsx:268, 302-312 |
| P2 | x labels longer than 3 lines, plus the excluded note, overflow the 66 px BOTTOM. | Waterfall.tsx:31, 109-122, 291-300 |
| P2 | The transactions table scrolls without tabIndex, role or aria-label, so keyboard users can't scroll it. | SourceDrawer.tsx:93 |
| P3 | A department whose rows are all excluded falls back to an excluded row as its drill target. | Waterfall.tsx:71 |
| P3 | The running levels for bar geometry are accumulated in the UI. Geometry only and never displayed; accepted. | Waterfall.tsx:54-75 |
| P3 | The money-key regex is case-sensitive, and numeric cells are left-aligned. | SourceDrawer.tsx:88, 107 |
| P3 | Tooltip can't be dismissed with Escape (WCAG 1.4.13); low impact. | Waterfall.tsx:383-396 |
| P3 | Row keys missing from `review.rows` are dropped silently. | Waterfall.tsx:56 |
