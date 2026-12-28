# Handover: Phase 2

**Built:** `docs/DATA_CONTRACT.md`; the client in `pipeline/src/comext_pipeline/eurostat/` with
direct, queued and chunked routes; `config/settings.yaml`; unit conversion in `units.py`; and the
golden-value check in `golden.py`.

**Gate commands:**
```bash
uv sync --locked && uv run pytest
uv run pytest -s -m live      # calls Eurostat: the smoke test and the golden values
```

**Golden values:** one row per number in `reference/golden_values.csv`, for example
`7604,EU27_2020,TR,import,2025-03,value_eur,<value>,<where it came from>`. The indicator is
`value_eur`, `qty_tonnes` or `supp_qty`. The live test fails until there are at least 10.

**Open:** the golden values, and Jonbesh's answers to `docs/DECISIONS.md`, Phase 2, items 2 and 3.
