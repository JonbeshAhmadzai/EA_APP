"""Analyse a CSV file with Python, as the expected figures of "Analyse your file".

Usage: own_figures.py FILE < [[query, parameters], ...] as JSON. Prints the rows of each as JSON.
"""

import json
import sys
from pathlib import Path

import duckdb

from comext_pipeline.analysis import FIXTURE
from comext_pipeline.own import analyse, read_file

connection = duckdb.connect()
for table in ("geo", "products"):
    connection.execute(f"CREATE TEMP VIEW {table} AS FROM '{FIXTURE / table}.parquet'")
names = ("period", "reporter", "partner", "flow", "product")
read_file(
    connection,
    Path(sys.argv[1]),
    {name: name for name in names} | {"value": "value_eur", "quantity": "qty_tonnes"},
)
answers = [analyse(connection, query, **parameters) for query, parameters in json.load(sys.stdin)]
print(json.dumps(answers, ensure_ascii=False, allow_nan=False, default=str))
