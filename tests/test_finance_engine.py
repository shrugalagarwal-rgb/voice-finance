"""Known expected outputs for the synthetic demo workbook (see scripts/build_sample_workbook.py)."""

from __future__ import annotations

import json
from decimal import Decimal

import pytest

from engine import EngineError, get_variance_details, run_review, trace_calculation
from tests.conftest import RULES_PATH, WORKBOOK_PATH

D = Decimal


def row(review, key):
    return next(r for r in review.rows if r.row_key == key)


# ---------- golden values on the demo workbook ----------


def test_summary_totals(demo_review):
    s = demo_review.summary
    assert (s.total_budget, s.total_actual, s.total_variance) == (D(350000), D(398000), D(48000))
    assert s.total_variance_percent.quantize(D("0.01")) == D("13.71")
    rev = s.by_line_type["revenue"]
    assert (rev.budget, rev.actual, rev.variance) == (D(580000), D(560000), D(-20000))
    exp = s.by_line_type["expense"]
    assert (exp.prior_actual, exp.actual_change) == (D(356000), D(42000))
    assert s.rows_count == 9 and s.rows_excluded == 0
    assert demo_review.status == "complete" and demo_review.warnings == []


def test_exceptions_and_order(demo_review):
    assert demo_review.exceptions == [
        "marketing|advertising",
        "sales|product revenue",
        "engineering|cloud hosting",
        "sales|services revenue",
    ]
    assert demo_review.summary.exceptions_count == 4


def test_marketing_advertising_row(demo_review):
    r = row(demo_review, "marketing|advertising")
    assert (r.budget, r.actual, r.variance, r.variance_percent) == (D(100000), D(140000), D(40000), D(40))
    assert r.favourability == "unfavourable" and r.is_exception and r.rule_id == "expense_variance_v1"
    assert r.source.model_dump() == {
        "file": "sample_company_q2_q3.xlsx",
        "sheet": "Q3 Actuals",
        "row": 5,
        "budget_cell": "C5",
        "actual_cell": "D5",
    }
    assert r.prior.period == "Q2" and r.prior.actual == D(104000) and r.prior.actual_change == D(36000)
    assert r.prior.actual_change_percent.quantize(D("0.01")) == D("34.62")
    assert r.prior.source.sheet == "Q2 Actuals" and r.prior.source.actual_cell == "D5"


@pytest.mark.parametrize(
    "key, fav, exception",
    [
        ("sales|product revenue", "unfavourable", True),  # revenue below budget
        ("sales|services revenue", "favourable", True),  # revenue above budget
        ("marketing|events", "favourable", False),  # expense under budget, small
        ("operations|rent", "on_budget", False),
        # -6,000 / -40%: meets the % threshold only. Rules say "all", so not an exception.
        ("operations|travel", "favourable", False),
    ],
)
def test_favourability_and_materiality(demo_review, key, fav, exception):
    r = row(demo_review, key)
    assert r.favourability == fav
    assert r.is_exception is exception


def test_materiality_logic_any_flags_travel(make_rules):
    def any_logic(d):
        for rule in d["rules"].values():
            rule["materiality_logic"] = "any"

    r = run_review("demo_co", workbook_path=WORKBOOK_PATH, rules_path=make_rules(any_logic))
    assert "operations|travel" in r.exceptions


def test_json_contract_uses_numbers(demo_review):
    data = json.loads(demo_review.model_dump_json())
    r = next(x for x in data["rows"] if x["row_key"] == "marketing|advertising")
    assert r["budget"] == 100000 and isinstance(r["budget"], int)
    assert r["variance_percent"] == 40.0
    assert data["summary"]["total_variance_percent"] == 13.71
    assert data["rules_applied"][0] == {
        "rule_id": "expense_variance_v1",
        "name": "Expense budget variance",
        "applies_to": "expense",
        "formula": "actual - budget",
        "variance_percent_formula": "(actual - budget) / budget * 100",
        "unfavourable_when": "positive",
        "materiality_amount": 10000,
        "materiality_percent": 5.0,
        "materiality_logic": "all",
    }


def test_deterministic():
    a = run_review("demo_co", "Q3", "Q2")
    b = run_review("demo_co", "q3", "q2")
    assert a.model_dump_json() == b.model_dump_json()
    assert a.review_id.startswith("review-")


def test_without_compare_period():
    r = run_review("demo_co", "Q3", None)
    assert r.compare_period is None and all(x.prior is None for x in r.rows)
    assert r.summary.by_line_type["expense"].prior_actual is None


def test_q2_review_has_no_exceptions():
    r = run_review("demo_co", "Q2", None)
    assert r.exceptions == []
    assert r.summary.total_budget == D(350000) and r.summary.total_actual == D(356000)


# ---------- drill-down ----------


def test_details_lookup_case_insensitive(demo_review):
    d = get_variance_details(demo_review, "MARKETING", " advertising ")
    assert d.row.row_key == "marketing|advertising"
    assert d.rule.rule_id == "expense_variance_v1"
    assert "C5" in d.explanation and "D5" in d.explanation and "CAD +40,000" in d.explanation


def test_details_by_category_only(demo_review):
    assert get_variance_details(demo_review, category="Cloud Hosting").row.row_key == "engineering|cloud hosting"


def test_details_ambiguous_and_missing(demo_review):
    with pytest.raises(EngineError) as e:
        get_variance_details(demo_review, department="Marketing")
    assert e.value.code == "ambiguous_row"
    with pytest.raises(EngineError) as e:
        get_variance_details(demo_review, "Marketing", "Lunch")
    assert e.value.code == "row_not_found" and "marketing|advertising" in e.value.details["available"]


def test_trace_variance(demo_review):
    t = trace_calculation(demo_review, "variance", "marketing|advertising")
    assert t.step.expression == "140000 - 100000 = 40000"
    assert t.step.inputs == {"actual": D(140000), "budget": D(100000)}
    assert t.rule.rule_id == "expense_variance_v1" and t.source.budget_cell == "C5"


def test_trace_period_change(demo_review):
    t = trace_calculation(demo_review, "actual change", "marketing|advertising")
    assert t.step.rule_id == "period_change_v1" and t.step.result == D(36000)
    assert t.rule is None and t.compare_source.sheet == "Q2 Actuals"


def test_trace_unknown_metric(demo_review):
    with pytest.raises(EngineError) as e:
        trace_calculation(demo_review, "ebitda", "marketing|advertising")
    assert e.value.code == "unknown_metric"


# ---------- request validation / refusals ----------


@pytest.mark.parametrize(
    "kwargs, code",
    [
        ({"period": "Q4"}, "period_not_found"),
        ({"period": "Q9"}, "invalid_period"),
        ({"period": "Q3", "compare_period": "Q3"}, "invalid_compare_period"),
        ({"company_id": "acme"}, "unknown_company"),
    ],
)
def test_bad_requests(kwargs, code):
    with pytest.raises(EngineError) as e:
        run_review(**kwargs)
    assert e.value.code == code


def test_company_mismatch():
    with pytest.raises(EngineError) as e:
        run_review("other_co", workbook_path=WORKBOOK_PATH, rules_path=RULES_PATH)
    assert e.value.code == "company_mismatch"


@pytest.mark.parametrize(
    "mutate",
    [
        lambda d: d["rules"]["expense_variance"].update(formula="__import__('os').system('x')"),
        lambda d: d["rules"]["expense_variance"].update(formula="budget - actual"),
        lambda d: d["rules"]["expense_variance"].update(unfavourable_when="sometimes"),
        lambda d: d["rules"]["expense_variance"].update(materiality_amount=-1),
        lambda d: d["rules"]["revenue_variance"].update(applies_to="expense"),
        lambda d: d.update(currency="dollars"),
    ],
)
def test_invalid_rules_rejected(make_rules, mutate):
    with pytest.raises(EngineError) as e:
        run_review("demo_co", workbook_path=WORKBOOK_PATH, rules_path=make_rules(mutate))
    assert e.value.code == "invalid_rules"
