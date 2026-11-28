"""Response models: the build_plan.md §5 contract, plus lineage fields.

Money is `Decimal` in Python. In JSON mode (`model_dump(mode="json")` / FastAPI) it becomes
a plain number, as §5 requires: whole amounts as integers, others rounded to cents.
Percentages are in percent units (40 means 40%) and rounded to 2 dp only when serialised.
Materiality is always tested on full precision.
"""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, PlainSerializer

CENT = Decimal("0.01")


def money_json(v: Decimal) -> int | float:
    if v == v.to_integral_value():
        return int(v)
    return float(v.quantize(CENT, rounding=ROUND_HALF_UP))


def pct_json(v: Decimal) -> float:
    return float(v.quantize(CENT, rounding=ROUND_HALF_UP))


Money = Annotated[Decimal, PlainSerializer(money_json, return_type=int | float, when_used="json")]
Percent = Annotated[Decimal, PlainSerializer(pct_json, return_type=float, when_used="json")]

Severity = Literal["info", "warning", "error"]
Favourability = Literal["favourable", "unfavourable", "on_budget"]
RowStatus = Literal["ok", "warning", "excluded"]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class EngineWarning(_Model):
    """A data problem. severity "error" on a row means the row was excluded, not guessed."""

    code: str
    severity: Severity
    message: str
    sheet: str | None = None
    row: int | None = None
    row_key: str | None = None


class SourceRef(_Model):
    file: str
    sheet: str
    row: int
    budget_cell: str
    actual_cell: str


class CalculationStep(_Model):
    """One auditable step: which rule, which formula, which inputs, and the arithmetic."""

    metric: str
    rule_id: str
    formula: str
    inputs: dict[str, Money | None]
    expression: str
    result: Money | None = None
    outcome: str | None = None


class PeriodComparison(_Model):
    period: str
    status: Literal["ok", "warning", "excluded", "missing"]
    budget: Money | None = None
    actual: Money | None = None
    variance: Money | None = None
    variance_percent: Percent | None = None
    actual_change: Money | None = None
    actual_change_percent: Percent | None = None
    source: SourceRef | None = None


class ReviewRow(_Model):
    row_key: str
    department: str | None
    category: str | None
    line_type: str | None
    rule_id: str | None
    budget: Money | None
    actual: Money | None
    variance: Money | None
    variance_percent: Percent | None
    favourability: Favourability | None
    is_exception: bool
    exception_reason: str | None
    status: RowStatus
    source: SourceRef
    prior: PeriodComparison | None
    calculations: list[CalculationStep]
    validation: list[EngineWarning]


class RuleApplied(_Model):
    rule_id: str
    name: str
    applies_to: str
    formula: str
    variance_percent_formula: str
    unfavourable_when: str
    materiality_amount: Money
    materiality_percent: Percent
    materiality_logic: Literal["all", "any"]


class Totals(_Model):
    budget: Money
    actual: Money
    variance: Money
    variance_percent: Percent | None
    prior_actual: Money | None
    actual_change: Money | None
    actual_change_percent: Percent | None
    rows_included: int


class DepartmentTotals(_Model):
    """One department's lines of one line type. Sales expense and Sales revenue are separate entries."""

    department: str
    line_type: str
    budget: Money
    actual: Money
    variance: Money
    variance_percent: Percent | None
    favourability: Favourability
    prior_actual: Money | None
    actual_change: Money | None
    actual_change_percent: Percent | None
    exceptions_count: int
    rows_included: int
    rows_excluded: int
    row_keys: list[str]


class Summary(_Model):
    # total_* follow §5 and are the expense totals: adding revenue to expenses gives a meaningless number.
    totals_basis: Literal["expense"] = "expense"
    total_budget: Money
    total_actual: Money
    total_variance: Money
    total_variance_percent: Percent | None
    exceptions_count: int
    rows_count: int
    rows_excluded: int
    by_line_type: dict[str, Totals]
    # Workbook order. Expense entries sum exactly to total_budget/total_actual/total_variance.
    by_department: list[DepartmentTotals]


class InputLineage(_Model):
    workbook_file: str
    workbook_sha256: str
    rules_file: str
    rules_sha256: str
    rules_version: str
    engine_version: str


class Review(_Model):
    review_id: str
    company_id: str
    company: str
    period: str
    compare_period: str | None
    currency: str
    status: Literal["complete", "complete_with_warnings"]
    headline: str
    summary: Summary
    rules_applied: list[RuleApplied]
    rows: list[ReviewRow]
    exceptions: list[str]  # row_keys of exceptions, largest |variance| first
    warnings: list[EngineWarning]
    inputs: InputLineage


class VarianceDetails(_Model):
    review_id: str
    company: str
    period: str
    compare_period: str | None
    currency: str
    row: ReviewRow
    rule: RuleApplied | None
    explanation: str


class CalculationTrace(_Model):
    review_id: str
    row_key: str
    metric: str
    period: str
    step: CalculationStep
    rule: RuleApplied | None
    source: SourceRef
    compare_source: SourceRef | None
