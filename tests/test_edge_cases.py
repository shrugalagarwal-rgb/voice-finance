"""Edge cases from build_plan.md §2/§9: zero budget, missing values, duplicates, inconsistent periods/units.

Each case edits a copy of the demo rows. Rows are lists:
[department, category, budget, actual, line_type]; Q3 row index 0 is Marketing/Advertising (sheet row 5).
"""

from __future__ import annotations

from decimal import Decimal

import pytest

from engine import EngineError, trace_calculation

D = Decimal


def row(review, key):
    return next(r for r in review.rows if r.row_key == key)


def codes(warnings):
    return {w.code for w in warnings}


def test_zero_budget_uses_amount_test_only(demo_data, review_of):
    demo_data["Q3"].append(["Engineering", "Software Licences", 0, 12000, "Expense"])
    r = review_of(demo_data)
    x = row(r, "engineering|software licences")
    assert x.variance == D(12000) and x.variance_percent is None
    assert x.is_exception and x.status == "warning"
    assert "zero_budget" in codes(x.validation) and r.status == "complete_with_warnings"
    assert "not_in_compare_period" in codes(x.validation)  # new line, no Q2 row
    assert r.summary.total_budget == D(350000) and r.summary.total_actual == D(410000)


def test_zero_budget_zero_actual_not_material(demo_data, review_of):
    demo_data["Q3"].append(["Engineering", "Software Licences", 0, 0, "Expense"])
    x = row(review_of(demo_data), "engineering|software licences")
    assert x.variance == 0 and not x.is_exception and x.favourability == "on_budget"


@pytest.mark.parametrize("value, code", [(None, "missing_value"), ("140,000", "invalid_number"), (True, "invalid_number")])
def test_bad_actual_is_excluded_not_guessed(demo_data, review_of, value, code):
    demo_data["Q3"][0][3] = value
    r = review_of(demo_data)
    x = row(r, "marketing|advertising")
    assert x.status == "excluded" and x.variance is None and not x.is_exception
    assert code in codes(x.validation)
    assert any(w.code == code and w.sheet == "Q3 Actuals" and w.row == 5 for w in r.warnings)
    # Excluded from totals: 350,000 - 100,000 budget, 398,000 - 140,000 actual.
    assert r.summary.total_budget == D(250000) and r.summary.total_actual == D(258000)
    assert "marketing|advertising" not in r.exceptions
    # Some Q3 lines no longer have a usable pair, but other lines still compare.
    assert row(r, "marketing|events").prior.actual_change == D(-2500)
    with pytest.raises(EngineError) as e:
        trace_calculation(r, "variance", "marketing|advertising")
    assert e.value.code == "not_calculated"


def test_duplicate_rows_all_excluded(demo_data, review_of):
    demo_data["Q3"].append(["marketing", "ADVERTISING", 5000, 5000, "Expense"])
    r = review_of(demo_data)
    dups = [x for x in r.rows if x.row_key == "marketing|advertising"]
    assert len(dups) == 2 and all(x.status == "excluded" for x in dups)
    assert all("duplicate_row" in codes(x.validation) for x in dups)
    assert r.summary.total_budget == D(250000)


def test_unknown_line_type_excluded(demo_data, review_of):
    demo_data["Q3"][4][4] = "Capex"
    x = row(review_of(demo_data), "operations|rent")
    assert x.status == "excluded" and x.rule_id is None and "unknown_line_type" in codes(x.validation)


def test_missing_label_excluded(demo_data, review_of):
    demo_data["Q3"].append([None, "Mystery", 100, 200, "Expense"])
    r = review_of(demo_data)
    assert any("missing_label" in codes(x.validation) for x in r.rows)
    assert r.summary.rows_excluded == 1


def test_total_row_ignored(demo_data, review_of):
    demo_data["Q3"].append(["Total", None, 350000, 398000, "Expense"])
    r = review_of(demo_data)
    assert r.summary.total_actual == D(398000) and r.summary.rows_count == 9
    assert "total_row_ignored" in codes(r.warnings)
    assert r.status == "complete"  # info only


def test_line_missing_from_current_period(demo_data, review_of):
    del demo_data["Q3"][5]  # Operations/Travel only in Q2
    r = review_of(demo_data)
    assert any(w.code == "missing_in_period" and w.row_key == "operations|travel" for w in r.warnings)


def test_invalid_compare_row_blocks_compare_totals(demo_data, review_of):
    demo_data["Q2"][0][3] = None
    r = review_of(demo_data)
    x = row(r, "marketing|advertising")
    assert x.status == "warning" and x.variance == D(40000)  # Q3 still calculated
    assert x.prior.status == "excluded" and x.prior.actual_change is None
    assert r.summary.by_line_type["expense"].prior_actual is None
    assert "compare_totals_unavailable" in codes(r.warnings)


def test_decimal_amounts_exact(demo_data, review_of):
    demo_data["Q3"][1][2:4] = [0.1, 0.3]  # float would give 0.19999999999999998
    x = row(review_of(demo_data), "marketing|events")
    assert x.variance == D("0.2")


# ---------- workbook-level errors ----------


def test_currency_mismatch(demo_data, review_of):
    with pytest.raises(EngineError) as e:
        review_of(demo_data, currency={"Q2": "CAD", "Q3": "USD"})
    assert e.value.code == "currency_mismatch"


def test_period_mismatch(demo_data, review_of):
    with pytest.raises(EngineError) as e:
        review_of(demo_data, declared_period={"Q3": "Q2"})
    assert e.value.code == "period_mismatch"


def test_schema_mismatch(demo_data, review_of):
    with pytest.raises(EngineError) as e:
        review_of(demo_data, headers=["Department", "Category", "Budget", "Spend", "Line Type"])
    assert e.value.code == "schema_mismatch" and e.value.details["missing_headers"] == ["Actual"]


def test_not_a_workbook(tmp_path):
    from engine import run_review
    from tests.conftest import RULES_PATH

    bad = tmp_path / "bad.xlsx"
    bad.write_text("not a zip")
    with pytest.raises(EngineError) as e:
        run_review("demo_co", workbook_path=bad, rules_path=RULES_PATH)
    assert e.value.code == "invalid_workbook"
