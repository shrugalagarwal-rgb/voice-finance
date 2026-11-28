"""Errors the engine raises instead of inventing a number.

The API layer should map these to HTTP responses (suggested: *_not_found -> 404,
everything else -> 422) and return `to_dict()` as the body.
"""

from __future__ import annotations

from typing import Any


class EngineError(Exception):
    def __init__(self, code: str, message: str, details: dict[str, Any] | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details or {}

    def to_dict(self) -> dict[str, Any]:
        return {"status": "error", "code": self.code, "message": self.message, "details": self.details}

    def __repr__(self) -> str:
        return f"EngineError({self.code!r}, {self.message!r})"
