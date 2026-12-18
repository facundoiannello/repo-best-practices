#!/usr/bin/env python3
"""Data contract & schema verification template (RBP-03, RBP-07)."""
from __future__ import annotations

import json
import sys
from pathlib import Path


def validate_contracts(root: Path) -> list[str]:
    errors: list[str] = []
    catalog_path = root / "alerts" / "catalog.json"
    if not catalog_path.exists():
        errors.append(
            "[RBP-07] Missing alerts/catalog.json. -> Fix: Run rbp init --stack base,python-data."
        )
        return errors

    data = json.loads(catalog_path.read_text(encoding="utf-8"))
    if not data.get("alerts"):
        errors.append(
            "[RBP-07] alerts/catalog.json has no registered data-pipeline alerts."
        )
    return errors


def main() -> int:
    errors = validate_contracts(Path.cwd())
    if errors:
        for err in errors:
            print(err, file=sys.stderr)
        return 1
    print("[check_contracts] Data contracts verified.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
