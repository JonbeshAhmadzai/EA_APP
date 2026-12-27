# Build brief v2: Comext Aluminium Trade App

**Hosted web app · personal local workspace · professional analysis views**

> **How to use this brief (for Jonbesh).** Put this file in the root of a new **private** GitHub repo as `AGENT_BUILD_BRIEF.md`. No workbooks need to go in the repo: section 6 already specifies the analysis style in full.
> - Start the **builder agent** with: *"Read AGENT_BUILD_BRIEF.md in full. You are the BUILDER. Start at Phase 0 and follow the operating rules exactly."*
> - After each phase, start a **fresh reviewer agent** (new session) with: *"Read AGENT_BUILD_BRIEF.md in full. You are the REVIEWER for Phase N. Follow the reviewer protocol exactly."*
> - Do the human checkpoints (🧑‍💼) yourself.

---

## 1. Mission

Build a professional web app for aluminium trade analysis on **Eurostat Comext** data:

- The app is **published on Render** as a free static site. Colleagues just open a link, with no installation.
- Each user's data lives **locally in their own browser**, as a personal DuckDB database saved in the browser's private file system (OPFS). Nothing personal is stored on any server.
- Everyone starts from the same **verified shared base dataset**: Parquet files in Cloudflare R2, rebuilt monthly by a Python pipeline in GitHub Actions. They can add their own ad-hoc pulls from Eurostat.
- The app has several sections (section 5.1). **Analysis is one of them.** Its reports reproduce the **style of Jonbesh's existing trade workbooks** (section 6).
- Everything runs on **free tiers only**.

## 2. Operating rules (both agents)

1. **Work one phase at a time.** The next phase starts only after the gate passes with evidence, the reviewer has APPROVED, and the human has approved where 🧑‍💼 is marked.
2. **Evidence, not claims.** Record commands, trimmed real output and PASS/FAIL in `docs/VALIDATION.md`. "Should work" counts as FAIL.
3. **Stop and ask the human** when:
   - a gate fails twice after honest fixes
   - a free-tier limit would be exceeded
   - Eurostat's structure differs from this brief
   - a browser capability turns out to be missing
   - a step can't be undone
4. **No secrets in the repo.** Commit `.env.example` only, and run a secret scan in CI. No write credentials may ever ship to the browser.
5. **No paid services and no credit-card trials.**
6. **Be polite to Eurostat:**
   - at most 2 concurrent requests
   - backoff with jitter
   - a descriptive User-Agent
   - tests use recorded responses; only `live`-marked tests call the API
7. **Small commits.** One branch per phase; merge to `main` only after reviewer approval.
8. **Write down decisions.** Any deviation goes in `docs/DECISIONS.md`.
9. **Keep CI lean.** The repo is private, so Actions minutes are limited. Cache dependencies, keep live tests out of default CI, run the scheduler monthly.
10. **Numbers rule.** Every number the app shows or exports must trace back to Eurostat data through tested SQL. Auto-generated text findings may only use numbers that are **displayed in the same view's table or chart**. No ratios, shares or growth rates the view doesn't show.

### 2.1 Builder protocol
1. Restate the phase goal and acceptance criteria in `docs/VALIDATION.md`.
2. Implement it, with tests alongside the code.
3. Run the gate and record the evidence.
4. Write `docs/handover/phase-N.md`: what was built, how to run it, its limitations, and the exact gate commands.
5. Stop.

### 2.2 Reviewer protocol
1. Use a clean checkout: fresh venv, fresh `node_modules`, and a fresh browser profile for web tests.
2. Re-run **every** gate command, plus the reviewer-only checks.
3. Review the diff, looking for:
   - secrets
   - hard-coded values
   - meaningless tests
   - logic that bypasses the shared SQL layer
   - numbers in the UI that aren't produced by tested SQL
4. Write `docs/reviews/phase-N.md` (template in section 10) with the verdict **APPROVED** or **CHANGES REQUESTED** and numbered issues. Don't fix the code yourself.

## 3. Data scope (v1)

**Source:** Comext **DS-045409** via `https://ec.europa.eu/eurostat/api/comext/dissemination`. Use the bulk files at `https://ec.europa.eu/eurostat/api/dissemination/files` only if Phase 2 shows the API can't handle the backfill.

**Product scope** (all CN8 codes, plus the HS2/HS4/HS6 aggregates Comext publishes):

| Scope | HS |
|---|---|
| Aluminium and articles | **76** (7601–7616) |
| Automotive parts (aluminium-intensive proxy) | **8708** |
| Alumina | **281820** |
| Bauxite | **2606** |

**Dimensions:**
- Reporters: the EU27_2020 aggregate plus each member state.
- Partners: all partners, plus the Extra-EU and Intra-EU aggregates. Confirm the codes in Phase 2.
- Flows: import and export.
- Indicators: value (EUR), quantity converted to tonnes, and supplementary units. Confirm codes and units in Phase 2.
- Frequency: monthly.
- Backfill: from **2018-01** to the latest month, configurable.

**Divisions** (`config/product_groups.yaml`, editable without code changes). The default follows how Jonbesh's workbooks group products. Phase 7 confirms it against the reference workbooks.

| Division | Codes |
|---|---|
| Primary | 7601 |
| Scrap | 7602 |
| Powders | 7603 |
| **Extrusions** | **7604 + 7608** |
| Wire | 7605 |
| Rolled: plates, sheets, strip | 7606 |
| Rolled: foil | 7607 |
| Tube fittings | 7609 |
| Structures | 7610 |
| Other articles | 7611–7616 |
| Automotive parts | 8708 |
| Alumina | 281820 |
| Bauxite | 2606 |

Every in-scope CN8 code maps to exactly one division, and this is tested. Note that a code can appear in several **analysis groupings** defined per view (for example, "Extrusions 7604 + 7608" alongside the 7604 and 7608 detail views). That's separate from the one-division rule.

**Out of scope for v1:** Prodcom, non-Comext tables, an AI chat box, forecasting, user accounts.

## 4. Architecture

```
┌──────────────── GitHub Actions (Python pipeline, monthly + on demand) ────────────────┐
│ Eurostat Comext API → validate → transform → reconcile → golden checks               │
│ → write partitioned Parquet + manifest.json → Cloudflare R2 (shared base, read-only)   │
└───────────────────────────────────────────────────────────────────────────────────────┘
                     │ HTTPS range reads (CORS-enabled, read-only)
                     ▼
┌──────────── User's browser (React app served by Render static site) ───────────┐
│ DuckDB-Wasm                                                                     │
│   ├─ reads shared base Parquet from R2 (only the partitions a query needs)      │
│   └─ personal workspace: opfs://workspace.duckdb                                │
│        (cached results, ad-hoc pulls, presets, notes, export history)           │
│ Analysis engine: shared, versioned SQL view definitions (same SQL as pipeline)  │
│ Ad-hoc Eurostat pulls: direct (if Comext allows CORS) or via stateless proxy    │
│ Exports: styled Excel (ExcelJS), CSV, chart PNGs                                 │
└─────────────────────────────────────────────────────────────────────────────────┘
Optional: stateless CORS proxy on a free Render web service (stores nothing; allowlisted to Comext URLs only)
```

### 4.1 Stack

**Pipeline (Python 3.12):**
- `uv`, `httpx`, `polars` or `pandas`, `pyarrow`
- `duckdb` (Python), `pandera`, `pydantic` v2
- `boto3` for R2
- `pytest`, `vcrpy`/`pytest-recording`, `ruff`, `mypy`

**Web (TypeScript):**
- React + TypeScript + Vite
- shadcn/ui + Tailwind CSS
- AG Grid Community for tables
- Apache ECharts for charts
- `@duckdb/duckdb-wasm` with OPFS
- TanStack Query and Zustand
- TanStack Router (or React Router)
- ExcelJS for Excel export
- Vitest for unit tests; Playwright (Chromium) for end-to-end, accessibility (`@axe-core/playwright`) and performance tests

**Shared:** `sql/views/*.sql`, the analysis SQL, run by both Python DuckDB (in tests) and DuckDB-Wasm (in the app).

**Proxy (only if needed):** a minimal Node or Python service that forwards GET requests to the Comext base URL only. It stores nothing and logs nothing beyond status codes.

### 4.2 Monorepo layout
```
pipeline/       Python: eurostat client, extract, transform, publish, tests
sql/views/      Shared analysis SQL (one file per view) + sql/tests fixtures
web/            React app (src/features/query, workspace, views, exports, settings)
proxy/          Optional CORS proxy
config/         settings.yaml, product_groups.yaml, views.yaml
reference/      golden_values.csv (human-provided numbers only — no workbooks)
docs/           DATA_CONTRACT.md, ANALYSIS_SPEC.md (copied from section 6, then refined), DESIGN.md, VALIDATION.md, DECISIONS.md, RUNBOOK.md, handover/, reviews/
.github/workflows/  ci.yml, refresh.yml, backfill.yml, deploy-check.yml
```

### 4.3 Shared base layout (R2)
```
base/v{schema}/fact_trade/hs2=76/year=2025/part-0.parquet
base/v{schema}/fact_trade/hs2=87/year=2025/part-0.parquet   (8708 only)
base/v{schema}/dims/products.parquet, geo.parquet, divisions.parquet
base/v{schema}/manifest.json   {data_as_of, built_at, eurostat_extracted_at, files:[{path, rows, sha256}], golden_check: "pass"}
raw/ds-045409/{yyyy}/{mm}/{batch_id}.parquet   (audit trail, not read by the app)
```
- Fact columns: `period DATE, reporter, partner, product_cn8, hs6, hs4, hs2, division, flow, value_eur BIGINT, qty_tonnes DOUBLE, supp_qty DOUBLE, flags VARCHAR`.
- Sort within files by `(reporter, product_cn8, partner, period)` for fast pruning.
- Storage budget: **8 GB** of R2's 10 GB free tier. Warn at 70%; block publishing at 90%.

### 4.4 Personal workspace (OPFS DuckDB)
- Tables: `pulls` (ad-hoc data pulled outside the base), `presets`, `notes`, `export_log`, `cache_index`, `settings`.
- A schema version is stored in the database, and migrations run on app start.
- **Back up** downloads `workspace-YYYYMMDD.duckdb`; **Restore** uploads one and validates its schema.
- A storage meter uses `navigator.storage.estimate()`. The app calls `navigator.storage.persist()` on first use.

## 5. App sections and professional quality requirements

### 5.1 App sections (left navigation)
| # | Section | Purpose |
|---|---|---|
| 1 | **Home** | "Data as of", latest refresh, quick links to saved presets and recent analyses, what's new |
| 2 | **Data explorer** | Free query builder: pick products/codes, reporters, partners, flow, measure and period, then view the results in a grid, chart them, and download CSV/Excel. Also where ad-hoc Eurostat pulls outside the shared base happen. |
| 3 | **Analysis** | Ready-made, workbook-style reports (section 6): division summaries, monthly trends, partner × product detail, CN8 breakdowns with market share, top EU destinations for a supplier, Extra vs Intra. Each one exports to styled Excel and PNG. |
| 4 | **Workspace** | The personal local database: my pulls, notes, export history, storage meter, back up and restore |
| 5 | **Presets** | Saved queries and saved analysis configurations, to open, duplicate, rename or delete |
| 6 | **Code browser** | Search CN8/HS codes and countries, with divisions and parent codes |
| 7 | **Data status** | Manifest details: data as of, last refresh, golden-check status, file sizes, revision log |
| 8 | **Help** | Short guide, glossary (CN8, Extra-EU, YTD, flags), browser requirements |

Data explorer and Analysis share the same engine and code lists, but they're separate sections. Data explorer is flexible and free-form. Analysis is curated and formatted like the workbooks. A Data explorer query can be opened as an Analysis report where the filters fit one, and an Analysis report can be opened in Data explorer to dig deeper.

### 5.2 Professional quality requirements (tested in Phases 9–12)

- **Design system:** tokens for colour, type, spacing and radius. Light and dark themes. Optional organisation branding, set in `DESIGN.md`.
- **Layout:**
  - Left navigation as in 5.1.
  - Header: "Data as of {month}" from `manifest.json`, plus a workspace storage meter.
  - In Data explorer and Analysis: a filter panel and a results area.
- **All states designed:** first run, loading skeletons, empty results, offline/cached, error states that say what to do next, and confirmations before destructive actions.
- **Trust on every number:**
  - a source badge (Shared base / My pull / Eurostat live)
  - the extraction date
  - Eurostat flags (confidential, provisional)
  - "Copy query" for reproducibility
- **Performance budgets** (Playwright plus Lighthouse in CI):
  - app shell interactive in under 2.5 s on a warm cache
  - a cached view in under 1 s
  - a first-time view from R2 in under 5 s for one division and 3 years
  - a 50k-row grid scrolls smoothly
- **Accessibility:** zero serious or critical `axe` violations; full keyboard navigation.
- **Browser support:** Chrome and Edge desktop (Chromium). Other browsers see a clear "Use Chrome or Edge for saving your workspace" notice and fall back to an in-memory session.
- **Versioning:** version in the footer, a "What's new" panel, and workspace migrations covered by tests.

## 6. Analysis section: specification

This section **is** the analysis spec. It was written from Jonbesh's existing Eurostat trade workbooks, which are **not** in the repo. Copy it to `docs/ANALYSIS_SPEC.md` in Phase 7 and refine it there. Items marked **[confirm]** are defaults the human approves in Phase 7.

### 6.1 How the workbooks are built (the style to reproduce)
- **One raw data table** (a sheet named `0` in the main workbook, plus a `Support` sheet in another) feeds **pivot tables**. Summary and report sheets are built on those pivots, using GETPIVOTDATA-style lookups.
- **Summary sheet:** one block per product group (for example Primary, Extrusions, Scrap), each block showing the **top 10 partners sorted largest to smallest, then the rest**. The block order follows the order of the presentation slides.
- **Per-country / per-product sheets**, for example "China (7604 2910)": one partner × one CN8 code, with a monthly table and a chart.
- **"charts" sheet:** a monthly block, with years stacked as blocks (a year header row followed by 12 month rows) and the **top partners as columns** (for example China → Malaysia), feeding the charts.
- **"tables" sheet:** **H1 (Jan–Jun) totals per partner**, built from that monthly block.
- **Partner × year summary tables:** columns **2023 | 2024 | 2025 | H1 2025 | H1 2026 | "25 vs 24 %"**. That is, 3 full years, a YTD-prior vs YTD-current pair, and a % change column.
- **Top 10 EU destinations for one supplier:** for example Turkish extrusions (7604 + 7608) by EU member state, with years 2024 | 2025 | 2026, plus a **separate YTD comparison block** next to it.
- **CN8 analysis:** for HS 7606 and 7607, EU27 imports from outside the EU **by CN8 code**, one block per CN8 category, focused on the latest full year and current YTD, with **market share** of the supplier countries.
- **Separate Extra-EU and Intra-EU** sheets for extrusion trade flows.
- **Product groupings used:** HS 7601, 7604, 7605, 7606, 7608 and 7610 individually, plus **Extrusions = 7604 + 7608**, plus Primary and Scrap blocks.
- **Ordering rule:** partner rows are always sorted **largest to smallest**, so the summaries re-sort automatically when data updates.
- **Insight rule:** any written finding uses **only numbers displayed** in that table or chart. No self-calculated shares or growth rates that aren't shown.

### 6.2 Global settings for every Analysis report
| Setting | Default | Notes |
|---|---|---|
| Reporter | EU27_2020 | Any EU member state can be picked |
| Partner universe | Extra-EU partners | Or Intra-EU, or all |
| Flow | Imports | Or exports |
| Measure | Tonnes **[confirm]** | Toggle to € (shown in € thousands or € m **[confirm]**) |
| Latest month | Latest month in the manifest | Drives every YTD block |
| Full years | The 3 years before the current year | For example 2023, 2024 and 2025 when the current year is 2026 |
| YTD | Jan → latest month of the current year, vs the same months of the prior year | Labelled "H1" when the latest month is June, otherwise "Jan–{Mon}" |
| % change | (current − prior) / prior, shown with 1 decimal | Shown only as a displayed column. Blank when prior = 0 or NULL |
| Top-N | 10 | Then "Rest of world" and "Total" rows |
| Number format | Thousands separator, no decimals for tonnes and €; percentages with 1 decimal | |

### 6.3 Reports

**A. Division summary** (mirrors the Summary sheet)
- One block per group, in this configurable order **[confirm]**: Primary (7601), Extrusions (7604 + 7608), Wire (7605), Rolled: plates/sheets/strip (7606), Rolled: foil (7607), Structures (7610), Scrap (7602), Alumina (281820), Bauxite (2606), Automotive parts (8708).
- Rows: the top 10 partners sorted descending on the **latest full year**, then **Rest of world**, then **Total**.
- Columns: `Y-2 | Y-1 | Y | YTD prior | YTD current | Y vs Y-1 % | YTD %`.
- Chart per block: clustered columns of the top 10 partners for the latest full year **and** the YTD pair **[confirm chart type]**.

**B. Monthly trend by partner** (mirrors the "charts" and "tables" sheets)
- Input: one product or group (for example 7604 + 7608).
- Table: year blocks from 2022 to the current year. Each block has a year header row and then up to 12 month rows. Columns are the top 5 partners by the latest full year (configurable 3–10) plus Rest of world and Total.
- Companion table: **H1 (or YTD) totals per partner per year**, built from that monthly block.
- Chart: monthly line chart per partner, continuous across years.

**C. Partner × product detail** (mirrors sheets such as "China (7604 2910)")
- Input: one partner, plus one CN8, HS4 or group.
- Table: monthly rows with value and tonnes. Average €/t is shown only if enabled as a column.
- Chart: monthly columns with a 12-month line **[confirm]**.

**D. CN8 breakdown with market share** (mirrors the 7606/7607 analysis)
- Input: one HS4 (for example 7606 or 7607).
- One block per CN8 code under it.
- Rows: the top 10 supplier countries (sorted descending on the latest full year), then Rest of world and Total.
- Columns: `Y | YTD prior | YTD current | YTD % | Share Y % | Share YTD %`. Share is the partner divided by the block total, and it's displayed as a column, so findings may quote it.
- **Watch list** of partners, always shown even outside the top 10 and marked with an icon. Default: Switzerland, Norway, UK, Bahrain, Oman **[confirm]**.
- Chart per block: 100% stacked bars of supplier shares for Y and YTD current.

**E. Top 10 EU destinations for a supplier** (mirrors the Turkish extrusions table)
- Input: one partner (for example Türkiye) and one product or group (for example Extrusions 7604 + 7608).
- Rows: EU member states as **reporters**, the top 10 descending on the latest full year, then Rest of EU and EU27 total.
- Main block columns: `Y-2 | Y-1 | Y`. A separate YTD block next to it: `YTD prior | YTD current | YTD %`.
- Chart: horizontal bars, top 10 destinations, latest full year.

**F. Extra-EU vs Intra-EU** (mirrors the EXTRA/INTRA sheets)
- Input: one product or group, one reporter.
- Two blocks with the same layout as report A: one for Extra-EU partners and one for Intra-EU partners. A third small block shows the Extra total, Intra total and grand total by year and YTD.

**G. Country focus** (built from the same parts)
- Input: one partner. Shows every division's total for that partner (rows = divisions, columns as in report A), with a link to report C for each row.

### 6.4 Coverage limits to show in the app (Help section and report footers)
- **Comext only has EU member states (and EU aggregates) as reporters.** UK, EFTA and Türkiye can't be reporters here. "UK trade flows" therefore means **EU trade with the UK as a partner**, using mirror data. Show a note wherever a user picks UK, EFTA or Türkiye. Jonbesh's other data source covers those reporters, and that data stays outside this app.
- Confidential CN8 values appear as "c" with a tooltip. They're excluded from sums, and the footer notes it.
- Every report footer shows: source (Eurostat Comext DS-045409), data as of, extraction date, flow, measure, and any watch-list or confidentiality notes.

### 6.5 Findings (optional per report)
- A "Key findings" panel generates 3–5 bullet sentences from templates. For example, "{Partner} was the largest supplier in {Y} with {value} t" or "YTD imports from {Partner} changed by {YTD %}".
- **Each number in a sentence must be a cell displayed in the report.** A test parses every number and checks it exists in the rendered table. Sentences link to the cell they quote.
- Users can edit findings, and their edits are saved in their workspace with the report.

### 6.6 Excel export of an Analysis report
- One sheet per block, with styled header rows. Number formats: tonnes and € with thousands separators, % with 1 decimal. Frozen header row and first column, and column widths set.
- Each block's chart is embedded as an image, rendered from ECharts at print resolution.
- `data` sheet: the flat rows behind the report (period, reporter, partner, CN8, HS4, division, flow, value_eur, qty_tonnes, flags). It's shaped like the workbooks' raw data sheet, so it can be pasted into existing pivot workbooks.
- `metadata` sheet: filters, data as of, source URLs, flags legend, app version.
- File name: `{Report}_{Group}_{Reporter}_{Flow}_{LatestMonth}.xlsx`, for example `Summary_Extrusions_EU27_Imports_2026-09.xlsx`.

## 7. Phases and validation gates

### Phase 0: Monorepo and tooling
**Tasks:**
- Set up the layout from 4.2.
- Python tooling: `uv`, `ruff`, `mypy`, `pytest`.
- Web tooling: Vite + React + TS, ESLint, Prettier, Vitest, Playwright.
- CI covering the lint, test and build jobs for both, plus a secret scan.

**Gate:**
1. `uv run pytest` and `pnpm -C web test` pass (smoke tests).
2. `pnpm -C web build` produces a static `dist/`.
3. CI is green on the PR. Paste the run URL.
4. The secret scan passes.

**Reviewer-only:** fresh clone; check `.env` is ignored; check git history has no secrets.

---

### Phase 1: Browser feasibility proof-of-concept  🧑‍💼
**Goal:** prove the risky browser parts before building anything else.

**Tasks:** a minimal React page (deployed as a Render **static site** preview) that:
- (a) starts DuckDB-Wasm and opens `opfs://workspace.duckdb`, writes a row, reloads, and reads it back
- (b) reads a Parquet file from an R2 bucket configured with CORS (public read-only, or a custom domain) using HTTP range requests
- (c) attempts a direct `fetch` of a tiny Comext query from the browser and reports whether CORS allows it
- (d) if (c) fails, deploys the stateless proxy on a free Render web service and repeats the fetch through it
- (e) exports a small styled `.xlsx` with ExcelJS, including an embedded ECharts PNG

**Gate:**
1. Playwright (Chromium) test: data written to OPFS survives a page reload **and** a browser context restart, using a persistent profile.
2. Parquet from R2 is read, and the network log shows range requests, not a full download, for a file over 20 MB.
3. Comext from the browser: record **direct OK** or **direct blocked + proxy OK**, with response headers as evidence.
4. The proxy (if used) rejects any URL outside the Comext base, and a test proves it.
5. The exported `.xlsx` opens with Python `openpyxl`: the header style, number format and image are present.
6. The deployed preview URL works in Chrome and Edge. Document the Firefox/Safari behaviour.

**🧑‍💼 Checkpoint:** Jonbesh opens the preview, confirms it works on his work laptop (company proxy and policies), and approves continuing.

---

### Phase 2: Data contract and Eurostat client (Python)  🧑‍💼
**Tasks:**
- `docs/DATA_CONTRACT.md` from the real DSD, code lists and constraints, covering:
  - dimensions and their order
  - product levels and aggregate codes
  - geo aggregates
  - flows, indicators and units
  - flags and confidentiality conventions
  - limits and the async threshold
  - the URLs used, for every item
- The client: sync, chunked and async routes, with retry, backoff, concurrency limit and User-Agent.
- Cassettes for tests.

**Gate:**
1. Every item in the contract is backed by real responses (with URLs).
2. Live smoke test: one tiny query returns more than 0 rows with the documented columns.
3. **Golden test:** every row of `reference/golden_values.csv` matches within ±0.5%. Golden values are Eurostat-sourced numbers only; see section 12.
4. Retry and concurrency unit tests: 429 then 200 succeeds, three 503s raise `EurostatUnavailable`, and there are never more than 2 concurrent requests.

**Reviewer-only:**
- Open 3 contract URLs independently and compare.
- Alter one golden value by 5% and confirm the test fails.

**🧑‍💼 Checkpoint:** Jonbesh approves the contract and golden results.

---

### Phase 3: Reference data and divisions
**Gate:**
1. All in-scope CN8 codes are present, with counts per scope group printed.
2. 100% of CN8 codes map to exactly one division. Unmapped or duplicate codes are listed if the test fails.
3. Parent links are consistent: CN8 → HS6 → HS4 → HS2.
4. A refresh is idempotent.

**Reviewer-only:** spot-check 10 descriptions; inject a duplicate mapping and confirm the test catches it.

---

### Phase 4: Extraction pipeline
**Tasks:**
- Route by size (sync, chunked or async).
- Write raw Parquet to `raw/` in R2 (MinIO locally).
- Resume support for partial batches.

**Gate:**
1. All three routes are tested on cassettes, and each test asserts which route was chosen.
2. Fault injection: retries, a `partial` status, and `resume` that doesn't re-fetch completed chunks (assert the call counts).
3. The raw object's row count equals the batch row count.
4. Live chunked test: one HS4 code × 12 months × EU27 × all partners completes within the time limit set in the contract.

---

### Phase 5: Transform, quality and reconciliation
**Gate:**
1. `pandera` passes on the output of every cassette. A corrupted frame fails with a readable message.
2. **Reconciliation:** CN8 values sum to the HS4 aggregate from Comext within the documented tolerance, for 7604, 7606 and 8708 on one reporter and month. Confidential lines explain any gap.
3. Unit conversion is tested with known values.
4. Confidential and missing values stay NULL with their flags. They're never turned into 0.
5. Golden values still match **after** the transform.

**Reviewer-only:** verify one random CN8 × partner × month by hand against the Eurostat data browser.

---

### Phase 6: Publish the shared base  🧑‍💼
**Tasks:**
- Partitioned Parquet and `manifest.json` (layout in 4.3), published atomically: write to a new prefix, verify it, then switch the manifest.
- A size report and a size projection for the full backfill.

**Gate:**
1. The size projection for the full scope (2018 onward) is under the **8 GB** budget. Record it in VALIDATION.md. If it's over, **stop** and propose options.
2. **Idempotency:** publishing the same month twice gives identical row counts and checksums.
3. **Atomicity:** a publish killed midway leaves the previous manifest valid, and the app still loads.
4. Manifest checksums match the files. A tampered file is detected.
5. **Partition pruning:** a DuckDB query for `hs2=76, year=2025` reads only those files. Check the EXPLAIN output or the file-access log.

**🧑‍💼 Checkpoint:** approve the size projection, then run the full backfill through `backfill.yml`.

---

### Phase 7: Analysis spec sign-off with real outputs  🧑‍💼
**Goal:** lock the analysis spec (section 6) by showing Jonbesh real outputs he can compare with his own workbooks. The workbooks never enter the repo.

**Tasks:**
1. Copy section 6 into `docs/ANALYSIS_SPEC.md`. For each report A–G, add a precise definition:
   - filters and parameters
   - row and column structure (year blocks, YTD blocks, Rest of world and Total rows)
   - sort rule and top-N
   - the exact formula of every displayed measure
   - number formats
   - chart type and series
2. Write `config/views.yaml` (report definitions, division order, watch list, defaults).
3. Run reports **A (Extrusions block)**, **D (7606)** and **E (Türkiye → EU, Extrusions)** on the real shared base with the default settings. Export each as Excel and as a PNG table/chart **sample pack** in `docs/handover/phase-7/`.
4. List every **[confirm]** item from section 6 in a single checklist, with the default value next to each.

**Gate:**
1. Every report A–G has a complete spec entry. A checklist shows no missing fields.
2. The sample pack exists, and every number in it comes from SQL run on the shared base (the commands and SQL are recorded).
3. No report contains a measure that section 6 doesn't list as a displayed column.

**🧑‍💼 Checkpoint:** Jonbesh opens the sample pack next to his own workbooks on his own machine and checks layout, ordering, periods and a few numbers. He then answers the **[confirm]** checklist. The agent updates `ANALYSIS_SPEC.md` and `views.yaml` with his answers. Any numbers he spot-checked get added to `reference/golden_values.csv` as Phase 8 fixtures.

---

### Phase 8: Shared SQL analysis engine
**Tasks:** one SQL file per view in `sql/views/`, with named parameters (latest month, products or grouping, reporter, partner set, flow, measure, top-N). A thin runner exists in Python and in TypeScript.

**Gate:**
1. **Golden reproduction:** every row of `reference/golden_values.csv`, including the numbers Jonbesh spot-checked in Phase 7, is reproduced by the relevant report SQL within ±0.5%, after accounting for documented revision dates. Layout tests confirm that rows, order, "Rest of world" / Total rows and the YTD blocks match `ANALYSIS_SPEC.md` exactly.
2. **Python ↔ Wasm parity:** each view runs in Python DuckDB and in DuckDB-Wasm (Playwright headless) on the same fixture Parquet, with identical results.
3. Edge cases: fewer than 10 partners, a partner missing in one year, confidential values, YTD at month 1 and month 12, a division with zero trade.
4. **Findings rule:** generated findings text only contains numbers present in the view output. The test parses every number in the text and checks it exists in the table.

**Reviewer-only:** change one SQL sort direction and confirm the tests fail.

---

### Phase 9: Design system and clickable prototype  🧑‍💼
**Tasks:**
- `docs/DESIGN.md` (tokens, typography, colour, chart palette, number formatting, empty, loading and error patterns).
- A clickable prototype in the real React stack, using mock data, for:
  - Home
  - Data explorer: query builder, results grid, chart, downloads
  - Analysis: the report picker and each report type A–G, with the findings panel
  - Workspace: pulls, backup/restore, storage meter
  - Presets
  - Code browser
  - Data status
  - first-run onboarding

**Gate:**
1. Storybook (or a Ladle) page for every core component, in light and dark themes.
2. Playwright screenshot set of every screen in both themes, saved to `docs/handover/phase-9/`.
3. Zero serious or critical `axe` violations on every screen.

**🧑‍💼 Checkpoint:** Jonbesh approves the screens. Changes go back into DESIGN.md before Phase 10.

---

### Phase 10: Build the web app
**Tasks:** wire the approved prototype to the real engine:
- DuckDB-Wasm reading the shared base and the OPFS workspace
- the views from Phase 8
- ad-hoc Eurostat pulls (direct or proxy) stored in `pulls`
- presets and notes
- exports (section 6)
- backup and restore
- "Data as of" from the manifest
- the source badges

**Gate (Playwright, Chromium, persistent profile):**
1. **Analysis flow:** open Analysis → Division summary, Extrusions, EU27 imports from Extra-EU → the block renders with top 10 + Rest of world + Total and the YTD columns → switch to € → export to Excel. The Excel opens in `openpyxl`, its sheets match the spec, and its totals equal the report totals.
1b. **Data explorer flow:** build a query (7606 CN8 codes, EU27, imports, 2024 to latest) → grid and chart render → download CSV and Excel → "Open as Analysis" opens report D with the same filters.
2. **Persistence:** save a preset and a note, restart the browser context, and both are still there.
3. **Backup/restore:** back up, clear site data, restore, and presets, notes and pulls are back. A corrupt backup file is rejected with a clear message.
4. **Ad-hoc pull:** pull one CN8 outside the cached range. It's stored with the "My pull" badge and the extraction date, and appears in the views.
5. **Offline:** with the network blocked after one load, cached views still render with an "Offline: cached data" notice.
6. **Performance:** the section 5 budgets are met (Lighthouse CI plus Playwright timings).
7. **Accessibility:** zero serious or critical `axe` violations; keyboard-only run of the core flow passes.
8. A grep or AST check confirms no component computes trade figures outside the SQL engine.

---

### Phase 11: Scheduler and refresh
**Tasks:**
- `refresh.yml`: runs monthly plus on manual dispatch. It refreshes the reference data, re-pulls the **last 13 months** (to pick up revisions), reconciles, runs the golden checks, publishes atomically and writes a run log into the manifest.
- `backfill.yml`: dispatch only.
- Choose the cron day after the Comext release, with the reasoning in DECISIONS.md.

**Gate:**
1. A manual dispatch succeeds (paste the run URL). The manifest updates and the app shows the new "Data as of".
2. **Revision handling:** a value altered in a test bucket is corrected by the refresh, and the change is logged.
3. **Failure path:** a failing golden check blocks publishing, the old manifest stays live, and GitHub sends a failure email.
4. The projected Actions minutes fit the private-repo free allowance.

---

### Phase 12: Deploy and professional QA  🧑‍💼
**Tasks:**
- Render static site (and the proxy, if used) via `render.yaml`.
- An R2 CORS policy restricted to the app's domain.
- Security headers (CSP allowing only the app, R2, Comext or the proxy).
- An optional access gate if Jonbesh wants the link restricted.
- Write `docs/RUNBOOK.md`.

**Gate:**
1. The production URL loads, with a cold load under 3 s on broadband (Lighthouse).
2. The full Phase 10 Playwright suite passes **against production**.
3. CSP and CORS are verified: a request from another origin to R2 is refused.
4. No credentials appear in the built JS bundle (scan `dist/`).
5. `RUNBOOK.md` covers:
   - refresh failures
   - storage budget
   - updating `views.yaml` and `product_groups.yaml`
   - restoring a user's workspace
   - rotating keys
   - releasing a new version

**🧑‍💼 Checkpoint:** Jonbesh runs his own EASTP-style analysis in production and compares it with his workbook before sharing the link with colleagues.

---

### Phase 13: Final review and handover
**Gate:**
1. All suites pass, with coverage of at least 80% on `pipeline/` and the web engine code.
2. A fresh reviewer follows the README from zero and succeeds: local pipeline run, local web dev, tests.
3. Every gate in VALIDATION.md is PASS and every review is APPROVED.
4. The README covers: purpose, the architecture diagram, local setup, data flow, free-tier limits, browser requirements, and known limitations.

## 8. Definition of done (v1)
- Colleagues open a link in Chrome or Edge with no install, and get a professional app.
- Personal presets, pulls and notes stay in their own browser, with backup and restore.
- All views reproduce the workbook analysis style, and their numbers reconcile with Eurostat and with the reference workbooks.
- Data refreshes monthly, including revisions.
- It costs €0 per month.

## 9. `docs/VALIDATION.md` template
```
## Phase N — <name>   Status: PASS | FAIL
Goal / Acceptance criteria
### Evidence (per criterion: command → trimmed output → PASS/FAIL)
### Known limitations
### Date / commit SHA
```

## 10. `docs/reviews/phase-N.md` template
```
# Review — Phase N — <name>
Environment: …   Commit: …
| # | Criterion | Builder said | Reviewer result | Evidence |
## Reviewer-only checks
## Findings (numbered, file:line)
## Verdict: APPROVED | CHANGES REQUESTED
```

## 11. Escalation format
```
BLOCKED — Phase N — <problem>
Tried: …   Options: A) …  B) …   Recommendation: …   Need from you: …
```

## 12. What the human provides
1. **Accounts (free, no card charged):** GitHub (private repo), Cloudflare R2 (one bucket, plus a write token for the pipeline only), Render (static site, and a free web service if the proxy is needed).
2. **Secrets** in GitHub repo secrets only, never in the web app: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.
3. **No workbooks in the repo.** The analysis style is fully specified in section 6. In Phase 7, Jonbesh compares the agent's sample outputs with his own workbooks on his own machine.
4. **Golden values:** `reference/golden_values.csv` with at least 10 numbers (numbers only, no files). Take them from Eurostat-sourced work or straight from the Eurostat data browser, spread across 7601, 7604, 7606, 7607, 7608, 8708, 281820 and 2606. Columns: `product,reporter,partner,flow,period,indicator,value,source_note`. Don't use figures from licensed sources (for example IHS).
5. **Optional branding:** logo, colours and fonts for `DESIGN.md`.
