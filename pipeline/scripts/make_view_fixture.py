"""Cut a small part out of the shared base, for the tests of the report queries.

Usage: make_view_fixture.py [BASE]
Writes facts, geo, products and divisions to sql/tests/fixture/. These are real Eurostat figures.
"""

import sys

from comext_pipeline.analysis import ROOT, connect
from comext_pipeline.golden import load_golden
from comext_pipeline.settings import load_settings

FOLDER = ROOT / "sql" / "tests" / "fixture"
LIVE = "https://jonbeshahmadzai.github.io/EA_APP/base/v1"

# What the cases in sql/tests/cases.json and the golden values need.
PARTS = """
    (reporter = 'EU27_2020' AND hs4 IN ('7604', '7608') AND year >= 2021)
    OR (reporter = 'EU27_2020' AND hs4 = '7606' AND flow = '1' AND year >= 2024)
    OR (partner = 'TR' AND hs4 IN ('7604', '7608') AND flow = '1' AND year >= 2023)
    OR (reporter = 'EU27_2020' AND partner IN ('NO', 'OM') AND flow = '1' AND year >= 2022)
    OR (reporter = 'MT' AND year >= 2022)
    -- Trade with hidden products or partners.
    OR (reporter = 'EU27_2020' AND flags IS NOT NULL AND hs2 = '76' AND year >= 2024)
"""


def main() -> None:
    connection = connect(sys.argv[1] if len(sys.argv) > 1 else LIVE)
    flows = load_settings().scope.flows
    connection.execute(
        "CREATE TABLE golden (reporter VARCHAR, product VARCHAR, flow VARCHAR, period DATE)"
    )
    connection.executemany(
        "INSERT INTO golden VALUES (?, ?, ?, ?)",
        [[g.reporter, g.product, flows[g.flow], f"{g.period}-01"] for g in load_golden()],
    )
    FOLDER.mkdir(parents=True, exist_ok=True)
    tables = {
        "facts": f"""
            SELECT period, year, reporter, partner, product_cn8, hs4, division, flow, value_eur,
                qty_tonnes, supp_qty, flags
            FROM facts
            WHERE {PARTS} OR EXISTS (
                FROM golden
                WHERE golden.reporter = facts.reporter AND golden.flow = facts.flow
                    AND golden.period = facts.period AND starts_with(product_cn8, golden.product)
            )
            ORDER BY reporter, product_cn8, partner, flow, period
        """,  # noqa: S608
        "geo": "FROM geo ORDER BY code",
        "products": "FROM products ORDER BY code",
        "divisions": "FROM divisions ORDER BY position",
    }
    for name, sql in tables.items():
        path = FOLDER / f"{name}.parquet"
        connection.execute(f"COPY ({sql}) TO '{path}' (COMPRESSION zstd, COMPRESSION_LEVEL 19)")
        row = connection.execute("SELECT count(*) FROM read_parquet(?)", [str(path)]).fetchone()
        print(f"{name}: {row[0] if row else 0} rows, {path.stat().st_size / 1000:.0f} kB")


if __name__ == "__main__":
    main()
