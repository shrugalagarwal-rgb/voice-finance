from itertools import count

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

import engine_adapter

app = FastAPI(title="Voice Finance API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

REVIEWS: dict[str, dict] = {}
LATEST: dict = {"id": None}
SEQ = count(1)


class ReviewRequest(BaseModel):
    company_id: str = "demo_co"
    period: str = "Q3"
    compare_period: str | None = "Q2"


def _match(text: str | None, value: str) -> bool:
    return text is None or text.strip().lower() in value.lower()


@app.get("/api/health")
def health():
    return {"ok": True, "engine": engine_adapter.ENGINE_NAME, "reviews": len(REVIEWS)}


@app.post("/api/review")
def create_review(req: ReviewRequest):
    try:
        result = engine_adapter.run_review(req.company_id, req.period, req.compare_period)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    review_id = f"review-{next(SEQ):03d}"
    review = {"review_id": review_id, "company_id": req.company_id, "period": req.period,
              "compare_period": req.compare_period, "status": "complete", **result}
    REVIEWS[review_id] = review
    LATEST["id"] = review_id
    return review


@app.get("/api/review/latest")
def latest_review():
    return REVIEWS.get(LATEST["id"])


@app.get("/api/review/{review_id}/details")
def review_details(review_id: str, department: str | None = None, category: str | None = None):
    review = REVIEWS.get(LATEST["id"] if review_id == "latest" else review_id)
    if review is None:
        raise HTTPException(status_code=404, detail="No review found. Run a review first.")
    rows = [r for r in review["rows"] if _match(department, r["department"]) and _match(category, r["category"])]
    if not rows:
        raise HTTPException(status_code=404, detail=f"No row matches department '{department}' and category '{category}'.")
    if len(rows) > 1:
        raise HTTPException(status_code=409, detail="More than one row matches: "
                            + ", ".join(f"{r['department']} {r['category']}" for r in rows))
    row = rows[0]
    return {
        "review_id": review["review_id"],
        "period": review["period"],
        "row": row,
        "calculation": {
            "rule_id": row["rule_id"],
            "formula": "actual - budget",
            "percent_formula": "(actual - budget) / budget * 100",
            "inputs": {"budget": row["budget"], "actual": row["actual"]},
            "result": {"variance": row["variance"], "variance_percent": row["variance_percent"]},
        },
        "source": row["source"],
        "transactions": engine_adapter.get_transactions(review["company_id"], review["period"],
                                                        row["department"], row["category"]),
    }
