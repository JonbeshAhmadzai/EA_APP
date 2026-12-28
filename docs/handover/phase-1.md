# Handover: Phase 1

**Built:** a page that runs four checks on load: saved workspace, remote Parquet, direct Comext
request and Excel export. The code is in `web/src/feasibility/`, and `render.yaml` describes the
preview site.

**Gate commands:**
```bash
uv sync --locked && pnpm -C web install --frozen-lockfile
pnpm -C web build && pnpm -C web test:e2e
LIVE=1 pnpm -C web test:e2e --grep @live    # one small request to Eurostat
```
The first run creates `web/test-data/range-test.parquet` (48 MB, synthetic).

**See it locally** with the real data host, then open http://localhost:4180:
```bash
VITE_RANGE_TEST_URL=https://jonbeshahmadzai.github.io/EA_APP/range-test.parquet pnpm -C web build
pnpm -C web preview --port 4180
```

**Deferred to Phase 12:** the Render preview (`render.yaml` is untested), Edge, Firefox, Safari and
the work laptop.

**Limitations:** see `docs/VALIDATION.md`.
