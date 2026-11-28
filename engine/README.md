# Financial engine (owner: Dev)

Deterministic budget-vs-actual review for `docs/build_plan.md`. All financial arithmetic lives here.
The API and MCP layers call these functions and must not recompute anything.

## Run

```bash
uv sync                                   # Python 3.12 (.python-version), openpyxl, pydantic, pytest
uv run pytest                             # engine tests
uv run python -m scripts.build_sample_workbook   # regenerate data/sample_company_q2_q3.xlsx
uv run python -m scripts.export_samples          # regenerate data/samples/*.json (real engine output)
```

## Use from FastAPI / MCP (Madhur)

```python
from engine import EngineError, run_review, get_variance_details, trace_calculation

review = run_review("demo_co", "Q3", "Q2")          # -> Review (pydantic)
review.model_dump(mode="json")                       # §5 JSON: numbers, not strings
details = get_variance_details(review, "Marketing", "Advertising")   # or row_key="marketing|advertising"
trace = trace_calculation(review, "variance", "marketing|advertising")
```

- **Store the `Review` object.** Details and trace read from it, so the follow-up uses exactly the numbers the user saw.
- **`review_id`** is a hash of the inputs, so the same workbook, rules and periods always give the same id.
- **`EngineError`** has `.code`, `.message`, `.details` and `.to_dict()`. Suggested mapping: `*_not_found` → 404, everything else → 422. The engine raises it instead of returning a guessed number.
- **Short text for voice.** `review.headline` and `details.explanation` are built from computed values only and are safe to return to VoiceOS as-is.
- **Real output** is in `data/samples/review_q3_vs_q2.json`, `details_marketing_advertising.json` and `trace_marketing_advertising_variance.json`.

## Response shape (extends build_plan §5)

- **Top level.** Everything in §5 is kept. Added: `company_id`, `headline`, `exceptions` (row keys, largest |variance| first), `inputs` (file names, sha256 hashes, rules version, engine version).
- **`status`.** Either `"complete"` or `"complete_with_warnings"`. Info-level notes alone don't change it.
- **`summary`.** `total_*` are the **expense** totals (`totals_basis: "expense"`). Revenue totals are in `summary.by_line_type.revenue`. Adding revenue to expenses would give a meaningless number.
- **`summary.by_department[]`.** One entry per department and line type, in workbook order (Sales expense and Sales revenue are separate). Fields: `department`, `line_type`, `budget`, `actual`, `variance`, `variance_percent`, `favourability`, `prior_actual`, `actual_change`, `actual_change_percent`, `exceptions_count`, `rows_included`, `rows_excluded`, `row_keys`. Excluded rows are counted, not summed. The Q2 fields are `null` unless every line in the department has a usable Q2 match. Expense entries always add up to `total_budget` / `total_actual` / `total_variance`, so the UI needs no arithmetic for department bars.
- **`rows[]`.** Each row also has:
  - `line_type`, `rule_id`, `status` (`ok | warning | excluded`) and `exception_reason`
  - `source.row`
  - `prior`: the compare-period values, `actual_change` and `actual_change_percent`
  - `calculations[]`: rule, formula, inputs, arithmetic and result for each step
  - `validation[]`: the warnings for this row
- **`warnings[]`.** Objects `{code, severity, message, sheet, row, row_key}`. Severity `error` on a row means it was excluded from the calculation and from the totals.
- **Number formats.**
  - Money: whole amounts are JSON integers, anything else is rounded to cents.
  - Percentages: percent units (40.0 means 40%) rounded to 2 dp. Materiality is tested at full precision.
  - The frontend formats the display.

## Workbook schema (`data/sample_company_q2_q3.xlsx`, synthetic)

- **One sheet per period**, named `"<period> Actuals"` (`Q2 Actuals`, `Q3 Actuals`). Other sheets are ignored.
- **Header cells.** `B2` holds the currency, which must equal the rules currency. `B3` holds the period, which must match the sheet name.
- **Headers in row 4**, in any column order: `Department | Category | Budget | Actual | Line Type`.
- **Lines from row 5.** Budget and Actual must be numeric cells. Line Type is `Expense` or `Revenue`. Total, Subtotal and Grand Total rows (in Department or Category) are ignored, because the engine computes totals itself.
- **Expected demo result (Q3 vs Q2):**
  - Expenses: budget 350,000, actual 398,000, variance +48,000 (+13.71%)
  - Revenue: budget 580,000, actual 560,000, variance −20,000 (−3.45%)
  - Exceptions: Marketing/Advertising +40,000 (C5/D5), Sales/Product Revenue −32,000, Engineering/Cloud Hosting +16,000, Sales/Services Revenue +12,000

### Second demo workbook: `data/sample_company_q2_q3_with_issues.xlsx`

`run_review("demo_co", "Q3", "Q2", workbook="with_issues")`. This is the clean data plus two problems, for showing warnings on screen:
- **Engineering/Software Licences:** budget 0, actual 12,000. Variance % is `null`, the line is flagged on the amount test alone, and there's a `zero_budget` warning.
- **Operations/Utilities:** the Q3 actual is blank (cell D15). The line is excluded and the drill-down explains why. No number is invented.
- **Expected result:** expense budget 350,000, actual 410,000, variance +60,000; 5 exceptions; 1 excluded line; status `complete_with_warnings`. Sample output: `data/samples/review_q3_vs_q2_with_issues.json`.

`WORKBOOKS["demo_co"]` lists the named workbooks (`clean`, `with_issues`). The API can offer them as the "Load demo workbook" choice.

## Company rules (`data/company_rules.json`)

- **Shape.** The §6 shape plus `rule_id`, `name`, `applies_to` (`expense|revenue`), `materiality_logic` and `version`.
- **`materiality_logic`.** `"all"` means the amount AND percent thresholds must both be met; this is the demo setting. `"any"` means either one.
- **Approved formulas.** `formula` must be in `engine/rules.SUPPORTED_FORMULAS` (only `actual - budget` today). The text is matched against that list, never executed, so anything else is rejected when the rules load.
- **Favourability.** Expenses are unfavourable when the variance is positive; revenue when it is negative. A zero variance is `on_budget`.
- **Period change** (`period_change_v1`) is an engine definition: `actual_period - actual_compare`.

## Edge cases (all covered in `tests/test_edge_cases.py`)

| Case | Behaviour |
|---|---|
| Budget 0 | `variance_percent: null`, `zero_budget` warning, materiality on the amount threshold only |
| Missing / text / boolean amount | Line excluded (`missing_value` / `invalid_number`) and left out of totals |
| Duplicate department+category | Every copy excluded (`duplicate_row`); no summing or picking |
| Unknown or missing Line Type, missing label | Line excluded; no rule is guessed |
| Line only in one period | `not_in_compare_period` (info) / `missing_in_period` (warning) |
| Unusable compare row, or a compare line with no current match | Current period still calculated; compare totals for that line type withheld with a warning. A compare row's own data notes stay on the row as `compare_*` info notes |
| Currency ≠ rules, B3 period ≠ sheet name, missing headers, bad file, unknown period | `EngineError`, no review |

## Not done yet
- Optional Transactions sheet (P0 optional) and P1 scenario analysis
- More than one company: add an entry to `COMPANIES` in `finance_engine.py` plus its rules and workbook files
- Uploaded workbooks: `run_review(..., workbook_path=...)` accepts any file in this layout. The API decides where uploads are stored.
