"""Known outputs for data/sample_company_q2_q3_with_issues.xlsx (the warning/refusal demo)."""

from __future__ import annotations

from decimal import Decimal

import pytest

from engine import EngineError, get_variance_details, run_review

D = Decimal


@pytest.fixture(scope="module")
def r():
    return run_review("demo_co", "Q3", "Q2", workbook="with_issues")


def test_totals_and_status(r):
    s = r.summary
    assert (s.total_budget, s.total_actual, s.total_variance) == (D(350000), D(410000), D(60000))
    assert s.exceptions_count == 5 and s.rows_count == 11 and s.rows_excluded == 1
    assert s.by_line_type["expense"].prior_actual == D(356000)
    assert r.status == "complete_with_warnings" and "2 data warnings" in r.headline


def test_zero_budget_line(r):
    x = get_variance_details(r, "Engineering", "Software Licences").row
    assert x.variance == D(12000) and x.variance_percent is None and x.is_exception
    assert x.status == "warning" and x.source.actual_cell == "D14"


def test_missing_actual_refused(r):
    d = get_variance_details(r, "Operations", "Utilities")
    assert d.row.status == "excluded" and d.row.variance is None
    assert "not calculated" in d.explanation and "D15" in d.explanation


def test_clean_workbook_is_default():
    assert run_review("demo_co", "Q3", "Q2").review_id == run_review("demo_co", "Q3", "Q2", workbook="clean").review_id


def test_unknown_workbook():
    with pytest.raises(EngineError) as e:
        run_review("demo_co", "Q3", workbook="nope")
    assert e.value.code == "unknown_workbook" and e.value.details["available"] == ["clean", "with_issues"]
