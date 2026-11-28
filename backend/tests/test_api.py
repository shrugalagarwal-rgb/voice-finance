import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient

import app as api

client = TestClient(api.app)


def test_health():
    assert client.get("/api/health").json()["ok"] is True


def test_review_flags_expected_exceptions():
    rv = client.post("/api/review", json={"company_id": "demo_co", "period": "Q3", "compare_period": "Q2"}).json()
    rows = {r["row_key"]: r for r in rv["rows"]}
    assert rows["marketing|advertising"]["variance"] == 40000
    assert rows["marketing|advertising"]["variance_percent"] == 40.0
    assert rows["marketing|advertising"]["favourability"] == "unfavourable"
    assert rows["sales|travel"]["is_exception"] is True
    assert rows["marketing|travel"]["is_exception"] is False
    assert rows["sales|revenue"]["favourability"] == "unfavourable"
    assert rv["summary"]["exceptions_count"] == 3
    assert rows["marketing|advertising"]["compare"]["variance"] == 3000


def test_latest_and_details():
    rv = client.post("/api/review", json={}).json()
    assert client.get("/api/review/latest").json()["review_id"] == rv["review_id"]
    d = client.get("/api/review/latest/details", params={"department": "marketing", "category": "advertising"}).json()
    assert d["source"]["actual_cell"] == "D4"
    assert sum(t["amount"] for t in d["transactions"]) == d["row"]["actual"]


def test_errors():
    assert client.post("/api/review", json={"period": "Q9"}).status_code == 422
    assert client.get("/api/review/latest/details", params={"department": "legal", "category": "x"}).status_code == 404
    assert client.get("/api/review/latest/details", params={"category": "travel"}).status_code == 409
