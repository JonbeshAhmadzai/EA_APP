"""The analyses of a file that somebody plugs in. The app runs the same SQL (sql/own)."""

import re
from pathlib import Path
from typing import Any

import duckdb

from comext_pipeline.analysis import ROOT

SQL = ROOT / "sql" / "own"
COLUMNS = (
    "period", "reporter", "partner", "flow", "product", "description", "value", "quantity",
    "indicator", "figure",
)  # fmt: skip


def bound(sql: str, parameters: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    """A query without its comments, and only the parameters that it uses."""
    text = re.sub(r"--.*", "", sql)
    used = set(re.findall(r"\$([a-z]\w*)", text))
    return text, {name: value for name, value in parameters.items() if name in used}


def read_file(
    connection: duckdb.DuckDBPyConnection,
    path: Path,
    columns: dict[str, str],
    *,
    flow: str = "",
    reporter: str = "Not stated",
    value_factor: float = 1,
    quantity_factor: float = 1,
    unclear: str = "",
) -> None:
    """Reads a CSV file. `columns` says which column of the file each of COLUMNS is."""
    selected = ", ".join(
        f'"{columns[name]}" AS "{name}"' if name in columns else f'NULL::VARCHAR AS "{name}"'
        for name in COLUMNS
    )
    connection.execute(
        f"CREATE OR REPLACE TEMP TABLE file_rows AS SELECT {selected} "  # noqa: S608
        "FROM read_csv(?, header = true, all_varchar = true)",
        [str(path)],
    )
    parameters = {
        "flow": flow, "reporter": reporter, "value_factor": value_factor, "unclear": unclear,
        "quantity_factor": quantity_factor,
    }  # fmt: skip
    for statement in (SQL / "read.sql").read_text().split(";\n"):
        text, used = bound(statement, parameters)
        if text.strip():
            connection.execute(text, used)


def analyse(
    connection: duckdb.DuckDBPyConnection, name: str, **parameters: Any
) -> list[dict[str, Any]]:
    """Runs one of the analyses, or `profile`, on the file that was read last."""
    lines = "" if name == "profile" else (SQL / "lines.sql").read_text()
    text, used = bound(f"{lines}\n{(SQL / f'{name}.sql').read_text()}", parameters)
    cursor = connection.execute(text, used)
    names = [column[0] for column in cursor.description or []]
    return [dict(zip(names, row, strict=True)) for row in cursor.fetchall()]
