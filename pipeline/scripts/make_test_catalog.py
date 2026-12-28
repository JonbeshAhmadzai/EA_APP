"""Write the lists that the unit tests of the app use, from the fixture of the report queries."""

import json

from comext_pipeline.analysis import FIXTURE, ROOT, connect_files

TARGET = ROOT / "web" / "src" / "test" / "catalog.json"
# What web/src/data/engine.ts reads when the app starts.
LISTS = {
    "products": """
        SELECT code, level, parent, description, division, is_residual,
            first_month IS NOT NULL AS has_trade, strftime(first_month, '%Y-%m') AS first_month
        FROM products ORDER BY code
    """,
    "countries": r"""
        SELECT code, regexp_replace(name, '\s*\(.*', '') AS name, trade_area, is_reporter,
            first_month IS NOT NULL AS has_trade
        FROM geo WHERE kind = 'country' ORDER BY name, code
    """,
}


def main() -> None:
    connection = connect_files(FIXTURE)
    content: dict[str, object] = {
        "manifest": {
            "schema_version": 1,
            "data_from": "2018-01",
            "data_as_of": "2026-09",
            "built_at": "2026-12-28T06:20:16Z",
            "eurostat_extracted_at": "2026-12-28T05:18:23Z",
            "golden_check": "pass",
            "history": [
                {
                    "at": "2026-12-28T06:20:16Z",
                    "first": "2018-01",
                    "last": "2026-09",
                    "data_as_of": "2026-09",
                    "revised": [],
                }
            ],
            "facts": [
                {"path": f"{hs2}-{year}.parquet", "rows": 1, "bytes": 1, "hs2": hs2, "year": year}
                for hs2 in ("26", "28", "76", "87")
                for year in range(2018, 2027)
            ],
            "dimensions": {
                name: {"path": f"{name}.parquet", "rows": 1, "bytes": 1}
                for name in ("products", "geo", "divisions")
            },
        }
    }
    for name, sql in LISTS.items():
        result = connection.execute(sql)
        columns = [column[0] for column in result.description or []]
        content[name] = [dict(zip(columns, row, strict=True)) for row in result.fetchall()]
    text = json.dumps(content, ensure_ascii=False, separators=(",", ":"))
    TARGET.write_text(text + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
