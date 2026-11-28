from decimal import Decimal

COMPANY = {"company_id": "demo_co", "company_name": "Demo Company", "currency": "CAD"}

RULES = {
    "expense": {"rule_id": "expense_variance_v1", "name": "Expense budget variance", "formula": "actual - budget",
                "unfavourable_when": "positive", "materiality_amount": 10000, "materiality_percent": 5},
    "revenue": {"rule_id": "revenue_variance_v1", "name": "Revenue budget variance", "formula": "actual - budget",
                "unfavourable_when": "negative", "materiality_amount": 10000, "materiality_percent": 5},
}

# Stand-in data until Dev's workbook reader is wired in. (period, department, category, kind, budget, actual, row)
DATA = [
    ("Q2", "Marketing", "Advertising", "expense", 95000, 98000, 4),
    ("Q2", "Marketing", "Travel", "expense", 20000, 19000, 5),
    ("Q2", "Engineering", "Salaries", "expense", 200000, 198000, 6),
    ("Q2", "Sales", "Travel", "expense", 30000, 31000, 7),
    ("Q2", "Sales", "Revenue", "revenue", 500000, 510000, 8),
    ("Q3", "Marketing", "Advertising", "expense", 100000, 140000, 4),
    ("Q3", "Marketing", "Travel", "expense", 20000, 18000, 5),
    ("Q3", "Engineering", "Salaries", "expense", 200000, 195000, 6),
    ("Q3", "Sales", "Travel", "expense", 30000, 45000, 7),
    ("Q3", "Sales", "Revenue", "revenue", 520000, 480000, 8),
]

TRANSACTIONS = [
    ("Q3", "Marketing", "Advertising", "T-1001", "2026-07-08", "Search ads", 52000),
    ("Q3", "Marketing", "Advertising", "T-1002", "2026-08-12", "Social campaign", 55000),
    ("Q3", "Marketing", "Advertising", "T-1003", "2026-09-03", "One-time launch campaign", 15000),
    ("Q3", "Marketing", "Advertising", "T-1004", "2026-09-20", "Print", 18000),
    ("Q3", "Sales", "Travel", "T-2001", "2026-07-15", "Client visits", 21000),
    ("Q3", "Sales", "Travel", "T-2002", "2026-09-10", "Conference", 24000),
]

FILE = "sample_company_q2_q3.xlsx"


def _row(period, dept, cat, kind, budget, actual, row):
    rule = RULES[kind]
    b, a = Decimal(budget), Decimal(actual)
    var = a - b
    pct = (var / b * 100).quantize(Decimal("0.01")) if b != 0 else None
    bad = var > 0 if rule["unfavourable_when"] == "positive" else var < 0
    fav = "neutral" if var == 0 else ("unfavourable" if bad else "favourable")
    exc = pct is not None and abs(var) >= rule["materiality_amount"] and abs(pct) >= rule["materiality_percent"]
    return {
        "row_key": f"{dept.lower()}|{cat.lower()}", "department": dept, "category": cat, "kind": kind,
        "budget": int(b), "actual": int(a), "variance": int(var),
        "variance_percent": float(pct) if pct is not None else None,
        "favourability": fav, "is_exception": exc, "rule_id": rule["rule_id"],
        "source": {"file": FILE, "sheet": f"{period} Budget vs Actual", "row": row,
                   "budget_cell": f"C{row}", "actual_cell": f"D{row}"},
    }


def run_review(company_id, period, compare_period):
    if company_id != COMPANY["company_id"]:
        raise ValueError(f"Unknown company '{company_id}'")
    periods = {r[0] for r in DATA}
    for p in (period, compare_period):
        if p and p not in periods:
            raise ValueError(f"Period '{p}' is not in the workbook")
    rows = [_row(*r) for r in DATA if r[0] == period]
    prior = {x["row_key"]: x for x in (_row(*r) for r in DATA if r[0] == compare_period)}
    for x in rows:
        p = prior.get(x["row_key"])
        x["compare"] = {"budget": p["budget"], "actual": p["actual"], "variance": p["variance"]} if p else None
    return {
        "company": COMPANY["company_name"], "currency": COMPANY["currency"],
        "rules_applied": list(RULES.values()),
        "rows": rows,
        "summary": {
            "total_budget": sum(x["budget"] for x in rows if x["kind"] == "expense"),
            "total_actual": sum(x["actual"] for x in rows if x["kind"] == "expense"),
            "total_variance": sum(x["variance"] for x in rows if x["kind"] == "expense"),
            "exceptions_count": sum(x["is_exception"] for x in rows),
        },
        "warnings": [],
    }


def get_transactions(company_id, period, department, category):
    return [{"id": t[3], "date": t[4], "description": t[5], "amount": t[6]}
            for t in TRANSACTIONS if (t[0], t[1], t[2]) == (period, department, category)]
