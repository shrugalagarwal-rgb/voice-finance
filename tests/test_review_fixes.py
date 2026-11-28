"""Regression tests for the PR #1 review findings."""

from __future__ import annotations

from decimal import Decimal

import pytest

from engine import EngineError, get_variance_details, load_rules, run_review
from engine.finance_engine import evaluate_variance
from tests.conftest import RULES_PATH

D = Decimal


def row(review, key):
    return next(r for r in review.rows if r.row_key == key)


def test_compare_line_missing_from_current_withholds_compare_totals(demo_data, review_of):
    del demo_data["Q3"][1]  # Marketing/Events (Q2 actual 31,000) dropped in Q3
    r = review_of(demo_data)
    exp = r.summary.by_line_type["expense"]
    assert exp.prior_actual is None and exp.actual_change is None
    assert {w.code for w in r.warnings} >= {"missing_in_period", "compare_totals_unavailable"}
    assert r.summary.by_line_type["revenue"].prior_actual == D(564000)  # revenue unaffected


@pytest.mark.parametrize(
    "dept, cat",
    [("Marketing", "Total"), ("Marketing", "Subtotal"), ("Grand Total", "All"), ("Subtotal", None), ("Sub-total", "X")],
)
def test_subtotal_rows_ignored(demo_data, review_of, dept, cat):
    demo_data["Q3"].append([dept, cat, 130000, 168500, "Expense"])
    r = review_of(demo_data)
    assert r.summary.total_actual == D(398000) and r.summary.rows_count == 9


def test_total_prefix_category_is_a_real_line(demo_data, review_of):
    demo_data["Q3"].append(["HR", "Total Rewards", 1000, 1000, "Expense"])
    assert review_of(demo_data).summary.rows_count == 10


def test_compare_zero_budget_does_not_flag_current_row(demo_data, review_of):
    demo_data["Q2"][1][2] = 0  # Marketing/Events unbudgeted in Q2
    r = review_of(demo_data)
    x = row(r, "marketing|events")
    assert x.status == "ok" and r.status == "complete"
    assert "compare_zero_budget" in {w.code for w in x.validation}
    assert "Budget is 0" not in get_variance_details(r, "Marketing", "Events").explanation.split("Source:")[0]


def test_corrupt_zip_is_engine_error(tmp_path):
    import zipfile

    bad = tmp_path / "bad.xlsx"
    with zipfile.ZipFile(bad, "w") as z:
        z.writestr("[Content_Types].xml", "<not-xml")
    with pytest.raises(EngineError) as e:
        run_review("demo_co", "Q3", workbook_path=bad, rules_path=RULES_PATH)
    assert e.value.code == "invalid_workbook"


def test_non_utf8_rules_is_engine_error(tmp_path):
    p = tmp_path / "rules.json"
    p.write_bytes(b"\xff\xfe\x00bad")
    with pytest.raises(EngineError) as e:
        load_rules(p)
    assert e.value.code == "invalid_rules"


def test_default_has_no_compare_period():
    r = run_review("demo_co", "Q2")
    assert r.compare_period is None


def test_duplicates_reachable_in_details(demo_data, review_of):
    demo_data["Q3"].append(["Marketing", "Advertising", 5000, 5000, "Expense"])
    d = get_variance_details(review_of(demo_data), "Marketing", "Advertising")
    assert d.row.status == "excluded" and "not calculated" in d.explanation and "rows 5, 14" in d.explanation


def test_threshold_text_never_contradicts_rounding():
    rule = load_rules(RULES_PATH).rules.rule_for("expense")
    res = evaluate_variance(D(314990), D(300000), rule)  # 4.99667% vs 5%
    assert not res.is_material
    assert "5.00% <" not in res.reason and "4.997% < 5%" in res.reason


def test_review_id_changes_with_layout(demo_data, make_workbook):
    a = run_review("demo_co", "Q3", "Q2", workbook_path=make_workbook(demo_data), rules_path=RULES_PATH)
    swapped = {p: [[d, c, b, a_, t] for d, c, b, a_, t in rows] for p, rows in demo_data.items()}
    b = run_review(
        "demo_co",
        "Q3",
        "Q2",
        workbook_path=make_workbook(
            {p: [[d, c, a_, b_, t] for d, c, b_, a_, t in rows] for p, rows in swapped.items()},
            headers=["Department", "Category", "Actual", "Budget", "Line Type"],
        ),
        rules_path=RULES_PATH,
    )
    assert row(a, "marketing|advertising").variance == row(b, "marketing|advertising").variance
    assert a.review_id != b.review_id
