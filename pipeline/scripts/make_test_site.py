"""Publish the fixture of the report queries like the shared base, for the browser tests of the app.

Usage: make_test_site.py FOLDER
The app reads it like the real one. It has fewer reporters and products, but every figure is real.
"""

import sys
from datetime import UTC, datetime
from pathlib import Path

import polars as pl

from comext_pipeline.analysis import FIXTURE
from comext_pipeline.publish import DIMENSIONS, SORT, FactFile, Manifest, _write
from comext_pipeline.settings import load_settings

EXTRACTED = datetime(2026, 12, 28, 5, 18, 23, tzinfo=UTC)


def main() -> None:
    folder = Path(sys.argv[1])
    storage = load_settings().storage
    facts = pl.read_parquet(FIXTURE / "facts.parquet").with_columns(
        hs2=pl.col("product_cn8").str.head(2)
    )
    files = []
    for (hs2, year), rows in sorted(facts.group_by("hs2", "year")):
        path = f"fact_trade/hs2={hs2}/year={year}"
        written = _write(folder, path, "part", rows.drop("year").sort(SORT), storage)
        files.append(FactFile(**written.model_dump(), hs2=str(hs2), year=int(str(year))))
    months = [f"{month:%Y-%m}" for month in sorted(facts["period"].unique())]
    manifest = Manifest(
        dataset="DS-045409",
        data_from=months[0],
        data_as_of=months[-1],
        built_at=EXTRACTED,
        eurostat_extracted_at=EXTRACTED,
        months_extracted_at=dict.fromkeys(months, EXTRACTED),
        golden_check="pass",
        facts=tuple(files),
        dimensions={
            name: _write(
                folder, "dims", name, pl.read_parquet(FIXTURE / f"{name}.parquet"), storage
            )
            for name in DIMENSIONS
        },
    )
    (folder / "manifest.json").write_text(manifest.model_dump_json(), encoding="utf-8")


if __name__ == "__main__":
    main()
