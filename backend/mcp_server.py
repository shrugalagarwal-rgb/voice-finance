"""VoiceOS MCP server. Calls the Voice Finance API; never calculates anything itself.

What it says back is the engine's own text (`headline`, `explanation`), so the spoken
answer and the dashboard always agree.
"""

import os

import httpx
from mcp.server.fastmcp import FastMCP

API = os.environ.get("VOICE_FINANCE_API", "http://localhost:8000")

mcp = FastMCP("voice-finance")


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
    material variances. Results also appear on the Voice Finance dashboard. Use for requests like
    'run our Q3 budget review' or 'compare Q3 with Q2'."""
    try:
        r = httpx.post(f"{API}/api/review", timeout=15,
                       json={"company_id": company_id, "period": period, "compare_period": compare_period})
    except httpx.HTTPError as e:
        return f"Could not reach the Voice Finance backend: {e}"
    if r.status_code != 200:
        return f"Review not run: {_err(r)}"
    rv = r.json()
    return (f"{rv['headline']}\nReview id {rv['review_id']}. The full table is on the dashboard. "
            "All numbers were calculated in code; read them as given and do not recalculate them.")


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
    d = r.json()
    return (f"{d['explanation']}\nOpened on the dashboard. These figures show which amounts make up the "
            "variance, not the business reason for it.")


if __name__ == "__main__":
    mcp.run(transport="stdio")
