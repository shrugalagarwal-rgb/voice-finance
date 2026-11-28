"""Deterministic budget-vs-actual review. The only place financial arithmetic happens.

Public entry points (the API and MCP layers call these, and only these):
    run_review(company_id, period, compare_period) -> Review
    get_variance_details(review, department=..., category=... | row_key=...) -> VarianceDetails
    trace_calculation(review, metric, row_key) -> CalculationTrace

All money is Decimal. No timestamps or randomness go into a Review, so the same inputs
always give the same Review (including review_id, which is a hash of the inputs).
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

from .errors import EngineError
from .models import (
    CENT,
    CalculationStep,
    CalculationTrace,
    DepartmentTotals,
    EngineWarning,
    InputLineage,
    PeriodComparison,
    Review,
    ReviewRow,
    RuleApplied,
    SourceRef,
    Summary,
    Totals,
    VarianceDetails,
)
from .rules import VARIANCE_PERCENT_FORMULA, CompanyRules, LoadedRules, VarianceRule, load_rules
from .workbook_reader import RawLine, WorkbookData, make_row_key, norm_label, normalize_period, read_workbook

ENGINE_VERSION = "0.1.0"
PERIOD_CHANGE_RULE_ID = "period_change_v1"
HUNDRED = Decimal(100)
ZERO = Decimal(0)

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
COMPANIES: dict[str, dict[str, Path]] = {
    "demo_co": {
        "rules": DATA_DIR / "company_rules.json",
        "workbook": DATA_DIR / "sample_company_q2_q3.xlsx",  # default
    },
}
# Named demo workbooks per company, for a "load demo workbook" choice in the UI/API.
WORKBOOKS: dict[str, dict[str, Path]] = {
    "demo_co": {
        "clean": DATA_DIR / "sample_company_q2_q3.xlsx",
        "with_issues": DATA_DIR / "sample_company_q2_q3_with_issues.xlsx",
    },
}


# ---------- formatting for expressions and spoken text (display only, never fed back into math) ----------


def _n(d: Decimal) -> str:
    """Plain number for expressions: 40000, -1500, 12.50."""
    if d == d.to_integral_value():
        return str(int(d))
    return str(d.quantize(CENT, rounding=ROUND_HALF_UP))


def _p(d: Decimal) -> str:
    return str(d.quantize(CENT, rounding=ROUND_HALF_UP))


def _cmp(value: Decimal, threshold: Decimal, hit: bool, fmt=None) -> str:
    """Value for a threshold comparison: normal display, unless rounding would make the comparison read wrong."""
    shown = value.quantize(CENT, rounding=ROUND_HALF_UP)
    if (shown >= threshold) == hit:
        return (fmt or _n)(value)
    for places in range(3, 29):
        q = value.quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)
        if (q >= threshold) == hit:
            return str(q)
    return str(value)


def _money_text(d: Decimal, currency: str, signed: bool = False) -> str:
    q = d.quantize(CENT, rounding=ROUND_HALF_UP)
    body = f"{abs(int(q)):,}" if q == q.to_integral_value() else f"{abs(q):,.2f}"
    sign = "-" if q < 0 else ("+" if signed and q > 0 else "")
    return f"{currency} {sign}{body}"


def _pct_text(d: Decimal | None, signed: bool = True) -> str:
    if d is None:
        return "n/a"
    q = d.quantize(CENT, rounding=ROUND_HALF_UP)
    return f"{'+' if signed and q > 0 else ''}{q}%"


# ---------- core calculation ----------


def _favourability(variance: Decimal, rule: VarianceRule) -> str:
    if variance == 0:
        return "on_budget"
    unfav = variance > 0 if rule.unfavourable_when == "positive" else variance < 0
    return "unfavourable" if unfav else "favourable"


@dataclass
class VarianceResult:
    variance: Decimal
    variance_percent: Decimal | None
    favourability: str
    is_material: bool
    reason: str
    steps: list[CalculationStep]
    issues: list[EngineWarning] = field(default_factory=list)


def evaluate_variance(
    actual: Decimal, budget: Decimal, rule: VarianceRule, *, sheet: str | None = None, row: int | None = None, row_key: str | None = None
) -> VarianceResult:
    """Apply one company rule to one budget/actual pair."""
    where = {"sheet": sheet, "row": row, "row_key": row_key}
    issues: list[EngineWarning] = []
    variance = rule.variance(actual, budget)
    steps = [
        CalculationStep(
            metric="variance",
            rule_id=rule.rule_id,
            formula=rule.formula,
            inputs={"actual": actual, "budget": budget},
            expression=f"{_n(actual)} - {_n(budget)} = {_n(variance)}",
            result=variance,
        )
    ]

    pct: Decimal | None
    if budget == 0:
        pct = None
        issues.append(
            EngineWarning(
                code="zero_budget",
                severity="warning",
                message="Budget is 0, so variance % is undefined; materiality uses the amount threshold only",
                **where,
            )
        )
        steps.append(
            CalculationStep(
                metric="variance_percent",
                rule_id=rule.rule_id,
                formula=VARIANCE_PERCENT_FORMULA,
                inputs={"actual": actual, "budget": budget},
                expression="budget is 0, division undefined",
                result=None,
                outcome="undefined",
            )
        )
    else:
        pct = variance / budget * HUNDRED
        if budget < 0:
            issues.append(
                EngineWarning(
                    code="negative_budget",
                    severity="warning",
                    message="Budget is negative; check the sign convention of this line",
                    **where,
                )
            )
        steps.append(
            CalculationStep(
                metric="variance_percent",
                rule_id=rule.rule_id,
                formula=VARIANCE_PERCENT_FORMULA,
                inputs={"actual": actual, "budget": budget},
                expression=f"({_n(actual)} - {_n(budget)}) / {_n(budget)} * 100 = {_p(pct)}%",
                result=pct,
            )
        )

    fav = _favourability(variance, rule)
    steps.append(
        CalculationStep(
            metric="favourability",
            rule_id=rule.rule_id,
            formula=f"{rule.applies_to}: unfavourable when variance is {rule.unfavourable_when}",
            inputs={"variance": variance},
            expression=f"variance {_n(variance)} -> {fav}",
            outcome=fav,
        )
    )

    amount_hit = abs(variance) >= rule.materiality_amount
    amount_txt = f"|variance| {_cmp(abs(variance), rule.materiality_amount, amount_hit)} {'>=' if amount_hit else '<'} {_n(rule.materiality_amount)}"
    joiner = "and" if rule.materiality_logic == "all" else "or"
    if variance == 0:
        material = False
        reason = "variance is 0"
    elif pct is None:
        material = amount_hit
        reason = f"{amount_txt} (percent test not applicable: budget is 0)"
    else:
        pct_hit = abs(pct) >= rule.materiality_percent
        pct_txt = f"|variance %| {_cmp(abs(pct), rule.materiality_percent, pct_hit, _p)}% {'>=' if pct_hit else '<'} {_n(rule.materiality_percent)}%"
        material = (amount_hit and pct_hit) if rule.materiality_logic == "all" else (amount_hit or pct_hit)
        reason = f"{amount_txt} {joiner} {pct_txt}"
    steps.append(
        CalculationStep(
            metric="materiality",
            rule_id=rule.rule_id,
            formula=f"abs(variance) >= materiality_amount {joiner.upper()} abs(variance_percent) >= materiality_percent",
            inputs={
                "variance": variance,
                "variance_percent": pct,
                "materiality_amount": rule.materiality_amount,
                "materiality_percent": rule.materiality_percent,
            },
            expression=f"{reason} -> {'material' if material else 'not material'}",
            outcome="material" if material else "not_material",
        )
    )
    return VarianceResult(variance, pct, fav, material, reason, steps, issues)


def _source(file: str, line: RawLine) -> SourceRef:
    return SourceRef(file=file, sheet=line.sheet, row=line.row, budget_cell=line.budget_cell, actual_cell=line.actual_cell)


def _change_steps(cur: RawLine, prior: RawLine, period: str, compare: str) -> tuple[Decimal, Decimal | None, list[CalculationStep]]:
    assert cur.actual is not None and prior.actual is not None
    change = cur.actual - prior.actual
    inputs = {f"actual_{period}": cur.actual, f"actual_{compare}": prior.actual}
    steps = [
        CalculationStep(
            metric="actual_change",
            rule_id=PERIOD_CHANGE_RULE_ID,
            formula=f"actual_{period} - actual_{compare}",
            inputs=inputs,
            expression=f"{_n(cur.actual)} - {_n(prior.actual)} = {_n(change)}",
            result=change,
        )
    ]
    if prior.actual == 0:
        pct = None
        steps.append(
            CalculationStep(
                metric="actual_change_percent",
                rule_id=PERIOD_CHANGE_RULE_ID,
                formula=f"(actual_{period} - actual_{compare}) / actual_{compare} * 100",
                inputs=inputs,
                expression=f"actual_{compare} is 0, division undefined",
                outcome="undefined",
            )
        )
    else:
        pct = change / prior.actual * HUNDRED
        steps.append(
            CalculationStep(
                metric="actual_change_percent",
                rule_id=PERIOD_CHANGE_RULE_ID,
                formula=f"(actual_{period} - actual_{compare}) / actual_{compare} * 100",
                inputs=inputs,
                expression=f"({_n(cur.actual)} - {_n(prior.actual)}) / {_n(prior.actual)} * 100 = {_p(pct)}%",
                result=pct,
            )
        )
    return change, pct, steps


def _compare_note(w: EngineWarning, compare: str) -> EngineWarning:
    """A compare-period data issue, kept visible but not counted against the current-period row."""
    return w.model_copy(update={"code": f"compare_{w.code}", "severity": "info", "message": f"In {compare}: {w.message}"})


def _prior(
    cur: RawLine, cur_ok: bool, prior: RawLine | None, rules: CompanyRules, period: str, compare: str, file: str
) -> tuple[PeriodComparison, list[EngineWarning], list[CalculationStep]]:
    label = f"{cur.department} / {cur.category}"
    if prior is None:
        w = EngineWarning(
            code="not_in_compare_period",
            severity="info",
            message=f"{label} has no row in the {compare} sheet; period comparison unavailable",
            sheet=cur.sheet,
            row=cur.row,
            row_key=cur.row_key,
        )
        return PeriodComparison(period=compare, status="missing"), [w], []

    src = _source(file, prior)
    rule = rules.rule_for(prior.line_type)
    if prior.blocked or rule is None or prior.budget is None or prior.actual is None:
        codes = sorted({i.code for i in prior.issues}) or ["unknown_line_type"]
        w = EngineWarning(
            code="compare_row_invalid",
            severity="warning",
            message=f"{label} in {compare} could not be used ({', '.join(codes)}); period comparison unavailable",
            sheet=prior.sheet,
            row=prior.row,
            row_key=prior.row_key,
        )
        return (
            PeriodComparison(period=compare, status="excluded", budget=prior.budget, actual=prior.actual, source=src),
            [w, *(_compare_note(i, compare) for i in prior.issues)],
            [],
        )
    if prior.line_type != cur.line_type:
        w = EngineWarning(
            code="line_type_changed",
            severity="warning",
            message=f"{label} is {cur.line_type} in {period} but {prior.line_type} in {compare}; period comparison unavailable",
            sheet=prior.sheet,
            row=prior.row,
            row_key=prior.row_key,
        )
        return PeriodComparison(period=compare, status="excluded", budget=prior.budget, actual=prior.actual, source=src), [w], []

    res = evaluate_variance(prior.actual, prior.budget, rule, sheet=prior.sheet, row=prior.row, row_key=prior.row_key)
    change = change_pct = None
    steps: list[CalculationStep] = []
    if cur_ok:
        change, change_pct, steps = _change_steps(cur, prior, period, compare)
    comp = PeriodComparison(
        period=compare,
        status="warning" if res.issues else "ok",
        budget=prior.budget,
        actual=prior.actual,
        variance=res.variance,
        variance_percent=res.variance_percent,
        actual_change=change,
        actual_change_percent=change_pct,
        source=src,
    )
    return comp, [_compare_note(i, compare) for i in res.issues], steps


def _evaluate_line(
    line: RawLine, prior: RawLine | None, rules: CompanyRules, period: str, compare: str | None, file: str
) -> ReviewRow:
    issues = list(line.issues)
    rule = rules.rule_for(line.line_type)
    if line.line_type is not None and rule is None:
        configured = ", ".join(sorted(r.applies_to for r in rules.rules.values()))
        issues.append(
            EngineWarning(
                code="unknown_line_type",
                severity="error",
                message=f"Line Type {line.line_type!r} has no configured rule (configured: {configured}); line not calculated",
                sheet=line.sheet,
                row=line.row,
                row_key=line.row_key,
            )
        )
    ok = rule is not None and not any(i.severity == "error" for i in issues)

    res: VarianceResult | None = None
    if ok:
        assert rule is not None and line.actual is not None and line.budget is not None
        res = evaluate_variance(line.actual, line.budget, rule, sheet=line.sheet, row=line.row, row_key=line.row_key)
        issues.extend(res.issues)

    prior_cmp = None
    steps = list(res.steps) if res else []
    if compare is not None:
        prior_cmp, p_issues, p_steps = _prior(line, ok, prior, rules, period, compare, file)
        issues.extend(p_issues)
        steps.extend(p_steps)

    if not ok:
        status = "excluded"
    elif any(i.severity == "warning" for i in issues):
        status = "warning"
    else:
        status = "ok"

    return ReviewRow(
        row_key=line.row_key,
        department=line.department,
        category=line.category,
        line_type=line.line_type,
        rule_id=rule.rule_id if rule else None,
        budget=line.budget,
        actual=line.actual,
        variance=res.variance if res else None,
        variance_percent=res.variance_percent if res else None,
        favourability=res.favourability if res else None,  # type: ignore[arg-type]
        is_exception=bool(res and res.is_material),
        exception_reason=res.reason if res and res.is_material else None,
        status=status,  # type: ignore[arg-type]
        source=_source(file, line),
        prior=prior_cmp,
        calculations=steps,
        validation=issues,
    )


def _totals(rows: list[ReviewRow], rule: VarianceRule, compare: str | None, compare_complete: bool) -> Totals:
    inc = [r for r in rows if r.line_type == rule.applies_to and r.status != "excluded"]
    budget = sum((r.budget for r in inc if r.budget is not None), ZERO)
    actual = sum((r.actual for r in inc if r.actual is not None), ZERO)
    variance = rule.variance(actual, budget)
    pct = variance / budget * HUNDRED if budget != 0 else None
    prior_actual = change = change_pct = None
    if compare and compare_complete and inc and all(r.prior is not None and r.prior.status in ("ok", "warning") for r in inc):
        prior_actual = sum((r.prior.actual for r in inc if r.prior and r.prior.actual is not None), ZERO)
        change = actual - prior_actual
        change_pct = change / prior_actual * HUNDRED if prior_actual != 0 else None
    return Totals(
        budget=budget,
        actual=actual,
        variance=variance,
        variance_percent=pct,
        prior_actual=prior_actual,
        actual_change=change,
        actual_change_percent=change_pct,
        rows_included=len(inc),
    )


def _department_totals(
    rows: list[ReviewRow], rules: CompanyRules, compare: str | None, incomplete_groups: set[tuple[str, str | None]]
) -> list[DepartmentTotals]:
    """Per department and line type, same rules as _totals. Rows without a department or a known rule are skipped."""
    groups: dict[tuple[str, str], list[ReviewRow]] = {}
    for r in rows:
        if r.department and rules.rule_for(r.line_type):
            groups.setdefault((norm_label(r.department), r.line_type), []).append(r)  # type: ignore[arg-type]
    out: list[DepartmentTotals] = []
    for (dept_key, lt), members in groups.items():
        rule = rules.rule_for(lt)
        assert rule is not None
        inc = [r for r in members if r.status != "excluded"]
        budget = sum((r.budget for r in inc if r.budget is not None), ZERO)
        actual = sum((r.actual for r in inc if r.actual is not None), ZERO)
        variance = rule.variance(actual, budget)
        prior_actual = change = change_pct = None
        if (
            compare
            and inc
            and (dept_key, lt) not in incomplete_groups
            and all(r.prior is not None and r.prior.status in ("ok", "warning") for r in inc)
        ):
            prior_actual = sum((r.prior.actual for r in inc if r.prior and r.prior.actual is not None), ZERO)
            change = actual - prior_actual
            change_pct = change / prior_actual * HUNDRED if prior_actual != 0 else None
        out.append(
            DepartmentTotals(
                department=members[0].department,  # type: ignore[arg-type]
                line_type=lt,
                budget=budget,
                actual=actual,
                variance=variance,
                variance_percent=variance / budget * HUNDRED if budget != 0 else None,
                favourability=_favourability(variance, rule),  # type: ignore[arg-type]
                prior_actual=prior_actual,
                actual_change=change,
                actual_change_percent=change_pct,
                exceptions_count=sum(r.is_exception for r in inc),
                rows_included=len(inc),
                rows_excluded=len(members) - len(inc),
                row_keys=[r.row_key for r in members],
            )
        )
    return out


def _review_id(company_id: str, period: str, compare: str | None, loaded: LoadedRules, wb: WorkbookData) -> str:
    payload = {
        "company_id": company_id,
        "period": period,
        "compare_period": compare,
        "rules_sha256": loaded.sha256,
        "engine_version": ENGINE_VERSION,
        "lines": [
            [l.sheet, l.row, l.department, l.category, l.line_type, str(l.budget), str(l.actual), l.budget_cell, l.actual_cell]
            for p in sorted(wb.sheets)
            for l in wb.sheets[p].lines
        ],
        "workbook_file": wb.file,
        "sheet_notes": [[w.code, w.sheet, w.row] for p in sorted(wb.sheets) for w in wb.sheets[p].warnings],
    }
    digest = hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()
    return f"review-{digest[:12]}"


def _headline(company: str, period: str, compare: str | None, currency: str, summary: Summary, rows: list[ReviewRow], exceptions: list[str], n_warn: int) -> str:
    exp = summary.by_line_type.get("expense")
    parts = [f"{company} {period} budget-versus-actual review."]
    if exp and exp.rows_included:
        parts.append(
            f"Expenses: actual {_money_text(exp.actual, currency)} vs budget {_money_text(exp.budget, currency)}, "
            f"variance {_money_text(exp.variance, currency, signed=True)} ({_pct_text(exp.variance_percent)})."
        )
    rev = summary.by_line_type.get("revenue")
    if rev and rev.rows_included:
        parts.append(
            f"Revenue: actual {_money_text(rev.actual, currency)} vs budget {_money_text(rev.budget, currency)}, "
            f"variance {_money_text(rev.variance, currency, signed=True)} ({_pct_text(rev.variance_percent)})."
        )
    by_key = {r.row_key: r for r in rows}
    if exceptions:
        top = [by_key[k] for k in exceptions[:3]]
        items = "; ".join(
            f"{r.department} {r.category} {_money_text(r.variance, currency, signed=True)} ({r.favourability})"  # type: ignore[arg-type]
            for r in top
        )
        parts.append(f"{len(exceptions)} material variance{'s' if len(exceptions) != 1 else ''}: {items}.")
    else:
        parts.append("No material variances.")
    if compare:
        parts.append(f"Compared with {compare}.")
    if n_warn:
        parts.append(f"{n_warn} data warning{'s' if n_warn != 1 else ''} need review.")
    return " ".join(parts)


def build_review(wb: WorkbookData, loaded: LoadedRules, company_id: str, period: str, compare: str | None) -> Review:
    rules = loaded.rules
    for sheet in wb.sheets.values():
        if sheet.currency != rules.currency:
            raise EngineError(
                "currency_mismatch",
                f"Sheet '{sheet.sheet}' is in {sheet.currency} but {rules.company_name}'s rules are in {rules.currency}; "
                "amounts will not be converted or mixed",
                {"sheet": sheet.sheet, "sheet_currency": sheet.currency, "rules_currency": rules.currency},
            )

    cur = wb.sheets[period]
    prev = wb.sheets.get(compare) if compare else None
    warnings: list[EngineWarning] = list(cur.warnings) + (list(prev.warnings) if prev else [])
    prior_index = {l.row_key: l for l in prev.lines} if prev else {}

    rows = [_evaluate_line(l, prior_index.get(l.row_key), rules, period, compare, wb.file) for l in cur.lines]
    for r in rows:
        warnings.extend(r.validation)

    # Line types whose compare-period total would be incomplete: a compare line with no usable
    # current-period match is not in any current row, so it would silently drop out of the sum.
    incomplete: set[str | None] = set()
    incomplete_groups: set[tuple[str, str | None]] = set()
    if prev:
        usable_cur = {r.row_key for r in rows if r.status != "excluded"}
        for l in prev.lines:
            if l.row_key not in usable_cur or l.blocked:
                incomplete.add(l.line_type)
                incomplete_groups.add((norm_label(l.department or ""), l.line_type))
        cur_keys = {l.row_key for l in cur.lines}
        for l in prev.lines:
            if l.row_key not in cur_keys:
                warnings.append(
                    EngineWarning(
                        code="missing_in_period",
                        severity="warning",
                        message=f"{l.department} / {l.category} exists in {compare} but not in {period}",
                        sheet=l.sheet,
                        row=l.row,
                        row_key=l.row_key,
                    )
                )

    unknown_type = None in incomplete
    by_type = {
        rule.applies_to: _totals(rows, rule, compare, not unknown_type and rule.applies_to not in incomplete)
        for rule in rules.rules.values()
    }
    for lt, t in by_type.items():
        if compare and t.rows_included and t.prior_actual is None:
            warnings.append(
                EngineWarning(
                    code="compare_totals_unavailable",
                    severity="warning",
                    message=f"{lt.capitalize()} {compare} totals not shown: the {period} and {compare} lines do not match one-to-one",
                )
            )

    exp = by_type.get("expense")
    exceptions = [
        r.row_key
        for r in sorted((r for r in rows if r.is_exception), key=lambda r: (-abs(r.variance or ZERO), r.source.row))
    ]
    summary = Summary(
        total_budget=exp.budget if exp else ZERO,
        total_actual=exp.actual if exp else ZERO,
        total_variance=exp.variance if exp else ZERO,
        total_variance_percent=exp.variance_percent if exp else None,
        exceptions_count=len(exceptions),
        rows_count=len(rows),
        rows_excluded=sum(r.status == "excluded" for r in rows),
        by_line_type=by_type,
        by_department=_department_totals(rows, rules, compare, incomplete_groups),
    )
    n_warn = sum(w.severity != "info" for w in warnings)
    return Review(
        review_id=_review_id(company_id, period, compare, loaded, wb),
        company_id=company_id,
        company=rules.company_name,
        period=period,
        compare_period=compare,
        currency=rules.currency,
        status="complete_with_warnings" if n_warn else "complete",
        headline=_headline(rules.company_name, period, compare, rules.currency, summary, rows, exceptions, n_warn),
        summary=summary,
        rules_applied=[r.applied() for r in rules.rules.values()],
        rows=rows,
        exceptions=exceptions,
        warnings=warnings,
        inputs=InputLineage(
            workbook_file=wb.file,
            workbook_sha256=wb.sha256,
            rules_file=loaded.file,
            rules_sha256=loaded.sha256,
            rules_version=rules.version,
            engine_version=ENGINE_VERSION,
        ),
    )


def run_review(
    company_id: str = "demo_co",
    period: str = "Q3",
    compare_period: str | None = None,
    *,
    workbook: str | None = None,
    workbook_path: str | Path | None = None,
    rules_path: str | Path | None = None,
) -> Review:
    """Run the full review. Raises EngineError rather than returning invented numbers.

    `workbook` picks a named demo workbook from WORKBOOKS (e.g. "with_issues"); `workbook_path`
    takes any file in the documented layout (e.g. an upload). Default: the company's clean workbook.
    """
    period = normalize_period(period)
    compare = normalize_period(compare_period) if compare_period else None
    if compare == period:
        raise EngineError("invalid_compare_period", f"compare_period must differ from period ({period})")
    if workbook is not None and workbook_path is None:
        named = WORKBOOKS.get(company_id, {})
        if workbook not in named:
            raise EngineError(
                "unknown_workbook", f"Unknown workbook {workbook!r} for {company_id!r}", {"available": sorted(named)}
            )
        workbook_path = named[workbook]
    if workbook_path is None or rules_path is None:
        if company_id not in COMPANIES:
            raise EngineError(
                "unknown_company", f"Unknown company_id {company_id!r}", {"known_companies": sorted(COMPANIES)}
            )
        workbook_path = workbook_path or COMPANIES[company_id]["workbook"]
        rules_path = rules_path or COMPANIES[company_id]["rules"]
    loaded = load_rules(rules_path)
    if loaded.rules.company_id != company_id:
        raise EngineError(
            "company_mismatch",
            f"Rules file {loaded.file} is for {loaded.rules.company_id!r}, not {company_id!r}",
        )
    wb = read_workbook(workbook_path, [period] + ([compare] if compare else []))
    return build_review(wb, loaded, company_id, period, compare)


# ---------- drill-down ----------


def find_row(review: Review, department: str | None = None, category: str | None = None, row_key: str | None = None) -> ReviewRow:
    rows = review.rows
    if row_key:
        key = "|".join(norm_label(p) for p in row_key.split("|"))
        match = [r for r in rows if r.row_key == key]
    elif department and category:
        key = make_row_key(department, category)
        match = [r for r in rows if r.row_key == key]
    elif department or category:
        d = norm_label(department) if department else None
        c = norm_label(category) if category else None
        match = [
            r
            for r in rows
            if (d is None or norm_label(r.department or "") == d) and (c is None or norm_label(r.category or "") == c)
        ]
    else:
        raise EngineError("row_not_specified", "Give a row_key, or a department and/or category")
    if len(match) == 1 or (match and len({r.row_key for r in match}) == 1):
        return match[0]  # several matches with one key are duplicate copies, all excluded with the same reason
    available = [r.row_key for r in rows]
    if not match:
        raise EngineError("row_not_found", "No matching line in this review", {"available": available})
    raise EngineError("ambiguous_row", "More than one line matches; add department or category", {"candidates": [r.row_key for r in match]})


def _rule_for_row(review: Review, row: ReviewRow) -> RuleApplied | None:
    return next((r for r in review.rules_applied if r.rule_id == row.rule_id), None)


def explain_row(review: Review, row: ReviewRow) -> str:
    """Deterministic spoken-style explanation built from computed values only."""
    cur = review.currency
    s = row.source
    label = f"{row.department} {row.category}"
    where = f"Source: {s.file}, sheet {s.sheet}, budget cell {s.budget_cell}, actual cell {s.actual_cell}."
    if row.status == "excluded" or row.variance is None:
        reasons = "; ".join(w.message for w in row.validation if w.severity == "error")
        return f"{label} was not calculated: {reasons}. {where}"
    rule = _rule_for_row(review, row)
    text = (
        f"{label} in {review.period}: actual {_money_text(row.actual, cur)} vs budget {_money_text(row.budget, cur)}, "  # type: ignore[arg-type]
        f"variance {_money_text(row.variance, cur, signed=True)} ({_pct_text(row.variance_percent)}), {row.favourability}."
    )
    if row.is_exception and rule:
        text += f" Material under {rule.rule_id}: {row.exception_reason}."
    elif rule:
        text += f" Not material under {rule.rule_id}."
    text += f" {where}"
    p = row.prior
    if p and p.actual is not None and p.actual_change is not None:
        text += (
            f" In {p.period} actual was {_money_text(p.actual, cur)}, so actual changed "
            f"{_money_text(p.actual_change, cur, signed=True)} ({_pct_text(p.actual_change_percent)})."
        )
    warn = [w.message for w in row.validation if w.severity == "warning"]
    if warn:
        text += " Warnings: " + "; ".join(warn) + "."
    return text


def get_variance_details(
    review: Review, department: str | None = None, category: str | None = None, *, row_key: str | None = None
) -> VarianceDetails:
    row = find_row(review, department, category, row_key)
    return VarianceDetails(
        review_id=review.review_id,
        company=review.company,
        period=review.period,
        compare_period=review.compare_period,
        currency=review.currency,
        row=row,
        rule=_rule_for_row(review, row),
        explanation=explain_row(review, row),
    )


_METRIC_ALIASES = {
    "variance": "variance",
    "variance_percent": "variance_percent",
    "variance_pct": "variance_percent",
    "variance %": "variance_percent",
    "favourability": "favourability",
    "favorability": "favourability",
    "materiality": "materiality",
    "actual_change": "actual_change",
    "period_change": "actual_change",
    "actual_change_percent": "actual_change_percent",
}


def trace_calculation(review: Review, metric: str, row_key: str) -> CalculationTrace:
    row = find_row(review, row_key=row_key)
    m = _METRIC_ALIASES.get(norm_label(metric).replace(" ", "_"), _METRIC_ALIASES.get(norm_label(metric)))
    available = [s.metric for s in row.calculations]
    if row.status == "excluded":
        raise EngineError(
            "not_calculated",
            f"{row.row_key} was excluded, so nothing was calculated",
            {"reasons": [w.message for w in row.validation if w.severity == "error"]},
        )
    step = next((s for s in row.calculations if s.metric == m), None)
    if step is None:
        raise EngineError("unknown_metric", f"No calculation {metric!r} for {row.row_key}", {"available": available})
    is_period_step = step.rule_id == PERIOD_CHANGE_RULE_ID
    return CalculationTrace(
        review_id=review.review_id,
        row_key=row.row_key,
        metric=step.metric,
        period=review.period,
        step=step,
        rule=None if is_period_step else _rule_for_row(review, row),
        source=row.source,
        compare_source=row.prior.source if row.prior else None,
    )
