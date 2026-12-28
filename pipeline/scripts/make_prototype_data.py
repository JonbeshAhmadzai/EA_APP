"""Make the example data of the clickable prototype, with the real report queries.

Usage: make_prototype_data.py [BASE]
Writes web/src/prototype/data/. These are real Eurostat figures, for one selection per report.
"""

import json
import sys
from typing import Any

import duckdb

from comext_pipeline.analysis import ROOT, connect, load_views, run
from comext_pipeline.publish import verify
from comext_pipeline.reference import load_divisions

FOLDER = ROOT / "web" / "src" / "prototype" / "data"
LIVE = "https://jonbeshahmadzai.github.io/EA_APP/base/v1"
LATEST = "2026-09-01"


def rows(connection: duckdb.DuckDBPyConnection, sql: str) -> list[dict[str, Any]]:
    result = connection.execute(sql)
    names = [column[0] for column in result.description or []]
    return [dict(zip(names, row, strict=True)) for row in result.fetchall()]


def reports(connection: duckdb.DuckDBPyConnection, flow: str, measure: str) -> dict[str, Any]:
    views = load_views()
    codes = {division.id: ",".join(division.codes) for division in load_divisions()}
    common = {"latest": LATEST, "flow": flow, "measure": measure}
    eu27 = {**common, "reporter": "EU27_2020"}
    extrusions = codes["extrusions"]

    def summary(division: str, partners: str) -> list[dict[str, Any]]:
        return run(
            connection,
            "partner_summary",
            **eu27,
            codes=codes[division],
            partners=partners,
            top_n=10,
        )

    return {
        "A": {division: summary(division, "extra_eu") for division in views.reports["A"].blocks},
        "B": run(
            connection, "monthly_trend", **eu27, codes=extrusions, partners="extra_eu",
            first_year=2022, top_n=5,
        ),
        "C": run(
            connection, "partner_product_detail", **eu27, codes="76042910", partner="CN",
            first_year=2022,
        ),
        "D": run(
            connection, "cn8_breakdown", **eu27, hs4="7606", watch=",".join(views.watch_list),
            partners="extra_eu", top_n=10,
        ),
        "E": run(
            connection, "supplier_destinations", **common, codes=extrusions, partner="TR", top_n=10
        ),
        "F": {
            "extra_eu": summary("extrusions", "extra_eu"),
            "intra_eu": summary("extrusions", "intra_eu"),
            "totals": run(connection, "extra_intra_totals", **eu27, codes=extrusions),
        },
        "G": run(connection, "country_focus", **eu27, partner="NO"),
    }  # fmt: skip


def main() -> None:
    base = sys.argv[1] if len(sys.argv) > 1 else LIVE
    connection = connect(base)
    manifest = verify(base)
    files: dict[str, Any] = {
        f"{name}-{measure}": reports(connection, flow, measure)
        for name, flow in (("import", "1"), ("export", "2"))
        for measure in ("qty_tonnes", "value_eur")
    }
    files["codes"] = {
        "products": rows(
            connection, "SELECT code, level, parent, description, division FROM products"
            " ORDER BY code",
        ),
        "partners": rows(
            connection,
            r"SELECT code, regexp_replace(name, '\s*\(.*', '') AS name, trade_area, is_reporter"
            " FROM geo WHERE kind = 'country' ORDER BY name",
        ),
        "divisions": [
            {"id": division.id, "name": division.name, "codes": division.codes}
            for division in load_divisions()
        ],
    }  # fmt: skip
    listed = [*manifest.facts, *manifest.dimensions.values()]
    files["status"] = {
        **manifest.model_dump(
            mode="json",
            include={
                "data_from", "data_as_of", "built_at", "eurostat_extracted_at", "golden_check",
            },
        ),
        "files": len(listed),
        "bytes": sum(file.bytes for file in listed),
        "rows": sum(file.rows for file in manifest.facts),
        "chapters": [
            {
                "hs2": hs2,
                "files": len(chapter),
                "rows": sum(file.rows for file in chapter),
                "bytes": sum(file.bytes for file in chapter),
            }
            for hs2 in sorted({file.hs2 for file in manifest.facts})
            for chapter in [[file for file in manifest.facts if file.hs2 == hs2]]
        ],
    }  # fmt: skip
    # The result of one query in the Data explorer.
    files["explorer"] = rows(
        connection,
        r"""
        SELECT strftime(period, '%Y-%m') AS period, product_cn8 AS product,
            regexp_replace(geo.name, '\s*\(.*', '') AS partner, value_eur, qty_tonnes, flags
        FROM facts JOIN geo ON geo.code = facts.partner
        WHERE reporter = 'EU27_2020' AND flow = '1' AND product_cn8 IN ('76061292', '76061193')
            AND partner IN ('CN', 'TR', 'CH', 'NO') AND facts.year >= 2024
        ORDER BY facts.period DESC, product_cn8, geo.name
        """,
    )
    FOLDER.mkdir(parents=True, exist_ok=True)
    for name, content in files.items():
        text = json.dumps(content, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        (FOLDER / f"{name}.json").write_text(text + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
