# Handover: Phase 4

**Built:** `pipeline/src/comext_pipeline/extract.py`. It plans a batch, downloads its chunks (at most
two requests at once), records progress in `data/batches/{batch_id}/batch.json`, and joins the
chunks into one raw Parquet file after checking that no row is missing or repeated.

**Use it:**
```bash
uv run python -m comext_pipeline reference            # first, to get the product list
uv run python -m comext_pipeline extract 2025-01 2025-12
uv run python -m comext_pipeline resume BATCH_ID      # after an interruption
```
`extract` and `resume` exit with 1 when the batch is unfinished. Ctrl-C is safe: it stops new requests
and keeps finished chunks. Requests already sent are allowed to end, which can take a while.
Only one process can work on a batch at a time.

**Gate commands:**
```bash
uv sync --locked && uv run pytest
uv run python -m comext_pipeline reference
uv run pytest -s -m live -k chunked                   # calls Eurostat, several minutes
```

**Limitations:** see `docs/VALIDATION.md`.
