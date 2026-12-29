# Validation log

## Phase 0 — Monorepo and tooling   Status: PASS (builder; awaiting review)

**Goal:** the section 4.2 layout, with working Python and web tooling and CI.

**Acceptance criteria:**
1. `uv run pytest` and `pnpm -C web test` pass.
2. `pnpm -C web build` produces a static `dist/`.
3. CI is green on the PR, with the run URL.
4. The secret scan passes.

### Evidence

Run on commit `e6166ea`, in the working tree and in a fresh `git clone` with a new venv and
`node_modules`. All nine checks exited 0 in both. Output below is from the working tree.

**1. Smoke tests — PASS**
```
$ uv run pytest
pipeline/tests/test_smoke.py .                                           [100%]
============================== 1 passed in 0.35s ===============================
$ pnpm -C web test
 Test Files  1 passed (1)
      Tests  1 passed (1)
```
Control: changing the reported version in the CLI, and the version text in `App.tsx`, made the
respective test fail.

**2. Static build — PASS**
```
$ pnpm -C web build
dist/index.html                  0.33 kB │ gzip:  0.24 kB
dist/assets/index-C40g-bkF.js  218.48 kB │ gzip: 68.42 kB
✓ built in 347ms
$ pnpm -C web test:e2e
  ✓  1 [chromium] › e2e/smoke.spec.ts › the production build renders without console errors
```

**3. CI green on the PR — PASS**

PR #1, both runs `completed` / `success` in the GitHub API:
- `78bebb8`: https://github.com/JonbeshAhmadzai/EA_APP/actions/runs/52188065266 (job times below)
- `2487e90`: https://github.com/JonbeshAhmadzai/EA_APP/actions/runs/52188402445
```
CI / python (pull_request)        Successful in 11s
CI / secret-scan (pull_request)   Successful in 6s
CI / web (pull_request)           Successful in 41s
```

**4. Secret scan — PASS locally** (the CI job is covered by criterion 3)
```
$ gitleaks git --redact --no-banner .
5 commits scanned.
no leaks found
```
Control: a random GitHub-style token committed to a throwaway clone was detected (exit 1).
`.env` is ignored; `.env.example` is not.

**Also run:** `ruff check`, `ruff format --check`, `mypy` (strict), `prettier --check` and
`eslint` — all exit 0.

### Known limitations
- The app is a placeholder page showing its name and version.

### Date / commit SHA
2026-12-28 / code `e6166ea`, CI run on `78bebb8`

## Phase 1 — Browser feasibility   Status: criteria 1–5 met; criterion 6 deferred to Phase 12 by Jonbesh

**Goal:** prove the risky browser parts before building on them.

| # | Criterion | Result |
|---|---|---|
| 1 | OPFS data survives a reload and a browser restart | **PASS** |
| 2 | Parquet over 20 MB read with range requests (R2 replaced by GitHub Pages) | **PASS** on our GitHub Pages site |
| 3 | Comext from the browser | **PASS: direct OK** |
| 4 | Proxy rejects other URLs | **Not applicable:** no proxy is needed |
| 5 | Exported `.xlsx` has its style, formats and image in `openpyxl` | **PASS** |
| 6 | Deployed preview works in Chrome and Edge; Firefox/Safari documented | **DEFERRED to Phase 12** (`docs/DECISIONS.md`, Phase 1, item 8). Not tested |

### Evidence

```
$ pnpm -C web build && pnpm -C web test:e2e
  ✓ every check passes, using only our own origin, the data host and Eurostat
file 48021344 bytes; 6 range GETs, 1408865 bytes
  ✓ Parquet is read with range requests, not a full download
  ✓ workspace data survives a reload and a browser restart
  ✓ a second tab reports that the workspace is in use and leaves it intact
{'header': ['Partner', 'Tonnes', 'Change %'], 'header_bold': True, 'header_fill': 'FF1F3A5F',
 'tonnes_format': '#,##0', 'percent_format': '0.0%', 'frozen_at': 'B2', 'image_formats': ['png']}
  ✓ the exported workbook opens in openpyxl with styles, formats and image
  5 passed
```

**2.** The stand-in is `web/e2e/range-server.ts`: another origin, with CORS, logging each request.
It ignores
ranges on `HEAD`, as GitHub Pages does. The query read 2.9% of the file.

The same settings were also tried in Chromium on a public file on GitHub Pages
(`vega.github.io/vega-datasets/data/flights-3m.parquet`):
```
HEAD 200 13485188
GET 206 bytes 0-0/13493022
HEAD 200 13493022
GET 206 bytes 13484032-13493021/13493022
{"n":3000000} GET bytes 8991 of 13493022
```
Then on our own site, with the production build served locally and
`VITE_RANGE_TEST_URL=https://jonbeshahmadzai.github.io/EA_APP/range-test.parquet`:
```
HEAD 200 30395527
GET 206 bytes 0-0/48021344
HEAD 200 48021344
GET 206 bytes 48005120-48021343/48021344
GET 206 bytes 0-16383/48021344
GET 206 bytes 16384-81919/48021344
GET 206 bytes 81920-344063/48021344
GET 206 bytes 344064-1392639/48021344
PASS Read part of a large data file: Read 1,000 matching rows in 2449 ms
6 GETs, 1408865 bytes of 48021344
```
The first `HEAD` reports the compressed size. DuckDB takes the size from the second.

**3.** `LIVE=1 pnpm -C web test:e2e --grep @live` calls Eurostat from Chromium with no proxy. Headers
on 2026-12-28 for the query in `web/src/feasibility/config.ts`:
```
HTTP/1.1 200 OK
Access-Control-Allow-Headers: Content-Type, Accept, X-Requested-With
Access-Control-Allow-Methods: GET
Access-Control-Allow-Origin: *
```

### Known limitations
- A workspace can be open in one tab only. A second tab shows a raw browser error for now; the app
  needs a clear message (Phases 9 and 10).
- In the test browser, persistent storage was not granted, so the browser could in principle evict
  the workspace. Backups matter.
- DuckDB is about 34 MB, or 7.8 MB compressed, on the first visit. This counts against the 3 s
  cold-load budget in Phase 12.
- Not tested: Edge, Firefox, Safari, and any company network.
- The CORS result (criterion 3) rests on the `@live` test, which is not in CI.

**Checked by Jonbesh** in Chrome 151 on Linux, 2026-12-28, on a local build using the real data
host: all four checks passed, an earlier visit was found, and the range read took 678 ms.

### Date / commit SHA
2026-12-28 / reviewed at `376610f`. CI: https://github.com/JonbeshAhmadzai/EA_APP/actions/runs/52197761272

## Phase 2 — Data contract and Eurostat client   Status: criteria 1, 2 and 4 met; criterion 3 met in Phase 7

**Goal:** record how Comext really behaves, and a client that handles it politely.

| # | Criterion | Result |
|---|---|---|
| 1 | Every contract item is backed by real responses, with URLs | **PASS**, `docs/DATA_CONTRACT.md` |
| 2 | A live tiny query returns rows with the documented columns | **PASS** |
| 3 | Every golden value matches within 0.5% | **PASS in Phase 7,** with values chosen by Claude from Eurostat's bulk files. Not a comparison with Jonbesh's workbooks |
| 4 | Retry and concurrency unit tests | **PASS** |

### Evidence

```
$ uv run pytest -q
33 passed, 2 deselected
$ uv run pytest -q -s -m live -k smoke
│ 2025-01-01 ┆ EU27_2020 ┆ TR ┆ 7604 ┆ 1 ┆ VALUE_IN_EUROS ┆ 7.8149322e7 ┆ 2026-12-16 11:00:00 │
1 passed
```
`ruff` and strict `mypy` pass.

**4.** In `pipeline/tests/test_client.py`: `test_429_then_200_succeeds`,
`test_three_503s_raise_unavailable` and `test_never_more_than_two_requests_at_once` (eight callers,
peak of two).

**3, substitute check.** `pipeline/scripts/compare_with_bulk.py` compares the client with
Eurostat's monthly bulk files, a separate download of more detailed records. It covers all 28
reporters, all partners, both flows and 20 product groups (every heading of chapter 76, `76XX`, 8708,
2606 and 281820).
```
2024-06 QUANTITY_IN_100KG: 30429 figures, 30429 in both, 30429 equal, 0 outside 0.5%, largest difference 0.00
2024-06 VALUE_IN_EUROS: 30429 figures, 30429 in both, 21478 equal, 330 outside 0.5%, largest difference 9.52
2025-03 QUANTITY_IN_100KG: 31055 figures, 31054 in both, 31055 equal, 0 outside 0.5%, largest difference 0.00
2025-03 VALUE_IN_EUROS: 31055 figures, 31054 in both, 21986 equal, 380 outside 0.5%, largest difference 8.59
```
No value differs by more than 9.52 EUR. Bulk values have decimals and API values are whole euros, so
sums of many records differ slightly. The figures outside 0.5% are therefore all below about 1,900
EUR. One figure is in only one source. It is at
most 8.59 EUR and less than 1 kg.

This tests fetching, parsing and aggregation. It does not cover CN8 codes, supplementary quantities,
the Extra-EU and Intra-EU totals, or the conversion to tonnes, which has a unit test. Both sources are Eurostat, so it does not test
agreement with Jonbesh's workbooks. The golden values remain necessary.

Real answers are recorded for a direct request, a rejection, an empty result and a queued job.

### Known limitations
- The chunked route is tested with simulated answers only. Phase 4 adds a recorded one.

## Phase 3 — Reference data and divisions   Status: PASS

**Goal:** complete product, geography and division tables, with every code in one division.

| # | Criterion | Result |
|---|---|---|
| 1 | All CN8 codes in scope present, with counts per group | **PASS** |
| 2 | Every CN8 code in exactly one division; problem codes are listed | **PASS** |
| 3 | Parent links are consistent | **PASS** |
| 4 | A refresh is idempotent | **PASS**, offline and live |

### Evidence

```
$ uv run pytest -q
50 passed, 2 deselected
```
The tests are in `pipeline/tests/test_reference.py`. They use Eurostat's real structure files,
trimmed to our scope by `pipeline/scripts/make_structure_fixtures.py`.

**1.** 8-character codes from live data. "Used" means EU27 trade since 2018-01.

| Scope | CN8 | Residual | Used |
|---|---|---|---|
| 76 | 113 | 55 | 106 |
| 8708 | 77 | 19 | 64 |
| 281820 | 1 | 1 | 2 |
| 2606 | 1 | 2 | 2 |

**2.** `test_mapping_errors_list_the_codes` checks that unmapped and duplicate codes are named.

**4.** Two live refreshes in a row, SHA-256 (first 12 characters):
```
{'divisions.parquet': 'ef8a9a924114', 'geo.parquet': '7859254c4083', 'products.parquet': 'f59b346a73e5'}
{'divisions.parquet': 'ef8a9a924114', 'geo.parquet': '7859254c4083', 'products.parquet': 'f59b346a73e5'}
```

Geography: 259 countries and territories (27 of them EU members), 10 "unspecified" codes and 10
totals.

### Known limitations
- The partner list includes historic and very small territories. Many have no trade in scope.
- Some Eurostat descriptions join several versions of a name with years. They are kept as published.

### Date / commit SHA
2026-12-28 / reviewed and approved at `707dd9d`. The review findings were fixed afterwards.

## Phase 4 — Extraction pipeline   Status: PASS (builder and reviewer)

**Goal:** download any part of the scope politely, and resume after a failure.

| # | Criterion | Result |
|---|---|---|
| 1 | All three routes tested on recorded responses, asserting the route | **PASS** |
| 2 | Retries, `partial` status, and a resume that doesn't repeat finished chunks | **PASS** |
| 3 | Raw row count equals batch row count | **PASS** |
| 4 | Live chunked download within the time limit | **PASS**, 23 seconds of 900 |

### Evidence

```
$ uv run pytest -q
73 passed, 3 deselected
```
In `pipeline/tests/test_extract.py`:
- **1.** `test_sync_route`, `test_async_route` and `test_chunked_route`. The last one lowers the cell
  limits, so that a small real request has to be split.
- **2.** `test_partial_batch_resumes_without_refetching` counts calls: after one reporter fails, the
  resume makes two calls, both for that reporter. `test_stops_asking_when_eurostat_is_down` and
  `test_rejected_request_stops_the_batch` check that a batch gives up early. Retries are tested in
  `test_client.py`.
  After the first review, these were added:
  - `test_interruption_stops_requests_and_keeps_finished_chunks`: Ctrl-C and a full disk both stop
    further requests, and the resume fetches only the unfinished chunks.
  - `test_cancel_ends_a_long_wait`: an interruption also ends the wait for a queued Eurostat job.
  - `test_damaged_chunks_are_downloaded_again`: missing, empty, too-short and corrupt chunk files.
  - `test_a_batch_cannot_run_twice_at_once`.
- **3.** Checked in each route test. The pipeline also refuses to write a raw file with repeated rows
  (`test_repeated_rows_are_refused`) or missing rows (`test_raw_file_with_missing_rows_is_refused`).

**4.** Heading 7604 at 8-character level, 2024-01 to 2024-12, all 28 reporters, all partners, both
flows, three indicators:
```
$ uv run pytest -q -s -m live -k chunked
complete 2 chunks 212370 rows
1 passed, 62 deselected in 22.10s
```
The test now also fails if the download exceeds the time limit. Repeated after the review fixes, it
passed in 3 seconds with the same 212,370 rows. Eurostat probably answered that one from its cache,
so the first run is the better guide to speed.

**Kill and resume, live** (run on commit `8eda7d3`, before the review fixes). `extract 2025-03 2025-03` (the full scope: 28 reporters, 370 product codes
from HS2 to CN8) was stopped with `kill -9` after 10 of 56 chunks. A first resume was also stopped,
at 12. The second resume finished:
```
chunk files before resume: 12
Batch 2025-03_2025-03_20261228T021848: complete, 56/56 chunks
resume exit 0 in 332s
finished before: 12; still untouched at the end: 12
rows 674390 674390 identical: True
```
"Untouched" compares each file's inode and modification time. "Identical" compares every row with a
separate download of the same month, split into 4 chunks instead of 56.

**Time per request.** Eurostat's waiting time depends little on the number of months:

| Request, full product list | Months | Rows | Time |
|---|---|---|---|
| Full scope, 4 chunks | 1 | 674,390 | 7 min 39 s |
| Full scope, 56 chunks | 1 | 674,390 | about 8 min |
| Germany, imports, 1 chunk | 12 | 206,656 | 38 s |

`extract` therefore uses one query per reporter and flow, over as many months as fit. The backfill
would be 504 requests of one year. At 38 s each, two at a time, that is about 2.7 hours. This is an
estimate from a single timing.

### Known limitations
- The full backfill has not been run. That is Phase 6.
- One month of raw data is 2.1 MB.

### Date / commit SHA
2026-12-28 / first reviewed at `8eda7d3`; approved at `c0dd77f`.
Findings 6 and 7 of the re-review were fixed after the approval.

---

## Phase 5 — Transform, quality and reconciliation   Status: criteria 1–4 met (builder and reviewer); criterion 5 met in Phase 7

**Goal:** turn raw data into the fact table, and prove that nothing was lost, doubled or invented.

| # | Criterion | Result |
|---|---|---|
| 1 | Table checks pass on every cassette, and a corrupted table fails readably | **PASS** |
| 2 | CN8 adds up to the published HS4 for 7604, 7606 and 8708, hidden lines explaining any gap | **PASS**, exactly |
| 3 | Unit conversion tested with known values | **PASS** |
| 4 | Missing values stay NULL, never 0 | **PASS**. Flags are our own: Eurostat publishes none |
| 5 | Golden values match after the transform | **PASS in Phase 7,** where every publish runs this check |

### Evidence

```
$ uv run pytest -q
131 passed, 3 deselected
```
All in `pipeline/tests/test_transform.py`.

**1.** `test_every_recorded_answer_is_valid` finds every recorded answer by itself. The HS4-only
recordings give an empty fact table, so for them it mainly tests the raw table. Example of a failure message:
```
The fact table is not valid:
  value_eur: greater_than_or_equal_to(0). 1 found, such as ['-7']
```

**2.** `test_cn8_codes_add_up_to_the_published_headings` uses a recorded answer: Bulgaria, imports,
2025-03, all partners. The residual codes are the whole gap:

| Heading | Gap without residual codes, EUR | With them |
|---|---|---|
| 7604 | 190 | 0 |
| 7606 | 409 | 0 |
| 8708 | 56,014 | 0 |

**3 and 4.** `test_units_are_converted` and `test_missing_stays_null_and_zero_stays_zero`.

**The full scope of 2025-03** (28 reporters, all partners and codes, 674,390 raw rows), in 2 seconds:
```
$ uv run python -m comext_pipeline transform 2025-03_2025-03_20261228T020559
products: 223732 totals match
partners: 22622 totals match
members: 35753 totals match
data/facts/2025-03_2025-03_20261228T020559.parquet: 127008 rows
```

**The full scope of 2019-06,** when all hidden chapter 76 trade was under `76XXXXXX`:
```
products: 202188 totals match
partners: 20501 totals match
members: 32839 totals match
data/facts/2019-06_2019-06_20261228T030526.parquet: 112335 rows
```

**Against Eurostat's bulk file,** a separate download channel, at CN8 x partner x reporter level:
```
$ uv run python pipeline/scripts/compare_facts_with_bulk.py FACTS full_202503.dat
lines: 109562
only_in_facts: 3
only_in_bulk: 0
largest_eur: 0.5
largest_tonnes: 1.4551915228366852e-11
```
The bulk file has cents, so half a euro is rounding. The three extra lines are figures of 0.

**Do the tests notice broken code?** Each of these changes, made in a scratch copy, fails at least one
test: turning NULL into 0, keeping partner totals, skipping the tonnes conversion, dropping residual codes,
allowing duplicates, never raising, accepting an empty check, skipping the member check, and accepting a
missing total of 0.

### Known limitations
- Reconciliation needs the full scope. A batch without all member states fails check 3.
- Criterion 5 won't run by itself once `golden_values.csv` is filled: Phase 7 must connect
  `check_golden_facts` to the published data.
- Memory use was only tried on one month at a time. Phase 6 must process the backfill in parts.
- A batch that includes the partial latest month is refused (`docs/DATA_CONTRACT.md`, section 7).

### Date / commit SHA
2026-12-28 / approved at `0045dee`. The completeness check and more tests were added after the approval,
for the review's findings.

---

## Phase 6 — Publish the shared base   Status: PASS (builder and reviewer)

**Goal:** put the checked data online, so that a failed or interrupted update can never break the app.

### Size projection, made before the full download

| Month | Rows | Published size | 105 months (2018-01 to 2026-09) |
|---|---|---|---|
| 2019-06 | 112,335 | 0.90 MB | 95 MB |
| 2025-03 | 127,008 | 1.01 MB | 106 MB |

About 100 MB, or 10% of the 1 GB limit. Approved on 2026-12-28 by the builder, to whom Jonbesh had delegated
this decision.

### Gate

| # | Criterion | Result |
|---|---|---|
| 1 | Size projection within budget | **PASS**, 95.1 MB in reality, limit 1 GB on GitHub Pages |
| 2 | Publishing the same months twice gives identical files | **PASS** |
| 3 | A publish killed midway leaves the previous base valid | **PASS** for the base. There is no app yet to load it |
| 4 | Checksums match, and tampering is detected | **PASS** |
| 5 | A query for `hs2=76, year=2025` reads only those files | **PASS**, 1 of 36 |

### Evidence

**Full download,** one batch per year, 2018-01 to 2026-09: 9 batches, 504 of 504 chunks, 2 hours, no
resume needed. Then `transform` on each, all exit 0. Summed over the nine years:
```
products: 22288630 totals match
partners:  2253405 totals match
members:   3583652 totals match
rows:     12504390
```

**A second month against Eurostat's bulk file** (2024-06, `compare_facts_with_bulk.py`):
```
lines: 107130
only_in_facts: 0
only_in_bulk: 0
largest_eur: 0.5
largest_tonnes: 2.9103830456733704e-11
```

**Published twice.** SHA-256 of every file compared: only `manifest.json` differs, because it holds the build time.
```
$ uv run python -m comext_pipeline publish <the nine batches>
2018-01 to 2026-09: 12504390 rows in 39 files, 95.1 MB
```

**Killed midway,** on a copy of the real base with changed 2024 figures, `kill -9` after 0.6 to 2.1 seconds:
the manifest was the old one all six times and `verify` passed, also when 2 or 3 new files were already
written. `test_interrupted_publish_leaves_the_previous_base` stops at every single write.

**Tampered,** one byte changed in the same copy:
```
fact_trade/hs2=76/year=2025/part-e7c1a1ed7654e5e6.parquet doesn't match its checksum in the manifest
```

**Pruning,** `EXPLAIN ANALYZE` in DuckDB on the real base:
```
File Filters: (hs2 = 76)(year = 2025)
Scanning Files: 1/36
```

**Online,** after `deploy_pages.sh`. Every file was downloaded again and compared with the manifest:
```
$ uv run python -m comext_pipeline verify https://jonbeshahmadzai.github.io/EA_APP/base/v1
2018-01 to 2026-09: 12504390 rows in 39 files, 95.1 MB
```
A range request from another origin returns `206` with `access-control-allow-origin: *`.

**After the review:** all seven findings are fixed (`docs/reviews/phase-6.md`). The base was published again
because the manifest has a new field. All 39 data files are the same as before. 202 tests pass, and 19
deliberate breaks from the review's list each fail a test.

### Known limitations
- `golden_check` is `not run` until Phase 7.
- The raw files exist only on Jonbesh's computer until Phase 11 (`docs/DECISIONS.md`, Phase 6).
- The live base has not been read from a browser yet. Phase 2 tested that with a file on the same host.

### Date / commit SHA
2026-12-28 / approved at `ca46f79`. The re-check's findings 8 to 11 are handled in Phase 7.

---

## Phase 7 — Analysis spec with real outputs   Status: criteria 1–3 met (builder and reviewer); comparison with Jonbesh's workbooks not done

**Goal:** fix exactly what every report shows, and prove it with real samples.

### Gate

| # | Criterion | Result |
|---|---|---|
| 1 | Every report A to G is completely specified | **PASS** |
| 2 | The sample pack exists, and every number comes from SQL on the shared base | **PASS** |
| 3 | No report has a measure that section 6 doesn't list | **PASS** |
| 4 | Jonbesh compares the pack with their workbooks and answers the **[confirm]** list | **DELEGATED** to Claude on 2026-12-28. Nobody has compared the pack with the workbooks |

### Evidence

**Specification.** `test_every_report_is_fully_specified` checks for each report that all nine parts are there:
question, inputs, filters, rows, columns, sort and top N, number format, chart, SQL. It also checks that
`config/views.yaml`, the specification and the columns named in section 6.3 of the brief are the same.
`test_settings_are_those_of_the_specification` does this for the defaults, units, watch list and charts.

**Sample pack,** built from the live base:
```
$ uv run python pipeline/scripts/sample_pack.py
Summary_Extrusions_EU27_Imports_2026-09: 1 blocks, 12198 data rows
CN8_7606_EU27_Imports_2026-09: 15 blocks, 5507 data rows
Destinations_Extrusions_TR_EU27_Imports_2026-09: 1 blocks, 6140 data rows
```
The `metadata` sheet of each file holds the SQL and the parameters.

**Checked without our SQL.** A separate script calculated every number in the three Excel files again, from
the raw downloads instead of the published base. It took the totals from Eurostat's own Extra-EU and EU27 figures,
and also compared the order of the partners:
```
1375 numbers compared 0 different
```

**Golden values.** 18 values from Eurostat's bulk files, covering 7601, 7602, 7604 to 7608, 7610, 8708, 281820 and
2606. All 18 match the shared base (`golden_check: "pass"` in the live manifest), and the live Eurostat API:
```
$ uv run pytest -m live pipeline/tests/test_golden.py
1 passed, 8 deselected
```

**Do the tests notice broken SQL?** 35 deliberate breaks, such as a reversed sort, a wrong period or another
default, each fail a test. They include most of the ones that the review found to pass. The re-check names a few that
still pass (finding 9 in `docs/reviews/phase-7.md`).

**After the review,** all seven findings are fixed. The pack was built again: two charts of report D now name
Bahrain and Oman, and the footers of reports A and D are complete. Report E still lacks the note on confidential
trade, which concerns 0.3 t in 2025. The displayed numbers are the same.

**From the Phase 6 re-check:** findings 8 to 11 are fixed and tested.

### Known limitations
- The pack has not been compared with Jonbesh's workbooks. If their numbers differ, the cause may be a
  definition, or a later revision by Eurostat.
- Reports B, C and G are specified but not built. That is Phase 8.
- The golden values cover two months, 2024-06 and 2025-03.

### Date / commit SHA
2026-12-28 / approved at `26a6fa1`. The re-check's findings 8 and 9 are handled in Phase 8.

---

## Phase 8 — Shared SQL analysis engine   Status: APPROVED

**Goal:** calculate all seven reports with one set of queries, with the same result in Python and in the browser.

### Gate

| # | Criterion | Result |
|---|---|---|
| 1 | Report SQL reproduces every golden value within 0.5%, and layouts match the specification | **PASS** for 17 of 18. No report shows the measure of the last one (`docs/DECISIONS.md`) |
| 2 | Python and DuckDB-Wasm give identical results | **PASS**, 20 cases, no tolerance |
| 3 | Edge cases | **PASS** |
| 4 | Findings only contain numbers that the report shows | **PASS** |

### Evidence

**Golden values.** `test_reports_reproduce_the_golden_values` gets each value out of report B (a trade area) or
report C (one partner).

**Layouts.** The tests on small tables compare whole rows with the rules in `docs/ANALYSIS_SPEC.md`: order, ties, rest and total,
year-to-date, headers.

**Same result in the browser,** from Playwright with headless Chromium and the same Parquet files:
```
$ pnpm test:e2e
DuckDB v1.4.3 in the browser, 20 cases
  ✓  every query gives the same rows in Python and in the browser
  ✓  headers are the same in Python and in the browser
275 numbers checked
  ✓  findings only say what the cells they refer to show
```

**Edge cases,** in `pipeline/tests/test_analysis.py` and `sql/tests/cases.json`:
- fewer partners than the top 10, or none
- a partner without trade in one year, and new partners
- hidden products (`XX` codes) and hidden partners, and missing values
- latest month January, June and December
- divisions and products without trade

**Against the raw downloads.** A separate script calculated reports B, C, F and G again for imports and exports, in tonnes and
euros, without our SQL:
```
8074 compared 0 different
```

**Do the tests notice broken SQL?** 36 deliberate breaks in the seven queries, including reversed sorts, each fail a
test. Together with the 35 of Phase 7, this covers the gaps in SQL that the Phase 7 review listed (finding 9).

**From the Phase 7 re-check:** report E in the sample pack now has the note on confidential trade.

**After the review** (`docs/reviews/phase-8.md`). The review found the calculations right and some sentences false.
All five findings are fixed:
- 1 to 3: the sentences were rewritten. The rules are in `docs/ANALYSIS_SPEC.md`, "Findings".
- 4: the browser test now compares every number with the exact cell its sentence refers to, and checks the period, the name,
  the direction of trade, and that a "largest" really is. The count fell from 663 because it no longer counts years.
  26 deliberate breaks in `findings.ts` each fail a unit test.
- 5: new SQL tests. 36 breaks, which include those that the review listed, each fail a test.

### Known limitations
- Only Chromium was tested. Edge, Firefox and Safari follow in Phase 12.
- The app doesn't show the reports yet. That is Phase 10.
- The sample pack script still has no tests of its own. The app replaces it, and needs tests for the choice of partners in
  the share chart and for the notes.

### Date / commit SHA
2026-12-28 / approved at `ff0dcb5`. The re-check's findings 6 to 8 are handled in Phase 9.

---

## Phase 9 — Design system and clickable prototype   Status: APPROVED

**Goal:** show how the whole app will look and work, before it is connected to the data.

### Gate

| # | Criterion | Result |
|---|---|---|
| 1 | A gallery page for every core component, in light and dark | **PASS**, 15 pages |
| 2 | Pictures of every screen in both themes, in `docs/handover/phase-9/` | **PASS**, 48 pictures: 15 screens and 9 states |
| 3 | No serious or critical `axe` violations on any screen | **PASS**, also for every state and gallery page |

### Evidence

```
$ pnpm test:e2e
  ✓  every screen is accessible, light
  ✓  every state is accessible, light
  ✓  every screen is accessible, dark
  ✓  every state is accessible, dark
  ✓  the prototype can be clicked through
  ✓  the core flow works with the keyboard alone
  ✓  from a country to one of its products
  ✓  extracting asks first, and says where the figures come from
  ✓  component gallery › every component is accessible, light
  ✓  component gallery › every component is accessible, dark
  ✓  results always say which query they answer, and presets keep theirs
  ✓  every report shows the figures of its flow and measure, with its notes
  ✓  no report cuts off a column on a computer screen
  ✓  the keyboard keeps its place after dialogs and editing
  22 passed (at `e76fa36`; seven later tests make it 29)
```
The other eight are those of Phases 1 and 8. `SCREENSHOTS=1 pnpm test:e2e` renews the pictures.

**Does the accessibility check notice problems?** With a lighter grey for secondary text, it fails with `color-contrast`.

**What the tests found:** a saved preset forgot its settings. Fixed.

**From the Phase 8 re-check:** findings 6 and 8 are fixed. Each of the three code changes that finding 8 describes now fails a
test. Finding 7 is decided in `docs/DECISIONS.md`.

**After the review** (`docs/reviews/phase-9.md`). The review recalculated 15,055 table values on the rendered pages: 0 different.
All eight findings are fixed:
- 1: Data explorer says which query its results answer, and presets keep their query.
- 2: below 1440 px, the findings move below the table. A test checks every report at 1280 and 1440 px.
- 3: the results grid has a gallery page.
- 4: the focus returns to the button that opened a dialog or an edit.
- 5: `build.test.ts` and `query.test.ts` check every report with invented rows. Nine deliberate breaks each fail a test.
- 6: Home shows what was opened recently, report B can show 3 to 10 partners, and the settings move along between Data
  explorer and the reports.
- 7 and 8: the wording and the colour of 2025.

**After Jonbesh's first looks:** the app uses the organisation's colours, and looks like a desktop app (`docs/DESIGN.md`): sections
on the left, a search, a status line, a dashboard as Home, and tables next to their charts. New tests compare the figures on Home
with the stored rows for both flows and measures, and try the search and the tabs. All 29 browser tests and 41 unit tests pass,
and the pictures are renewed. On 2026-12-28, Jonbesh asked for this last change "and then
continue", which is taken as the approval of the design.

### Known limitations
- Only flow and measure change the figures. Files, backups and extraction from Eurostat only show a message.
- Presets, notes and edited sentences are lost when the page closes. Phase 10 saves them.
- `axe` finds only part of all accessibility problems. Nobody has tried a screen reader.
- Designed for computers, not phones.

### Date / commit SHA
2026-12-28 / the reviewer approved `e76fa36`, and the new look at `0362291`. Findings 9 to 13, 26 and 27 are handled at the start of
Phase 10.

## Phase 10 — Web app   Status: APPROVED

**Goal:** connect the approved design to the real figures, and keep people's own work in their browser.

### Gate

All tests use the production build in Chromium.

| # | Criterion | Result |
|---|---|---|
| 1 | Analysis: extrusions, EU27 imports from outside the EU, top 10 with rest and total, then €, then Excel | **PASS.** `openpyxl` compares 84 figures with Python. The 12,198 rows of the sheet `data` add up to the same totals |
| 1b | Data explorer: 7606, EU27 imports, 2024 to the latest month, table, chart, CSV, Excel, and open as report D | **PASS.** 8,572 rows, the same in both files |
| 2 | A preset and a note are there after a restart of the browser | **PASS**, also an edited sentence |
| 3 | Backup, clear the site data, restore. A damaged file is refused | **PASS.** Four damaged files change nothing |
| 4 | Extract a code outside the shared base | **PASS.** "My pull" with its date, and used by report C from 2016 |
| 5 | Without a connection | **PASS.** The test stops the server of the app too |
| 6 | Performance budgets | **PASS**, see below |
| 7 | No serious or critical `axe` violations, and the main flow with the keyboard | **PASS**, 15 screens and 10 states in both themes, and 3 more states in one |
| 8 | No calculation of trade figures in components | **PASS**, by the lint rule `app/no-figures`, which reads the types |

### Evidence

```
$ pnpm -C web test:e2e          (one test at a time, 2026-12-28)
  39 passed, then the memory limit that Claude had set for the run (1.8 GB) stopped it in test 40
$ the other four on their own
  ✓  a second tab leaves the workspace alone, and says so
  ✓  the app opens and shows figures within the budgets
  ✓  a table of 50,000 rows scrolls smoothly
  ✓  Lighthouse finds the app fast and accessible
$ LIVE=1 pnpm exec playwright test -g @live
  ✓  directly from Eurostat › an extract      access-control-allow-origin: *
$ pnpm -C web test              64 passed (57 before the review)
$ uv run pytest                 all passed
```

**Performance.** The tests serve the figures from the same computer. The last column is from this computer with the live base.

| Budget | Test | Live base |
|---|---|---|
| App opens again: 2.5 s | 0.5 s | not measured |
| Other settings on loaded files: 1 s | 0.3 to 0.4 s | 0.4 s |
| First report, one division: 5 s | 3.9 s | 4.0 s |
| 50,000 rows scroll smoothly | 51,947 rows: 17 ms per picture, 95% within 27 ms | – |

These figures were measured before the review. After it, with the laptop on battery, the first load **missed the 5 s budget** there:
8.7 s in the last runs from Vite's preview server, and 4.6 to 5.0 s from a plain server. The build before the review was equally slow in a
comparison side by side, so the fixes are not the cause. The battery is the likely cause, but this is not proven, and why the preview
server is slower than the plain one is not explained. The budget stays at 5 s, and GitHub's run of `c5d43cc` met it. The work laptop
must show it in Phase 12: the margin is thin on a slow computer.

Home needs 5.6 to 6.5 s for its first figures in an empty browser: it shows all ten product groups. Lighthouse gives 100 for
performance, accessibility and best practices. Its times (0.2 s) are for the first screen, before the figures.

**What the tests found, all fixed:**
- On a server that sends `Vary: Origin`, the app didn't open without a connection.
- A backup file that is cut off stopped the database without a message. Its length is now checked first.
- "Start with an empty workspace" didn't remove the damaged file.
- A saved extract opened with the wrong query.
- Enter in "Save as preset" closed the dialog without saving.
- After a click in a list, typing no longer searched.

**From Phase 9:** findings 9 to 13, 26 and 27 of the review are handled, except the last month with trade for countries, which comes
with Phase 11.

**After the review** (`docs/reviews/phase-10.md`). The review compared 8,263 figures in tables and 2,563 cells in Excel files with
its own SQL: 0 different. All ten findings are handled:
- 1: "Back up" works in every tab and browser. A test makes two backups in a second tab and restores one in the first.
- 2: months newer than the shared base come with a warning (`docs/DECISIONS.md`, 5).
- 3: the badge, the footer and the files name the newest extracts for the months, products and partners of the query, and no others.
- 4, 5, 6: a long session no longer leaves a report loading, an extract in the address must cover the query, and "Copy query" says
  when there is nothing to copy.
- 7: files of the version before stay available to open tabs, and a page that can't be opened offers to reload. The new test
  fails without this.
- 8: an edited sentence is only used next to the figures that it is about.
- 9: the lint rule also refuses `Math.hypot`, `BigInt`, larger whole numbers, and `sum(` or `avg(` in text. `Math.max` stays allowed.
- 10: "Stop" is off while an extract is saved, unknown partners no longer become all partners, `render.yaml` sends every
  address to the app, and two texts are corrected.

**After the re-check:** the reviewer approved `c5d43cc`, with four small findings. Three are fixed:
- 11: without a connection, the newest version of the app opens. The test fails without the fix.
- 12: an extract that newer ones have fully replaced is no longer named.
- 14: the warning about new months no longer says that every total is too low, and saving a sentence without a change keeps the
  earlier version.

### Known limitations
- Some figures of the browser tests are invented (`docs/DECISIONS.md`). The queries are compared with real figures only.
- An extract may no longer count as complete when Eurostat adds a product code (finding 13). Fixed in Phase 11.
- Two tabs with the app use a lot of memory. On a computer with 8 GB, keep it open in one.
- Only Chromium on Linux was tried. Edge, Windows and the work laptop come in Phase 12.
- Nobody has tried a screen reader.
- Eurostat's answer to a very large extract was not tried live, only a small one.

### Date / commit SHA
2026-12-28 / approved at `c5d43cc`. The fixes after it are in the last commit of `phase-10-web-app`.

---

## Phase 11 — Scheduler and refresh   Status: APPROVED

**Goal:** new months and Eurostat's corrections arrive every month without anybody's work, and wrong figures never go online.

### Gate

| # | Criterion | Result |
|---|---|---|
| 1 | A run started by hand succeeds, the manifest updates, and the app shows it | **PASS**, started with a tag instead of the button (`docs/DECISIONS.md`, Phase 11). "Data as of" stays September 2026: Eurostat has no newer complete month |
| 2 | A value altered in a test copy is corrected by the refresh, and logged | **PASS** |
| 3 | A failing golden check blocks publishing, and the old manifest stays | **PASS.** Whether GitHub's email arrives can only be seen by Jonbesh: **open** |
| 4 | The minutes fit the free allowance of a private repository | **PASS**, see below |

### Evidence

**1. A real refresh:** <https://github.com/JonbeshAhmadzai/EA_APP/actions/runs/52368947196>, 57 minutes, 53 of them for Eurostat's answers and the
checks. It downloaded 2025-09 to 2026-09 again, published, and compared the live site with the manifest. The live `manifest.json`
then had `built_at` 2026-12-28T20:24:04Z and a second entry in `history`. Eurostat had corrected nothing since the morning. The app,
opened with the live base, shows both refreshes in Data status.

**2. Corrections.** In a copy of the real base, the EU27's imports of 76042910 from Turkey in 2026-03 were changed from 1,772,900 to 1 euro,
with a manifest that fits. Publishing the real download of 2026 again gave 1,772,900. All data files were the same as in the live base, and the
log said:
```
{"month": "2026-03", "added": 0, "removed": 0, "changed": 1}
```
This used `publish`, the last step of a refresh, with a download from before. `pipeline/tests/test_refresh.py` tests the whole refresh
the same way against an invented Eurostat, also with rows that appear and disappear.

**3. A failing check:** <https://github.com/JonbeshAhmadzai/EA_APP/actions/runs/52368830940>, with one golden value doubled, in a commit that is on no branch. To save time, it downloaded one month instead of 13:
```
1 golden values don't match:
  7601 EU27_2020 EXT_EU27_2020 import 2025-03 qty_tonnes: golden 928586.824, base 464293.41199999995
```
The step "Publish" was skipped. An earlier run with the same change had failed too, and after it `gh-pages` was still at `7924717` and the live
manifest was the same, byte for byte.

**4. Minutes.** A refresh takes about 57 minutes a month. A push costs about 8 minutes of checks. With 2,000 free minutes a month, a private
repository would have room for a refresh and about 240 pushes. The repository is public, where minutes are free. A backfill may take
8 hours (9 years at the speed of the slow refresh above), once a year.

**Backfill of one year:** <https://github.com/JonbeshAhmadzai/EA_APP/actions/runs/52380587218>, started with a tag for 2026 only, 8 minutes. It
published 2026-01 to 2026-09, and the live check passed. More than one year in one run was not tried.

**Tests:** 309 Python tests, 70 unit tests of the app, and all browser tests on GitHub.

**What the tests found, fixed:** two refreshes in the same second had the same name. This failed on GitHub's faster computers only.

**After the review** (`docs/reviews/phase-11.md`), all nine findings are handled:
- 1: an extract only counts as complete without a new code if it asked for the heading of that code. The test has the reviewer's case.
- 2: the first requests to Eurostat are tried again after a pause too.
- 3: runs wait in line instead of replacing each other.
- 4: a backfill of an early year no longer hides a late refresh.
- 5: the app says "last extracted", because older months can be from an earlier day.
- 6: a run without anything to download doesn't publish.
- 7: the statements above and in `README.md` are corrected.
- 8: only the two steps that need it get GitHub's token.
- 9: the late warning and the history have tests, and the wording is right for one row and for the first entry.

### Known limitations
- The schedule itself has not run yet. The first time is 2027-01-20, after this branch is on `main`.
- GitHub may pause the schedule after 60 days without activity. Data status warns after 45 days without a refresh of the newest months.
- Corrections of months older than 13 months only come with a backfill, by hand.
- Eurostat's speed varies: on the same evening, 13 months took 53 minutes and 9 months took 6. If Eurostat fails three times,
  with pauses of 5 minutes, the run fails and must be started again.
- If Eurostat adds a partner or changes a total, the refresh stops on purpose until the settings are updated.
- If Eurostat corrects a golden value of 2024-06 or 2025-03 by more than 0.5%, the backfill of that year fails until
  `reference/golden_values.csv` is updated.
- During a backfill, the files of an open tab can disappear after the second changed year. The app then needs a reload.
- The raw files of 2018 to 2025 are on Jonbesh's computer only, until the first complete backfill.

### Date / commit SHA
2026-12-28 / approved at `e9e82bd`. The fixes after it are in the last commit of `phase-11-refresh`.

---

## Phase 12 — Deploy and professional QA   Status: prepared, not deployed yet

**Goal:** the app is online for Jonbesh and colleagues, safe, tested there, and somebody else could look after it.

### Gate

| # | Criterion | Result |
|---|---|---|
| 1 | The real address loads, cold in under 3 s | **OPEN**, needs Render |
| 2 | The browser tests pass against the real site | **OPEN**, needs Render. They pass on the build with the same headers |
| 3 | CSP and CORS | CSP **PASS** on the build: a request to another address and an inline script are refused. CORS doesn't apply (`docs/DECISIONS.md`, Phase 12) |
| 4 | No credentials in the finished app | **PASS**, gitleaks on `dist/`, also in CI |
| 5 | `docs/RUNBOOK.md` | **PASS**, all six subjects |
| 🧑‍💼 | Jonbesh compares an analysis with their own workbook, and tries the work laptop | **OPEN** |

---

## Phase 12b — Get data as a file, and analyse a file   Status: approved by the reviewer (`a3cd529`, 2026-12-29)

**Goal** (Jonbesh, 2026-12-28): choose products by HS2, HS4, HS6 or CN8, with or without descriptions, get the figures live from Eurostat as an
Excel or CSV file without storing them, plug such a file (or another one) into Analysis, and choose what kind of analysis comes out: growth, share,
top partners, country focus and more. "Similar to the IHS one": taken as Global Trade Atlas, for how it works, not for its data or its look.

### Gate

| # | Criterion | Evidence | Result |
|---|---|---|---|
| 1 | The figures of every level are Eurostat's own | `own.spec.ts`, `@live`: CN8, HS6, HS4 and HS2 asked from Eurostat on 2026-12-28 | **PASS** |
| 2 | Excel and CSV, with and without descriptions | `own.spec.ts`: one row for each pair of figures in a recorded answer; the column is missing without descriptions | **PASS** |
| 3 | Nothing of it is stored | The rows and the file are only in memory (`TEMP` tables, no write to the workspace, no upload; the security rules allow no other server) | **PASS** |
| 4 | The file goes back in, and gives the same figures as Python | `own.spec.ts`: the exported Excel file; partners, balance and country focus are compared with `sql/own` in Python | **PASS** |
| 5 | The same as the ready-made reports | `test_own.py::test_same_as_the_ready_made_report`: report A and an own file, tonnes and euros | **PASS** |
| 6 | No trade counts twice | `test_trade_is_never_counted_twice`: HS4, HS6 and CN8 codes, an area total and repeated rows in one file | **PASS** |
| 7 | Files of others | `test_own.py`: 15 ways to write a month, decimal commas, names of countries, units, Eurostat's own CSV, files by year | **PASS** |
| 8 | All twelve analyses open without an error | `own.spec.ts`. "EU countries" only when the file has several reporters | **PASS** |
| 9 | Accessible, light and dark | `own.spec.ts`, axe | **PASS** |
| 10 | A large file | 100,000 rows as Excel (3.9 MB): the report was there after 7.4 s, in a browser limited to 1.8 GB. Tried once by hand | **PASS** |

### Known limitations
- One file at a time, and it is gone after a reload: that is the wish not to store anything.
- One request may give up to 300,000 rows. Above 100,000 only as CSV.
- Get data offers the 370 codes that the app knows (76, and the aluminium parts of 26, 28 and 87). At HS2, Eurostat gives the whole chapter, so 87 is
  all vehicles. The app says so.
- Only EU countries report, unlike in Global Trade Atlas.
- Old `.xls` files, files with a password, and tables with the months side by side in columns can't be read. The app says what to do for the first two.
- Year and month in two columns, quarters such as `2025Q1`, and names of months in other languages than English are left out as unreadable, with a
  message.
- Only one sheet of a workbook is read. The app names the others that look like data.
- A partner name that the app doesn't know counts as a country. The app lists such names. Among them are some usual spellings: "Turkiye", "Cote d'Ivoire",
  "Taiwan, China" and "Hong Kong SAR, China".
- In "CN - Hong Kong", the code in front counts, and the name isn't checked.
- Rows without a reporter, in a file that has reporters, count as one more reporter, "Not stated". The page doesn't point this out.
- Product codes with a single X ("7606129X") or with spaces between the X are read wrongly. Eurostat has no such codes.

**After the two checks of the reviewer** (`docs/reviews/phase-12b.md`), the findings are handled. Tests in `test_own.py`, `own.test.ts` and `own.spec.ts`
cover units, the decimal sign, trade that a level leaves out, gaps, names and totals of partners and reporters, codes, several sheets, a `sep=`
line, and partner names with a comma.
