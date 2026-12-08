"""Assertions for optional learning-material generation."""

import json
from typing import Any


def get_assert(output: str, context: dict[str, Any]) -> dict[str, Any]:
    """Confirm requested materials are answerable and supported by evidence."""

    try:
        value = json.loads(output)
        variables = context.get("vars", {})
        notes = json.loads(variables.get("grounded_notes", "{}"))
        section_ids = {section["id"] for section in notes.get("sections", [])}
        flashcards = value.get("flashcards", [])
        true_false = value.get("trueFalse", [])
        roadmap = value.get("roadmap", [])

        def has_evidence(item: dict[str, Any]) -> bool:
            evidence = item.get("evidence", [])
            return bool(evidence) and all(entry.get("sourceId") == "lecture" for entry in evidence)

        passed = (
            bool(flashcards)
            and bool(true_false)
            and bool(roadmap)
            and all(has_evidence(item) for item in flashcards)
            and all(has_evidence(item) for item in true_false)
            and all(item.get("sectionId") in section_ids for item in roadmap)
        )
        return _result(passed, "Every requested material is valid and grounded.")
    except (json.JSONDecodeError, TypeError, KeyError) as error:
        return _result(False, f"Invalid JSON: {error}")


def _result(passed: bool, success_reason: str) -> dict[str, Any]:
    return {
        "pass": passed,
        "score": 1 if passed else 0,
        "reason": (
            success_reason
            if passed
            else "A requested material is missing, ambiguous, or ungrounded."
        ),
    }
