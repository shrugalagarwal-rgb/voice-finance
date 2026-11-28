"""VoiceOS MCP server. Calls the Voice Finance API; never calculates anything itself.

What it says back is the engine's own text (`headline`, `explanation`), so the spoken
answer and the dashboard always agree.
"""

import os

import httpx
from mcp.server.fastmcp import FastMCP

API = os.environ.get("VOICE_FINANCE_API", "http://localhost:8000")

mcp = FastMCP("voice-finance")


SAY_AS_IS = ("Say only the sentences above, briefly, with the numbers exactly as given. "
             "All numbers were calculated in code; do not recalculate or add detail.")


def _num(x) -> str:
    """Display only: 48000 -> "48,000", 40.0 -> "40", 13.71 -> "13.71"."""
    return f"{x:,.2f}".rstrip("0").rstrip(".") if isinstance(x, float) else f"{x:,}"


def _over_under(variance) -> str:
    if not variance:
        return "on budget"
    return f"{_num(abs(variance))} {'over' if variance > 0 else 'under'} budget"


def _line(row: dict) -> str:
    return " ".join(p for p in (row.get("department"), row.get("category")) if p)


def _err(r: httpx.Response) -> str:
    try:
        body = r.json()
    except ValueError:
        return r.text
    return body.get("message") or body.get("detail") or r.text


@mcp.tool()
def run_budget_variance_review(period: str = "Q3", compare_period: str = "Q2", company_id: str = "demo_co") -> str:
    """Run the company's budget-versus-actual review for a quarter. Python compares actual spending
    with budget, applies the company's approved variance rules and materiality thresholds, and flags
    material variances. Results also appear on the Voice Finance dashboard.

    period: the quarter being reviewed, for example "Q3".
    compare_period: the earlier quarter to compare against, for example "Q2". It must differ from period.

    "Run the Q3 review and compare it with Q2" means period="Q3" and compare_period="Q2".
    "Run our Q3 budget review" means period="Q3" (compare_period stays "Q2").
    Pass plain quarters like "Q3"; a phrase such as "Q3 compared with Q2" in period is also understood.
    If period and compare_period come out the same, the latest quarter is reviewed against the one before it."""
    asked = (period.strip().upper(), compare_period.strip().upper())
    same = asked[0] == asked[1]
    try:
        r = httpx.post(f"{API}/api/review", timeout=15,
                       json={"company_id": company_id, "period": period, "compare_period": compare_period})
    except httpx.HTTPError as e:
        return f"Could not reach the Voice Finance backend: {e}"
    if r.status_code != 200:
        return f"Review not run: {_err(r)}"
    rv = r.json()
    note = ""
    if same:  # the API swapped in the latest quarter vs the one before; say so instead of hiding it
        note = (f"Both quarters were {asked[0]}, so I reviewed the latest quarter, "
                f"{rv['period']}, against {rv['compare_period']}. ")
    # A phrase like "Q3 compared with Q2" needs no note: the answer below names both quarters.
    s = rv["summary"]
    spoken = (f"{rv['period']} review done, compared with {rv['compare_period']}. "
              f"{s['totals_basis'].capitalize()}s are {_over_under(s['total_variance'])}, "
              f"with {s['exceptions_count']} material variance{'s' if s['exceptions_count'] != 1 else ''}.")
    top = next((row for row in rv["rows"] if rv["exceptions"] and row["row_key"] == rv["exceptions"][0]), None)
    if top:  # the engine lists exceptions largest first
        spoken += f" The largest is {_line(top)}, {_over_under(top['variance'])}."
    return f"{note}{spoken} It's on the dashboard.\n{SAY_AS_IS}"


@mcp.tool()
def get_variance_details(department: str | None = None, category: str | None = None, review_id: str = "latest") -> str:
    """Show the source figures behind one line of the latest budget review: input values, formula,
    the rule that flagged it, and the workbook sheet and cells. Opens the line on the dashboard.
    Use for follow-ups like 'why is marketing advertising over budget' or 'show me the source figures'.
    Pass department (e.g. 'Marketing') and category (e.g. 'Advertising') separately if you can;
    a single phrase like 'marketing advertising' in either one also works."""
    params = {k: v for k, v in (("department", department), ("category", category)) if v}
    try:
        r = httpx.get(f"{API}/api/review/{review_id}/details", timeout=15, params=params)
    except httpx.HTTPError as e:
        return f"Could not reach the Voice Finance backend: {e}"
    if r.status_code != 200:
        return f"No details: {_err(r)}"
    row = r.json()["row"]
    pct = f", or {_num(abs(row['variance_percent']))} percent" if row.get("variance_percent") is not None else ""
    src = row.get("source") or {}
    spoken = (f"{_line(row)} is {_over_under(row['variance'])}{pct}: actual {_num(row['actual'])} "
              f"against budget {_num(row['budget'])}.")
    if src.get("budget_cell"):
        spoken += f" Source: {src['sheet']}, cells {src['budget_cell']} and {src['actual_cell']}."
    return f"{spoken} It's open on the dashboard.\n{SAY_AS_IS}"


if __name__ == "__main__":
    mcp.run(transport="stdio")
