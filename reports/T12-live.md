# T12 acceptance on the live API (PR #5, 876041f)

Setup: `uv run --with-requirements backend/requirements.txt uvicorn backend.app:app --port 8000` (see note), `npm run build`, `npm run preview -- --host --port 5174` (5173 was held by an unrelated Vite process, PID 41172). Chrome, emulated 1440×900, no `?mock`.

**Contract after the pull:** it matches HANDOFF v5.1 §5. `/api/state` {seq, event, review, drawer_metric, details, report}, `/api/workbooks` → ["clean","with_issues"], `POST /api/review` with `workbook`, the engine details object, and the EngineError body {status, code, message, details} (404/422). **No changes were needed in web/.**

| Check | Path | Result |
|---|---|---|
| Clean review by click: CAD 350,000 → 398,000, +48,000 (+13.71%), 4 of 9 lines, revenue −20,000; bars Marketing +38,500, Engineering +19,000, Operations −6,000, Sales −3,500 | click Run | ✓ |
| Key 2 opens Marketing · Advertising: variance first, C5/D5, calculations | click/key | ✓ |
| with_issues review sent straight to the API (as the MCP server does) appears on the dashboard without a click | voice/poll | ✓ (seq 3, review.ready) |
| Variance % null shows "—" (Software Licences, table and drawer) | voice/poll | ✓ |
| Excluded row muted, "Excluded" plus its reason ("Actual is empty in Q3 Actuals!D15; line not calculated"), left out of the bars (Operations −6,000, 1 line excluded) | voice/poll | ✓ |
| `warnings[]` (4) in the rail with visible severity, plus the "Completed with warnings" banner | voice/poll | ✓ |
| Voice drill into Software Licences opens the drawer by poll, focus moves in | voice/poll | ✓ |
| Voice drill into the excluded Utilities line: the drawer explains "not calculated…", no invented number | voice/poll | ✓ |
| Voice drill into a missing line: an error toast "No matching line in this review", no crash | voice/poll | ✓ (backend sends `error` for every EngineError, which matches §5's event list) |
| Console | — | clean |

**Note for the backend:** `uv run uvicorn backend.app:app` fails from the repo root ("Failed to spawn: uvicorn"). The root `pyproject.toml` lists only openpyxl and pydantic; fastapi and uvicorn are only in `backend/requirements.txt`. The workaround is `--with-requirements backend/requirements.txt`, or adding them to pyproject.
