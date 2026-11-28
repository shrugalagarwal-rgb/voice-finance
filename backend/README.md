# Voice Finance backend

FastAPI API on `localhost:8000` plus a VoiceOS MCP server. Owner: Madhur.

## Files

| File | Purpose |
|---|---|
| `app.py` | API used by the web app and the MCP server. A thin layer over Dev's `engine/` package: every number comes from the engine, unchanged |
| `mcp_server.py` | VoiceOS tools `run_budget_variance_review` and `get_variance_details`. They speak the engine's `headline` and `explanation` |
| `tests/test_api.py` | API tests against the real engine and demo workbooks |

## Run

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m pytest -q
uvicorn app:app --port 8000
```

`mcp` is pinned below 2. Version 2 renamed `FastMCP`, which the VoiceOS guide uses.

API docs in the browser: http://localhost:8000/docs

## Connect VoiceOS

VoiceOS → Settings → Integrations → Custom Integrations → Add. Launch command, with full paths:

```
/full/path/to/voice-finance/backend/.venv/bin/python /full/path/to/voice-finance/backend/mcp_server.py
```

The API must be running first. Try saying:

1. "Run our Q3 budget review and compare it with Q2."
2. "Why is marketing advertising over budget? Show me the source figures."

## API

| Method | Path | Returns |
|---|---|---|
| GET | `/api/health` | `{ok, engine, engine_version, reviews}` |
| GET | `/api/workbooks` | Plain list of demo workbook names: `["clean", "with_issues"]` |
| POST | `/api/review` | Body `{company_id, period, compare_period, workbook?}` (defaults `demo_co`, `Q3`, `Q2`, clean workbook). Returns the engine's `Review` unchanged (`engine/README.md`) |
| GET | `/api/review/latest` | Latest review, or `null` if none yet |
| GET | `/api/review/{id}/details?department=&category=` (or `?row_key=`) | The engine's `VarianceDetails` unchanged: row, rule, source cells, calculation steps, `explanation`. `id` can be `latest`. Also opens the drawer through `/api/state` |
| GET | `/api/review/{id}/trace?metric=&row_key=` | The engine's `CalculationTrace` |
| GET | `/api/state` | `{seq, event, review, drawer_metric, details, report}`, polled by the dashboard every 1 s. `seq` goes up on every action; `event.type` is `review.ready`, `details.open` or `error` |

**Errors** are the engine's `EngineError.to_dict()`: `{status, code, message, details}`. HTTP 404 when `code` ends in `_not_found`, else 422.

**Check the running API against the engine** from the repo root: `uv run python -m scripts.check_api`.

State is in memory. Restarting the server clears reviews.
