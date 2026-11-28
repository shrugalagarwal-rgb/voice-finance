"""Read the fixed-format demo workbook into normalized lines with cell references.

Workbook schema (one sheet per period, named "<period> Actuals", e.g. "Q3 Actuals"):

    A1  title (ignored)
    A2  "Currency"   B2  ISO code, e.g. CAD     -> must match the company rules
    A3  "Period"     B3  e.g. Q3                -> must match the sheet name
    row 4  headers: Department | Category | Budget | Actual | Line Type   (any column order)
    row 5+ one line per department/category. Budget/Actual are numeric cells.
           Line Type is "Expense" or "Revenue". Total/Subtotal/Grand Total rows (in Department or Category) are ignored.

Other sheets (e.g. "About") are ignored. The reader never guesses: a missing, text or
duplicate value becomes an "error" issue on that line and the engine excludes the line.
"""

from __future__ import annotations

import hashlib
import math
import re
from collections import defaultdict
from dataclasses import dataclass, replace
from decimal import Decimal
from io import BytesIO
from pathlib import Path
from typing import Any

from openpyxl import load_workbook
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.worksheet import Worksheet

from .errors import EngineError
from .models import EngineWarning

SHEET_SUFFIX = " Actuals"
CURRENCY_CELL = "B2"
PERIOD_CELL = "B3"
HEADER_ROW = 4
REQUIRED_HEADERS = {
    "department": "Department",
    "category": "Category",
    "budget": "Budget",
    "actual": "Actual",
    "line_type": "Line Type",
}
_PERIOD_RE = re.compile(r"^Q[1-4]$")
# "Total", "Subtotal", "Sub-total", "Grand Total", "Marketing Total". Not "Total Rewards".
_TOTAL_RE = re.compile(r"^(?:.*\s)?(?:grand\s+|sub[\s-]?)?total$")


def is_total_label(s: str | None) -> bool:
    return bool(s) and bool(_TOTAL_RE.match(norm_label(s)))


def normalize_period(period: str) -> str:
    p = str(period).strip().upper()
    if not _PERIOD_RE.match(p):
        raise EngineError("invalid_period", f"Period must look like Q1-Q4, got {period!r}")
    return p


def sheet_name(period: str) -> str:
    return f"{period}{SHEET_SUFFIX}"


def norm_label(s: str) -> str:
    return " ".join(s.split()).lower()


def make_row_key(department: str | None, category: str | None) -> str:
    return f"{norm_label(department or '')}|{norm_label(category or '')}"


@dataclass(frozen=True)
class RawLine:
    sheet: str
    row: int
    department: str | None
    category: str | None
    line_type: str | None  # normalized lower-case, e.g. "expense"
    budget: Decimal | None
    actual: Decimal | None
    budget_cell: str
    actual_cell: str
    issues: tuple[EngineWarning, ...] = ()

    @property
    def row_key(self) -> str:
        return make_row_key(self.department, self.category)

    @property
    def blocked(self) -> bool:
        return any(i.severity == "error" for i in self.issues)


@dataclass(frozen=True)
class PeriodSheet:
    period: str
    sheet: str
    currency: str
    lines: tuple[RawLine, ...]
    warnings: tuple[EngineWarning, ...]


@dataclass(frozen=True)
class WorkbookData:
    file: str
    sha256: str
    available_periods: tuple[str, ...]
    sheets: dict[str, PeriodSheet]


def read_workbook(path: str | Path, periods: list[str]) -> WorkbookData:
    path = Path(path)
    try:
        raw = path.read_bytes()
    except FileNotFoundError:
        raise EngineError("workbook_not_found", f"Workbook not found: {path.name}") from None
    try:
        wb = load_workbook(BytesIO(raw), data_only=True)
    except Exception as e:  # any load failure is a bad input file, never a crash
        raise EngineError("invalid_workbook", f"{path.name} is not a readable .xlsx workbook: {e}") from None
    try:
        available = tuple(sorted(n[: -len(SHEET_SUFFIX)] for n in wb.sheetnames if n.endswith(SHEET_SUFFIX)))
        sheets: dict[str, PeriodSheet] = {}
        for p in periods:
            if sheet_name(p) not in wb.sheetnames:
                raise EngineError(
                    "period_not_found",
                    f"No sheet '{sheet_name(p)}' in {path.name}; available periods: {', '.join(available) or 'none'}",
                    {"period": p, "available_periods": list(available)},
                )
            sheets[p] = _read_sheet(wb[sheet_name(p)], p)
    finally:
        wb.close()
    return WorkbookData(file=path.name, sha256=hashlib.sha256(raw).hexdigest(), available_periods=available, sheets=sheets)


def _text(v: Any) -> str | None:
    if v is None:
        return None
    s = " ".join(str(v).split())
    return s or None


def _number(v: Any, cell: str, field: str, sheet: str, row: int, row_key: str) -> tuple[Decimal | None, EngineWarning | None]:
    def issue(code: str, msg: str) -> EngineWarning:
        return EngineWarning(code=code, severity="error", message=msg, sheet=sheet, row=row, row_key=row_key)

    if v is None or (isinstance(v, str) and not v.strip()):
        return None, issue("missing_value", f"{field} is empty in {sheet}!{cell}; line not calculated")
    if isinstance(v, bool):
        return None, issue("invalid_number", f"{field} in {sheet}!{cell} is a boolean, not an amount")
    if isinstance(v, int):
        return Decimal(v), None
    if isinstance(v, float):
        if not math.isfinite(v):
            return None, issue("invalid_number", f"{field} in {sheet}!{cell} is not a finite number")
        return Decimal(repr(v)), None  # shortest round-trip repr: 0.1 -> Decimal("0.1")
    if isinstance(v, Decimal):
        return v, None
    return None, issue(
        "invalid_number",
        f"{field} in {sheet}!{cell} is stored as text ({str(v)!r}); enter it as a number. Line not calculated",
    )


def _read_sheet(ws: Worksheet, period: str) -> PeriodSheet:
    title = ws.title
    currency = _text(ws[CURRENCY_CELL].value)
    if currency is None:
        raise EngineError("missing_currency", f"{title}!{CURRENCY_CELL} must hold the currency code")
    declared = _text(ws[PERIOD_CELL].value)
    if declared is None or declared.upper() != period:
        raise EngineError(
            "period_mismatch",
            f"Sheet '{title}' declares period {declared!r} in {PERIOD_CELL}, expected {period!r}",
            {"sheet": title, "declared": declared, "expected": period},
        )

    found: dict[str, int] = {}
    for col in range(1, ws.max_column + 1):
        h = _text(ws.cell(row=HEADER_ROW, column=col).value)
        if h is not None:
            found.setdefault(norm_label(h), col)
    cols: dict[str, int] = {}
    missing = []
    for field, header in REQUIRED_HEADERS.items():
        if norm_label(header) in found:
            cols[field] = found[norm_label(header)]
        else:
            missing.append(header)
    if missing:
        raise EngineError(
            "schema_mismatch",
            f"Sheet '{title}' row {HEADER_ROW} is missing headers: {', '.join(missing)}",
            {"sheet": title, "missing_headers": missing},
        )

    warnings: list[EngineWarning] = []
    lines: list[RawLine] = []
    for r in range(HEADER_ROW + 1, ws.max_row + 1):
        values = {f: ws.cell(row=r, column=c).value for f, c in cols.items()}
        if all(_text(v) is None for v in values.values()):
            continue
        dept, cat = _text(values["department"]), _text(values["category"])
        if is_total_label(dept) or is_total_label(cat):
            warnings.append(
                EngineWarning(
                    code="total_row_ignored",
                    severity="info",
                    message=f"Row {r} in {title} looks like a total row and was ignored; totals are computed by the engine",
                    sheet=title,
                    row=r,
                )
            )
            continue
        key = make_row_key(dept, cat)
        issues: list[EngineWarning] = []
        if not dept or not cat:
            issues.append(
                EngineWarning(
                    code="missing_label",
                    severity="error",
                    message=f"Row {r} in {title} is missing a Department or Category; line not calculated",
                    sheet=title,
                    row=r,
                    row_key=key,
                )
            )
        b_cell = f"{get_column_letter(cols['budget'])}{r}"
        a_cell = f"{get_column_letter(cols['actual'])}{r}"
        budget, w = _number(values["budget"], b_cell, "Budget", title, r, key)
        if w:
            issues.append(w)
        actual, w = _number(values["actual"], a_cell, "Actual", title, r, key)
        if w:
            issues.append(w)
        lt = _text(values["line_type"])
        if lt is None:
            issues.append(
                EngineWarning(
                    code="missing_line_type",
                    severity="error",
                    message=f"Row {r} in {title} has no Line Type, so no rule can be chosen; line not calculated",
                    sheet=title,
                    row=r,
                    row_key=key,
                )
            )
        lines.append(
            RawLine(
                sheet=title,
                row=r,
                department=dept,
                category=cat,
                line_type=lt.lower() if lt else None,
                budget=budget,
                actual=actual,
                budget_cell=b_cell,
                actual_cell=a_cell,
                issues=tuple(issues),
            )
        )

    # Duplicates: summing or picking one would be a guess, so every copy is excluded.
    by_key: dict[str, list[int]] = defaultdict(list)
    for i, line in enumerate(lines):
        if line.department and line.category:
            by_key[line.row_key].append(i)
    for key, idxs in by_key.items():
        if len(idxs) < 2:
            continue
        rows = ", ".join(str(lines[i].row) for i in idxs)
        for i in idxs:
            dup = EngineWarning(
                code="duplicate_row",
                severity="error",
                message=f"{lines[i].department} / {lines[i].category} appears in {title} rows {rows}; all copies excluded",
                sheet=title,
                row=lines[i].row,
                row_key=key,
            )
            lines[i] = replace(lines[i], issues=lines[i].issues + (dup,))

    return PeriodSheet(period=period, sheet=title, currency=currency.upper(), lines=tuple(lines), warnings=tuple(warnings))
