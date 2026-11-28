"""Check a running API against the engine: same numbers, same lineage, right errors.

    uv run python -m scripts.check_api                     # http://localhost:8000
    uv run python -m scripts.check_api http://127.0.0.1:8000

Runs real reviews on the server, so it changes what the dashboard shows. It runs the clean
Q3 vs Q2 review last, so the dashboard ends on the main demo. Exit code 0 = no FAIL.
"""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from engine import WORKBOOKS, get_variance_details, run_review

TIMEOUT_S = 10
results: list[tuple[str, str]] = []


def report(status: str, msg: str) -> None:
    results.append((status, msg))
    print(f"{status:4}  {msg}")


def call(base: str, method: str, path: str, body: dict | None = None) -> tuple[int, Any]:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(base + path, data=data, method=method, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_S) as r:
            raw = r.read()
            return r.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw) if raw else None
        except json.JSONDecodeError:
            return e.code, raw.decode(errors="replace")


def diff(api: Any, eng: Any, path: str = "", out: list[str] | None = None) -> list[str]:
    """Differences between API JSON and engine JSON. Extra API keys are listed with a '+' prefix."""
    out = [] if out is None else out
    if isinstance(eng, dict) and isinstance(api, dict):
        for k in eng:
            if k not in api:
                out.append(f"{path}.{k}: missing in API")
            else:
                diff(api[k], eng[k], f"{path}.{k}", out)
        for k in api:
            if k not in eng:
                out.append(f"+{path}.{k}: in API but not from the engine")
    elif isinstance(eng, list) and isinstance(api, list):
        if len(api) != len(eng):
            out.append(f"{path}: {len(api)} items in API, engine has {len(eng)}")
        for i, (a, e) in enumerate(zip(api, eng)):
            diff(a, e, f"{path}[{i}]", out)
    elif api != eng:
        out.append(f"{path}: API {api!r} != engine {eng!r}")
    return out


def compare(label: str, api: Any, eng: Any) -> None:
    problems = diff(api, eng)
    wrong = [p for p in problems if not p.startswith("+")]
    extra = [p[1:] for p in problems if p.startswith("+")]
    if wrong:
        report("FAIL", f"{label}: {len(wrong)} field(s) differ from the engine")
        for p in wrong[:10]:
            print(f"        {p}")
        if len(wrong) > 10:
            print(f"        ... and {len(wrong) - 10} more")
    else:
        report("PASS", f"{label}: identical to the engine")
    for p in extra[:5]:
        report("WARN", f"{label}: extra field not from the engine (numbers must come from the engine): {p}")


def review_body(period: str, compare_period: str | None, workbook: str | None = None) -> dict:
    body = {"company_id": "demo_co", "period": period, "compare_period": compare_period}
    if workbook:
        body["workbook"] = workbook
    return body


def main(base: str) -> int:
    base = base.rstrip("/")
    print(f"Checking {base} against the engine\n")
    try:
        status, _ = call(base, "GET", "/api/health")
    except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
        report("FAIL", f"cannot reach {base}: {e}")
        return 1
    report("PASS" if status == 200 else "FAIL", f"GET /api/health -> {status}")

    # Workbooks
    status, body = call(base, "GET", "/api/workbooks")
    names = body.get("workbooks", body) if isinstance(body, dict) else body
    if isinstance(names, dict):
        names = list(names)
    if status == 200 and isinstance(names, list) and set(WORKBOOKS["demo_co"]) <= set(names):
        report("PASS", f"GET /api/workbooks lists {sorted(WORKBOOKS['demo_co'])}")
    else:
        report("FAIL", f"GET /api/workbooks -> {status}, expected {sorted(WORKBOOKS['demo_co'])}, got {body!r}")

    # With-issues review first, so the clean demo review is the one left on screen
    eng_issues = run_review("demo_co", "Q3", "Q2", workbook="with_issues").model_dump(mode="json")
    status, api = call(base, "POST", "/api/review", review_body("Q3", "Q2", "with_issues"))
    if status == 200:
        compare("POST /api/review (with_issues)", api, eng_issues)
    else:
        report("FAIL", f"POST /api/review (with_issues) -> {status}: {api!r}")

    # Errors: refused, not invented
    for label, body, want_status, want_code in [
        ("unknown period Q4", review_body("Q4", "Q2"), 404, "period_not_found"),
        ("same period twice", review_body("Q3", "Q3"), 422, "invalid_compare_period"),
        ("unknown workbook", review_body("Q3", "Q2", "nope"), 422, "unknown_workbook"),
    ]:
        status, api = call(base, "POST", "/api/review", body)
        code = api.get("code") if isinstance(api, dict) else None
        if isinstance(api, dict) and code is None and isinstance(api.get("detail"), dict):
            code = api["detail"].get("code")  # FastAPI HTTPException(detail=err.to_dict())
        if status == want_status and code == want_code:
            report("PASS", f"{label}: {status} {code}")
        elif 400 <= status < 500 and code == want_code:
            report("WARN", f"{label}: code {code} OK but HTTP {status} (HANDOFF says {want_status})")
        else:
            report("FAIL", f"{label}: expected {want_status} {want_code}, got {status} {api!r}")

    # Main demo review, last
    review = run_review("demo_co", "Q3", "Q2")
    eng = review.model_dump(mode="json")
    status, api = call(base, "POST", "/api/review", review_body("Q3", "Q2"))
    if status != 200:
        report("FAIL", f"POST /api/review (clean Q3 vs Q2) -> {status}: {api!r}")
        return summary()
    compare("POST /api/review (clean Q3 vs Q2)", api, eng)
    s = api.get("summary", {}) if isinstance(api, dict) else {}
    key = (s.get("total_budget"), s.get("total_actual"), s.get("total_variance"), s.get("exceptions_count"))
    report("PASS" if key == (350000, 398000, 48000, 4) else "FAIL", f"demo totals {key} (expect 350000, 398000, 48000, 4)")
    review_id = api.get("review_id")

    status, latest = call(base, "GET", "/api/review/latest")
    if status == 200 and isinstance(latest, dict):
        latest_review = latest.get("review", latest)
        ok = latest_review.get("review_id") == review_id
        report("PASS" if ok else "FAIL", f"GET /api/review/latest is the review just run ({latest_review.get('review_id')})")
    else:
        report("FAIL", f"GET /api/review/latest -> {status}: {latest!r}")

    # Drill-down
    eng_det = get_variance_details(review, "Marketing", "Advertising").model_dump(mode="json")
    q = urllib.parse.urlencode({"department": "Marketing", "category": "Advertising"})
    status, det = call(base, "GET", f"/api/review/{review_id}/details?{q}")
    if status == 200:
        compare("GET details Marketing/Advertising", det, eng_det)
        src = det.get("row", {}).get("source", {}) if isinstance(det, dict) else {}
        cells = (src.get("sheet"), src.get("budget_cell"), src.get("actual_cell"))
        report("PASS" if cells == ("Q3 Actuals", "C5", "D5") else "FAIL", f"source cells {cells} (expect Q3 Actuals, C5, D5)")
    else:
        report("FAIL", f"GET details Marketing/Advertising -> {status}: {det!r}")

    q = urllib.parse.urlencode({"department": "Marketing", "category": "Lunch"})
    status, det = call(base, "GET", f"/api/review/{review_id}/details?{q}")
    report("PASS" if status == 404 else "FAIL", f"details for an unknown line -> {status} (expect 404 row_not_found)")

    # /api/state: needed for a voice follow-up to open the drawer on screen
    status, state = call(base, "GET", "/api/state")
    if status == 200 and isinstance(state, dict):
        missing = [k for k in ("seq", "event", "review", "drawer_metric") if k not in state]
        rid = (state.get("review") or {}).get("review_id")
        if missing:
            report("FAIL", f"GET /api/state is missing {missing}")
        else:
            report("PASS" if rid == review_id else "FAIL", f"GET /api/state holds the latest review (seq={state.get('seq')})")
    else:
        report("WARN", f"GET /api/state -> {status}: without it a voice follow-up will not open the drawer on screen")

    return summary()


def summary() -> int:
    counts = {s: sum(1 for r, _ in results if r == s) for s in ("PASS", "WARN", "FAIL")}
    print(f"\n{counts['PASS']} passed, {counts['WARN']} warnings, {counts['FAIL']} failed")
    return 1 if counts["FAIL"] else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000"))
