_Claude review (`feature-dev:code-reviewer`, read-only). Codex was at its usage limit; see decisions.md._

Checked and correct: the shortcuts (1, 2, R, ?; no 3, no Draft report), the guards, the table/report slot (mounts only one), the lazy drawer and report, the TopBar chip ("Demo Company · Q3 vs Q2 · CAD"), the v5.1 hint, label-in-name on the compact buttons, and the reset epoch.

| Priority | Finding | file:line |
|---|---|---|
| P2 | Below lg the table wrapper has no horizontal scroll, so 7 columns overflow at phone width. | App.tsx:172 |
| P2 | `ReportFailed` says "Retry from the command bar", but no retry control exists, and lazy() caches the fallback. | App.tsx:58 |
| P2 | If the SourceDrawer chunk fails, the fallback renders nothing, so clicks and key 2 do nothing silently. | App.tsx:18-22 |
| P2 | "Show sources" and key 2 do nothing when there is no exception and no selection, yet the button is not aria-disabled. | CommandBar.tsx:101, App.tsx:126 |
| P3 | The selected row can differ from the first exception (as specified). | CommandBar.tsx:45 |
| P3 | Keys 1 and 2 are unreachable on AZERTY: digits need Shift, and Shift returns early. | App.tsx:116 |
| P3 | `h-screen lg:overflow-hidden` clips content on short viewports (≤700px). | App.tsx:147,155 |
| P3 | `h-screen` is 100vh, which mobile URL bars cover; use `h-dvh`. | App.tsx:147 |
| P3 | `<aside aria-label>` and the inner `<section aria-labelledby>` share a name, giving two landmarks. | App.tsx:167 |
| P3 | The overlay switch label changes with its state, so state is announced twice. | ShortcutsOverlay.tsx:64 |
| P3 | The kbd badges still show when shortcuts are off. | CommandBar.tsx:96,106 |
| P3 | The CommandBar focus-return effect is armed only by a click; a stale flag can steal focus later. | CommandBar.tsx:32-40 |
| P3 | Nested scroll regions between the report `ul` and the wrapper. | App.tsx:172, ReportPanel.tsx:71 |
| P3 | Both the TopBar and CommandBar live regions announce the working state. | TopBar.tsx:47, CommandBar.tsx:62 |

Not verified by the reviewer: browser fit, KPI wrapping, rail scroll, focus return, `/?mock=1` replay.
