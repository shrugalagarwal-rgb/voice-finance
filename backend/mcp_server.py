import os

import httpx
from mcp.server.fastmcp import FastMCP

API = os.environ.get("VOICE_FINANCE_API", "http://localhost:8000")

mcp = FastMCP("voice-finance")


def _money(n) -> str:
    return f"{'-' if n < 0 else ''}${abs(n):,.0f}"


def _err(r: httpx.Response) -> str:
    try:
        return r.json().get("detail", r.text)
    except ValueError:
        return r.text


@mcp.tool()
def run_budget_variance_review(period: str = "Q3", compare_period: str = "Q2", company_id: str = "demo_co") -> str:
    """Run the company's budget-versus-actual review for a quarter. Python compares actual spending
    with budget, applies the company's approved variance rules and materiality thresholds, and flags
    material variances. Results also appear on the Voice Finance dashboard. Use for requests like
    'run our Q3 budget review' or 'compare Q3 with Q2'."""
    try:
        r = httpx.post(f"{API}/api/review", timeout=15,
                       json={"company_id": company_id, "period": period, "compare_period": compare_period})
    except httpx.HTTPError as e:
        return f"Could not reach the Voice Finance backend: {e}"
    if r.status_code != 200:
        return f"Review failed: {_err(r)}"
    rv = r.json()
    s = rv["summary"]
    exc = sorted((x for x in rv["rows"] if x["is_exception"]), key=lambda x: -abs(x["variance"]))
    lines = [f"{rv['company']} {rv['period']} review (vs {rv['compare_period']}), review id {rv['review_id']}.",
             f"Expenses: budget {_money(s['total_budget'])}, actual {_money(s['total_actual'])}, "
             f"variance {_money(s['total_variance'])}. {s['exceptions_count']} material exceptions:"]
    for x in exc[:5]:
        lines.append(f"- {x['department']} {x['category']}: {_money(x['variance'])} "
                     f"({x['variance_percent']}%), {x['favourability']}")
    lines.append("The full table is on the dashboard. All numbers were calculated in code; do not recalculate them.")
    return "\n".join(lines)


@mcp.tool()
def get_variance_details(department: str, category: str, review_id: str = "latest") -> str:
    """Show the source figures behind one variance from the latest budget review: the formula, the
    input values, the workbook sheet and cells, and the contributing transactions. Use for follow-ups
    like 'why is marketing advertising over budget' or 'show me the source figures for sales travel'."""
    try:
        r = httpx.get(f"{API}/api/review/{review_id}/details", timeout=15,
                      params={"department": department, "category": category})
    except httpx.HTTPError as e:
        return f"Could not reach the Voice Finance backend: {e}"
    if r.status_code != 200:
        return f"Could not get details: {_err(r)}"
    d = r.json()
    row, c, src = d["row"], d["calculation"], d["source"]
    lines = [f"{row['department']} {row['category']}, {d['period']}: budget {_money(row['budget'])}, "
             f"actual {_money(row['actual'])}, variance {_money(row['variance'])} ({row['variance_percent']}%).",
             f"Formula: {c['formula']} (rule {c['rule_id']}).",
             f"Source: {src['file']}, sheet '{src['sheet']}', budget cell {src['budget_cell']}, actual cell {src['actual_cell']}."]
    if d["transactions"]:
        lines.append("Contributing transactions:")
        lines += [f"- {t['id']} {t['date']} {t['description']}: {_money(t['amount'])}" for t in d["transactions"]]
    lines.append("These show which amounts make up the variance, not the business reason for it.")
    return "\n".join(lines)


if __name__ == "__main__":
    mcp.run(transport="stdio")
