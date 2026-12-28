# Handover: Phase 10

**Built:** the app with real data. The example figures and the test page of Phase 1 are gone.

- `web/src/data/`: loads the manifest and the files (`base.ts`), runs the database (`engine.ts`), keeps the workspace
  (`workspace.ts`) and extracts from Eurostat (`eurostat.ts`).
- `web/src/reports/`: settings, queries and blocks of the reports, from `config/views.yaml`.
- `web/src/exports/`: Excel, CSV, pictures and copied SQL.
- `web/service-worker.js`: keeps the app itself for use without a connection.
- `sql/views/trade_rows.sql`, `sql/views/trade_totals.sql`, `sql/app/pull_to_facts.sql`: new shared queries.
- `web/e2e/`: tests of the finished app. `app.ts` has what they share.

**Try it:**
```bash
pnpm -C web install && pnpm -C web build && pnpm -C web preview
```
This uses the live shared base.

**Gate commands:**
```bash
uv run pytest && uv run ruff check . && uv run mypy
pnpm -C web lint && pnpm -C web test && pnpm -C web build && pnpm -C web build:gallery && pnpm -C web test:e2e
cd web && LIVE=1 pnpm exec playwright test -g @live   # asks Eurostat once
```
The browser tests run one at a time on a computer, and three at a time on GitHub. Three browsers need about 3 GB of memory.

**For Phase 11:**
- The lists show products without trade last. For countries this needs the first and last month in `geo`.
- Old files stay in people's browsers until the next start with a connection.

**Limitations:** see `docs/VALIDATION.md`.
