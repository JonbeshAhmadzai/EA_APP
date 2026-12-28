"""Check the exported sample workbook with openpyxl. Usage: check_xlsx.py FILE"""

import sys

from openpyxl import load_workbook

sheet = load_workbook(sys.argv[1])["Sample"]
header = sheet["A1"]
found = {
    "header": [c.value for c in sheet[1]],
    "header_bold": header.font.bold,
    "header_fill": header.fill.fgColor.rgb,
    "tonnes_format": sheet["B2"].number_format,
    "percent_format": sheet["C2"].number_format,
    "frozen_at": sheet.freeze_panes,
    "image_formats": [i.format for i in sheet._images],
}
expected = {
    "header": ["Partner", "Tonnes", "Change %"],
    "header_bold": True,
    "header_fill": "FF1F3A5F",
    "tonnes_format": "#,##0",
    "percent_format": "0.0%",
    "frozen_at": "B2",
    "image_formats": ["png"],
}
print(found)
sys.exit(0 if found == expected else f"Expected {expected}")
