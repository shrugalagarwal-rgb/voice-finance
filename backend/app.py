"""Voice Finance API. A thin layer over Dev's engine package (`engine/` at the repo root).

No financial arithmetic happens here: every number in a response comes from the engine,
returned unchanged. The API stores reviews in memory and keeps one polled state for the
dashboard, so voice (MCP) and click actions show up the same way.
"""

import re
import sys
from itertools import count
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # repo root, where `engine/` lives

from fastapi import FastAPI, Request  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from pydantic import BaseModel  # noqa: E402

import engine  # noqa: E402
from engine import EngineError  # noqa: E402
from engine.workbook_reader import read_workbook  # noqa: E402  (only to list a workbook's quarters)

app = FastAPI(title="Voice Finance API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

REVIEWS: dict[str, engine.Review] = {}  # review_id -> engine Review (details and trace read from it)
STATE: dict = {"latest": None, "event": None, "drawer_metric": None, "details": None}
SEQ = count(1)
_seq = {"value": 0}


def _bump(event_type: str, payload) -> None:
    """Every action moves seq forward once, so a polling dashboard sees voice and click alike."""
    _seq["value"] = next(SEQ)
    STATE["event"] = {"type": event_type, "payload": payload}


@app.exception_handler(EngineError)
def engine_error(_: Request, err: EngineError) -> JSONResponse:
    _bump("error", {"message": err.message})  # a voice-triggered refusal also shows on the dashboard
    return JSONResponse(status_code=404 if err.code.endswith("_not_found") else 422, content=err.to_dict())


class ReviewRequest(BaseModel):
    company_id: str = "demo_co"
    period: str = "Q3"
    compare_period: str | None = "Q2"
    workbook: str | None = None  # a name from GET /api/workbooks; None = the company's clean workbook


def _review(review_id: str) -> engine.Review:
    rid = STATE["latest"] if review_id == "latest" else review_id
    if rid is None or rid not in REVIEWS:
        raise EngineError("review_not_found", "No review found. Run a review first.", {"review_id": review_id})
    return REVIEWS[rid]


@app.get("/api/health")
def health():
    return {"ok": True, "engine": "engine", "engine_version": engine.ENGINE_VERSION, "reviews": len(REVIEWS)}


@app.get("/api/workbooks")
def workbooks(company_id: str = "demo_co") -> list[str]:
    return list(engine.WORKBOOKS.get(company_id, {}))


def _latest_pair(company_id: str, workbook: str | None) -> tuple[str, str] | None:
    """The workbook's latest quarter and the one before it, e.g. ("Q3", "Q2"). None if unknown or
    fewer than two quarters, so the caller falls back to the engine's own error."""
    path = _workbook_path(company_id, workbook)
    if path is None:
        return None
    try:
        periods = sorted(read_workbook(path, []).available_periods)
    except EngineError:
        return None
    return (periods[-1], periods[-2]) if len(periods) >= 2 else None


def _workbook_path(company_id: str, workbook: str | None):
    """Same choice as engine.run_review: a named demo workbook, else the company's default."""
    if workbook is not None:
        return engine.WORKBOOKS.get(company_id, {}).get(workbook)
    return engine.COMPANIES.get(company_id, {}).get("workbook")


_PLAIN_QUARTER = re.compile(r"\s*q[1-4]\s*", re.IGNORECASE)
_QUARTER_TOKEN = re.compile(r"\b(?:q|quarter)\s*([1-4]|one|two|three|four)\b", re.IGNORECASE)
_QUARTER_WORDS = {"one": "1", "two": "2", "three": "3", "four": "4"}


def _quarters(text: str) -> list[str]:
    """Quarters named in a phrase, in order: "Q3 compared with quarter 2" -> ["Q3", "Q2"]."""
    return ["Q" + _QUARTER_WORDS.get(m.lower(), m) for m in _QUARTER_TOKEN.findall(text)]


def _parse_periods(period: str, compare: str | None) -> tuple[str, str | None]:
    """Voice sometimes sends a whole phrase ("Q3 compared with Q2") as the period. Pull the quarters
    out: two in the period text -> period and compare_period; one -> the period, compare_period kept.
    No quarter found -> the value is left alone, so the engine's own error is shown."""
    if not _PLAIN_QUARTER.fullmatch(str(period)):
        found = _quarters(str(period))
        if len(found) >= 2:
            period, compare = found[0], found[1]
        elif found:
            period = found[0]
    if compare and not _PLAIN_QUARTER.fullmatch(str(compare)):
        found = _quarters(str(compare))
        if found:  # prefer a quarter other than the period, e.g. compare_period="Q3 vs Q2" with period Q3
            others = [q for q in found if q != str(period).strip().upper()]
            compare = (others or found)[0]
    return period, compare


@app.post("/api/review")
def create_review(req: ReviewRequest):
    period, compare = _parse_periods(req.period, req.compare_period)
    if compare and str(period).strip().upper() == str(compare).strip().upper():
        # Voice sometimes sends period == compare_period (e.g. Q2 vs Q2). Treat it as a mistake and
        # review the latest quarter against the one before it; the engine would reject it otherwise.
        pair = _latest_pair(req.company_id, req.workbook)
        if pair:
            period, compare = pair
    review = engine.run_review(req.company_id, period, compare, workbook=req.workbook)
    REVIEWS[review.review_id] = review
    STATE.update(latest=review.review_id, drawer_metric=None, details=None)
    body = review.model_dump(mode="json")
    _bump("review.ready", body)
    return body


@app.get("/api/review/latest")
def latest_review():
    rid = STATE["latest"]
    return REVIEWS[rid].model_dump(mode="json") if rid else None


def _words(text: str) -> list[str]:
    """Lowercase words, punctuation and extra spaces dropped: "Marketing, advertising!" -> ["marketing", "advertising"]."""
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).split()


def _fuzzy_row_key(review: engine.Review, department: str | None, category: str | None) -> str | None:
    """Voice often sends one phrase ("marketing advertising") as department, category or both.
    Match it against each row's "department category" label; any word order is fine as long as
    every department word and every category word is present. Returns a row_key only if exactly
    one distinct row matches."""
    query = set(_words(" ".join(p for p in (department, category) if p)))
    if not query:
        return None
    keys = set()
    for row in review.rows:
        dept, cat = _words(row.department or ""), _words(row.category or "")
        if dept and cat and query.issuperset(dept + cat):
            keys.add(row.row_key)
    return keys.pop() if len(keys) == 1 else None


@app.get("/api/review/{review_id}/details")
def review_details(review_id: str, department: str | None = None, category: str | None = None, row_key: str | None = None):
    review = _review(review_id)
    try:
        details = engine.get_variance_details(review, department, category, row_key=row_key)
    except EngineError as err:
        key = None if row_key or err.code != "row_not_found" else _fuzzy_row_key(review, department, category)
        if key is None:
            raise  # no single fuzzy match: keep the engine's original error
        details = engine.get_variance_details(review, row_key=key)
    body = details.model_dump(mode="json")
    STATE.update(drawer_metric=details.row.row_key, details=body)
    _bump("details.open", body)
    return body


@app.get("/api/review/{review_id}/trace")
def review_trace(review_id: str, metric: str, row_key: str):
    return engine.trace_calculation(_review(review_id), metric, row_key).model_dump(mode="json")


@app.get("/api/state")
def state():
    rid = STATE["latest"]
    return {
        "seq": _seq["value"],
        "event": STATE["event"],
        "review": REVIEWS[rid].model_dump(mode="json") if rid else None,
        "drawer_metric": STATE["drawer_metric"],
        "details": STATE["details"],
        "report": None,
    }
