# HANDOFF.md — Voice Finance (v5, 2.5-hour build)

> **Status 2026-11-28, ~13:40 ET.** About 2.5 hours remain. This file is now the single plan for all three teammates and their Claude agents. It replaces v1-v4.
> **Product: a general, configurable financial workbench. First workflow shipped: budget-versus-actual variance review on a synthetic company workbook, driven by VoiceOS through MCP.** Public-filing data (SEC/XBRL, NVIDIA) was dropped: too messy and too slow for this window. Do not build it.
> If anything here conflicts with `engine/README.md` or the real sample JSON in `data/samples/`, the engine and the samples win for data shapes.

---

## 0. Current status and what is left

| Piece | Owner | Status |
|---|---|---|
| Engine: workbook reader, company rules, variance, lineage, tests | Dev (DevArshSingh) | Done, in `main` (`engine/`, `data/`, `tests/`) |
| FastAPI backend + `/api/state` polling endpoint | Madhur (madhurjindal74) | Not on GitHub yet |
| VoiceOS MCP server (2 tools, 3rd optional) | Madhur | Not on GitHub yet |
| Frontend components, polling client, a11y, Lighthouse 100/100/91 | Shrugal + agents | Built on the OLD data shape |
| **T12: switch frontend to the engine's real response** | Shrugal's agents | **Next, highest priority** |
| T11 flow pass (less blocky) | Shrugal's agents | After T12 |
| T09 polish (remaining items) | Shrugal's agents | Only cheap items |

**Proposed clock (ET, confirm the real deadline):** contract and wiring by 14:15; click path end to end by 14:30; voice run plus voice follow-up by 15:00; no new features after 15:10; code freeze 15:30; rehearse twice and record a backup clip until the deadline.

**Rule of the next 2.5 hours:** nothing is added that is not in P0. If a task threatens the deadline, cut by the P0/P1 list in section 2.

---

## 1. What we are building

**Workbench model (the general idea).** Three plug-in parts around one engine:
1. **Data source**: a company workbook in a documented layout (today: Excel; later: CSV, ERP exports, filings). Each source is a loader that returns the same normalised rows.
2. **Company config**: that company's approved rules (formulas by ID, materiality thresholds, favourable/unfavourable direction, currency).
3. **Workflow**: what to run on the data (today: budget-versus-actual variance review; roadmap, not built: quarterly review, scenario analysis, reporting).
Add a company by adding a config plus a workbook. Add a workflow by adding a function over the same normalised rows. The engine, API, MCP tools and UI do not change per company.

**Voice Finance** is a configurable financial workbench for companies. It reads company financial spreadsheets, applies the company's approved financial rules, runs repeatable calculations, and presents results with their source data and calculation trail.

The long-term product has two layers:
1. **Reusable financial engine:** spreadsheet/document ingestion, data mapping, approved formulas, deterministic calculations, validation, comparisons, scenario analysis, and traceability.
2. **Configurable workflows:** budget-versus-actual reviews, quarterly reviews, variance investigations, financial reporting, and eventually more advanced modelling.

VoiceOS is the conversational interface and workflow controller. It calls real MCP tools that execute financial operations, not merely transcribe a question.

**Hackathon promise:** one complete company finance workflow.

> "Run our Q3 budget-versus-actual review, compare actual spending with budget, flag material variances, and show me the source figures."

The web app displays the results. The same workflow starts by button (fallback) or by VoiceOS through MCP.

**Do not pitch this as a complete enterprise finance platform.** It is a working first workflow on an architecture built to expand. Say it demonstrates a general workbench: one engine, per-company configs, one workflow, one defined workbook structure, synthetic data.

**Core claim:** every number is computed in Python from the workbook and the company's approved rules, never by the language model, and every result shows its formula, inputs and source cell.

---

## 2. MVP scope

### P0: must work by the end
1. Load one known-format synthetic company workbook (preloaded demo workbook; upload only if time allows).
2. Read Budget and Actuals for Q2 and Q3. A Transactions sheet is optional.
3. Load a company rules file with the approved variance formula, materiality thresholds and favourable/unfavourable direction.
4. Calculate in Python: Variance = Actual − Budget; Variance % = (Actual − Budget) / Budget with safe handling of zero or missing budgets; favourability by expense versus revenue.
5. Compare the selected period with the prior period.
6. Flag rows that meet the configured materiality thresholds.
7. Show totals, a department/category table, exceptions, formula definitions, and source worksheet/row/cell references.
8. VoiceOS connects to at least one working custom MCP tool that runs the review and returns a meaningful result.
9. Voice follow-up drills into one flagged variance and returns its source rows and calculation.
10. A working click fallback for every core demo action.

### P1: only after P0 works
- Edit a materiality threshold in the UI, or choose a second company configuration.
- Scenario analysis (for example exclude one transaction) without modifying source data.
- Generate or export a report.
- More than one workbook layout or company.
- More advanced financial metrics.

### Out of scope for these 150 minutes
Arbitrary Excel understanding; production multi-tenant security, SSO, permissions, audit compliance; real confidential data; full DCF, forecasting or every formula; a visual formula builder; polished onboarding. **Use synthetic data only. Do not claim out-of-scope capabilities exist. No SEC filings, no XBRL, no public-company data.**

---

## 3. Architecture

```
                         VoiceOS
                            |
                     Custom MCP server  (mcp_server/)
                            |
                  calls the same backend API over HTTP
                            |
        +-------------------+--------------------+
        |                   |                    |
   Web frontend       FastAPI backend       Company rules
   (web/)             (api/, :8000)         (data/company_rules.json)
        |                   |                    |
        |             Financial engine (engine/) <+
        |                   |
        +------ polls /api/state ----------------+
                            |
                 Structured Excel workbook (data/sample_company_q2_q3.xlsx)
```

- The **Python engine** owns parsing, rule application, calculations, validation and traceability. Nobody else recomputes a number.
- The **FastAPI backend** exposes the app API and keeps the latest review and UI state in memory (a server restart clears demo state).
- The **MCP server** exposes domain tools and **calls the FastAPI endpoints over HTTP**, so voice and click share one operation and the web app state updates.
- The **frontend** calls the API for buttons and **polls `GET /api/state` every 1 s** so a result started by VoiceOS appears on screen. No SSE, no WebSockets.

Continue with the repo's existing stack: Vite, React 18, TypeScript, Tailwind 4, shadcn, zustand, motion. Do not replace working frameworks.

---

## 4. Team ownership

### Shrugal: frontend (`web/`)
Single-page workbench dashboard; "Load demo workbook" and "Run review" buttons; company/rules summary showing active formula and thresholds; summary cards and budget-versus-actual table; exception/variance panel; detail drawer with formula, inputs, source sheet/row/cell and validation status; polling of `/api/state`. Build against mock JSON first (the engine's real sample). **Do not** put financial formulas in the browser. A "Note to finance manager" / Guard placeholder only if everything else is done; do not build a hook.
Frontend agents (Herdr): Opus manager, Haiku `frontend-coder` subagents, Codex reviewer. Task specs are in `tasks/`. Only Opus commits.

### Dev (DevArshSingh): data and calculation engine (`engine/`, `data/`, `tests/`)
Done: synthetic workbook and schema, `company_rules.json`, workbook loading and normalisation, variance and period comparison, favourability, materiality, edge cases (zero budget, missing values, duplicates, inconsistent periods/units), evidence per result (file, sheet, row/cell, inputs, rule id, result), tests. Remaining: add the doc `docs/build_plan.md` the README mentions (or fix the reference), fix anything the API or frontend finds, keep the loader interface source-agnostic. **Do not** write frontend code or duplicate business logic.

### Madhur (madhurjindal74): backend API and VoiceOS MCP (`api/`, `mcp_server/`)
FastAPI with the endpoints in section 5; a separate custom MCP server using VoiceOS's documented setup; a small number of useful tools; MCP tools call the same API as the frontend; connect the MCP server in VoiceOS and test spoken commands early; concise tool results. **Do not** compute finance in handlers or let the LLM write formulas.

Suggested MCP tools:
1. `run_budget_variance_review(period, company_id, compare_period)`: runs the full review, returns summary, review id, top exceptions and a short explanation (use `review.headline`).
2. `get_variance_details(department, category)`: supporting inputs, calculations, source cells and validation for one exception (use `details.explanation`).
3. `trace_calculation(metric, row_key)`: formula definition, rule/version, inputs, source references, arithmetic. Only if time allows.
Tools 1 and 2 are sufficient. Tool 1 is the required integration; tool 2 shows contextual follow-up.

All three: your own git name and email. **No Co-Authored-By or any AI attribution** in commits or PRs. `git config core.hooksPath .githooks` (chmod +x on Mac). Pull before you push. Backend code stays out of `web/`.

---

## 5. Shared data contract

The contract is the **real engine output** in `data/samples/review_q3_vs_q2.json`, `details_marketing_advertising.json` and `trace_marketing_advertising_variance.json`, documented in `engine/README.md`. Numbers are JSON numbers (never formatted strings). The frontend formats currency and percentages; currency comes from `review.currency` (CAD).

### Review request
```json
{ "company_id": "demo_co", "period": "Q3", "compare_period": "Q2" }
```

### Review response (real fields)
Top level: `review_id` (hash of inputs), `company_id`, `company`, `period`, `compare_period`, `currency`, `status` (`complete` | `complete_with_warnings`), `headline` (voice-safe text), `summary`, `rules_applied[]`, `rows[]`, `exceptions[]` (row keys, largest |variance| first), `warnings[]`, `inputs` (file names, sha256, rules version, engine version).
- `summary`: `totals_basis:"expense"`, `total_budget`, `total_actual`, `total_variance`, `total_variance_percent`, `exceptions_count`, `rows_count`, `rows_excluded`, `by_line_type.{expense,revenue}` each with `budget, actual, variance, variance_percent, prior_actual, actual_change, actual_change_percent, rows_included`. Totals are **expense** totals; revenue is separate.
- `rows[]`: `row_key` (e.g. `marketing|advertising`), `department`, `category`, `line_type`, `rule_id`, `budget`, `actual`, `variance`, `variance_percent` (null when budget is 0), `favourability`, `is_exception`, `exception_reason`, `status` (`ok|warning|excluded`), `source{file,sheet,row,budget_cell,actual_cell}`, `prior{...}`, `calculations[]` (`metric, rule_id, formula, inputs, expression, result`), `validation[]`.
- `warnings[]`: `{code, severity, message, sheet, row, row_key}`. Severity `error` on a row means it was excluded from the calculation and totals. Missing or ambiguous data produces a warning, never an invented number.

Demo expected result (Q3 vs Q2): expenses budget 350,000, actual 398,000, variance +48,000 (+13.71%); revenue budget 580,000, actual 560,000, variance −20,000 (−3.45%); 4 exceptions: Marketing/Advertising +40,000 (C5/D5), Sales/Product Revenue −32,000, Engineering/Cloud Hosting +16,000, Sales/Services Revenue +12,000.

### API (base `http://localhost:8000`, CORS for `http://localhost:5173` and `http://127.0.0.1:5173`)
| Method | Path | Returns |
|---|---|---|
| GET | `/api/health` | backend status |
| POST | `/api/review` | body `{company_id, period, compare_period}` -> Review |
| GET | `/api/review/latest` | latest Review (voice-triggered refresh) |
| GET | `/api/review/{review_id}/details?department=&category=` | details and calculation lineage |
| GET | `/api/review/{review_id}/trace?metric=&row_key=` | calculation trace |
| GET | `/api/state` | `{seq, event:{type,payload}|null, review|null, drawer_metric|null, details|null, report|null}` |

**State polling.** One in-memory state. Every voice or click action sets `state.event` and increments `state.seq` by 1; never reset or reuse `seq` while the server runs. The frontend polls `/api/state` every 1 s and reacts only when `seq` changes; a lower `seq` means fresh state after a restart. `drawer_metric` holds the open row key. Event types: `listening {tool}`, `review.ready` (Review), `details.open` (details), `error {message}`. The frontend plays a minimum 400 ms "Working…" before applying a result.

**Errors.** Engine `EngineError` -> `*_not_found` = 404, everything else 422, body `err.to_dict()`. Keep error message text identical wherever it appears. Store the `Review` object in memory; details and trace read from it so a follow-up uses the numbers the user saw.

Madhur writes the exact `/api/state` JSON with a real review inside to `api/README.md`; the frontend codes against that file.

---

## 6. Company rules: what is real in the MVP

Do not claim arbitrary company formulas. `data/company_rules.json` proves the engine loads company-specific rules:

```json
{
  "company_id": "demo_co", "company_name": "Demo Company", "currency": "CAD", "version": "2026-11-28.1",
  "rules": {
    "expense_variance": { "rule_id": "expense_variance_v1", "applies_to": "expense", "formula": "actual - budget",
      "unfavourable_when": "positive", "materiality_amount": 10000, "materiality_percent": 5, "materiality_logic": "all" },
    "revenue_variance": { "rule_id": "revenue_variance_v1", "applies_to": "revenue", "formula": "actual - budget",
      "unfavourable_when": "negative", "materiality_amount": 10000, "materiality_percent": 5, "materiality_logic": "all" }
  }
}
```
It is configuration-driven, not a rule-authoring product. `formula` text is matched against an approved list (`engine/rules.SUPPORTED_FORMULAS`), never executed; anything else is rejected at load. **Never execute raw formula code supplied by an LLM.** `materiality_logic: "all"` = amount AND percent thresholds both met (demo setting).

---

## 7. Schedule and checkpoints (2.5 h, proposed clock)

| Time (ET) | Shrugal: frontend | Dev: engine | Madhur: API and MCP |
|---|---|---|---|
| now–14:15 | **T12:** types, mocks, store, UI switched to the real engine response | Push docs; support integration; confirm response edge cases | Pull main; FastAPI with `/api/review`, `/api/state` (seq), CORS; MCP hello-world in VoiceOS |
| 14:15–14:45 | T11 flow pass; wire real API; click path end to end | Fix issues found; verify numbers vs expected | `run_budget_variance_review` live in VoiceOS; `get_variance_details`; MCP calls the API |
| **14:30 checkpoint** | Click-triggered review shows on screen | Numbers match expected values | Spoken command runs the review |
| 14:45–15:10 | Drawer, rules panel, states, polish | One validation/refusal case; regression tests | Two voice commands work; voice result appears on dashboard without clicking Run |
| **15:00 checkpoint** | Full flow by click | Evidence verified | Voice run + voice follow-up work |
| **15:10 no new features** | Freeze UI; fix integration only | Freeze engine | Freeze API/MCP; test voice and click fallback |
| 15:30 code freeze | Rehearse; backup screen | Verify outputs | Rehearse voice phrases; prepare fallback if voice fails |
| 15:30–deadline | Rehearse twice; record a backup clip | | |

Hard checkpoints: contract fixed now (it is the sample JSON); at 14:30 review runs by click and one voice command, or stop adding features and fix the end-to-end path; at 15:00 voice follow-up works; at 15:10 no new features; at 15:30 code freeze except demo-breaking bugs.

---

## 8. Demo flow (3 min)
1. Show the company setup: Demo Company, its configured expense/revenue rules and materiality thresholds (rules panel).
2. Ask by voice: "Run our Q3 budget-versus-actual review and compare it with Q2."
3. Show the work: dashboard fills with totals, department/category variances and flagged exceptions.
4. Investigate by voice: "Why is Marketing Advertising over budget? Show me the source figures."
5. Show traceability: workbook, sheet, cell (C5/D5), inputs, formula and arithmetic in the drawer.
6. Close: "The same engine can use another company's configuration and data, while VoiceOS lets finance teams run and investigate workflows conversationally."
Do not claim enterprise readiness or support for arbitrary workbooks.

---

## 9. Definition of done

**Product:** user can load the demo workbook; the app shows active company rules and thresholds; a Q3 versus Q2 review completes; at least two material variances are flagged by the configured thresholds; the user can drill into one variance; results show formula, inputs and source locations; missing or ambiguous data produces a warning, not an invented number.
**VoiceOS:** connects to the MCP server; a spoken request calls `run_budget_variance_review`; the review appears on the dashboard without pressing Run; a spoken follow-up calls `get_variance_details` for the same review; the click fallback still works.
**Reliability:** same input gives the same result; zero budget, missing values and duplicate rows are handled explicitly; rehearsed at least twice; a backup click-through or short recording is ready.

---

## 10. Risks and fallbacks
| Risk | Response |
|---|---|
| VoiceOS connection takes too long | Test hello-world immediately. Minimal MCP server. Keep click fallback. Never spend the last hour on it. |
| Frontend and backend schemas drift | The sample JSON and `api/README.md` are the contract. |
| Workbook parsing is a time sink | One fixed documented workbook and a preloaded fixture. |
| Formula mapping ambiguous | Return a warning and ask. Do not guess. |
| Live dashboard update from VoiceOS is hard | Poll `/api/state` every 1 s (already the design). |
| CORS blocks the browser | Backend enables CORS for localhost:5173. |
| Hook/Guard cannot be tested | Leave an extension point; not required. |
| Arbitrary formulas are unsafe | Predefined rule IDs only; never execute model-written code. |
| Voice misheard | External mic; click buttons; keyboard shortcuts 1/2/3 |
| Total failure | Backup clip recorded before the deadline. |

---

## 11. Instructions for Claude Code (all three teammates)

We are building Voice Finance, a configurable AI financial workbench. The 150-minute MVP is one workflow: budget-versus-actual variance analysis on a synthetic, known-format Excel workbook.
- Shrugal owns the frontend (`web/`). Do not overwrite it or build a competing frontend. Dev owns the engine. Madhur owns FastAPI, the MCP server and VoiceOS testing.
- First inspect the repository, stack and existing work. Do not replace frameworks, delete work or restructure without need.
- Implement only P0 (section 2). All financial calculations stay in the shared Python engine. The button route and the MCP tools call the same API operation. The frontend shows that response and polls `/api/state`.
- Implement the first two MCP tools. Add `trace_calculation` only if the core is done. Use the official VoiceOS pattern and verify the local SDK/transport requirements instead of assuming.
- Work in small steps; run the app and tests after each integration; report exact start commands; do not claim a feature works until it is exercised end to end; cut by P0/P1 if the deadline is threatened.
- **Acceptance test:** a spoken VoiceOS command runs the Q3-versus-Q2 review, the dashboard updates, and a spoken follow-up retrieves the source details for one flagged variance. The button fallback performs the same operation.

## 12. VoiceOS integration reference
Official guide: https://www.voiceos.com/guide/build-mcp-integration. Python with `mcp` / `FastMCP`, tools via `@mcp.tool()`, connect a local server in VoiceOS Settings -> Integrations -> Custom Integrations with a launch command such as `python3 /absolute/path/to/server.py`. Confirm the installed VoiceOS version and local setup first. Do not build hooks or Guard in this window.

---

## 13. Rubric and judges (estimates, not judge data)

| Category | Max | Est. now | Target | What earns it |
|---|---|---|---|---|
| Technical execution | 30 | 18 | 27 | MCP tool end to end, deterministic engine, click fallback, tests with known expected values |
| Impact | 25 | 17 | 22 | Finance teams re-running variance reviews by hand; "one wrong number reaches the CFO" |
| Innovation | 20 | 12 | 17 | Configurable rules engine, calculation lineage to the source cell, refusal on ambiguous data |
| Design/UX | 15 | 8 | 13 | Waterfall + source drawer reacting live to voice, one screen |
| Pitch | 10 | 6 | 9 | One story, one aha, rehearsed, backup video |

Scores are the team's estimates, not judge data.

Group C judges (from search snippets only):
- **Andrei Gladkikh** (ANDRAI, B2B AI software): "Who pays?" Win with the opening pain.
- **Lucas Krawczak** (Advance Labs, applied AI): "Real work or voice wrapper?" Win with the voice run plus voice drill-down chain.
- **Wajeeh Alam** (Waterloo CS, SWE at Oro): architecture, determinism, failure handling. Win with deterministic rules, source-cell lineage and the warning-not-guess beat.
- The judges PNG lists Lucas twice. Fourth judge unknown [VERIFY].

---


---

## 14. Frontend: UX concept (budget variance)

### 14.1 One-screen rule
Fits a 1440×900 laptop. Judges watch from a distance: large numbers, few elements. The screen reacts to voice; the mouse is not needed.

### 14.2 Layout (continuous surface, see T11)
```
 ● Voice Finance   Demo Company · Q3 vs Q2 · CAD            ◉ status   ?
        [ "Run our Q3 review…"   Run review 1   Show sources 2 ]   (floating pill)
 Expense budget | Expense actual | Variance | Exceptions | Revenue variance   (KPI strip)
 WATERFALL: expense budget -> department variances -> expense actual   | EXCEPTIONS and WARNINGS
                                                                      | (connected list)
                                                                      | headline callout
 Active rules: formula · materiality amount/percent · logic
 Table: department · category · budget · actual · variance · % · favourability · flag
```
Waterfall is the hero, KPI strip second, right rail holds exceptions and warnings. Source drawer slides from the right. No new page.

### 14.3 States
| Region | Empty | Loading | Ready | Error |
|---|---|---|---|---|
| Command bar | Hint "Try: Run our Q3 review" | Pulsing orb plus tool name | Transcript plus tick | Red text plus Retry |
| KPI strip | Skeleton | Shimmer | Count-up | "—" plus tooltip |
| Waterfall | Ghost bars | Bars grow, staggered | Interactive | Message plus table fallback |
| Exceptions | "No review yet" | Dots fill | List with reasons | — |
| Drawer | Closed | Slides in with skeleton | Formula, inputs, source cell, rule | Warning text (amber) |
Empty states invite; never say "No data".

### 14.4 Interaction
Every row and bar opens the drawer; voice does the same and outlines the related bar. `Esc` closes. Shortcuts `1` run review, `2` details for the selected row, `R` reset; a `?` overlay lists them. Hover and focus show the same tooltip (signed value, CAD, %).

### 14.5 Drawer content, top to bottom
1. Department · category and variance, large.
2. Formula in mono (`actual − budget`) and the expression with the real numbers (`140000 − 100000 = 40000`).
3. Inputs table: budget, actual, prior-period actual and change.
4. Source: file, sheet, row, cells (`Q3 Actuals!C5 / D5`), copy button.
5. Rule id, version and materiality reason (`exception_reason`).
6. Status chips: `Exception`, `Unfavourable` / `Favourable`, `Warning`, `Excluded`.

---
## 15. Frontend: visual design system

From the ui-ux-pro-max search ("fintech analytics dashboard dark data-dense", density 8), adapted.

**Style:** dark, data-dense, calm. Navy-black page, slate cards, one green accent. No gradients on data. One subtle ambient background, top bar only. Avoid: light default, rainbow charts, glassmorphism on data, emoji icons.

```css
:root{
  --bg:#020617; --card:#0E1223; --card-2:#1E293B; --border:#334155;
  --fg:#F8FAFC; --fg-muted:#94A3B8; --accent:#22C55E;
  --up:#22C55E; --down:#EF4444; --total:#64748B;
  --guide:#60A5FA; --computed:#A78BFA; --manual:#F59E0B; --ring:#FFFFFF;
}
```
Color never carries meaning alone. Up/down bars also show a signed value and ▲/▼.

**Type:** Fira Sans for UI. Fira Code for numbers, tags, formulas, with `font-variant-numeric: tabular-nums` so digits don't jitter. Fonts: `https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;500;600&family=Fira+Sans:wght@400;500;600&display=swap`. Scale: KPI 36/600, section title 14/500, body 14, min 12. Alternative: Inter + JetBrains Mono.

**Shape:** spacing 4/8/12/16/24/32. Card radius 12, controls 8, 1px borders, no card shadows. The drawer may use one soft shadow.

**Waterfall:**
- Q2 total (grey) → one bar per segment change (green/red) → Q3 total (grey). 4–8 bars; group small ones into "Other".
- Signed value label above each bar in $B, 1 decimal (`+5.2`, `−0.2`).
- Dashed guidance line (`--guide`), label "Guidance X.X".
- Thin connector lines between bar tops.
- If the y-axis starts above zero, caption it.
- Accessible fallback: the variance table holds the same numbers.

**Motion (under 500 ms, transform and opacity only):**
| Event | Animation | Time |
|---|---|---|
| Review ready | KPI count-up; bars grow from baseline, 60 ms stagger | 400–600 ms |
| Checks | Ticks appear one by one | 80 ms stagger |
| Drawer | Slide from right plus fade; linked bar pulses once | 250 in / 180 out |
| Report | Bullets type in line by line | cap 1.2 s |
| Listening | Orb breathes 1→1.08 | loop 1.2 s |

Spring for the drawer, ease-out for bars. No overshoot easing on numbers or tables. Honor `prefers-reduced-motion`.

**Accessibility:** text contrast ≥ 4.5:1 (check `--fg-muted` on `--card`); 2px visible focus ring; `aria-label` on icon-only buttons; drawer is a dialog with focus moved in and returned on close; toasts `aria-live="polite"`.

---


---

## 16. Frontend: inspiration sources

Firecrawl scrape of the user's bookmark list on 2026-11-28 (second pass added 21st.dev, Mobbin, Manus, Footer; getlayers.io was a wrong domain, real one is getlayers.ai). Gallery sites are image-based, so scrapes returned names and descriptions, not visuals. Browse them by eye before building.

| Source | From scrape | Use for |
|---|---|---|
| **Motion-Primitives** motion-primitives.com | Open-source animated UI kit for React, Next.js, Tailwind. Includes Animated Number, Sliding Number, Text Shimmer, Text Scramble, Border Trail, Glow Effect, Spotlight, Morphing Dialog, Morphing Popover, Transition Panel, In View, Progressive Blur, Toolbar Dynamic, Dock | KPI digits (Sliding Number), "Working…" text (Text Shimmer), active tile (Border Trail), drawer (Morphing Dialog / Transition Panel) |
| **React Bits** reactbits.dev | Free animated React components. Count Up (formatting, decimals), backgrounds Dot Field, Line Waves, Soft Aurora, Radar, Shape Grid, Beams, Grainient; Hold Button | Count Up for KPIs; Dot Field or Shape Grid at ≤8% opacity behind top bar; Radar as listening indicator; Hold Button for push-to-talk |
| **Watermelon UI** ui.watermelon.sh | Dashboards (Capitalio, Gridline, Tallie, portfolio), Data Table, Sheet, macOS Sidebar, Contextual AI Bar, Voice Transcribe, Voice Chat Disclosure, Voice Note | Voice Transcribe / Contextual AI Bar as command-bar pattern; Sheet for drawer; Capitalio and Tallie for finance layout reference |
| **Motion** motion.dev | React/JS/Vue animation (ex Framer Motion): layout animations, AnimatePresence, springs. **AnimateNumber is Motion+ only (paid)** | Drawer enter/exit, layout shifts. Don't use AnimateNumber |
| **GSAP** gsap.com | Pricing page lists Core, ScrollTrigger, Draggable, Flip, MotionPath, Observer, ScrollTo, Text | Optional, waterfall timeline only. Don't mix with Motion on one element. Check license [VERIFY] |
| **ThreeUI** threeui.com | Three.js components and templates; Glass AI Button, Spark Badge | Optional mic button style. No WebGL on data areas |
| **Haikei** haikei.app | SVG generators (blob scene, layered waves, low poly, blurry gradient), SVG/PNG export | One static title-screen SVG, zero runtime cost |
| **GetLayers** getlayers.ai (not .io) | 65 cinematic marketing-site templates, filterable by tone (37 dark) and industry (6 Fintech: Kelder, Held-Mint, Flora, Stride, Lumen, Stackside). Prompts for premium layers are paywalled | Mood reference for title card or pitch intro only. Marketing-site style, wrong for the data screen |
| **CTA.gallery** | Image gallery of CTA sections; scrape returned names only | One primary button per screen. Browse by eye |
| **Navbar Gallery** | 519 navbars by type: Mega Menu 144, Dropdown 127, Full Screen 105, Static 82, Side Bar 51 | Use the Static type: logo left, period chip centre, status right. No mega menu |
| **404s.design** | Gallery of 404 pages; scrape returned names only | Tone for the not-found page and error toasts: plain, confident, one recovery action |
| **Minimal Gallery** minimal.gallery | Has a Finance tag: Fey, Index, Runway Financial, Pipe, Tempo, Slash, Imprint, Xapo Bank, Acctual, Valar | Browse the Finance tag for whitespace and type restraint. Fey (feyapp.com) is the closest dark finance reference |
| **21st.dev** | 12,000+ React/Tailwind/shadcn components: Cards & grids 1.4K, Buttons 1.8K, Navigation 559. Has AI Voice Input, AI Loader, Number Ticker. Free tier: 2 copies per day | Mic button (AI Voice Input) and loader. Source lands in repo as shadcn registry code |
| **Bento Grids** bentogrids.com | 286 bento examples, filter Dark/Light | Tile proportions for the KPI row |
| **Mobbin** | 600k+ screens. Finance+ (60 investment/banking/crypto apps) is Team plan only | Free account: browse dashboard and onboarding patterns by eye |
| Footer.design, Manus | Footer gallery; Manus is a light-theme product landing page | Not useful: single-screen app, no footer to design |

**Fast picks (copy source into `src/components/ui/`, no extra dependency per component):**
1. KPI numbers: Motion-Primitives Sliding Number.
2. Command bar: Watermelon Voice Transcribe pattern plus Text Shimmer while working.
3. Drawer: shadcn Sheet (right) animated with Motion `AnimatePresence`.
4. Listening: CSS breathing orb, or React Bits Radar small.
5. Ambient: React Bits Dot Field ≤8% opacity, top bar only. Drop it if FPS dips.
6. Active tile: Border Trail on the KPI tied to the open drawer.

---


## 17. Frontend: anti-AI-slop checklist

Source: the 24-item anti-ai-slop-website checklist, mapped to a local single-screen Vite + React dashboard. Items marked N/A need a public multi-page site. Not yet verified by Lighthouse: run it after T08 and fill the scores.

| # | Item | Verdict for Voice Finance | Action |
|---|---|---|---|
| 1 | SSR / pre-render | N/A. Live polling dashboard, no SEO need | Ship a real `index.html` shell with title, meta, and a `<noscript>` line |
| 2 | Clean page source | Do | `lang="en"`, charset, viewport; `header`/`nav`/`main`/`section`; one `h1` (may be visually hidden) |
| 3 | No source maps in prod | Do | `build.sourcemap: false` in `vite.config.ts` |
| 4 | Small bundles | Do | Named lucide imports only; lazy-load SourceDrawer and ReportPanel; main chunk under 200 KB gzip; Dot Field lazy or dropped |
| 5 | Clean console | Do | No `console.log`, no React key warnings, no failed asset 404s |
| 6-8 | robots, sitemap, llms.txt | Skip for demo | If deployed publicly: `robots.txt` only |
| 9-11 | Unique title, meta, h1 | Do | Title "Voice Finance · Hands-free earnings analyst", one 140-160 char description, one `h1` |
| 12 | Canonical | Only if deployed | Add with final URL |
| 13-14 | Internal links, breadcrumbs | N/A | Single screen |
| 15 | Alt text | Do | Waterfall `role="img"` with `aria-label` summary, variance table is the text fallback; decorative icons `aria-hidden` |
| 16-17 | JSON-LD, LocalBusiness | N/A | Skip |
| 18 | OG / Twitter image | Do | One 1200x630 image plus og:title/description/image, `twitter:card=summary_large_image`, for sharing the pitch link |
| 19 | No placeholder text | Do | Grep for "Lorem", "TODO", "Company Name", "example". Mock numbers must be labelled fake and never reach the demo |
| 20 | Favicon | Do | Custom SVG favicon plus 180 px apple-touch-icon; remove the Vite default |
| 21 | Branded 404 | Do | Unknown route shows a not-found screen with nav and a "Back to review" action; add `noindex` |
| 22 | Custom domain | Skip | Optional after the hackathon |

Task for Opus: add this as `tasks/T09.md` (polish pass, after T08) and have the `frontend-coder` subagent do items 2-5, 9-11, 15, 18-21. Report in the skill's format: Fixed / Already good / Needs input / Scores.

---

## 18. Frontend: flow pass (T11) and implementation notes

Flow pass: only the command bar and the drawer float as boxes; everything else sits on the page, grouped by space and hairlines; KPI strip with thin dividers; waterfall as the hero with rounded tops and dotted connectors; right rail fills its height; borderless full-width table; one static ambient glow. Full spec in `tasks/T11.md` (adapt "Checks" to the exceptions/warnings list).

```
web/src/
  app/App.tsx            # layout
  lib/api.ts             # REST (click fallback)
  lib/poll.ts            # polls /api/state every 1 s, seq change detection
  lib/store.ts           # Zustand: status, review, drawerMetric, lastUtterance
  lib/format.ts          # currency (review.currency), %, signed, tabular
  components/ TopBar, CommandBar, KpiTile, Waterfall, ExceptionsPanel, RulesPanel,
             SourceDrawer, VarianceTable, Toasts, ui/
  mocks/review.json      # the engine's real sample
```
Components read only from the store, so voice and click render identically. On load call `/api/state` once to survive a refresh. Mock-first: `?mock=1` replays state events from the sample files. Format money from `review.currency`; percent to the precision the engine returns; always signed with a true minus (U+2212).

---

## 19. Tests
- **Engine (Dev):** `uv run pytest`: expected totals (350,000 / 398,000 / +48,000), the 4 exceptions, edge cases (zero budget, missing, duplicate, mixed currency, unknown period).
- **API (Madhur):** `/api/review`, `/api/state` seq increases on each action, 422 on unknown period.
- **End to end:** voice run -> `/api/state` seq increased -> dashboard updates; voice follow-up -> drawer opens.
- **Frontend:** `npm run build` clean, console clean, existing poll and format checks pass.

## 20. Open items [VERIFY]
1. VoiceOS: local MCP config, whether read-only tools skip confirmation cards, utterance passthrough, Agent Mode quota. https://docs.voiceos.com/integrations/how-it-works
2. Real deadline (this file assumes about 15:30 ET code freeze).
3. Madhur's `api/README.md` `/api/state` shape matches the frontend.
4. `docs/build_plan.md` referenced by `engine/README.md` is missing in the repo.
5. GSAP license terms, only if GSAP is used.

## 21. Sources
- Teammate 2.5-hour build plan (merged into this file) and `engine/README.md`.
- VoiceOS custom MCP guide: https://www.voiceos.com/guide/build-mcp-integration
- Motion-Primitives https://motion-primitives.com/docs · React Bits https://reactbits.dev · Watermelon UI https://ui.watermelon.sh/home · Motion https://motion.dev

---
