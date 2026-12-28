"""The figures of the browser tests, as pipeline/scripts/make_test_site.py wrote them."""

from pathlib import Path

import duckdb

SITE = Path(__file__).parents[1] / "test-data" / "site"


def connect() -> duckdb.DuckDBPyConnection:
    connection = duckdb.connect()
    connection.execute(f"""CREATE VIEW facts AS
        SELECT *, year(period)::INTEGER AS year
        FROM read_parquet('{SITE}/fact_trade/*/*/*.parquet', hive_partitioning = false)""")
    for name in ("products", "geo", "divisions"):
        connection.execute(
            f"CREATE VIEW {name} AS FROM read_parquet('{SITE}/dims/{name}-*.parquet')"
        )
    return connection
