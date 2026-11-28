"""Company rules: load and validate the JSON config (build_plan.md §6).

Formulas are not executed. A rule's `formula` must be one of SUPPORTED_FORMULAS, which maps
the approved text to a fixed Python function. Anything else is rejected at load time.
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Callable
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

from .errors import EngineError
from .models import RuleApplied

SUPPORTED_FORMULAS: dict[str, Callable[[Decimal, Decimal], Decimal]] = {
    "actual - budget": lambda actual, budget: actual - budget,
}
VARIANCE_PERCENT_FORMULA = "(actual - budget) / budget * 100"


def _norm_formula(s: str) -> str:
    return " ".join(s.split()).lower()


class VarianceRule(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rule_id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    applies_to: Literal["expense", "revenue"]
    formula: str
    unfavourable_when: Literal["positive", "negative"]
    materiality_amount: Decimal = Field(ge=0)
    materiality_percent: Decimal = Field(ge=0)
    # "all": amount AND percent thresholds must both be met. "any": either one.
    materiality_logic: Literal["all", "any"] = "all"

    @field_validator("formula")
    @classmethod
    def _approved_formula(cls, v: str) -> str:
        n = _norm_formula(v)
        if n not in SUPPORTED_FORMULAS:
            raise ValueError(f"unsupported formula {v!r}; approved formulas: {sorted(SUPPORTED_FORMULAS)}")
        return n

    def variance(self, actual: Decimal, budget: Decimal) -> Decimal:
        return SUPPORTED_FORMULAS[self.formula](actual, budget)

    def applied(self) -> RuleApplied:
        return RuleApplied(
            rule_id=self.rule_id,
            name=self.name,
            applies_to=self.applies_to,
            formula=self.formula,
            variance_percent_formula=VARIANCE_PERCENT_FORMULA,
            unfavourable_when=self.unfavourable_when,
            materiality_amount=self.materiality_amount,
            materiality_percent=self.materiality_percent,
            materiality_logic=self.materiality_logic,
        )


class CompanyRules(BaseModel):
    model_config = ConfigDict(extra="forbid")

    company_id: str = Field(min_length=1)
    company_name: str = Field(min_length=1)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    version: str = Field(min_length=1)
    rules: dict[str, VarianceRule] = Field(min_length=1)

    @model_validator(mode="after")
    def _one_rule_per_line_type(self) -> CompanyRules:
        seen: dict[str, str] = {}
        for key, rule in self.rules.items():
            if rule.applies_to in seen:
                raise ValueError(f"rules {seen[rule.applies_to]!r} and {key!r} both apply to {rule.applies_to!r}")
            seen[rule.applies_to] = key
        return self

    def rule_for(self, line_type: str | None) -> VarianceRule | None:
        if line_type is None:
            return None
        return next((r for r in self.rules.values() if r.applies_to == line_type), None)


@dataclass(frozen=True)
class LoadedRules:
    rules: CompanyRules
    file: str
    sha256: str


def load_rules(path: str | Path) -> LoadedRules:
    path = Path(path)
    try:
        raw = path.read_bytes()
    except FileNotFoundError:
        raise EngineError("rules_not_found", f"Rules file not found: {path.name}") from None
    try:
        data = json.loads(raw, parse_float=Decimal)
    except (json.JSONDecodeError, UnicodeDecodeError) as e:
        raise EngineError("invalid_rules", f"{path.name} is not valid JSON: {e}") from None
    try:
        rules = CompanyRules.model_validate(data)
    except ValidationError as e:
        problems = [f"{'.'.join(map(str, err['loc']))}: {err['msg']}" for err in e.errors()]
        raise EngineError("invalid_rules", f"{path.name} failed validation", {"problems": problems}) from None
    return LoadedRules(rules=rules, file=path.name, sha256=hashlib.sha256(raw).hexdigest())
