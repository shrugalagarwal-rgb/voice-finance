_Claude review (`feature-dev:code-reviewer`, read-only). Codex was at its usage limit; see decisions.md._

| Priority | Finding | file:line |
|---|---|---|
| P1 | None. No money arithmetic beyond the allowed department aggregation. The cents sum and the reconciliation guard match the spec. Currency comes from `review.currency`. Revenue favourability follows the rule's `unfavourable_when`. | n/a |
| P2 | Department bars break label-in-name. The aria-label starts with the full label, but the visible text is the value label ("▲ CAD +38,500"), then an x label truncated to "Marketi…". | Waterfall.tsx:268-270, 296-305, 331 |
| P2 | SVG `<g role=button>` focus relies on the global `:focus-visible` outline, which is inconsistent on SVG. The fallback stroke comes from a `focus` state that is also set on mouse click. | Waterfall.tsx:265-266, 280-283, 340-344 |
| P2 | The aria-describedby from T06 is gone; the tooltip is aria-hidden and nothing describes the bar. | Waterfall.tsx:213-219, 361-364 |
| P2 | Reduced motion is incomplete: the transition still tweens bars on resize. | Waterfall.tsx:277-279 |
| P3 | The "Axis starts at" caption is derived from the scale, not taken from the JSON. Defensible, because the T06 caption is kept. | Waterfall.tsx:99-103, 384-386 |
| P3 | The working state has no screen-reader cue (no aria-busy). | Waterfall.tsx:116-119, 221-241 |
| P3 | Value labels can overlap with many departments or at narrow widths. | Waterfall.tsx:285-295 |
| P3 | Department grouping is case-sensitive. | Waterfall.tsx:62-63 |
| P3 | A zero-sum department uses the `--total` fill, so it reads as a total bar. | Waterfall.tsx:112-114, 263 |
| P3 | CountUp mid-tween frames pass fractional values to `money`. The final frame is exact. | count-up.tsx:22-34 |
| P3 | `favOf` is duplicated in KpiTile and Waterfall. | KpiTile.tsx:14-19; Waterfall.tsx:38-43 |

Not verified by the reviewer: no app run, no checks run, no tamper test of the guard.
