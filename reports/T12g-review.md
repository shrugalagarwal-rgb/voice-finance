_Claude review (`feature-dev:code-reviewer`, read-only). No P1. Core requirements met (see reports/T12g.md)._

**Manager browser check (`/?mock=issues`, 1440×900):**
- **Passes:** KPIs (CAD 410,000, +60,000, 5 of 11 lines); Software Licences % shows "—"; Utilities is muted, not a button, and left out of the bars (Operations −6,000 with "1 line excluded", Engineering +31,000); the warnings render with visible severity and the banner; the select is labelled.
- **Fails:** the excluded row's reason is missing in the table. Sent to the T12h fixer.

| Priority | Finding | file:line |
|---|---|---|
| P2 | `/api/workbooks` may return a list without the current workbook. The select then shows the first option while the store still sends the old name. | poll.ts:81-83, CommandBar.tsx:101-112 |
| P2 | `disabled={working}` on the select drops focus when voice starts work. Use aria-disabled plus an onChange guard. | CommandBar.tsx:104 |
| P3 | Changing the workbook gives no visible or announced hint until Run. | CommandBar.tsx:105 |
| P3 | The label is always visible and shrink-0, so it overflows below md. | CommandBar.tsx:98-100 |
| P3 | mockDetails returns the clean sample (different review_id) for marketing advertising under with_issues. | details.ts:37 |
| P3 | A review 404 is shown as a refusal with metric 'review'; an unknown workbook is an error. | api.ts:65 |
| P3 | `truncate` on a native select does nothing. | CommandBar.tsx:106 |
