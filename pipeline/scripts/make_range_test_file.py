"""Write the large synthetic Parquet file used to prove HTTP range reads (Phase 1).

Contains random numbers only, no trade data. Usage: make_range_test_file.py OUTPUT
"""

import sys
from pathlib import Path

import duckdb

QUERY = "SELECT range AS id, random() AS noise FROM range(4_000_000)"


def main() -> None:
    out = Path(sys.argv[1])
    out.parent.mkdir(parents=True, exist_ok=True)
    with duckdb.connect() as con:
        con.execute("SELECT setseed(0.5)").fetchall()
        con.from_query(QUERY).write_parquet(str(out), row_group_size=100_000)
    print(f"{out}: {out.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
