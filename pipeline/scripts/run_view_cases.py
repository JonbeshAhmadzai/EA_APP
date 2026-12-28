"""Run every case in sql/tests/cases.json in Python, and print the rows and headers as JSON.

The browser test compares them with DuckDB-Wasm.
"""

import json
from datetime import date

from comext_pipeline.analysis import FIXTURE, connect_files, labels, run


def main() -> None:
    connection = connect_files(FIXTURE)
    cases = json.loads((FIXTURE.parent / "cases.json").read_text(encoding="utf-8"))
    results = [
        {
            "name": case["name"],
            "rows": run(connection, case["view"], **case["parameters"]),
            "labels": labels(date.fromisoformat(case["parameters"]["latest"])),
        }
        for case in cases
    ]
    print(json.dumps(results, ensure_ascii=False, allow_nan=False))


if __name__ == "__main__":
    main()
