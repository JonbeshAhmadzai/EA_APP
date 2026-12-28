"""Check that an exported query has the same rows as the CSV file. Usage: check_data.py EXCEL CSV"""

import csv
import sys
from pathlib import Path

from openpyxl import load_workbook

book = load_workbook(sys.argv[1], read_only=True)
assert book.sheetnames == ["data", "metadata"], book.sheetnames
rows = list(book["data"].iter_rows(values_only=True))
with Path(sys.argv[2]).open(encoding="utf-8-sig", newline="") as file:
    lines = list(csv.reader(file))
assert len(rows) == len(lines)
assert list(rows[0]) == lines[0]
amounts = {lines[0].index("value_eur"), lines[0].index("qty_tonnes")}
for row, line in zip(rows[1:], lines[1:], strict=True):
    for column, (cell, text) in enumerate(zip(row, line, strict=True)):
        if column in amounts:
            assert (cell is None) == (text == ""), (row, line)
            assert cell is None or cell == float(text), (row, line)
        else:
            assert (cell or "") == text, (row, line)
print(f"{len(rows) - 1} rows are the same in Excel and CSV")
