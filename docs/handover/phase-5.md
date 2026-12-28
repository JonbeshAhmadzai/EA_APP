# Handover: Phase 5

**Built:**
- `pipeline/src/comext_pipeline/transform.py`: raw observations to the fact table.
- `pipeline/src/comext_pipeline/quality.py`: table checks (pandera), and reconciliation with Eurostat's
  published totals.
- `check_golden_facts` in `golden.py`: golden values after the transform.
- `pipeline/scripts/compare_facts_with_bulk.py`: comparison with the monthly bulk file.

The table and its rules are in `docs/DATA_CONTRACT.md`, section 10.

**Use it,** after `extract`:
```bash
uv run python -m comext_pipeline transform BATCH_ID
```
It writes `data/facts/BATCH_ID.parquet` only if every check passes. Otherwise it lists examples and exits
with 1.

**Gate commands:**
```bash
uv sync --locked && uv run pytest
uv run python -m comext_pipeline reference
uv run python -m comext_pipeline extract 2025-03 2025-03     # about 8 minutes
uv run python -m comext_pipeline transform BATCH_ID
```

**Limitations:** see `docs/VALIDATION.md`.
