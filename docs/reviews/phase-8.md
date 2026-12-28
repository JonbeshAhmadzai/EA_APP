# Review — Phase 8 — Shared SQL analysis engine

Environment: Linux x86_64, Python 3.12, uv, pnpm 12.31, headless Chromium, gitleaks. Fresh clone of the local
repository, new venv, new `node_modules`.
Commit: `d39fc14` (`phase-8-sql-engine`), compared with `main`. Date: 2026-12-28.

| # | Criterion | Builder said | Reviewer result | Evidence |
|---|---|---|---|---|
| 1 | Report SQL reproduces the golden values within 0.5%, and layouts match the specification | PASS, 17 of 18 | **PASS** | The 17 tests pass. The 18th is a supplementary quantity, which no report shows, as documented. The fixture's 179,702 rows are all in the shared base. My own calculation from the raw downloads agrees for all seven queries, including rows, order and names |
| 2 | Python and DuckDB-Wasm give identical results | PASS, 20 cases | **PASS** | The 20 cases pass. I ran 2,100 more, with 270,596 rows: 0 different, without a tolerance |
| 3 | Edge cases | PASS | **PASS** | All five edge cases of the brief have a test. My own runs also covered them |
| 4 | Findings only contain numbers that the report shows | PASS | **PASS, but some sentences are false** | 7,511 sentences from 2,034 tables: every number is in its table. Some sentences say something untrue about it (findings 1 to 3) |

Also passing: `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy`, `pytest` (273 passed, 3 live tests
deselected), `pnpm install --frozen-lockfile`, `format:check`, `lint`, `test` (11), `build`, `test:e2e` (8) and
gitleaks on the history. **CI is green** for this commit: `python`, `web` and `secret-scan`.

## Reviewer-only checks

**Sort direction.** I reversed the main sort in each of the four queries that rank partners or member states, and the order
of the rows in the other three. Every change of direction in a sort on amounts, periods or divisions fails a test.

**Python against the browser,** all seven queries with 150 random settings each, twice:
- Real data: 3.0 million rows from the shared base. Reporters EU27, DE, AT, CY and MT, both flows and measures, all partner settings,
  25 product choices, 13 partners, latest months from 2023 to 2026-09, top 1 to 300. 1,050 cases: 0 different.
- Invented data on rounding edges (0.499, 0.5, 0.501, 1.005, 499 and 500 euros, ties, zeros, missing values, very large
  amounts). 1,050 cases: 0 different.
- With invented tonnes of 4 decimals, 500 of 1,050 cases differ in the last digit, because the two DuckDB versions round
  exact halves differently. This can't happen today: no row in the base has more than 3 decimals.

**Against the raw downloads,** with my own calculation in exact fractions, not with our SQL. Reporters EU27, DE, IT, PL,
SE, CY and MT, latest months in 2024 to 2026, both flows and measures, all partner settings: 280 runs each
of reports A, B, C, D, F (third block) and G, and 80 of E. 1,115,732 comparisons, 0 different. The script does
notice a wrong query: I tried one.

**The specification,** line by line against the seven queries: periods, blank changes, €/t, the ranking, ties, the rest row, `XX`
codes, the watch list and the 12-month average are as described.

**Do the tests notice broken code?**

| Changed | Changes | Not noticed |
|---|---|---|
| SQL | 80 | 19 |
| `web/src/analysis/` | 31 | 9 |
| `analysis.py`, `views.yaml` | 7 | 2 |

**The Phase 7 re-check.** Finding 8 is fixed: the note is the only change in the Excel file. I repeated five of the SQL breaks
from finding 9, and all now fail a test. The sixth, rounding to whole tonnes, has its own new test.

**Diff review:** no secrets, workbooks, licensed data or personal details in the files.

## Findings (numbered, file:line)

1. **Blocking — `web/src/analysis/findings.ts:95,114-127`: for report F's third block, "Total" is only Extra-EU.**
   `blockFindings` takes the first row of kind `total`. In `extra_intra_totals` that is the Extra-EU row. For EU27
   imports of extrusions, latest month 2026-09, it says "Total imports in 2025 were 417,759 t". The table's grand total is
   2,099,093 t. This happens with every setting that has Extra-EU trade. The browser test makes these sentences
   itself (`web/e2e/analysis.spec.ts`, `findingsOf`), and passes. Either make no findings for this block, or name the row.
   The sentences for the Extra-EU and Intra-EU blocks also say "Total imports", without saying which.
2. **Blocking — `web/src/analysis/findings.ts:184-207`: "the largest decrease" ignores trade that stopped.** If a division
   had trade and then none, its change is blank, so it is skipped. EU27 imports from Russia: "Imports of Extrusions had the
   largest decrease in 2025 compared with 2024: -99.9%". In the same table, Wire went from 6,800 t to `–`. For EU27 and
   its 60 largest partners, this concerns 58 of 480 comparisons (both flows and measures).
   "Largest" also means the largest percentage, not the largest amount. In 224 of 338 sentences another
   division changed more in tonnes or euros. The sentence should say so.
3. **Not blocking — `web/src/analysis/findings.ts:97-99,171-179`: odd or doubtful sentences for small trade.**
   - "Germany was the largest supplier in 2023 with €0 thousand": 70 of 1,361 sentences name a largest partner with 0.
     "The highest month was Aug 2023 with 0 t" also occurs.
   - Two partners with the same displayed amount: only the first is called the largest (14 times in real data). With
     exactly equal amounts too.
   - Report C without trade in the latest month starts with "One year earlier, imports in …". There is no sentence before
     it to refer to.
4. **Not blocking — `web/e2e/analysis.spec.ts:102-170`: the test of the findings rule is weak.** It checks that a number is
   somewhere in the report, not that it is the cell that the sentence is about. For report D it accepts numbers from every block. It
   does notice invented numbers: I tried two. But of 20 wrong versions of `findings.ts`, it notices one. The unit tests catch
   most of the others. These pass everything:
   - the total's change in the current year taken from `pct_year` instead of `pct_ytd`, or compared with the wrong period
   - exports "from" a partner instead of "to"
   - report C's "one year earlier" sentence made when that month is missing
   - more than 5 sentences, only 2 partners in report B, no sentence about the largest member state in report E

   Comparing each sentence with its own `cells` would catch the wrong numbers.
5. **Not blocking — `pipeline/tests/test_analysis.py`: euros in reports F and G are not tested.** The cases in
   `sql/tests/cases.json` only compare Python with the browser, and both run the same file, so an error in the SQL
   gives the same wrong result twice. The code is right today. These changes pass every test:
   - `country_focus.sql`, `extra_intra_totals.sql`: tonnes shown when euros are chosen, the € thousand unit ignored, a change
     shown when the earlier figure is displayed as 0
   - sums rounded to whole tonnes in `country_focus.sql`, `supplier_destinations.sql` (`y`), and the months of
     `monthly_trend.sql`
   - `supplier_destinations.sql`: member states without trade in `y` ranked first, ties in reverse order of code
   - `monthly_trend.sql`: ties in reverse order of code, ranking on whole tonnes
   - `partner_product_detail.sql`: €/t divided by rounded tonnes, a blank average instead of 0 when there was no trade,
     and the `DECIMAL` of decision 2 removed
   - `partner_summary.sql`: an empty row for partners with only older trade
   - `analysis.py:99`: `connect` without the `divisions` table. `views.yaml`: `totals_sql` removed

## Not verified
- The comparison with Jonbesh's workbooks. Nobody has done it, as recorded.
- Other browsers than Chromium, and the queries in the browser on the published base over the network. The browser got my
  data as files.
- The 36 breaks that `docs/VALIDATION.md` mentions. I made my own.
- Whether the `DECIMAL` is still needed.
- The new image of report E by eye, and the Excel file in Excel. I read the Excel file with a script.
- The raw downloads against Eurostat again. Earlier phases covered that.

## Verdict: CHANGES REQUESTED
The SQL is right: every number I calculated again agrees, and Python and the browser give the same results. Findings 1
and 2 must be fixed, because users would read false sentences about the main reporter, EU27. Findings 3 to 5 can be fixed at
the same time.

---

# Re-check

Commit: `ff0dcb5` (`phase-8-sql-engine`), changes since `d39fc14`. Date: 2026-12-28. New clone, new venv, new
`node_modules`. The review above is unchanged and applies to `d39fc14`.

On the unchanged code, `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy`, `pytest` (289 passed, 3 live tests
deselected), `format:check`, `lint`, `test` (21), `build`, `test:e2e` (8) and gitleaks pass. **CI is green** for this
commit. It failed for the commit before, `e53ed8c`, as the builder said. The SQL files and `analysis.py` are the same as in
the first review, so its results on the numbers still apply.

## The five findings

1. **Fixed.** Report F's third block has its own sentences, and each says which trade it is about. `blockFindings` makes no
   total from a table with several totals.
2. **Fixed.** Report G says "of the percentage changes shown", and trade that stopped has its own sentence.
3. **Fixed.** Amounts displayed as 0 and ties give no "largest" or "highest". Report C says "No imports … were recorded".
4. **Fixed.** The browser test compares every number with its own cell, period and name. It noticed 14 of the 19 breaks in
   `findings.ts` that I ran against it. The unit tests noticed 18 of those 19.
5. **Fixed.** All 21 SQL, Python and settings breaks that survived last time now fail a test.

## Are the sentences true?
I made sentences for 1,750 random selections of the full shared base: all seven queries, EU27 and random member states, 23 partners,
17 product choices, both flows and measures, latest months from 2024 to 2026. That gave 13,426 sentences in 3,244 tables.
A separate script, with its own number formatting, read each sentence back and checked the amount, period, name,
direction and scope, and every "largest", "highest" and "lowest". For report A it compared with all partners, not only the
top rows.
- **No sentence had a wrong number, period, name or direction,** and no table had more than 5.
- In one case an unnamed partner was larger than "the largest supplier" (finding 6).
- Whenever trade had stopped in report G, at least one sentence said so.

## Do the tests notice broken code?

| Changed | Changes | Not noticed |
|---|---|---|
| SQL, `analysis.py`, `views.yaml` | 33 | 2 |
| `findings.ts`, unit tests | 42 | 2, of which one changes nothing |

## New findings

6. **Not blocking — `web/src/analysis/findings.ts:132`: "the largest supplier" can be smaller than a hidden partner.** Lithuania,
   imports of alumina, all partners, euros, latest month 2025-02: "China was the largest supplier in 2024 with €64 thousand",
   but a partner that Eurostat doesn't name (`QV`) had €138 thousand. It is in the rest row. This was 1 of 2,135
   such sentences. "The largest named supplier" would always be true.
7. **Not blocking — `docs/ANALYSIS_SPEC.md`, "Findings": the sentences don't name the product or the reporter.** "Total imports
   from countries outside the EU in 2025 were 417,759 t" is about extrusions and the EU27. Under the report's title this
   is clear. Copied into a slide it isn't, and in report D every block has the same kind of sentences. Decide this in
   Phase 9 or 10.
8. **Not blocking — three small gaps in the tests.** The code is right today. These changes pass:
   - `findings.ts:138`: a share sentence without a share for the current year, which would say "and –"
   - `cn8_breakdown.sql`: top 10 ties in reverse order of code, and `ytd_current` rounded to whole tonnes

Also good to know, not a finding: with 5 sentences at most, report G doesn't always name every division that stopped (36
tables), and report B says nothing about a top partner that stopped (26 tables). Nothing false is said.

## Not verified
- The comparison with Jonbesh's workbooks. Nobody has done it.
- Browsers other than Chromium, and the queries on the published base over the network.
- The builder's own lists of breaks. I used mine.
- The large comparisons of Python with the browser and with the raw downloads, not repeated: the SQL didn't change.

## Final verdict: APPROVED
Both blocking findings are fixed, and I found no sentence with a wrong number. Findings 6 to 8 can be handled in a later
phase.
