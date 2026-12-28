# Handover: Phase 3

**Built:** `config/product_groups.yaml` (divisions) and `pipeline/src/comext_pipeline/reference.py`,
which builds three tables: `products` (HS2 to CN8, with parent, description, division, and first and
last month of trade), `geo` (country, total or unspecified; Intra-EU or Extra-EU) and `divisions`.

**Gate commands:**
```bash
uv sync --locked && uv run pytest
uv run python -m comext_pipeline reference --out data/reference    # calls Eurostat, 1 to 2 minutes
```
Run the second command twice, with two folders, and compare the files to check idempotency.

**Changing a division:** edit `config/product_groups.yaml`, then run
`uv run pytest pipeline/tests/test_reference.py`.

**Limitations:** see `docs/VALIDATION.md`.
