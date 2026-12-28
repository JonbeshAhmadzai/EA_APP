"""Report definitions from config/views.yaml, and the SQL behind them."""

from datetime import date
from pathlib import Path
from typing import Any, Literal

import duckdb
import yaml
from pydantic import BaseModel, ConfigDict, Field

from comext_pipeline.publish import DIMENSIONS, BaseFile, verify
from comext_pipeline.settings import DEFAULT_PATH

ROOT = DEFAULT_PATH.parents[1]
VIEWS = ROOT / "config" / "views.yaml"
SQL = ROOT / "sql" / "views"
# A small part of the shared base, for tests.
FIXTURE = ROOT / "sql" / "tests" / "fixture"

Measure = Literal["qty_tonnes", "value_eur"]
Partners = Literal["extra_eu", "intra_eu", "all"]
Column = Literal[
    "y2", "y1", "y", "ytd_prior", "ytd_current", "pct_year", "pct_ytd", "share_y", "share_ytd",
    "top_partners", "rest", "total", "qty_tonnes", "value_eur", "eur_per_tonne",
]  # fmt: skip
Input = Literal["product", "partner", "hs4"]


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Defaults(Model):
    reporter: str
    partners: Partners
    flow: Literal["import", "export"]
    measure: Measure
    top_n: int = Field(ge=1)


class MeasureFormat(Model):
    label: str
    divide_by: int = Field(ge=1)


class TopN(Model):
    default: int
    min: int
    max: int


class Chart(Model):
    type: Literal[
        "clustered_columns", "lines", "columns_with_average", "stacked_shares", "horizontal_bars",
        "none",
    ]  # fmt: skip
    series: tuple[str, ...]


class Report(Model):
    id: str
    title: str
    sql: str
    totals_sql: str | None = None
    inputs: tuple[Input, ...]
    blocks: tuple[str, ...] = ()
    columns: tuple[Column, ...] = Field(min_length=1)
    optional_columns: tuple[Column, ...] = ()
    sort: Literal["y", "period", "division"]
    top_n: TopN | None = None
    first_year: int | None = None
    chart: Chart


class Views(Model):
    defaults: Defaults
    measures: dict[Measure, MeasureFormat]
    watch_list: tuple[str, ...]
    mirror_partners: tuple[str, ...]
    reports: dict[Literal["A", "B", "C", "D", "E", "F", "G"], Report]


def load_views(path: Path = VIEWS) -> Views:
    return Views.model_validate(yaml.safe_load(path.read_text(encoding="utf-8")))


def connect(base: str) -> duckdb.DuckDBPyConnection:
    """The shared base as the tables facts, geo, products and divisions, after checking it."""
    manifest = verify(base)
    connection = duckdb.connect()

    def quoted(file: BaseFile) -> str:
        return "'" + f"{base.rstrip('/')}/{file.path}".replace("'", "''") + "'"

    connection.execute(
        f"CREATE VIEW facts AS FROM read_parquet([{', '.join(map(quoted, manifest.facts))}], "
        "hive_partitioning = true, hive_types = {'hs2': VARCHAR, 'year': INTEGER})"
    )
    for name in DIMENSIONS:
        file = quoted(manifest.dimensions[name])
        connection.execute(f"CREATE VIEW {name} AS FROM read_parquet({file})")
    return connection


def connect_files(folder: Path) -> duckdb.DuckDBPyConnection:
    """The same tables, each from one Parquet file."""
    connection = duckdb.connect()
    for name in ("facts", *DIMENSIONS):
        table = connection.read_parquet(str(folder / f"{name}.parquet"))
        table.create_view(name)
    return connection


def query(name: str) -> str:
    return (SQL / f"{name}.sql").read_text(encoding="utf-8")


def run(
    connection: duckdb.DuckDBPyConnection, name: str, **parameters: object
) -> list[dict[str, Any]]:
    """Run one of the queries in sql/views. The parameters are the names after ``$``."""
    result = connection.execute(query(name), parameters)
    columns = [column[0] for column in result.description or []]
    return [dict(zip(columns, row, strict=True)) for row in result.fetchall()]


def labels(latest: date) -> dict[str, str]:
    """The column headers when ``latest`` is the latest month."""
    year = latest.year
    months = {1: "Jan", 6: "H1"}.get(latest.month, f"Jan–{latest:%b}")
    return {
        "y2": f"{year - 3}",
        "y1": f"{year - 2}",
        "y": f"{year - 1}",
        "ytd_prior": f"{months} {year - 1}",
        "ytd_current": f"{months} {year}",
        "pct_year": f"{year - 1} vs {year - 2} %",
        "pct_ytd": f"{months} {year} vs {year - 1} %",
        "share_y": f"Share {year - 1} %",
        "share_ytd": f"Share {months} {year} %",
    }
