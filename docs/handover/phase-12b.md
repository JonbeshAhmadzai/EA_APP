# Phase 12b: get data as a file, and analyse a file

## What it does
1. **Get data** (`/extract`): product level, products, descriptions on or off, partners, reporters, flow, months. The app asks Eurostat and shows the rows.
   Excel, CSV, or straight on to the analysis. Nothing is stored.
2. **Analysis** (`/analysis`, `/analysis/file`): plug in an Excel or CSV file. The full report is there at once. Eleven more analyses, with options.
   Export to Excel with charts, or a chart as a picture.

## Where it is
- `web/src/data/eurostat.ts`: `askLive` and the addresses. `sql/app/live_rows.sql`: the answer as rows.
- `web/src/own/`: `columns.ts` (which column is which), `file.ts` (reading), `profile.ts` (what is in it), `analyses.ts` (options),
  `build.ts` (tables, charts and sentences), `export.ts` (files).
- `sql/own/`: every calculation. `pipeline/src/comext_pipeline/own.py` runs the same SQL in Python, for the tests.
- Screens: `GetData.tsx`, `MyFile.tsx`, `FileDrop.tsx`.

## Tests
`uv run pytest pipeline/tests/test_own.py`, `pnpm test`, `pnpm test:e2e own`, and `LIVE=1 pnpm test:e2e own -g @live` for Eurostat itself.

## To add an analysis
Add it to `analyses.ts`, write its query in `sql/own`, name it in `QUERIES` of `file.ts`, and make its blocks in `build.ts`. Test the query in
`test_own.py`.

## Open
Jonbesh decides whether the shared base, the workspace and the monthly refresh are still wanted.
