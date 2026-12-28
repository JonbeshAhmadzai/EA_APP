# Handover: Phase 8

**Built:**
- `sql/views/`: seven queries for reports A to G.
- `pipeline/src/comext_pipeline/analysis.py`: runs them in Python.
- `web/src/analysis/`: runs them in the browser (`queries.ts`), and makes the headers, number formats and findings.
- `sql/tests/`: the shared test cases and a small part of the real data.

**Use it in the app:**
```ts
const rows = await runView(connection, 'partner_summary', {
  latest: '2026-09-01', codes: '7604,7608', reporter: 'EU27_2020', flow: '1',
  partners: 'extra_eu', measure: 'qty_tonnes', top_n: 10,
});
```
The connection needs the tables `facts`, `geo`, `products` and `divisions`. Each query lists its parameters as
`$name`. A missing or unknown parameter is refused.

**Gate commands:**
```bash
uv sync --locked && uv run pytest
cd web && pnpm install && pnpm test && pnpm build && pnpm test:e2e
```

**After changing the fixture's contents,** run `uv run python pipeline/scripts/make_view_fixture.py`.

**Limitations:** see `docs/VALIDATION.md`.
