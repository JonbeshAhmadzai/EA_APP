"""Run queries of sql/views on the test figures with Python, as the expected figures of the app.

Reads [[view, parameters], ...] as JSON, and prints the rows of each as JSON.
"""

import json
import sys

from test_base import connect

from comext_pipeline.analysis import run

connection = connect()
rows = [run(connection, view, **parameters) for view, parameters in json.load(sys.stdin)]
print(json.dumps(rows, ensure_ascii=False, allow_nan=False, default=str))
