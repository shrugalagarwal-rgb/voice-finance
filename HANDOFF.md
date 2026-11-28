# HANDOFF.md — Voice Finance (v2)

> **Purpose:** give a coding agent (Claude Fable 5.2) enough context to write a complete, ordered coding plan for a 6-hour hackathon build by a team of 3 on 3 laptops.
> **Supersedes:** the teammate's v1 HANDOFF.md (budget-vs-actual on synthetic private data). Where they conflict, this file wins.
> **Facts marked [VERIFY] are unconfirmed.** Check them before code depends on them.

---

## 0. Instructions for the planning agent

1. Read the whole file first.
2. Produce: repo layout, ordered tasks per person (Backend, Data, Frontend), interfaces between them, and a test per task.
3. Scope = Section 4 "Must ship". Everything else is "If time".
4. All arithmetic happens in Python. The LLM (VoiceOS) never computes a number. This is the product's core claim.
5. The frontend dev (the user) owns Sections 11–14. Plan the backend so the frontend can start on mock data in hour 1.
6. Resolve every [VERIFY] in the first 45 minutes, or mark dependent tasks blocked.

---

## 1. Pitch

**Voice Finance is a hands-free earnings analyst.** Say "Compare Q3 with Q2 and show key numbers". Python pulls NVIDIA's SEC filings, computes every metric, checks that subtotals reconcile, and renders a Q2→Q3 bridge. Say "Show the underlying numbers". Every figure opens to its XBRL tag, formula and filing link.

**Claim:** every number is computed in code, traceable to the filing, and self-checked. A chatbot cannot do this.

Evidence for the problem (preprints, not peer reviewed): FinVerBench (arXiv 2605.29586) reports top LLMs fall from 95.6% on simple lookups to near 0% on multivariate calculations. ExtractBench found no valid output on its widest financial schema. A teammate also reported VoiceOS is inconsistent on EBITDA, WACC and DCF. That is unverified.

---

## 2. Locked decisions

| Decision | Choice | Why |
|---|---|---|
| Data story | Real public company. "Budget" = the company's prior-quarter guidance. "Actual" = 10-Q XBRL | Judges can verify live. Keeps a guidance-vs-actual story |
| Company | NVIDIA | Clean XBRL, known story, numeric guidance |
| Periods | Q3 FY2027 vs Q2 FY2027 [VERIFY Q3 10-Q filed]. Fallback: Q2 vs Q1 FY2027 | NVIDIA FY ends late January. Q3 ≈ Aug–Oct 2026 [VERIFY] |
| Hardware | Mac, external or lavalier mic | Mac has VoiceOS notch cards. Windows local-MCP support unverified |
| Persona | General: anyone who reads financials (FP&A, analysts, controllers, CFOs, investors) | Wider impact |
| Scope | Public data only in demo. Private data = roadmap line in the pitch | Verifiability |
| Math | Python `decimal.Decimal`, never float for money | Determinism |

---

## 3. Rubric and judges

| Category | Max | Est. now | Target | What earns it |
|---|---|---|---|---|
| Technical execution | 30 | 18 | 27 | 3 MCP tools end to end, cached data, click fallback, golden test (5 numbers match the 10-Q) |
| Impact | 25 | 17 | 22 | Earnings-week pain, general persona, "one wrong number reaches the CFO" |
| Innovation | 20 | 12 | 17 | Tie-outs, fiscal-period guard, "not in filing" refusal |
| Design/UX | 15 | 8 | 13 | Waterfall + source drawer reacting live, notch card, one screen |
| Pitch | 10 | 6 | 9 | One story, one aha, rehearsed, backup video |

Scores are the team's estimates, not judge data.

Group C judges (from search snippets only):
- **Andrei Gladkikh** (ANDRAI, B2B AI software): "Who pays?" Win with the opening pain.
- **Lucas Krawczak** (Advance Labs, applied AI): "Real work or voice wrapper?" Win with the 3-command chain.
- **Wajeeh Alam** (Waterloo CS, SWE at Oro): architecture, determinism, failure handling. Win with tie-outs and the refusal beat.
- The judges PNG lists Lucas twice. Fourth judge unknown [VERIFY].

---

## 4. Scope

**Must ship**
1. MCP server, 3 tools: `run_variance_review`, `get_variance_details`, `generate_review_report`.
2. EDGAR client with local cache, plus hand-typed `guidance.json`.
3. Calc engine: metrics, variances, tie-outs, fiscal-period guard, "not in filing" refusal.
4. Web app, one screen: waterfall, variance table, source drawer, checks panel, command bar, live updates from voice.
5. Click fallback for every voice command.
6. Golden test: 5 numbers equal the 10-Q.
7. Backup video.

**If time:** `compare_scenario`, separate `trace_calculation` tool, chatbot side-by-side (a screenshot is fine), report export.

**Cut:** Excel upload, private data connectors, multi-company, auth.

---

## 4b. Merged from the teammate 150-minute plan (decided 2026-11-28)

Decisions: (1) NVIDIA from SEC filings stays the headline demo. (2) A synthetic Excel workbook is a second company config, shown as proof the engine is reusable. (3) Polling replaces SSE.

**Adopted from their plan**
- Rule config file `company_rules.json` with rule IDs (e.g. `expense_variance_v1`), formula name, `materiality_amount`, `materiality_percent`, and favourable/unfavourable direction per rule. The engine applies named rules only. No model-written formula or code is ever executed.
- Explicit edge cases with a warning, never an invented number: zero budget or base, missing value, duplicate row, mixed period or unit.
- Review response gains `currency`, `rules_applied[]`, `warnings[]`, and per-row `source` (file, sheet, cell for Excel; XBRL tag and filing URL for SEC).
- Same operation behind click and voice. Every core action has a click fallback.
- Small tests with known expected outputs for both companies.
- Rehearse twice; keep a backup click-through or recording.

**Excel proof of reusable engine (P1, cut first if behind)**
- Fixture `sample_company_q2_q3.xlsx`, synthetic, CAD, sheets Budget and Actuals for Q2 and Q3. Loader `workbook_reader.py` outputs the same internal facts structure as the XBRL loader.
- Same engine, same API: `POST /api/review {company:"demo_co", base:"Q2", actual:"Q3"}`; `run_variance_review(company="demo_co")` works by voice.
- UI changes only in labels: source shows sheet and cell instead of filing link; currency comes from the response; no waterfall change.
- Start only after the NVIDIA click and voice path works end to end. Do not claim arbitrary workbook support: one fixed layout, one config.

**Still ours, not in their plan:** Decimal math, tie-out checks, fiscal-period guard, "not in filing" refusal, golden test on filed NVIDIA numbers.

**Proposed checkpoints** (our 6 h): contract agreed in first 15 min; 2:00 review by click plus one voice command end to end; 3:30 voice drill-down and real data; 4:30 no new features; 5:15 code freeze except demo-breaking bugs.

**New [VERIFY]:** Decimal serialisation (string or number) in `Review`; their plan assumes numeric JSON.

---

## 5. Demo script (3 min)

| Time | Beat | Say / show |
|---|---|---|
| 0:00–0:20 | Pain | "Earnings week. An analyst ties out 30+ numbers across a 10-Q, a press release and guidance by hand. One wrong number reaches the CFO." |
| 0:20–1:00 | Command 1 | "Compare Q3 with Q2 and show key financial numbers." Notch card gives one line. Dashboard animates: KPI tiles, waterfall, flags, green ticks |
| 1:00–1:40 | Command 2 | "Show the underlying numbers for data center revenue." Drawer opens: XBRL tag, formula, filing link. Click link, same value in the 10-Q. **The aha** |
| 1:40–2:10 | Command 3 | "Draft the review for the CFO." Report fills with sourced bullets and an MD&A quote |
| 2:10–2:30 | Refusal | "What was NVIDIA's customer churn?" → "Not in filing." No guess |
| 2:30–3:00 | Close | "Python does the math. Every number sourced. Every subtotal reconciles. Built on VoiceOS plus MCP." |

If voice fails, click the matching button without comment.

---

## 6. Architecture

```
Mac mic → VoiceOS (Agent Mode)
            │ MCP stdio, local [VERIFY]
            ▼
   mcp_server.py (thin adapter, FastMCP)
            │ HTTP localhost:8000
            ▼
   FastAPI backend ◄── REST (click fallback) ── React web app
    ├ edgar_client.py (fetch + cache)                ▲
    ├ engine/ (metrics, variance, tie-outs)          │ poll /api/state
    ├ report.py                                      │
    └ in-memory state ───────────────────────────────┘
```

**Key decision:** VoiceOS spawns the MCP server as a separate process, so it cannot share memory with the web server. MCP tools only call the FastAPI backend over HTTP. The backend computes, stores, and **broadcasts each result over Server-Sent Events**. That is how the dashboard reacts to voice. Click fallback calls the same REST endpoints, so voice and click give identical results.

**Stack**
- Backend: Python 3.11+, FastAPI, Uvicorn, httpx, Pydantic v2, `decimal`, pytest, official `mcp` Python SDK (FastMCP) [VERIFY version].
- Frontend: React 18, TypeScript, Vite, Tailwind, shadcn/ui, Motion for React (`motion/react`), lucide-react, Zustand, custom SVG waterfall with `d3-scale`.
- No database. JSON cache files plus in-memory state.

---

## 7. Data layer

### 7.1 Sources
- **Actuals:** SEC EDGAR XBRL, no key.
  - `https://data.sec.gov/api/xbrl/companyfacts/CIK##########.json`
  - `https://data.sec.gov/submissions/CIK##########.json`
  - NVIDIA CIK `0001045810` [VERIFY].
  - Every request needs a `User-Agent` with name and email. Stay under 10 requests/second.
- **Guidance ("budget"):** hand-typed from NVIDIA's prior-quarter CFO commentary or earnings release (8-K exhibit). **Not in XBRL.**
- **MD&A quotes:** hand-copied from the 10-Q. 2–3 quotes, each under ~25 words.

### 7.2 Cache (demo never uses the network)
```
data/nvda_companyfacts.json
data/nvda_submissions.json
data/guidance.json        # hand-typed
data/mdna_quotes.json     # hand-typed
data/segments.json        # hand-typed if needed
```
Run `python -m scripts.fetch_cache` once. Commit the files.

### 7.3 `guidance.json`
```json
{
  "company": "NVIDIA",
  "period": "Q3 FY2027",
  "source_url": "https://... (8-K exhibit or CFO commentary)",
  "transcribed_by": "name",
  "items": {
    "revenue":            {"value": "0", "unit": "USD", "note": "midpoint of range"},
    "gross_margin_pct":   {"value": "0", "unit": "pct", "basis": "GAAP"},
    "operating_expenses": {"value": "0", "unit": "USD", "basis": "GAAP"},
    "tax_rate_pct":       {"value": "0", "unit": "pct"}
  }
}
```
Values are strings so they load into `Decimal` exactly. The UI labels guidance "transcribed by hand".

### 7.4 XBRL tag candidates [VERIFY each against NVIDIA's facts]
| Metric | Candidate tag | Note |
|---|---|---|
| Revenue | `Revenues` or `RevenueFromContractWithCustomerExcludingAssessedTax` | use what NVIDIA files |
| Cost of revenue | `CostOfRevenue` | |
| Gross profit | `GrossProfit` | tie-out: Revenue − COGS |
| R&D | `ResearchAndDevelopmentExpense` | |
| SG&A | `SellingGeneralAndAdministrativeExpense` | |
| Operating expenses | `OperatingExpenses` | tie-out: R&D + SG&A (+ other) |
| Operating income | `OperatingIncomeLoss` | tie-out: GP − Opex |
| Income tax | `IncomeTaxExpenseBenefit` | |
| Net income | `NetIncomeLoss` | |
| D&A | `DepreciationDepletionAndAmortization` or similar | cash-flow item, **YTD only** |
| Diluted EPS | `EarningsPerShareDiluted` | |

### 7.5 Period rules (most bug-prone part)
- Each fact has `start`, `end`, `fy`, `fp`, `form`, `accn`, `filed`, `frame`.
- Quarterly income-statement value: `form == "10-Q"`, duration 80–100 days, ending on the quarter end.
- Cash-flow items are YTD. Q3 = 9M YTD − 6M YTD. Q2 = 6M − 3M. Show this formula in the drawer.
- Deduplicate: the same fact appears in later filings. Prefer the filing for that period. If a later filing restates it, flag "restated" and show both.
- Fiscal-period guard: derive "Q3 FY2027 = Aug 2026 – Oct 2026" from fact dates, never hard-code.
- Segments (Data Center, Gaming…): companyfacts probably excludes segment facts [VERIFY]. If so, hand-type `segments.json` from the 10-Q segment note with a page reference. The waterfall needs them.
- Values are in USD. Display in $B with 1 decimal.

### 7.6 Filing link
Build from the accession number: `https://www.sec.gov/Archives/edgar/data/1045810/{accn_without_dashes}/` plus the primary document from submissions [VERIFY pattern]. Clicking must land on the 10-Q.

---

## 8. Calc engine

Pure functions. `Decimal` in, `Decimal` out. Every output carries lineage.

### 8.1 Types (Pydantic)
```python
class Fact(BaseModel):
    metric: str; value: Decimal
    unit: Literal["USD","pct","USD/share"]
    period: str; period_start: date; period_end: date
    source: Literal["xbrl","guidance","manual"]
    xbrl_tag: str | None; accn: str | None; filing_url: str | None
    formula: str | None; inputs: list[str] = []; restated: bool = False

class Variance(BaseModel):
    metric: str; base: Fact; actual: Fact
    abs_change: Decimal; pct_change: Decimal | None
    material: bool; direction: Literal["up","down","flat"]
    driver_quote: str | None

class TieOut(BaseModel):
    name: str; lhs: Decimal; rhs: Decimal; diff: Decimal
    passed: bool; tolerance: Decimal

class BridgeStep(BaseModel):
    label: str; value: Decimal; kind: Literal["total","delta"]

class Review(BaseModel):
    review_id: str; company: str; q_base: str; q_actual: str
    kpis: list[Variance]; vs_guidance: list[Variance]
    bridge: list[BridgeStep]; tieouts: list[TieOut]
    flags: list[str]; spoken_summary: str  # ≤ 20 words
```

### 8.2 Metrics
- Gross margin % = GP / Revenue × 100. Operating margin % = Op income / Revenue × 100.
- EBITDA = Operating income + D&A (quarterly D&A via YTD subtraction). Label it "EBITDA (computed)", not "Adjusted".
- Change = Q3 − Q2. % change = (Q3 − Q2) / |Q2| × 100. Vs guidance = actual − guidance midpoint.

### 8.3 Tie-outs (green tick or red cross)
1. Revenue − COGS = Gross profit
2. R&D + SG&A (+ other opex) = Total opex
3. Gross profit − Opex = Operating income
4. Σ segment revenue = Total revenue
5. Q3 YTD − H1 YTD = Q3 (cash-flow items)

### 8.4 Materiality
Material if |% change| ≥ 5% or |abs change| ≥ $500M. Thresholds in config.

### 8.5 Refusal
No XBRL mapping and no manual source → `{"status":"not_in_filing","metric":...}`. Never estimate.

### 8.6 Rounding
Store full precision. Round only for display. The golden test compares to the 10-Q as printed (in $M).

---

## 9. Backend API (Backend ↔ Frontend contract)

Base `http://localhost:8000`

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/api/review` | `{company, base, actual}` | `Review` |
| POST | `/api/details` | `{review_id, metric}` | `{variance, facts[], tieouts[]}` |
| POST | `/api/report` | `{review_id, audience}` | `{markdown, bullets:[{text, fact_ids[]}]}` |
| GET | `/api/state` | — | `{seq, event, review, drawer_metric, details?, report?}`: everything the UI needs. Polled every 1 s |
| GET | `/api/review/latest` | — | Alias: the latest `Review` only (from the teammate plan) |
| GET | `/api/health` | — | `{ok, cache_loaded, guidance_loaded}` |

State polling (replaces SSE, decided 2026-11-28). Backend keeps one in-memory `state`. Every voice or click action sets `state.event = {type, payload}` and increments `state.seq`. The frontend polls `GET /api/state` every 1 s and reacts only when `seq` changes. Same UI reactions as before:
| `event.type` | Payload | UI reaction |
|---|---|---|
| `listening` | `{tool, utterance?}` | Command bar shows tool name, "Working…" |
| `review.ready` | `Review` | KPIs count up, waterfall animates, checks tick in |
| `details.open` | details payload | Drawer slides in, bar highlighted |
| `report.ready` | report payload | Report panel types in |
| `refusal` | `{metric, message}` | Amber "Not in filing" toast |
| `error` | `{message}` | Red toast plus Retry |

A tool call that finishes inside one poll window still shows `listening` briefly: the frontend plays a minimum 400 ms "Working…" state before applying the result. Backend must never reuse or reset `seq` while running. A server restart clears state, so the frontend treats a lower `seq` as a fresh state.

Forward the user's utterance if VoiceOS passes it [VERIFY]. If not, show tool name and arguments.

---

## 10. MCP tools (VoiceOS-facing)

VoiceOS's LLM picks tools from descriptions. Keep them plain.

- **`run_variance_review`**: "Compare two quarters of a public company's financials from SEC filings. Computes revenue, margins, operating income, net income, EBITDA, EPS, variance vs company guidance, and reconciliation checks. All math is done in code." Inputs: `company` (default NVDA), `base_quarter`, `actual_quarter`. Returns `spoken_summary` plus top 3 material variances as short text. No long JSON.
- **`get_variance_details`**: "Show the underlying numbers for one metric: XBRL tag, formula, inputs, filing link and management's explanation." Input: `metric` (fuzzy: "data center revenue", "gross margin"). Returns one sentence plus "Opened in the source drawer."
- **`generate_review_report`**: "Draft a short variance review for management, with every number sourced." Input: `audience` (default CFO). Returns 3 bullets. Full report in the web app.

VoiceOS setup [VERIFY at https://docs.voiceos.com/integrations/how-it-works]: local MCP config format; whether read-only tools skip confirmation cards; Agent Mode free-tier quota (reported 25 actions/week), so rehearsals can burn it.

---

## 11. Frontend: UX concept (owner: frontend dev)

### 11.1 One-screen rule
Fits a 1440×900 laptop, no scrolling. Judges watch from a distance: large numbers, few elements. The screen reacts to voice; the mouse is not needed.

### 11.2 Layout (12-col bento grid, 8 px base)
```
┌──────────────────────────────────────────────────────────────────┐
│ ● Voice Finance  NVDA · Q2→Q3 FY2027 (Aug–Oct 2026)  ◉ Listening │ 56px
├──────────────────────────────────────────────────────────────────┤
│ "Compare Q3 with Q2 and show key financial numbers"  [Run review]│ 64px
├──────────┬──────────┬──────────┬──────────┬──────────────────────┤
│ Revenue  │ Gross mgn│ Op income│ EBITDA   │ CHECKS               │
│ $XX.XB ▲ │ XX.X% ▲  │ $XX.XB ▲ │ computed │ ✓ Rev−COGS=GP        │
├──────────┴──────────┴──────────┴──────────┤ ✓ Segments sum       │
│                                           │ ✓ GP−Opex=OI         │
│   WATERFALL Q2 → segments → Q3            │ ✓ YTD−H1=Q3          │
│   dashed guidance line                    │ ⓘ Guidance hand-typed│
│                                           ├──────────────────────┤
│                                           │ SOURCE DRAWER        │
├───────────────────────────────────────────┴──────────────────────┤
│ Variance table: metric · Q2 · Q3 · Δ · Δ% · vs guide · flag      │
└──────────────────────────────────────────────────────────────────┘
```
Hierarchy: waterfall is the hero (~55%), KPI tiles second, right rail (~30%) holds checks and drawer. The report (command 3) replaces the variance table area. No new page.

### 11.3 States
| Region | Empty | Loading | Ready | Error |
|---|---|---|---|---|
| Command bar | Hint "Try: Compare Q3 with Q2" | Pulsing orb plus tool name | Transcript plus tick | Red text plus Retry |
| KPI tiles | Skeleton | Shimmer | Count-up | "—" plus tooltip |
| Waterfall | Ghost bars | Bars grow, staggered | Interactive | Message plus table fallback |
| Checks | Grey dots | Dots fill one by one | Green ticks / red crosses | — |
| Drawer | Closed | Slides in with skeleton | Tag, formula, inputs, link, quote | "Not in filing" (amber) |

Empty states invite; they never say "No data".

### 11.4 Interaction
- Every number is clickable and opens the drawer. Voice does the same.
- Hover and keyboard focus show the same tooltip (signed value, $B, %).
- On voice, the drawer opens with no click and outlines the related bar (2 px).
- `Esc` closes the drawer.
- Demo shortcuts: `1` review, `2` details for selected bar, `3` report, `R` reset. Small `?` overlay lists them.
- The notch card is VoiceOS UI. Mirror its text in the command bar so judges who can't see the notch still read it.

### 11.5 The aha: drawer content, top to bottom
1. Metric and value, large ("Data center revenue · $XX.XB").
2. Formula in mono: `Q3 − Q2 = +$X.XB`.
3. Inputs table: value, XBRL tag (mono, copy button), period dates.
4. Button "Open in 10-Q ↗".
5. MD&A quote, serif italic, left rule, page reference.
6. Status chips: `XBRL` blue, `Computed` violet, `Hand-typed` amber, `Restated` red.

---

## 12. Frontend: visual design system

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

## 13. Frontend: inspiration sources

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

## 13b. Frontend: anti-AI-slop checklist (applied to this app)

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

## 14. Frontend: implementation notes

```
web/src/
  app/App.tsx            # grid layout
  lib/api.ts             # REST (click fallback)
  lib/poll.ts            # polls /api/state every 1 s, seq change detection
  lib/store.ts           # Zustand: status, review, drawerMetric, report, lastUtterance
  lib/format.ts          # $B, %, signed, tabular
  components/ TopBar, CommandBar, KpiTile, Waterfall, ChecksPanel,
             SourceDrawer, VarianceTable, ReportPanel, Toasts, ui/
  mocks/review.json
```
- Components read only from the store, so voice and click render identically.
- On load, call `/api/state` to survive a refresh mid-demo.
- **Mock-first:** build against `mocks/review.json` (obviously fake numbers) from hour 1. A `?mock=1` flag replays the 3 state events on a timer for design work and as a last-resort demo.
- Formatting: money `$56.4B` (under $1B: `$842M`); percent `74.6%`; margin change `+0.4 pts`; always signed with a true minus (U+2212); never more precision than the 10-Q prints.

---

## 15. Team split and timeline (6 h)

| Time | Backend (MCP + API) | Data (EDGAR + engine + tests) | Frontend (user) |
|---|---|---|---|
| 0:00–0:45 | Hello-world MCP tool by voice on the Mac. FastAPI skeleton plus `/api/state` with `seq` | Resolve all [VERIFY]s. Fetch cache | Vite, Tailwind, shadcn, tokens, fonts, grid with mock data |
| 0:45–2:00 | `/api/review`, `run_variance_review` | Period extraction, metrics, tie-outs, **golden test** | KPI tiles, Waterfall, Checks on mocks |
| 2:00–3:30 | `/api/details`, `get_variance_details`, state events | Lineage, filing URLs, guidance, quotes, segments | Drawer, command bar, polling client, voice → UI live |
| 3:30–4:30 | `/api/report`, `generate_review_report`, refusal | Report bullets with fact ids, materiality | Report panel, toasts, refusal state, shortcuts |
| 4:30–5:30 | End-to-end rehearsal on the Mac | Re-run golden test, edge cases | Motion polish, reduced motion, contrast |
| 5:30–6:00 | **Code freeze.** Record backup video. Rehearse 3 times | README | 3 pitch slides max |

Checkpoints: 2:00 review works by click; 3:30 review and details work by voice; 4:30 full demo by voice.

---

## 16. Tests
- **Golden (`tests/test_golden.py`):** Revenue, Gross profit, Operating income, Net income, one segment for Q3 equal the 10-Q printed values (rounded to $M). A human copies expected values from the PDF, with page numbers in comments.
- **Tie-outs:** pass on real data; one broken-data case expects a red cross.
- **Period:** YTD subtraction gives the quarter; fiscal label matches fact dates.
- **Refusal:** unknown metric returns `not_in_filing`.
- **Contract:** `/api/review` validates against the frontend types (generate from `schema.json`).
- Run `pytest -q` before every rehearsal.

---

## 17. Risks and fallbacks
| Risk | Fallback |
|---|---|
| Voice misheard | External mic; click buttons; shortcuts 1/2/3 |
| VoiceOS can't reach MCP | Click path runs the same backend; rehearse it once |
| Network down | Everything reads `data/` cache |
| Q3 10-Q not filed | Switch to Q2 vs Q1 via config |
| Segments missing in companyfacts | Hand-typed `segments.json`, labelled |
| Agent Mode quota used up | Paid or sponsor account; count rehearsal calls |
| Total failure | Backup video recorded at 5:30 |

---

## 18. Open items [VERIFY]
1. NVIDIA CIK `0001045810`.
2. Q3 FY2027 10-Q filing date and calendar dates of Q2/Q3.
3. Exact tags for revenue, opex lines, D&A.
4. Whether companyfacts includes segment revenue (expected no).
5. NVIDIA Q3 FY2027 guidance values and source document.
6. VoiceOS: local MCP config, utterance passthrough, confirmation cards on read-only tools, Agent Mode quota.
7. Filing URL pattern from accession number.
8. GSAP license terms (if used).
9. Identity of the fourth Group C judge.

---

## 19. Sources
- SEC EDGAR APIs: https://www.sec.gov/search-filings/edgar-application-programming-interfaces
- VoiceOS MCP docs: https://docs.voiceos.com/integrations/how-it-works
- Motion-Primitives: https://motion-primitives.com/docs · React Bits: https://reactbits.dev · Watermelon UI: https://ui.watermelon.sh/home
- Motion: https://motion.dev · AnimateNumber (Motion+): https://motion.dev/docs/react-animate-number · GSAP: https://gsap.com/pricing
- ThreeUI: https://threeui.com · Haikei: https://haikei.app · GetLayers: https://www.getlayers.ai
- Bento Grids: https://bentogrids.com · CTA.gallery: https://www.cta.gallery · Navbar Gallery: https://navbar.gallery · 404s: https://404s.design · Minimal Gallery: https://minimal.gallery
- FinVerBench (preprint): https://arxiv.org/abs/2605.29586
