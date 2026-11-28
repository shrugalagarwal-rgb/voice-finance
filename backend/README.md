# Voice Finance backend

FastAPI API on `localhost:8000` plus a VoiceOS MCP server. Owner: Madhur.

## Files

| File | Purpose |
|---|---|
| `app.py` | API used by the web app and the MCP server |
| `mcp_server.py` | VoiceOS tools: `run_budget_variance_review`, `get_variance_details` |
| `engine_adapter.py` | Uses Dev's `finance_engine.py` if present, else `stub_engine.py` |
| `stub_engine.py` | Stand-in engine with fake data, so the API works before Dev's engine is ready |
| `tests/test_api.py` | API tests |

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
| GET | `/api/health` | `{ok, engine, reviews}` |
| POST | `/api/review` | Body `{company_id, period, compare_period}`, all optional (defaults `demo_co`, `Q3`, `Q2`). Returns the review (Dev's section 5 shape plus `compare` and `kind` per row). 422 if the period or company is unknown. |
| GET | `/api/review/latest` | Latest review, or `null` if none yet. Poll this for voice-triggered updates. |
| GET | `/api/review/{id}/details?department=&category=` | `{review_id, period, row, calculation, source, transactions}`. `id` can be `latest`. Matching is case-insensitive and partial. 404 if no row matches, 409 if several match. |

Errors come back as `{"detail": "message"}`.

## Plugging in Dev's engine

Add `backend/finance_engine.py` with:

- `run_review(company_id, period, compare_period) -> dict` with keys `company`, `currency`, `rules_applied`, `rows`, `summary`, `warnings`
- `get_transactions(company_id, period, department, category) -> list` (optional)

Raise `ValueError` for bad input. Each row needs the fields the stub returns. Check `GET /api/health`: `engine` should read `finance_engine`.

State is in memory. Restarting the server clears reviews.
