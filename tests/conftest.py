from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

import pytest

from engine import run_review
from engine.finance_engine import COMPANIES
from scripts.build_sample_workbook import DEMO_DATA, build_workbook

RULES_PATH = COMPANIES["demo_co"]["rules"]
WORKBOOK_PATH = COMPANIES["demo_co"]["workbook"]


@pytest.fixture(scope="session")
def demo_review():
    return run_review("demo_co", "Q3", "Q2")


@pytest.fixture
def demo_data() -> dict[str, list[list[Any]]]:
    """A mutable copy of the demo rows, for building edge-case workbooks."""
    return {p: [list(r) for r in rows] for p, rows in copy.deepcopy(DEMO_DATA).items()}


@pytest.fixture
def make_workbook(tmp_path: Path):
    def _make(data, **kwargs) -> Path:
        return build_workbook(tmp_path / "case.xlsx", data, **kwargs)

    return _make


@pytest.fixture
def make_rules(tmp_path: Path):
    """Write a modified copy of the demo rules: make_rules(lambda d: d['rules'][...].update(...))."""

    def _make(mutate) -> Path:
        data = json.loads(RULES_PATH.read_text())
        mutate(data)
        p = tmp_path / "rules.json"
        p.write_text(json.dumps(data))
        return p

    return _make


@pytest.fixture
def review_of(make_workbook):
    """Run a review on edited demo data with the real demo rules."""

    def _run(data, period="Q3", compare="Q2", **wb_kwargs):
        path = make_workbook(data, **wb_kwargs)
        return run_review("demo_co", period, compare, workbook_path=path, rules_path=RULES_PATH)

    return _run
