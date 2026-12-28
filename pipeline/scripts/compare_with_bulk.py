"""Compare the API client with Eurostat's monthly bulk file, a separate download channel.

Usage: compare_with_bulk.py YYYY-MM full_YYYYMM.dat
The .dat file comes from full_v2_YYYYMM.7z, see docs/DATA_CONTRACT.md. Calls the live API.
"""

import sys

import duckdb

from comext_pipeline.eurostat import EurostatClient, Query
from comext_pipeline.settings import load_settings

PARTNER_COUNT = 278
HEADINGS = (*(f"76{i:02d}" for i in range(1, 17)), "76XX", "8708", "2606")
PRODUCTS = (*HEADINGS, "281820")

COMPARISON = """
WITH detail AS (
    SELECT
        reporter, partner, CAST(flow AS VARCHAR) AS flow,
        CASE WHEN starts_with(product_nc, '281820') THEN '281820' ELSE left(product_nc, 4) END
            AS product,
        sum(value_eur) AS value_eur, sum(quantity_kg) / 100 AS quantity
    FROM read_csv(?, header = true, all_varchar = false,
        types = {'PRODUCT_NC': 'VARCHAR', 'VALUE_EUR': 'DOUBLE', 'QUANTITY_KG': 'DOUBLE'})
    WHERE left(product_nc, 2) = '76' OR left(product_nc, 4) IN ('8708', '2606')
        OR left(product_nc, 6) = '281820'
    GROUP BY ALL
),
bulk_wide AS (
    FROM detail
    UNION ALL
    SELECT 'EU27_2020', partner, flow, product, sum(value_eur), sum(quantity)
    FROM detail WHERE reporter IN (SELECT unnest(?)) GROUP BY ALL
),
bulk AS (
    SELECT reporter, partner, flow, product, 'VALUE_IN_EUROS' AS indicator, value_eur AS value
    FROM bulk_wide
    UNION ALL
    SELECT reporter, partner, flow, product, 'QUANTITY_IN_100KG', quantity FROM bulk_wide
),
api AS (SELECT * FROM api_frame WHERE length(partner) = 2)
SELECT
    indicator, reporter, partner, flow, product, bulk.value AS bulk, api.value AS api,
    abs(coalesce(bulk.value, 0) - coalesce(api.value, 0)) AS difference
FROM bulk FULL JOIN api USING (indicator, reporter, partner, flow, product)
WHERE reporter IN (SELECT unnest(?))
"""


def main() -> None:
    month, bulk_file = sys.argv[1:]
    settings = load_settings()
    reporters = settings.scope.reporters
    with EurostatClient(settings.eurostat, PARTNER_COUNT) as client:
        api_frame = client.fetch(
            Query(
                reporters=reporters,
                products=PRODUCTS,
                flows=("1", "2"),
                indicators=("VALUE_IN_EUROS", "QUANTITY_IN_100KG"),
                start=month,
                end=month,
            )
        )
    members = [r for r in reporters if r != "EU27_2020"]
    with duckdb.connect() as con:
        con.register("api_frame", api_frame.to_arrow())
        con.execute(
            f"CREATE TABLE result AS {COMPARISON}",
            [bulk_file, members, list(reporters)],
        ).fetchall()
        # Quantities are published rounded to 1 kg (0.01 of the 100 kg unit).
        summary = con.execute(
            """SELECT indicator, count(*), count(*) FILTER (bulk IS NOT NULL AND api IS NOT NULL),
                count(*) FILTER (difference <= 0.02),
                count(*) FILTER (difference > 0.005 * abs(coalesce(bulk, 0)) AND difference > 0.02),
                max(difference) FROM result GROUP BY 1 ORDER BY 1"""
        ).fetchall()
        worst = con.execute(
            "SELECT * FROM result WHERE difference > 0.02 ORDER BY difference DESC LIMIT 8"
        ).fetchall()
    for name, total, both, equal, outside, largest in summary:
        print(
            f"{month} {name}: {total} figures, {both} in both, {equal} equal, "
            f"{outside} outside 0.5%, largest difference {largest:.2f}"
        )
    for row in worst:
        print("  ", row)


if __name__ == "__main__":
    main()
