"""Publish the fixture of the report queries like the shared base, for the browser tests of the app.

Usage: make_test_site.py FOLDER
The app reads it like the real one. The fixture has real figures, but not for every report. Where
it has none, this adds invented ones, so that every report has something to show. They are never
published.
"""

import sys
from datetime import UTC, datetime
from pathlib import Path

import polars as pl

from comext_pipeline.analysis import FIXTURE
from comext_pipeline.publish import DIMENSIONS, SORT, FactFile, Manifest, Refresh, Revision, _write
from comext_pipeline.settings import load_settings

EXTRACTED = datetime(2026, 12, 28, 5, 18, 23, tzinfo=UTC)


MEMBERS = ("DE", "FR", "IT", "PL", "ES", "NL")
PARTNERS = {
    "extra_eu": ("CN", "TR", "NO", "CH", "GB", "US", "IN", "BH", "OM", "AE", "EG", "RS", "UA"),
    "intra_eu": ("DE", "IT", "FR", "AT", "BE", "PL"),
}


def with_invented(facts: pl.DataFrame) -> pl.DataFrame:
    """Add every missing combination of product group, flow and trade area, and of member states."""
    codes = facts.sort("product_cn8").group_by("division").first()
    products = {row["division"]: row for row in codes.iter_rows(named=True)}
    areas = pl.read_parquet(FIXTURE / "geo.parquet").select(partner="code", area="trade_area")
    keys = ("reporter", "division", "flow", "area")
    known = set(facts.join(areas, on="partner").select(keys).unique().iter_rows())
    months = facts["period"].unique().sort()
    rows = []
    for number, division in enumerate(sorted(products)):
        product = products[division]
        for reporter in ("EU27_2020", *MEMBERS):
            for flow in ("1", "2"):
                for area, partners in PARTNERS.items():
                    if (reporter, division, flow, area) in known:
                        continue
                    # Reports by member state only use a few partners.
                    some = partners if reporter == "EU27_2020" else partners[:3]
                    for place, partner in enumerate(some):
                        if partner == reporter:
                            continue
                        for index, period in enumerate(months):
                            tonnes = 5000 / (place + 1) + 37 * (index % 12) + 101 * number
                            tonnes /= 1 + MEMBERS.index(reporter) if reporter in MEMBERS else 0.2
                            rows.append(
                                {
                                    **{key: product[key] for key in ("product_cn8", "hs4")},
                                    "division": division,
                                    "period": period,
                                    "year": period.year,
                                    "reporter": reporter,
                                    "partner": partner,
                                    "flow": flow,
                                    "value_eur": round(tonnes * (2900 + 7 * index)),
                                    "qty_tonnes": round(tonnes, 3),
                                }
                            )
    return pl.concat([facts, pl.DataFrame(rows, schema_overrides=facts.schema)], how="diagonal")


def main() -> None:
    folder = Path(sys.argv[1])
    storage = load_settings().storage
    facts = with_invented(pl.read_parquet(FIXTURE / "facts.parquet")).with_columns(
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
        history=(
            Refresh(
                at=datetime(2026, 11, 20, 5, 17, tzinfo=UTC),
                first=months[0],
                last=months[-2],
                data_as_of=months[-2],
            ),
            Refresh(
                at=EXTRACTED,
                first=months[-13],
                last=months[-1],
                data_as_of=months[-1],
                revised=(
                    Revision(month=months[-13], added=3, removed=1, changed=40),
                    Revision(month=months[-2], added=0, removed=0, changed=1200),
                ),
            ),
        ),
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
