"""Run a query that the app copied, and print its last row. Usage: run_copied.py SQL"""

import json
import sys

import duckdb
from test_base import SITE

BASE = "https://jonbeshahmadzai.github.io/EA_APP/base/v1"

result = duckdb.connect().execute(sys.argv[1].replace(BASE, str(SITE)))
columns = [column[0] for column in result.description or []]
print(json.dumps(dict(zip(columns, result.fetchall()[-1], strict=True)), ensure_ascii=False))
