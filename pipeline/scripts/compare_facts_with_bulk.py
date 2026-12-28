"""Compare a fact file with Eurostat's monthly bulk file, line by line at 8-character level.

Usage: compare_facts_with_bulk.py facts.parquet full_YYYYMM.dat
The .dat file comes from full_v2_YYYYMM.7z, see docs/DATA_CONTRACT.md, section 9.
"""

import sys

import duckdb

QUERY = """
WITH bulk_lines AS (
    SELECT reporter, partner, product_nc AS product_cn8, CAST(flow AS VARCHAR) AS flow,
        sum(value_eur) AS value_eur, sum(quantity_kg) / 1000 AS qty_tonnes
    FROM read_csv(?, header = true,
        types = {'PRODUCT_NC': 'VARCHAR', 'VALUE_EUR': 'DOUBLE', 'QUANTITY_KG': 'DOUBLE'})
    WHERE left(product_nc, 2) = '76' OR left(product_nc, 4) IN ('8708', '2606')
        OR left(product_nc, 6) = '281820'
    GROUP BY ALL
),
bulk AS (SELECT * FROM bulk_lines WHERE reporter IN (SELECT reporter FROM read_parquet(?))),
facts AS (SELECT * FROM read_parquet(?) WHERE reporter <> 'EU27_2020')
SELECT
    count(*) AS lines,
    count(*) FILTER (bulk.reporter IS NULL) AS only_in_facts,
    count(*) FILTER (facts.reporter IS NULL) AS only_in_bulk,
    max(abs(bulk.value_eur - facts.value_eur)) AS largest_eur,
    max(abs(bulk.qty_tonnes - facts.qty_tonnes)) AS largest_tonnes,
    sum(facts.value_eur) AS facts_eur,
    sum(bulk.value_eur) AS bulk_eur
FROM bulk FULL JOIN facts USING (reporter, partner, product_cn8, flow)
"""


def main() -> None:
    facts, bulk = sys.argv[1:]
    result = duckdb.connect().execute(QUERY, [bulk, facts, facts])
    names = [column[0] for column in result.description]
    for name, value in zip(names, result.fetchall()[0], strict=True):
        print(f"{name}: {value}")


if __name__ == "__main__":
    main()
