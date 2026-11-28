Voice Finance — 2.5-Hour Team Build Plan
Team: Shrugal, Dev, Madhur  
Time available: 150 minutes  
Product direction: Hybrid AI Financial Workbench  
Hackathon MVP: Voice-driven budget-versus-actual variance review using a company-configured financial rule set and a structured Excel workbook.
---
1. What we are building
Voice Finance is a configurable financial workbench for companies. It reads company financial spreadsheets, applies the company's approved financial rules, runs repeatable calculations, and presents results with their source data and calculation trail.
The long-term product has two layers:
Reusable financial engine: spreadsheet/document ingestion, data mapping, approved formulas, deterministic calculations, validation, comparisons, scenario analysis, and traceability.
Configurable workflows: budget-versus-actual reviews, quarterly reviews, variance investigations, financial reporting, and eventually more advanced modelling.
VoiceOS is the conversational interface and workflow controller. It should call real MCP tools that execute financial operations—not merely transcribe a question.
Hackathon promise
For this prototype, demonstrate one complete company finance workflow:
> “Run our Q3 budget-versus-actual review, compare actual spending with budget, flag material variances, and show me the source figures.”
The web app displays the results. The same workflow can be started by a button for fallback, or by VoiceOS through MCP.
Do not pitch the prototype as a complete enterprise finance platform. It is a working first workflow built on an architecture intended to expand.
---
2. The exact MVP scope
P0 — Must work by the end
Load one known-format synthetic company workbook (upload or preloaded demo workbook).
Read Budget and Actuals data for Q2 and Q3. A Transactions sheet is optional if the core workflow is on schedule.
Load a company rules/config file containing the approved variance formula, materiality thresholds, and favourable/unfavourable direction.
Calculate, using Python:
Variance = Actual − Budget.
Variance % = (Actual − Budget) / Budget, with safe handling for zero/missing budgets.
Favourability based on whether the line is an expense or revenue.
Compare the selected period with the prior period where the workbook has both.
Flag rows that meet the configured materiality thresholds.
Display totals, a department/category table, exceptions, formula definitions, and source worksheet/row or cell references.
Connect VoiceOS to at least one working custom MCP tool that runs the review and returns a meaningful result.
Support a voice follow-up that drills into one flagged variance and returns its source rows/calculation.
Keep a working click fallback for every core demo action.
P1 — Only after P0 works
Edit a materiality threshold in the UI or choose a second company configuration.
Scenario analysis (e.g. exclude one identified transaction) without modifying source data.
Generate/export a report.
More than one workbook layout or company.
More advanced financial metrics.
Explicitly out of scope for these 150 minutes
Arbitrary Excel spreadsheet understanding.
Production multi-tenant security, SSO, permissions, or audit compliance.
Real confidential company data.
Full DCF modelling, forecasting, or every possible financial formula.
A visual formula builder.
A polished enterprise onboarding process.
Use synthetic data only. Do not claim these out-of-scope capabilities are implemented.
---
3. One shared architecture
Keep the architecture small and make one source of truth for the calculation logic.
```text
                         VoiceOS
                            |
                     Custom MCP server
                            |
                  calls the same backend API
                            |
        +-------------------+--------------------+
        |                   |                    |
   Web frontend       FastAPI backend       Company rules
        |                   |                    |
        |             Financial engine <---------+
        |                   |
        +------ reads review/results ------------+
                            |
                 Structured Excel workbook
```
Important implementation choice
The Python financial engine owns parsing, rule application, calculations, validation, and traceability.
The FastAPI backend exposes the application API and stores the latest review/result for the current demo session.
The MCP server exposes domain-specific tools to VoiceOS and calls the same FastAPI endpoints used by the web app.
The frontend calls the API for button-based actions and polls for the latest review so a result started by VoiceOS also appears on screen.
This avoids two independent implementations of the finance logic. Both button and voice actions must invoke the same backend operation.
Keep frontend choice compatible with the existing repo
Claude Code must inspect the current repository and continue with its existing frontend framework, package manager, and project structure. Do not replace a working frontend or introduce a new framework just for preference.
---
4. Team ownership
Shrugal — Frontend owner
Primary responsibility: Build the web app interface and connect it to the shared API contract.
Deliverables:
Single-page financial workbench dashboard.
Workbook upload or “Load demo workbook” action.
Company/rules summary (show which formula and thresholds are active; editing is optional P1).
Review summary cards and budget-versus-actual table.
Exception/variance panel.
Detail drawer showing formula, inputs, source worksheet/rows/cells, and validation status.
A clear “Run review” button as fallback.
A visible “Note to finance manager” box / Guard placeholder only if the core UI is finished. Do not build the hook now.
Poll `GET /api/review/latest` (or use the agreed existing app mechanism) so VoiceOS-triggered analysis appears in the dashboard.
Do not: implement financial formulas in the browser, create a second set of calculation logic, or wait for backend completion. Build against the agreed mock JSON first.
Dev — Financial data and calculation engine owner
Primary responsibility: Make the financial result correct, explainable, and reproducible.
Deliverables:
Create or validate the synthetic demo workbook and its documented schema.
Create a company rules/config file (JSON or YAML) with approved calculation definitions and thresholds.
Implement workbook loading and normalization into a consistent internal structure.
Implement variance calculations and period comparisons in Python.
Implement favourability rules for expenses versus revenue.
Implement materiality checks and edge-case handling (zero budget, missing values, duplicate rows, inconsistent periods/units).
Return evidence for each result: source file, sheet, row/cell references, input values, formula/rule ID, and calculation result.
Add a small test set with known expected outputs.
Suggested modules (adapt to the existing repository):
`finance_engine.py`
`workbook_reader.py`
`company_rules.json`
`tests/test_finance_engine.py`
`sample_company_q2_q3.xlsx`
Do not: write frontend code or duplicate business logic in the API/MCP layer.
Madhur — Backend API and VoiceOS MCP owner
Primary responsibility: Make the financial engine available to both the web app and VoiceOS.
Deliverables:
Build or extend the FastAPI backend.
Agree and implement the request/response schemas with Shrugal and Dev.
Add endpoints for running a review, retrieving the latest review, and drilling into variance details.
Implement a separate custom MCP server using VoiceOS's documented MCP setup.
Expose a small number of useful financial tools, not many low-level tools.
Have the MCP tools call the same backend API used by the frontend.
Connect the MCP server in VoiceOS and test spoken commands early.
Ensure VoiceOS tool results are concise but contain enough context for the LLM to explain the review.
Suggested MCP tools:
`run_budget_variance_review(period, company_id)` — run the complete review and return summary, review ID, top exceptions, and a short explanation.
`get_variance_details(review_id, department, category)` — retrieve supporting inputs, calculations, source rows/cells, and validation details for a selected exception.
`trace_calculation(review_id, metric, row_key)` — return formula definition, rule/version, input values, source references, and arithmetic.
If time is tight, tools 1 and 2 are sufficient. Tool 1 is the required VoiceOS integration; tool 2 demonstrates contextual follow-up.
Do not: implement financial calculations inside MCP handlers or have the LLM generate executable formulas.
---
5. Shared data contract — agree this immediately
All three teammates must use the same shape. Shrugal can build with mock data, Dev can implement the engine, and Madhur can wire API/MCP without waiting on one another.
Review request
```json
{
  "company_id": "demo_co",
  "period": "Q3",
  "compare_period": "Q2"
}
```
Review response (illustrative shape)
```json
{
  "review_id": "review-demo-001",
  "company": "Demo Company",
  "period": "Q3",
  "compare_period": "Q2",
  "currency": "CAD",
  "status": "complete",
  "summary": {
    "total_budget": 350000,
    "total_actual": 398000,
    "total_variance": 48000,
    "exceptions_count": 2
  },
  "rules_applied": [
    {
      "rule_id": "expense_variance_v1",
      "name": "Expense budget variance",
      "formula": "actual - budget",
      "materiality_amount": 10000,
      "materiality_percent": 5
    }
  ],
  "rows": [
    {
      "row_key": "marketing|advertising",
      "department": "Marketing",
      "category": "Advertising",
      "budget": 100000,
      "actual": 140000,
      "variance": 40000,
      "variance_percent": 40,
      "favourability": "unfavourable",
      "is_exception": true,
      "source": {
        "file": "sample_company_q2_q3.xlsx",
        "sheet": "Q3 Actuals",
        "budget_cell": "C5",
        "actual_cell": "D5"
      }
    }
  ],
  "warnings": []
}
```
The figures above are illustrative. Use one agreed synthetic dataset and test its expected outputs. Keep numbers as numeric JSON values, not formatted strings. Format currency and percentages in the frontend.
Minimum API contract
Adapt paths to the existing backend, but agree the behaviour before parallel work:
`GET /api/health` → backend status.
`POST /api/review` → accepts the review request and returns the review response.
`GET /api/review/latest` → returns the most recent review (for voice-triggered dashboard refresh).
`GET /api/review/{review_id}/details?department=...&category=...` → returns detailed rows and calculation lineage.
If there is no persistent database, in-memory storage is acceptable for this demo. Document that the server restart clears demo state.
---
6. Company-specific rules: what is real in the MVP?
Do not claim the application supports arbitrary company formulas yet.
For the demo, implement a small, editable-by-developer configuration file that proves the engine can load company-specific rules:
```json
{
  "company_id": "demo_co",
  "company_name": "Demo Company",
  "currency": "CAD",
  "rules": {
    "expense_variance": {
      "formula": "actual - budget",
      "unfavourable_when": "positive",
      "materiality_amount": 10000,
      "materiality_percent": 5
    },
    "revenue_variance": {
      "formula": "actual - budget",
      "unfavourable_when": "negative",
      "materiality_amount": 10000,
      "materiality_percent": 5
    }
  }
}
```
This demonstrates that different categories can use different rules and materiality settings. It is configuration-driven, not a full rule-authoring product. Never execute raw formula code supplied by an LLM.
---
7. Two-and-a-half-hour execution schedule
Total: 150 minutes. Work in parallel after the shared contract is agreed.
Time	Shrugal — Frontend	Dev — Data/Engine	Madhur — Backend/MCP
0–10 min	Inspect repo; agree mock JSON; start dashboard shell	Confirm workbook schema, rules and expected numbers	Inspect repo; get VoiceOS MCP hello-world running; agree API contract
10–35 min	Build dashboard with mock review JSON	Build synthetic workbook + rules config; implement parser/normalizer	Create FastAPI skeleton and health/review endpoints; create MCP server skeleton
35–60 min	Add summary cards, table and exception panel	Implement variance formulas, favourability and materiality checks; add tests	Connect API to Dev's engine; implement `run_budget_variance_review`; connect it to VoiceOS
60 min checkpoint	Frontend renders mock/live schema	Engine returns tested review JSON	Spoken command invokes MCP and backend returns review result
60–90 min	Wire real API; add detail drawer; poll latest review	Add source references and period comparison; fix edge cases	Implement `get_variance_details`; ensure MCP and UI use the same backend functions
90 min checkpoint	Button-triggered review works	Results match known expected values and carry source lineage	Two VoiceOS commands work; VoiceOS-triggered result appears on the dashboard
90–115 min	Polish labels/states, warnings, empty/loading states	Add one validation/refusal case; verify all calculations	Add `trace_calculation` only if needed; improve tool descriptions and voice phrase reliability
115–135 min	Freeze UI; fix integration issues	Freeze engine; run regression tests	Freeze MCP/API; test voice and click fallback
135–150 min	Rehearse demo and backup screen	Verify expected outputs and evidence	Rehearse VoiceOS commands; prepare fallback if voice connection fails
Hard checkpoints
At 10 minutes: the API/data contract is agreed. Do not let each teammate invent their own JSON shape.
At 35 minutes: there is a working backend skeleton, a synthetic workbook, and a frontend rendering mock data.
At 60 minutes: the review can run by click and through at least one VoiceOS MCP command. If not, stop adding features and fix the end-to-end path.
At 90 minutes: the core experience works with real data from the demo workbook, and a VoiceOS follow-up works.
At 115 minutes: no new P1 features. Integrate, test, and rehearse.
At 135 minutes: code freeze except for demo-breaking bugs.
---
8. The demo flow
Keep the story to one coherent task.
Show the company setup: Demo Company, its configured expense/revenue rules and materiality thresholds.
Ask by voice: “Run our Q3 budget-versus-actual review and compare it with Q2.”
Show the work: dashboard displays totals, department/category variances, and flagged exceptions.
Investigate: “Why is Marketing Advertising over budget? Show me the source figures.”
Show traceability: exact workbook, sheet, row/cell references, inputs, formula and calculation.
Close: “The same engine can use another company's configuration and data, while VoiceOS lets finance teams run and investigate workflows conversationally.”
Do not claim the product is enterprise-ready or supports all companies' arbitrary workbooks. Say it demonstrates a configurable engine using one defined workbook structure and synthetic company rules.
---
9. Definition of done
Product
[ ] The user can select/load the demo workbook.
[ ] The app visibly shows the active company rules and thresholds.
[ ] A Q3 versus Q2 budget review completes.
[ ] At least two material variances are flagged by configured thresholds.
[ ] The user can drill into one variance.
[ ] Results show formula, input values and source locations.
[ ] Missing/ambiguous data produces a warning, not an invented number.
VoiceOS
[ ] VoiceOS connects to the custom MCP server.
[ ] A spoken request calls `run_budget_variance_review`.
[ ] The resulting review appears on the web dashboard without the user pressing the Run button.
[ ] A spoken follow-up calls `get_variance_details` for the same review.
[ ] The click fallback still works.
Reliability
[ ] The same input produces the same calculation result.
[ ] Zero budget, missing values and duplicate rows are handled explicitly.
[ ] The demo has been rehearsed at least twice.
[ ] A backup click-through or short recording is ready.
---
10. Risks and fallback decisions
Risk	Response
VoiceOS connection takes too long	Test hello-world immediately. Keep the MCP server minimal. Preserve click fallback. Do not spend the last hour debugging an optional feature.
Frontend and backend schemas drift	Agree the example JSON in the first 10 minutes. Treat it as the contract.
Workbook parsing becomes a time sink	Use one fixed, documented workbook schema and a preloaded fixture. Upload support can be simplified to that template.
Formula mapping is ambiguous	Return a warning and request clarification. Do not guess.
Live dashboard update from VoiceOS is difficult	Poll `/api/review/latest` every 1–2 seconds during the demo rather than adding WebSockets/SSE.
Hook/Guard cannot be tested	Leave a future extension point; do not block the MVP on it. It is not required for this company-workflow MVP.
Arbitrary formulas are unsafe	Use predefined rule IDs/configuration; never execute model-generated Python or raw formulas.
---
11. Exact instructions for Claude Code
Use this section as the implementation prompt.
> We are building Voice Finance, a hybrid AI Financial Workbench. The long-term product is a configurable financial analysis engine with company-specific rules and reusable workflows. The 150-minute hackathon MVP is one workflow: budget-versus-actual variance analysis on a synthetic, known-format Excel workbook.
>
> Team ownership:
> - Shrugal owns the frontend. Do not overwrite his work or build a competing frontend. Coordinate through the shared JSON contract.
> - Dev owns workbook parsing, company rules/configuration, deterministic Python calculations, source lineage and tests.
> - Madhur owns FastAPI, the custom VoiceOS MCP server, API integration and VoiceOS testing.
>
> First inspect the repository, identify the current stack, existing files, running processes and working features. Do not replace frameworks, delete existing work, or restructure the repository without a clear need. Preserve work already in progress.
>
> Before coding, create or agree the API/JSON contract in Section 5. Then implement only P0 scope in Section 2. Use the synthetic workbook and rule configuration described here. Keep all financial calculations in the shared Python engine. The FastAPI button route and MCP tools must call the same engine/API operation. The frontend must display results from that same response and poll the latest review so VoiceOS-triggered actions appear without requiring a button click.
>
> Implement the first two MCP tools: `run_budget_variance_review` and `get_variance_details`. Add `trace_calculation` only if the core workflow is complete. Use the official VoiceOS custom MCP integration pattern and verify the actual local SDK/transport requirements instead of assuming undocumented APIs. Prefer a minimal Python MCP server if it fits the existing backend stack.
>
> Work in small steps. Run the app and tests after each integration. Report exact commands to start the frontend, API server and MCP server. Do not claim a feature works until it has been exercised end-to-end. If a feature threatens the deadline, cut it according to the P0/P1 list rather than broadening scope.
>
> The most important acceptance test is: a spoken VoiceOS command runs the Q3-versus-Q2 budget review, the web dashboard updates, and a spoken follow-up retrieves the source details for one flagged variance. The button fallback must perform the same operation.
---
12. VoiceOS integration reference
Use the official VoiceOS guide for the custom MCP server setup: https://www.voiceos.com/guide/build-mcp-integration
The current guide shows a Python implementation using `mcp` / `FastMCP`, exposes tools with `@mcp.tool()`, and connects a local server through VoiceOS Settings → Integrations → Custom Integrations using a launch command such as `python3 /absolute/path/to/server.py`.
Confirm the installed VoiceOS version and actual local integration setup at the start. Do not spend time implementing hooks or a Guard feature during this 150-minute build unless the P0 workflow is already complete.

