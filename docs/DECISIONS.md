# Decisions

## Phase 0

1. **One Python project at the repo root.** `pyproject.toml` sits at the root, with the code in
   `pipeline/`, so the brief's gate command `uv run pytest` works from the root.
2. **TypeScript 6.0.x, not 7.** `typescript-eslint` 8.77 supports TypeScript below 6.1 only.
   Upgrade when it supports 7.
3. **Playwright pinned to 1.61.1.** It uses Chromium build 1228, already installed on the
   development machine, which is short of disk space. Nothing else depends on this version.
4. **Secret scan runs the gitleaks binary, checked by SHA-256,** rather than a third-party
   action. It scans the whole git history.
5. **Dependencies arrive with the phase that uses them.** DuckDB, ECharts, ExcelJS, Tailwind and
   the rest of section 4.1 are not installed yet. `refresh.yml`, `backfill.yml` and
   `deploy-check.yml` are likewise left to their own phases.
6. **Brief renamed** from `AGENT_BUILD_BRIEF_v2.md` to `AGENT_BUILD_BRIEF.md`, the name its own
   instructions use.
7. **The repo is public for now** (Jonbesh, 2026-12-28). The brief specifies a private repo. While
   it is public, the brief, the code and commit author emails can be read by anyone, so no secrets,
   workbooks or licensed data may be committed. Actions usage stays lean in case it becomes private
   again.

## Phase 1

1. **DuckDB-Wasm pinned to exactly 1.32.0.** The 1.33.1-dev57.0 build, tagged `latest` on npm,
   opens `opfs://` files but writes nothing: the file stays at 0 bytes and data is lost on reload.
   Upgrade only if the restart test passes.
2. **`forceFullHTTPReads: false` is set explicitly.** With 1.32.0, range requests were not used
   without it.
3. **The Parquet extension is served from our own site.** DuckDB-Wasm otherwise downloads it from
   `extensions.duckdb.org` in every user's browser. The build fetches it, pinned by SHA-256.
4. **No CORS proxy.** Comext answers browsers directly (`Access-Control-Allow-Origin: *`), so the
   optional proxy in section 4 is dropped.
5. **Excel images are anchored by both corners.** Given a size instead, ExcelJS 4.4 writes an
   attribute that `openpyxl` rejects.
6. **Integer sums are cast to `BIGINT` in SQL.** DuckDB's `sum` returns a 128-bit integer, which
   arrives in JavaScript as text.
