"""Check an exported report with openpyxl.

Usage: check_report.py FILE CODES MEASURE TOTAL_YEAR TOTAL_YTD
The last two are the totals as the app shows them. The other figures are compared with Python's own.
"""

import sys
from collections import defaultdict
from datetime import date

from openpyxl import load_workbook
from test_base import connect

from comext_pipeline.analysis import labels, run

file, codes, measure, total_year, total_ytd = sys.argv[1:]
book = load_workbook(file)
assert book.sheetnames == ["Extrusions", "data", "metadata"], book.sheetnames
connection = connect()
common = {"codes": codes, "reporter": "EU27_2020", "flow": "1", "partners": "extra_eu"}
summary = run(
    connection, "partner_summary", latest="2026-09-01", measure=measure, top_n=10, **common
)
factor = 1000 if measure == "value_eur" else 1

# The sheet of the block.
sheet = book["Extrusions"]
header = labels(date(2026, 9, 1))
names = ["y2", "y1", "y", "ytd_prior", "ytd_current", "pct_year", "pct_ytd"]
assert [cell.value for cell in sheet[1]][1 : len(names) + 1] == [header[name] for name in names]
assert sheet["A1"].font.bold and sheet["A1"].fill.fgColor.rgb == "FF00264C"
assert sheet.freeze_panes == "B2"
assert sheet.column_dimensions["A"].width == 30
assert [image.format for image in sheet._images] == ["png"]
figures = 0
for index, row in enumerate(summary, start=2):
    for column, name in enumerate(names, start=2):
        cell = sheet.cell(index, column)
        value = row[name]
        if value is None:
            assert cell.value is None, (index, name, cell.value)
            continue
        percent = name.startswith("pct_")
        assert cell.number_format == ("0.0%" if percent else "#,##0"), cell.number_format
        assert abs(cell.value - (value if percent else value / factor)) < 1e-6 * max(1, abs(value))
        figures += 1
total = len(summary) + 1
assert sheet.cell(total, 1).value == "Total" and sheet.cell(total, 1).font.bold
assert f"{sheet.cell(total, 4).value:,.0f}" == total_year, sheet.cell(total, 4).value
assert f"{sheet.cell(total, 6).value:,.0f}" == total_ytd, sheet.cell(total, 6).value
assert sheet.cell(total + 2, 1).value == "Key findings"

# The rows behind it add up to the same totals.
data = book["data"]
[head, *rows] = data.iter_rows(values_only=True)
assert ",".join(map(str, head)) == (
    "period,reporter,partner,partner_name,product_cn8,hs4,division,flow,value_eur,qty_tonnes,flags"
)
assert data.freeze_panes == "B2"
sums: dict[str, float] = defaultdict(float)
for row in rows:
    period, reporter, product, flow = str(row[0]), row[1], str(row[4]), row[7]
    assert reporter == "EU27_2020" and flow == "import" and product.startswith(("7604", "7608"))
    amount = (row[8] if measure == "value_eur" else row[9]) or 0
    sums[period[:4]] += amount
    if period[:4] == "2026" or (period[:4] == "2025" and period[5:] <= "09"):
        sums["ytd" + period[:4]] += amount
for name, key in (("y2", "2023"), ("y1", "2024"), ("y", "2025"), ("ytd_prior", "ytd2025")):
    assert abs(sums[key] - summary[-1][name]) < 0.01, (name, sums[key], summary[-1][name])
assert abs(sums["ytd2026"] - summary[-1]["ytd_current"]) < 0.01

metadata = {row[0]: row[1] for row in book["metadata"].iter_rows(min_row=2, values_only=True)}
assert metadata["Data as of"] == "Sep 2026"
assert "hidden_product" in metadata["Flags"]
assert metadata["App version"]
assert "ec.europa.eu" in metadata["Source address"]
print(f"{figures} figures, {len(rows)} data rows, {len(metadata)} lines of metadata")
