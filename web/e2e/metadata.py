"""Print the sheet `metadata` of an exported file. Usage: metadata.py FILE"""

import sys

from openpyxl import load_workbook

for name, value in load_workbook(sys.argv[1])["metadata"].iter_rows(max_col=2, values_only=True):
    print(name, value, sep=": ")
