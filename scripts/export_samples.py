"""Write real engine output to data/samples/ so the frontend and API can build against it.

    uv run python -m scripts.export_samples
"""

from __future__ import annotations

from pathlib import Path

from engine import get_variance_details, run_review, trace_calculation

OUT = Path(__file__).resolve().parent.parent / "data" / "samples"


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    review = run_review("demo_co", "Q3", "Q2")
    files = {
        "review_q3_vs_q2.json": review,
        "details_marketing_advertising.json": get_variance_details(review, "Marketing", "Advertising"),
        "trace_marketing_advertising_variance.json": trace_calculation(review, "variance", "marketing|advertising"),
        "review_q3_vs_q2_with_issues.json": run_review("demo_co", "Q3", "Q2", workbook="with_issues"),
    }
    for name, model in files.items():
        (OUT / name).write_text(model.model_dump_json(indent=2) + "\n")
        print(f"wrote {OUT / name}")


if __name__ == "__main__":
    main()
