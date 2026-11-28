"""Build the synthetic demo workbook data/sample_company_q2_q3.xlsx.

    uv run python -m scripts.build_sample_workbook

All figures are invented (synthetic data, build_plan.md §2). `build_workbook` is also used
by the tests to create edge-case workbooks with the same layout.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime
from pathlib import Path
from typing import Any

from openpyxl import Workbook
from openpyxl.styles import Font

HEADERS = ["Department", "Category", "Budget", "Actual", "Line Type"]
Row = Sequence[Any]  # (department, category, budget, actual, line_type)

# Q3 expense lines sum to budget 350,000 / actual 398,000 (the §5 illustrative totals).
# Expected Q3 exceptions under the demo rules (>= 10,000 AND >= 5%):
#   Marketing/Advertising +40,000 (40.00%) unfavourable  -> C5 / D5
#   Engineering/Cloud Hosting +16,000 (64.00%) unfavourable
#   Sales/Product Revenue -32,000 (-6.40%) unfavourable
#   Sales/Services Revenue +12,000 (15.00%) favourable
# Operations/Travel (-6,000, -40%) passes only the % test, so it is NOT an exception.
DEMO_DATA: dict[str, list[Row]] = {
    "Q2": [
        ("Marketing", "Advertising", 100000, 104000, "Expense"),
        ("Marketing", "Events", 30000, 31000, "Expense"),
        ("Engineering", "Salaries", 120000, 119000, "Expense"),
        ("Engineering", "Cloud Hosting", 25000, 27000, "Expense"),
        ("Operations", "Rent", 40000, 40000, "Expense"),
        ("Operations", "Travel", 15000, 14000, "Expense"),
        ("Sales", "Commissions", 20000, 21000, "Expense"),
        ("Sales", "Product Revenue", 480000, 486000, "Revenue"),
        ("Sales", "Services Revenue", 75000, 78000, "Revenue"),
    ],
    "Q3": [
        ("Marketing", "Advertising", 100000, 140000, "Expense"),
        ("Marketing", "Events", 30000, 28500, "Expense"),
        ("Engineering", "Salaries", 120000, 123000, "Expense"),
        ("Engineering", "Cloud Hosting", 25000, 41000, "Expense"),
        ("Operations", "Rent", 40000, 40000, "Expense"),
        ("Operations", "Travel", 15000, 9000, "Expense"),
        ("Sales", "Commissions", 20000, 16500, "Expense"),
        ("Sales", "Product Revenue", 500000, 468000, "Revenue"),
        ("Sales", "Services Revenue", 80000, 92000, "Revenue"),
    ],
}

# Same data plus two realistic problems, so the demo can show warnings instead of invented numbers:
#   Engineering/Software Licences: new in Q3, budget 0, actual 12,000 -> variance % undefined,
#     flagged on the amount test alone, zero_budget warning (Q2 row is 0/0).
#   Operations/Utilities: Q3 actual not posted yet (blank) -> line excluded, missing_value warning.
# Expected Q3: expense budget 350,000 + 0 = 350,000; actual 398,000 + 12,000 = 410,000; 5 exceptions.
DEMO_WITH_ISSUES: dict[str, list[Row]] = {
    "Q2": [*DEMO_DATA["Q2"], ("Engineering", "Software Licences", 0, 0, "Expense")],
    "Q3": [
        *DEMO_DATA["Q3"],
        ("Engineering", "Software Licences", 0, 12000, "Expense"),
        ("Operations", "Utilities", 6000, None, "Expense"),
    ],
}

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
DEFAULT_PATH = DATA_DIR / "sample_company_q2_q3.xlsx"
WITH_ISSUES_PATH = DATA_DIR / "sample_company_q2_q3_with_issues.xlsx"
FIXED_TIME = datetime(2026, 11, 28, 0, 0, 0)


def build_workbook(
    path: str | Path,
    data: dict[str, list[Row]] | None = None,
    *,
    company: str = "Demo Company",
    currency: str | dict[str, str] = "CAD",
    declared_period: dict[str, Any] | None = None,
    headers: Sequence[str] = HEADERS,
) -> Path:
    """Write a workbook in the engine's fixed layout. Per-sheet overrides exist for tests."""
    data = DEMO_DATA if data is None else data
    path = Path(path)
    wb = Workbook()
    about = wb.active
    about.title = "About"
    about["A1"] = f"{company}: SYNTHETIC demo data. Not real company figures."
    about["A1"].font = Font(bold=True)
    about["A3"] = "Layout: one sheet per period named '<period> Actuals'."
    about["A4"] = "B2 = currency, B3 = period, row 4 = headers, row 5+ = one line per department/category."
    about["A5"] = "Line Type must be Expense or Revenue. Totals are computed by the engine, not stored here."

    for period, rows in data.items():
        ws = wb.create_sheet(f"{period} Actuals")
        ws["A1"] = f"{company} - {period} Budget vs Actual"
        ws["A1"].font = Font(bold=True)
        ws["A2"], ws["B2"] = "Currency", currency[period] if isinstance(currency, dict) else currency
        ws["A3"], ws["B3"] = "Period", (declared_period or {}).get(period, period)
        for c, h in enumerate(headers, start=1):
            ws.cell(row=4, column=c, value=h).font = Font(bold=True)
        for r, values in enumerate(rows, start=5):
            for c, v in enumerate(values, start=1):
                cell = ws.cell(row=r, column=c, value=v)
                if c in (3, 4) and isinstance(v, (int, float)):
                    cell.number_format = "#,##0"
        for col, width in zip("ABCDE", (16, 20, 12, 12, 12)):
            ws.column_dimensions[col].width = width

    wb.properties.creator = "Voice Finance demo generator"
    wb.properties.created = FIXED_TIME
    wb.properties.modified = FIXED_TIME
    path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(path)
    return path


if __name__ == "__main__":
    for out in (build_workbook(DEFAULT_PATH), build_workbook(WITH_ISSUES_PATH, DEMO_WITH_ISSUES)):
        print(f"wrote {out}")
