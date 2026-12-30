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
2. **DuckDB's HTTP settings are explicit.** With 1.32.0, range requests were not used until
   `forceFullHTTPReads` was set to `false`. GitHub Pages ignores ranges on `HEAD`, so
   `reliableHeadRequests` is `false` and `allowFullHTTPReads` is `true`, which makes DuckDB probe
   with a `GET`. A server without range support would now cause a full download instead of an
   error; the browser test checks that this doesn't happen.
3. **The Parquet extension is served from our own site.** DuckDB-Wasm otherwise downloads it from
   `extensions.duckdb.org` in every user's browser. The build fetches it, pinned by SHA-256.
4. **No CORS proxy.** Comext answers browsers directly (`Access-Control-Allow-Origin: *`), so the
   optional proxy in section 4 is dropped.
5. **Excel images are anchored by both corners.** Given a size instead, ExcelJS 4.4 writes an
   attribute that `openpyxl` rejects.
6. **Integer sums are cast to `BIGINT` in SQL.** DuckDB's `sum` returns a 128-bit integer, which
   arrives in JavaScript as text.
7. **GitHub Pages replaces Cloudflare R2 for the shared base** (2026-12-28). R2 would charge
   Jonbesh, and the brief allows free tiers only. Pages needs no card and allows cross-origin
   range reads. Consequences:
   - The repo must stay public, because free accounts get Pages for public repos only.
   - The budget falls from 8 GB to 1 GB, the Pages site limit, with 100 GB of traffic a month (a
     soft limit). Phase 6 must project the size before the backfill.
   - Pages can't restrict which sites read the data, so the CORS check in Phase 12 no longer
     applies. The data is public Eurostat data.
   - The `raw/` audit files need another home. Decide in Phase 4.
   - GitHub rejects files over 100 MB, and data committed to `gh-pages` stays in the git history, so
     monthly refreshes would keep growing the repo. Phase 6 must choose a publishing method that
     avoids this, such as deploying from an Actions artifact.
   - The `R2_*` secrets are not needed, and there are no storage credentials to protect.
8. **Render deployment moves to Phase 12** (Jonbesh, 2026-12-28). Until then the app is built and
   checked locally. Phase 1 criterion 6, and the check on Jonbesh's work laptop, move with it. The
   risk: if the company network or browser policy blocks saved data or the data host, we find out
   late.
9. **Every write to the workspace is followed by `CHECKPOINT`.** The Phase 1 reviewer found that
   without it, committed rows were lost after a browser restart, with no error. This applies to
   presets, notes, pulls and settings in Phase 10, and needs a restart test for each.

## Phase 2

Where Eurostat differs from the brief (evidence in `docs/DATA_CONTRACT.md`).

1. **All codes are kept exactly as Eurostat publishes them** (Jonbesh, 2026-12-28). Nothing is
   renamed, merged or dropped, including the residual `XX` product codes, which held 2.2% of EU27
   aluminium import value in 2024, and the `Q` partner codes. They appear with Eurostat's own names.
   Divisions are an extra column next to the code. The chapter-level code
   `76XXXXXX` gets its own division, "Aluminium, not specified" (Jonbesh,
   2026-12-28, for Phase 3).
2. **No confidentiality marker.** This dataset has no flags, so the "c" of section 6.4 can't be
   shown. Following item 1, residual products and partners appear under Eurostat's own "not
   specified" names, with a footer note.
3. **One latest month for the whole app** (Jonbesh, 2026-12-28). Extra-EU data arrives a month
   before Intra-EU data. Every report, country and flow uses the same latest month: the newest one
   with both Extra-EU and Intra-EU data for `EU27_2020`, 2026-09 at the time of writing. There is no switch to the
   newer Extra-EU month. Phase 6 writes this month to the manifest, and newer partial months are not
   published.
4. **Aggregates are `EXT_EU27_2020` and `INT_EU27_2020`.**
5. **The API is enough for the backfill,** at about 504 queued jobs. Bulk files are not needed.
6. **Golden values are postponed to Phase 7** (2026-12-28). Asked for them, Jonbesh said to continue.
   The client was checked against Eurostat's bulk files instead (`docs/VALIDATION.md`). The file
   `reference/golden_values.csv` stays empty and its live test keeps failing until Jonbesh supplies
   at least 10 values. They are due when he compares the sample reports with his workbooks.

## Phase 3

1. **Divisions follow the brief, plus "Aluminium, not specified"** for `76XXXXXX` (Jonbesh,
   2026-12-28). Residual codes within a heading go to that heading's division.
2. **Old CN8 codes stay under their own code.** We do not join them to their successors, because
   Eurostat publishes no link and all codes are kept as they are. CN8 reports must show that a code
   started or stopped, using `first_month` and `last_month` in the products table.
3. **`last_month` may be a partial month.** It describes the code list only. The app's latest month
   comes from the rule in Phase 2, item 3.
4. **An unknown total stops the refresh.** If Eurostat adds a total to the partner list, or changes
   the number of partners, the refresh fails until the settings are updated.

## Phase 4

1. **Raw files are written to a local folder,** `data/raw/ds-045409/{yyyy}/{mm}/{batch_id}.parquet`,
   not to R2 or MinIO, because R2 was dropped. In GitHub Actions that folder disappears after the
   run, so Phase 6 will attach raw files to a GitHub release: free, and outside the git history.
2. **A batch stops after three failed chunks,** or at once if Eurostat rejects a request. Unfinished
   chunks stay pending, and `resume` continues without repeating finished ones.
3. **HS2, HS4 and HS6 totals are downloaded together with the CN8 codes.** Phase 5 needs them for
   reconciliation.
4. **An interruption cancels the client.** After Ctrl-C or an unexpected error such as a full disk, no new
   request starts, finished chunks are recorded, and the error is raised again.
5. **`resume` checks the files of finished chunks** and downloads missing or damaged ones again.
6. **Each batch has a lock file** (`fcntl`), so two processes can't download it together. This works on
   Linux and macOS, not on Windows. The two-request limit applies per process, so don't run two
   different batches at the same time.

## Phase 5

1. **The fact table leaves out Eurostat's nine partner totals and the HS2 to HS6 totals.** Leaving
   them out makes double counting impossible. `WORLD`, `EXT_EU27_2020`, `INT_EU27_2020` and the HS totals of
   products fully in scope can be added up from the rows that are kept. The euro-area totals, `EXT_EU` and
   `INT_EU` can't, because the geography table has no such groups. All of them stay in the raw files. All country and 8-character codes are kept as published.
2. **`flags` holds our own markers,** because this dataset has no flags. They only say what the code itself
   shows: `hidden_product` and `hidden_partner`.
3. **Reconciliation covers more than the brief asks:** all headings instead of three, plus partners and
   member states. The tolerance is exact, because Eurostat's figures are.
4. **Golden values after the transform:** the check exists and is tested with totals published by Eurostat.
   The real golden values are still postponed to Phase 7.

## Phase 6

1. **The base is on GitHub Pages, not R2** (see Phase 1), so the budget is GitHub's 1 GB per site instead of
   8 GB: warn at 70%, refuse at 90%. A single file may not exceed 100 MB.
2. **`gh-pages` always holds one commit and is force-pushed.** With normal commits, every replaced file would
   stay in the repository forever. The cost is that an older base can't be restored from git; it has to
   be published again from the raw files.
3. **File names contain a hash of the content.** The brief suggests a new folder per publish. Hashes give the
   same safety, and unchanged years keep their name, so browsers can keep them in their cache.
4. **The first full download runs on Jonbesh's computer, not through `backfill.yml`.** A workflow can only be started
   with a GitHub login, which this setup doesn't have. The workflow is built together with
   `refresh.yml` in Phase 11, where both can be tested. Until then the raw files exist only in the local `data/`.
5. **Jonbesh delegated the approval of the size projection** on 2026-12-28.
6. **CI also runs on `phase-*` branches,** so a phase can be checked and merged without a pull request.

## Phase 7

1. **Claude made the open choices for the reports,** as Jonbesh asked on 2026-12-28. They are listed under "Choices"
   in `docs/ANALYSIS_SPEC.md`. Jonbesh can change any of them after seeing the sample pack.
2. **Claude chose the golden values,** as Jonbesh asked. They come from Eurostat's bulk files for 2024-06 and 2025-03,
   through `pipeline/scripts/golden_from_bulk.py`, which uses none of our own data. They show that the app
   agrees with Eurostat. They don't show that it agrees with Jonbesh's workbooks.
3. **Every publish checks the golden values.** This finishes criterion 3 of Phase 2 and criterion 5 of Phase 5.
4. **The SQL for reports A, D, E and F is already written,** because the sample pack needs it. Phase 8 adds B, C and G,
   and runs all of them in the browser.
5. **The sample pack is drawn with matplotlib,** only for this pack. The app will use ECharts and ExcelJS, so its design
   will differ. Content, order and numbers stay.

## Phase 8

1. **The report queries are shared as files.** Python and the browser run the same `sql/views/*.sql`. DuckDB-Wasm only takes
   parameters by position, so `web/src/analysis/queries.ts` turns `$name` into `$1`, `$2`, ….
2. **Results must be exactly equal, without a tolerance.** Python runs DuckDB 2.0 and the browser 1.4. The comparison
   found one difference, a 12-month average that rounded to another third decimal. It is now added up with
   `DECIMAL`, which is exact.
3. **Findings are made in the browser only,** because only the app shows them.
4. **The fixture is a small part of the real base** (`sql/tests/fixture/`, 1.1 MB), made by
   `pipeline/scripts/make_view_fixture.py`. These are published Eurostat figures.
5. **One of the 18 golden values is not checked through a report:** the supplementary quantity of 76101000. No report
   shows that measure. Every publish still checks it.
6. **Report F has its own query for the third block,** so that its grand total also comes from tested SQL.

## Phase 9

1. **The prototype shows real figures.** The brief asks for mock data. `pipeline/scripts/make_prototype_data.py` runs the real
   report queries for one selection per report. With other settings, the prototype says that it has no figures.
2. **Report tables are plain HTML tables, not AG Grid.** They are short, have grouped columns and marked cells, and are easier to
   use with a screen reader. AG Grid shows the long results in Data explorer.
3. **The components follow the approach of shadcn/ui** (Radix with Tailwind, kept in our own code), but were written for this
   app, not generated. Short lists use the browser's own select.
4. **Ladle shows the components.** It brings its own older Vite and some packages with install scripts. Those scripts are switched
   off in `web/pnpm-workspace.yaml`, and Ladle works without them. It is not part of the app.
5. **TanStack Query is not used yet.** Phase 10 decides, when there is something to fetch.
6. **"Largest named supplier".** Partners that Eurostat doesn't name can be larger (finding 6 of the Phase 8 re-check).
7. **Findings don't name the product or the reporter** (finding 7). The block title above them does. Phase 10 adds both
   when sentences are copied or exported.
8. **Search in lists is our own** (`web/src/ui/match.ts`). The one of `cmdk` finds loose matches and doesn't put the best group
   first, so a code could choose another country. An exact code or name now always comes first.
9. **Old codes stay in the lists, but confuse:** Montenegro is there as `XM`, without trade since 2018, and as `ME`. Phase 10 puts
   codes without trade in the shared base last, and says so.

## Phase 10

1. **The app downloads whole Parquet files, not parts of them.** The brief expects range requests. With them, DuckDB-Wasm asked
   for one part after the other: 63 requests and 5.4 s for one report. The files that a report needs (one per chapter and
   year) took 0.5 s for 19 MB, all at the same time. After that, every setting on the same files is answered on the
   computer, also without a connection.
2. **There is no table `cache_index`.** The browser's Cache Storage keeps the files. Their names change with their content, so a
   kept file is never out of date. Files that the manifest no longer lists are deleted at the next start.
3. **There are two source badges, not three.** Every extract from Eurostat is saved, so "Eurostat live" would never be shown.
   The badges are "Shared base" and "My pull", each with its date.
4. **Extracts only fill months that the shared base doesn't have.** Otherwise one report could mix two versions of the same
   month. Data explorer shows an extract on its own, also for months in the base.
5. **A report with missing months is refused.** If neither the base nor the extracts have every code, partner and month, the app
   says which months are missing. A total would look right, but be too low.
   Months newer than the base can be extracted, but come with a warning, in the metadata of the Excel file and in the file
   name: EU countries report their trade with each other later. A month without any figures in the answer counts as missing.
6. **At most 100,000 rows** are shown or written to one sheet. A larger report is exported without the sheet `data`, and both the
   app and the file say so.
7. **Extracts go directly from the browser to Eurostat,** as tested in Phase 1. They ask for at most 500,000 cells at once, two
   requests at a time, and 60 in total.
8. **TanStack Query is not used.** One small hook (`web/src/data/useLoad.ts`) loads and remembers results.
9. **No calculation of trade figures in the app's code.** The lint rule `app/no-figures` refuses arithmetic on numbers in `web/src`.
   Every exception has a comment with its reason, such as pixels. For this rule, the shares behind the chart of report D
   moved into `cn8_breakdown.sql`.
10. **The browser tests use their own small base.** It has the real figures of the fixture. Where the fixture has none, invented
    ones are added, so that every report has something to show. They are made again for each run and never published. For
    this reason, pictures of these tests are not kept in `docs/`.
11. **Lighthouse runs from a Playwright test,** not with the separate tool Lighthouse CI, which would need its own server.
12. **An edited sentence belongs to the sentence that it replaces.** When the figures change, the app shows its own sentence
    again, with the person's version below it. Otherwise an old number could stand next to a new table.
13. **Browsers other than Chrome and Edge** get a workspace that lasts until the tab closes, with a notice.

## Phase 11

1. **The refresh runs on the 20th of each month, at 05:17 UTC.** Eurostat publishes detailed trade with countries outside the EU about 46
   days after a month, and trade inside the EU about one month after that, together with the next month
   ([Information on data](https://ec.europa.eu/eurostat/web/international-trade-in-goods/information-data)). So both come around
   the 15th to the 18th. The 20th leaves room for a delay. GitHub starts jobs late at full hours, therefore 05:17.
2. **The refresh finds the newest complete month itself:** the last one in which the EU27 has trade with both areas, in both
   directions, for each of the four product groups. If Eurostat is late, the refresh still brings corrections, and the month follows at
   the next one. After a missed refresh, it starts earlier, so that no month is left out.
3. **The workflows also start with a tag** (`refresh-...`, `backfill-...`). The button on GitHub needs a login there, and only exists after a
   workflow is on `main`. A tag needs the same right to write to the repository.
4. **`backfill.yml` calls `refresh.yml` once for each year,** so there is one way to download, check and publish. Never two run at the
   same time: others wait in line. All years in one job could take longer than GitHub's limit of 6 hours: on 2026-12-28, 13 months once
   took 53 minutes, and 12 months once took 14. Each year is published when it is ready. If a division
   changes, this doesn't work, because all years must change together. Then publish from a computer, as `docs/DATA_CONTRACT.md` says.
5. **Raw files are kept in the GitHub release `raw-data`,** also when a check fails. Nothing is deleted there: a refresh adds about 25 MB, and
   releases have no limit for the total. This replaces the `raw/` folder of the brief.
6. **The manifest remembers the last 36 refreshes** (`history`): which months were downloaded, and for each month how many rows
   Eurostat had added, removed or changed. Data status shows it. Which figures changed is not kept, but both raw files are.
7. **Corrections of months older than 13 months come only with a backfill.** Eurostat says that countries revise their figures "frequently",
   each in its own way, and names no fixed date. We suggest one backfill a year. It stays manual, as the brief asks.
8. **GitHub pauses scheduled workflows in a public repository after 60 days without activity.** The refresh pushes to `gh-pages`
   each month, which should count, but GitHub doesn't say what counts. We don't switch the workflow on again from within it: GitHub sends
   the emails about failures to the person who did that last, and that would then be a robot. Instead, Data status warns when
   the last refresh of the newest months is more than 45 days old.
9. **The workflow uses GitHub's own token,** which ends with the run. There are no stored secrets.
10. **`geo` has the first and last month in which a partner had trade.** Countries without any come last in the lists of the app.
11. **An extract stays complete when Eurostat adds a product code later.** The app leaves out codes whose first trade is after
    the date of the extract.

## Phase 12

1. **The security headers are in `render.yaml` only.** The preview server reads them from there, so the browser tests run under the same
   rules as the real site. They fail when the rules refuse something on a page. In the database worker and the service worker, a
   refusal gives no message: there, the tests notice that figures or the offline mode are missing.
2. **`'unsafe-inline'` is allowed for styles, not for scripts.** The table and chart libraries write styles into the page.
   `'wasm-unsafe-eval'` is needed for DuckDB.
3. **The check of R2's CORS policy doesn't apply.** The figures are on GitHub Pages, which lets every site read them. They are public
   figures from Eurostat (Phase 1, decision 7). Instead, the app's own rules say which addresses it may talk to.
4. **No proxy.** Eurostat answers the browser directly (Phase 1).
5. **No access gate.** Render's free static sites have none. Whoever has the address can open the app, but nobody can see another person's
   presets, notes or extracts, because they never leave the browser.
6. **Render publishes `main` only after GitHub's checks have passed** (`autoDeployTrigger`).
7. **The browser tests can run against the real site** with `APP_URL`. The figures still come from the test files, so that they can be compared.

## Phase 12b

1. **Live figures become a file, not a pull** (Jonbesh: "i dont need to have the data to store"). Get data keeps its answer in memory only. The shared
   base, the workspace and the seven reports stay as they are until Jonbesh decides about them. Nothing was deleted.
2. **Each product level is asked from Eurostat itself,** not added up from CN8. So every figure is one that Eurostat
   publishes, and an HS2 figure is the whole chapter.
3. **Own queries in `sql/own`,** because the queries in `sql/views` always end with the latest month of the shared base, and only know CN8 codes.
   They follow the same rules: sums rounded to 3 decimals, no change when the earlier figure is shown as 0, hidden partners only in the rest.
4. **"Analyse this data" goes through the same reader as a file.** Then both always give the same figures.
5. **What a file contains twice counts once.** A code is left out where the file has a shorter code for the same trade; area totals are never
   added to countries; identical rows count once. The page says what was left out.
6. **Only complete periods are compared,** within the first and last month of the file. A year or quarter without any row is left out, not shown as 0.
   When only some months, one flow, one reporter or one group of partners has no rows, the page says so.
7. **"Fastest growth" leaves out what is below 1% of the total** in both periods: there, any change is a large percentage.
8. **A column whose unit isn't in its name is asked for,** and so is the direction of trade. A wrong guess would be wrong by a factor of 1,000.
   The same goes for the decimal sign, when no figure in the file shows it: "500,000" and "52.500" both can mean two things. The answer counts for
   the whole file. This includes files with the app's own column names, because Excel saves a CSV the way it shows the figures.
9. **ExcelJS reads the files,** as it already writes them. Dates, formulas and formatted text become plain text first, so Excel and CSV files take the
   same way.
10. **The first level shown is the most detailed one that has the trade in the file,** up to 0.1% of it. The page always names the codes that
    the chosen level leaves out, also when they are a small part.
11. **A name is only shortened when it is clear what is left away:** a code ("China (CN)") or an addition ("Germany (from 1991)"). "Congo (Kinshasa)" is
    not "Congo". Names that aren't understood are listed on the page, for partners and for reporters.
    One exception: in "CN - China" the code counts, without a check of the name after it.
12. **Totals never count as countries, and two different totals never as one.** "Asia total" keeps its own name. "EU15" or "Euro area" among the reporters
    isn't a member state.

## Phase 12c

1. **A row of a product level in Data explorer is always the whole code.** Choosing 76061193 and HS4 gives all of 7606. With only the chosen part, the row would look
   like the whole heading. "Chosen" still gives one row for exactly what was chosen. Where the shared base has only a part of a code (87 has only 8708), the page says so.
2. **A chart only offers types that can't be misread.** A doughnut or treemap needs all of the trade in it, so "All others" is drawn too. Prices and negative figures are never
   stacked. Lines of several countries have no figures written on them, because these would cover each other.
3. **Accounts are added, although the brief leaves them out of version 1.** Jonbesh asked for a login page, access levels and an activity log, and on 2026-12-30 chose
   Supabase, the levels Admin, Analyst and Viewer (only an admin adds people), and "activity log" for "the log". A login can't hide the trade figures or the code:
   both are public. It decides who can use the app's functions and what is recorded.
4. **People get in with a code from an admin.** Supabase lets anyone create an account, and its free plan sends emails only to the project's own team. So a trigger in the
   database refuses every new account without a code for that email address. This needs no secret key and no server. Only a fingerprint of the code is kept.
5. **A new code deletes the old account at Supabase.** Changing someone else's password needs a secret key. The person, the level and the log stay.
6. **The app without the settings is open to everyone.** The tests of the reports use that version. The tests of the accounts use the version that goes online, and answer
   for Supabase with the real `supabase/setup.sql` in a real Postgres.
7. **`@supabase/supabase-js` is used** for signing in, because renewing and sharing a sign-in between tabs is easy to get wrong. It is only loaded when there are accounts.
