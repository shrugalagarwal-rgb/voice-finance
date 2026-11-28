"""API tests against the real engine and the real demo workbooks."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

import app as api  # noqa: E402
from engine import get_variance_details, run_review  # noqa: E402

client = TestClient(api.app)
Q3_VS_Q2 = {"company_id": "demo_co", "period": "Q3", "compare_period": "Q2"}


def test_health_uses_real_engine():
    h = client.get("/api/health").json()
    assert h["ok"] is True and h["engine"] == "engine"


def test_workbooks_is_a_plain_list():
    assert client.get("/api/workbooks").json() == ["clean", "with_issues"]


def test_review_is_the_engine_output_unchanged():
    rv = client.post("/api/review", json=Q3_VS_Q2).json()
    assert rv == run_review("demo_co", "Q3", "Q2").model_dump(mode="json")
    s = rv["summary"]
    assert (s["total_budget"], s["total_actual"], s["total_variance"], s["exceptions_count"]) == (350000, 398000, 48000, 4)


def test_with_issues_workbook():
    rv = client.post("/api/review", json={**Q3_VS_Q2, "workbook": "with_issues"}).json()
    assert rv["status"] == "complete_with_warnings" and rv["summary"]["rows_excluded"] == 1


def test_latest_details_and_state():
    rv = client.post("/api/review", json=Q3_VS_Q2).json()
    assert client.get("/api/review/latest").json()["review_id"] == rv["review_id"]
    seq = client.get("/api/state").json()["seq"]

    d = client.get("/api/review/latest/details", params={"department": "Marketing", "category": "Advertising"}).json()
    expected = get_variance_details(run_review("demo_co", "Q3", "Q2"), "Marketing", "Advertising")
    assert d == expected.model_dump(mode="json")
    assert (d["row"]["source"]["budget_cell"], d["row"]["source"]["actual_cell"]) == ("C5", "D5")

    st = client.get("/api/state").json()
    assert st["seq"] == seq + 1 and st["event"]["type"] == "details.open"
    assert st["drawer_metric"] == "marketing|advertising" and st["review"]["review_id"] == rv["review_id"]


def test_same_period_and_compare_runs_latest_vs_previous():
    r = client.post("/api/review", json={**Q3_VS_Q2, "period": "Q2", "compare_period": "Q2"})
    assert r.status_code == 200
    rv = r.json()
    assert (rv["period"], rv["compare_period"]) == ("Q3", "Q2")
    expected = run_review("demo_co", "Q3", "Q2").model_dump(mode="json")
    assert {k: v for k, v in rv.items() if k != "review_id"} == {k: v for k, v in expected.items() if k != "review_id"}


def test_period_phrases_from_voice():
    cases = {
        "Q3 compared with Q2": ("Q3", "Q2"),
        "q3 vs q2": ("Q3", "Q2"),
        "Q3": ("Q3", "Q2"),  # plain quarter: compare_period default kept
        "Q2 against Q3": ("Q2", "Q3"),  # order as spoken: first is period, second is compare_period
        "quarter 3 versus quarter two": ("Q3", "Q2"),
        "the Q3 review": ("Q3", "Q2"),  # one quarter in a phrase: compare_period kept
    }
    for phrase, expected in cases.items():
        r = client.post("/api/review", json={"company_id": "demo_co", "period": phrase})
        assert r.status_code == 200, (phrase, r.json())
        assert (r.json()["period"], r.json()["compare_period"]) == expected, phrase


def test_period_phrase_without_quarter_keeps_engine_error():
    r = client.post("/api/review", json={"company_id": "demo_co", "period": "last quarter"})
    assert r.status_code == 422 and r.json()["code"] == "invalid_period"


def test_details_fuzzy_voice_phrases():
    client.post("/api/review", json=Q3_VS_Q2)
    for params in (
        {"department": "marketing advertising"},
        {"category": "marketing advertising"},
        {"department": "advertising marketing"},
        {"department": "Marketing, Advertising!", "category": "Marketing  Advertising"},
    ):
        r = client.get("/api/review/latest/details", params=params)
        assert r.status_code == 200, params
        assert r.json()["row"]["row_key"] == "marketing|advertising", params


def test_details_fuzzy_no_match_keeps_engine_error():
    client.post("/api/review", json=Q3_VS_Q2)
    r = client.get("/api/review/latest/details", params={"department": "legal advertising"})
    assert r.status_code == 404 and r.json()["code"] == "row_not_found"


def test_trace():
    rv = client.post("/api/review", json=Q3_VS_Q2).json()
    t = client.get(f"/api/review/{rv['review_id']}/trace", params={"metric": "variance", "row_key": "marketing|advertising"})
    assert t.json()["step"]["expression"] == "140000 - 100000 = 40000"


def test_errors_are_engine_errors():
    r = client.post("/api/review", json={**Q3_VS_Q2, "period": "Q4"})
    assert r.status_code == 404 and r.json()["code"] == "period_not_found" and r.json()["message"]
    assert client.post("/api/review", json={**Q3_VS_Q2, "period": "Q5"}).status_code == 422  # same-quarter pairs are auto-corrected now
    assert client.post("/api/review", json={**Q3_VS_Q2, "workbook": "nope"}).status_code == 422
    client.post("/api/review", json=Q3_VS_Q2)
    r = client.get("/api/review/latest/details", params={"department": "Legal", "category": "x"})
    assert r.status_code == 404 and r.json()["code"] == "row_not_found"
    assert client.get("/api/review/nope/details", params={"department": "Marketing", "category": "Advertising"}).status_code == 404
    assert client.get("/api/state").json()["event"]["type"] == "error"
