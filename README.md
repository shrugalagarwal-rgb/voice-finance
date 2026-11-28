# Voice Finance

Variance reviews are slow and hard to trust. Finance teams compare budget to actual in spreadsheets, hunt for the lines that matter, and then have to prove every figure to a manager. Asking a language model to do that by voice makes it worse, because a model can state a plausible number that is wrong. Voice Finance keeps the speed of asking and removes the risk. You ask out loud, a Python engine does every calculation under the company's own rules, and each figure traces back to its workbook cell. The voice assistant and the dashboard only read the engine's output. If the data is missing or ambiguous, the engine refuses with a reason instead of guessing.

A voice-driven budget-versus-actual review for a company's finance team. Ask for a review by voice ("Run our Q3 budget-versus-actual review and compare it with Q2"), and the dashboard fills in. Ask a follow-up ("Why is Marketing Advertising over budget? Show me the source figures"), and the drill-down shows the formula, the inputs and the exact workbook cells.

The hackathon prototype uses **synthetic data only**: a made-up Demo Company and a fixed workbook layout.

**Principle:** every number is calculated in Python and traced to its source cell. The voice assistant and the web app never do maths. They only read back the engine's own text.

## How it fits together

```
VoiceOS ──MCP (stdio)──► backend/mcp_server.py ──HTTP──┐
                                                       ▼
web/ (React dashboard) ──HTTP /api, polls /api/state──► backend/app.py (FastAPI)
                                                       │
                                                       ▼
                                  engine/  (Python: workbook, rules, calculations)
                                                       │
                                  data/  (demo workbooks, company rules, samples)
```

| Folder | What it is |
|---|---|
| `engine/` | The financial engine. Reads the workbook, applies company rules, calculates variances and materiality, and records the source cells and steps behind every number. Pure Python, no web code. |
| `backend/` | FastAPI API on port 8000, and the VoiceOS MCP server. Thin layer over the engine. Keeps the latest review in memory. |
| `web/` | React + TypeScript dashboard (Vite, Tailwind, shadcn/ui). Shows totals, the variance table, exceptions, the source drawer and warnings. |
| `data/` | Synthetic demo workbooks (`sample_company_q2_q3.xlsx`, `sample_company_q2_q3_with_issues.xlsx`), `company_rules.json`, and real engine output in `data/samples/`. |
| `scripts/` | Build the demo workbooks, export samples, and check a running API against the engine (`check_api.py`). |
| `tests/` | Engine tests: known values, edge cases, regressions. |
| `docs/`, `HANDOFF.md`, `tasks/`, `reports/` | Plans, the current handoff and team task specs. |

## Quick start

You need Python 3.12 with [uv](https://docs.astral.sh/uv/), and Node 20.19+ or 22.12+ for the web app.

**Engine tests**
```bash
uv sync
uv run pytest
```

**API** (from `backend/`)
```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --port 8000
```
Check it's up with `curl http://localhost:8000/api/health`. The response should include `"engine":"engine"`.

**Check the API matches the engine** (from the repo root, with the API running)
```bash
uv run python -m scripts.check_api
```
Expect every check to pass with 0 failures. The script runs real reviews, so it changes what the dashboard shows.

**Web app** (from `web/`)
```bash
cd web
npm ci
npm run build
npm run preview -- --host --port 5173
```
Open `http://localhost:5173`. The dev proxy forwards `/api` to port 8000.

**VoiceOS**: add a custom integration with this launch command (full paths):
```
/full/path/to/voice-finance/backend/.venv/bin/python /full/path/to/voice-finance/backend/mcp_server.py
```
It exposes `run_budget_variance_review` and `get_variance_details`. See `backend/README.md`.

## The demo

1. Run the Q3 vs Q2 review. Expected totals: expense budget 350,000, actual 398,000, variance +48,000 (+13.71%), 4 material variances.
2. Open Marketing / Advertising. Expected: budget 100,000, actual 140,000, `140000 - 100000 = 40000`, source cells C5 and D5 on sheet "Q3 Actuals".
3. Load the `with_issues` workbook. Expected: 1 excluded line (Operations / Utilities, blank actual in D15), a zero-budget warning on Software Licences, and status "complete with warnings".

## Rules and what the engine will not do

- A line is material only when it meets **both** the amount threshold (10,000) and the percentage threshold (5%). This is set in `data/company_rules.json`.
- Formulas come from an approved list (`engine/rules.py`). They are never executed as code, and nothing from a language model is run.
- Bad or ambiguous data is refused with a reason and a cell reference. The engine never guesses a number.
- Money is `Decimal` in Python and JSON numbers in the API. Percentages are in percent units (40.0 means 40%).
- Out of scope: real company data, arbitrary spreadsheets, multi-tenant security, audit compliance and an enterprise onboarding flow. This is a working first workflow on a design meant to grow.

## Adding a workbook or a company

- **Another workbook for the same company:** add it to `WORKBOOKS` in `engine/finance_engine.py`. It must use the layout in `engine/README.md`.
- **Another company:** add a rules file and workbook, and register them in `COMPANIES`. Nothing else in the engine changes.

## Status

Engine: 73 tests pass. Backend: 12 tests pass. The API and voice path are being integrated for the demo.

## Team

- Dev: engine (`engine/`, `data/`, `tests/`, `scripts/`)
- Madhur: API and VoiceOS MCP server (`backend/`)
- Shrugal: web app (`web/`)
