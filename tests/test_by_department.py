"""summary.by_department: per-department totals so the UI does no arithmetic."""

from __future__ import annotations

from decimal import Decimal

import pytest

from engine import run_review

D = Decimal


def dept(review, name, lt="expense"):
    return next(d for d in review.summary.by_department if d.department == name and d.line_type == lt)


def test_golden_values():
    r = run_review("demo_co", "Q3", "Q2")
    assert [(d.department, d.line_type) for d in r.summary.by_department] == [
        ("Marketing", "expense"),
        ("Engineering", "expense"),
        ("Operations", "expense"),
        ("Sales", "expense"),
        ("Sales", "revenue"),
    ]
    m = dept(r, "Marketing")
    assert (m.budget, m.actual, m.variance) == (D(130000), D(168500), D(38500))
    assert m.variance_percent.quantize(D("0.01")) == D("29.62") and m.favourability == "unfavourable"
    assert (m.prior_actual, m.actual_change, m.exceptions_count) == (D(135000), D(33500), 1)
    assert m.row_keys == ["marketing|advertising", "marketing|events"]
    s = dept(r, "Sales", "revenue")
    assert (s.variance, s.favourability, s.exceptions_count) == (D(-20000), "unfavourable", 2)


@pytest.mark.parametrize("workbook", ["clean", "with_issues"])
@pytest.mark.parametrize("periods", [("Q3", "Q2"), ("Q2", None)])
def test_departments_reconcile_to_summary(workbook, periods):
    r = run_review("demo_co", *periods, workbook=workbook)
    for lt, t in r.summary.by_line_type.items():
        ds = [d for d in r.summary.by_department if d.line_type == lt]
        assert sum((d.budget for d in ds), D(0)) == t.budget
        assert sum((d.actual for d in ds), D(0)) == t.actual
        assert sum((d.variance for d in ds), D(0)) == t.variance
        assert sum(d.rows_included for d in ds) == t.rows_included
    assert sum(d.exceptions_count for d in r.summary.by_department) == r.summary.exceptions_count


def test_excluded_rows_counted_not_summed():
    r = run_review("demo_co", "Q3", "Q2", workbook="with_issues")
    ops = dept(r, "Operations")
    assert ops.rows_excluded == 1 and ops.rows_included == 2 and ops.actual == D(49000)
    assert "operations|utilities" in ops.row_keys


def test_q2_line_missing_in_q3_withholds_that_departments_prior(demo_data, review_of):
    del demo_data["Q3"][1]  # Marketing/Events only in Q2
    r = review_of(demo_data)
    assert dept(r, "Marketing").prior_actual is None
    assert dept(r, "Engineering").prior_actual == D(146000)  # other departments unaffected


def test_json_numbers():
    d = run_review("demo_co", "Q3", "Q2").model_dump(mode="json")["summary"]["by_department"][0]
    assert d["budget"] == 130000 and d["variance_percent"] == 29.62
