"""Write reference/golden_values.csv from Eurostat's monthly bulk files.

Usage: golden_from_bulk.py FOLDER > reference/golden_values.csv
The folder holds full_202406.dat and full_202503.dat, see docs/DATA_CONTRACT.md, section 9.

Reads nothing of our own. EU totals and trade areas come from the bulk file's own columns.
"""

import csv
import sys
from pathlib import Path

import duckdb

from comext_pipeline.golden import GoldenValue

# product, reporter, partner, flow, month, indicator
CHOSEN = [
    ("7601", "EU27_2020", "EXT_EU27_2020", "import", "2025-03", "qty_tonnes"),
    ("7601", "EU27_2020", "NO", "import", "2024-06", "value_eur"),
    ("7602", "IT", "EXT_EU27_2020", "import", "2024-06", "qty_tonnes"),
    ("7604", "EU27_2020", "TR", "import", "2025-03", "qty_tonnes"),
    ("7604", "DE", "TR", "import", "2024-06", "value_eur"),
    ("7605", "EU27_2020", "EXT_EU27_2020", "export", "2024-06", "qty_tonnes"),
    ("7606", "EU27_2020", "CN", "import", "2025-03", "qty_tonnes"),
    ("76061292", "EU27_2020", "CH", "import", "2024-06", "qty_tonnes"),
    ("7607", "EU27_2020", "CN", "import", "2025-03", "value_eur"),
    ("7607", "DE", "INT_EU27_2020", "export", "2024-06", "qty_tonnes"),
    ("7608", "EU27_2020", "TR", "import", "2024-06", "qty_tonnes"),
    ("7610", "FR", "INT_EU27_2020", "import", "2025-03", "value_eur"),
    ("76101000", "EU27_2020", "EXT_EU27_2020", "import", "2025-03", "supp_qty"),
    ("8708", "DE", "US", "export", "2025-03", "value_eur"),
    ("8708", "EU27_2020", "GB", "import", "2024-06", "qty_tonnes"),
    ("281820", "EU27_2020", "EXT_EU27_2020", "import", "2024-06", "qty_tonnes"),
    ("2606", "EU27_2020", "GN", "import", "2025-03", "qty_tonnes"),
    ("2606", "EU27_2020", "EXT_EU27_2020", "import", "2024-06", "value_eur"),
]
MEASURES = {
    "value_eur": "sum(VALUE_EUR)",
    "qty_tonnes": "sum(QUANTITY_KG) / 1000",
    "supp_qty": "sum(QUANTITY_SUPPL_UNIT)",
}
AREAS = {"EXT_EU27_2020": "E", "INT_EU27_2020": "I"}


def main() -> None:
    folder = Path(sys.argv[1])
    connection = duckdb.connect()
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow([*GoldenValue.model_fields])
    for product, reporter, partner, flow, period, indicator in CHOSEN:
        name = f"full_{period.replace('-', '')}"
        where = ["starts_with(PRODUCT_NC, $product)", "FLOW = $flow"]
        values = {
            "file": str(folder / f"{name}.dat"),
            "product": product,
            "flow": "1" if flow == "import" else "2",
        }
        # Every reporter in the file is a member state, so the EU27 is all of them.
        if reporter != "EU27_2020":
            where.append("REPORTER = $reporter")
            values["reporter"] = reporter
        where.append("TRADE_TYPE = $partner" if partner in AREAS else "PARTNER = $partner")
        values["partner"] = AREAS.get(partner, partner)
        sql = (
            f"SELECT {MEASURES[indicator]}, count(DISTINCT REPORTER) "  # noqa: S608
            "FROM read_csv($file, header = true, all_varchar = false, types = {'PRODUCT_NC': "
            "'VARCHAR', 'FLOW': 'VARCHAR', 'VALUE_EUR': 'DOUBLE', 'QUANTITY_KG': 'DOUBLE', "
            "'QUANTITY_SUPPL_UNIT': 'DOUBLE'}) WHERE " + " AND ".join(where)
        )
        row = connection.execute(sql, values).fetchone()
        if row is None or row[0] is None:
            raise SystemExit(f"No figure for {product} {reporter} {partner} {flow} {period}")
        note = f"Eurostat bulk file {name}. Chosen by Claude, not from Jonbesh's workbooks"
        writer.writerow(
            [product, reporter, partner, flow, period, indicator, f"{row[0]:.3f}", note]
        )


if __name__ == "__main__":
    main()
