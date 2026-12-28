"""Check a file that "Analyse your file" exported: check_own.py FILE SHEET TOTAL."""

import sys

import openpyxl

path, name, total = sys.argv[1:]
book = openpyxl.load_workbook(path)
sheet = book[name]
rows = [row for row in sheet.iter_rows(values_only=True) if row[0] == "All products together"]
assert f"{rows[0][2]:,.0f}" == total, (rows, total)
assert sheet._images, "The chart is missing"
about = dict(row[:2] for row in book["metadata"].iter_rows(min_row=2, values_only=True))
assert about["Country"] == "Türkiye" and about["Product level"] == "HS4"
print(f"{name}: total {total}, with a chart. Sheets: {', '.join(book.sheetnames)}")
