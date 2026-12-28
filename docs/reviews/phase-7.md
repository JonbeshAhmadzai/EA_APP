# Review — Phase 7 — Analysis spec with real outputs

Environment: Linux x86_64, Python 3.12, uv, gitleaks. Fresh clone of the local repository, new venv. No web
files changed, so no web checks were run locally.
Commit: `8cda639` (`phase-7-analysis-spec`), compared with `main`. Date: 2026-12-28.

| # | Criterion | Builder said | Reviewer result | Evidence |
|---|---|---|---|---|
| 1 | Every report A to G is completely specified | PASS | **PASS** | I read all seven against section 6 of the brief. Each has inputs, filters, rows, columns, sort, number format and chart. All six **[confirm]** items are in the checklist. One gap in report C (finding 3) |
| 2 | The sample pack exists, and every number comes from SQL on the shared base | PASS | **PASS** | I calculated all 1,374 figures again from the raw downloads: no difference. Rebuilding the pack gives pixel-identical images. The SQL and settings are in each `metadata` sheet |
| 3 | No report has a measure that section 6 doesn't list | PASS | **PASS** | Compared by hand with section 6.3, for the specification, `config/views.yaml` and the pack |
| 4 | Jonbesh compares the pack with their workbooks | DELEGATED, not done | **Not done, openly recorded** | Not counted as a finding, as Jonbesh decided |

Also passing: `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy`, `pytest` (238 passed, 3 live tests
deselected), the live golden test, and gitleaks on the history. **CI is green** for this commit: `python`, `web`
and `secret-scan`.

## Reviewer-only checks

**The Excel files,** with my own SQL on the raw files, not on the published base. Totals come from Eurostat's own
Extra-EU and EU27 figures:
- 1,374 amounts, changes and shares: 0 different. Blank and 0 are told apart correctly.
- Partners, order, watch list, rest and total rows, and headers are right. No CN8 block is missing.
- The `data` sheets have 5,507, 12,198 and 6,140 rows: exactly the rows in the raw files, with the same amounts.

**Images:** I looked at 9 of the 17, one Excel sheet as a PDF page, and one chart inside an Excel file. They are
readable, and the tables match the Excel files. Two charts hide a partner (finding 1).

**Other settings:** 150 random rounds of the three queries, compared with my own calculation. They covered both
flows, tonnes and euros, all three partner settings, all reporters, 16 product groups, 8 latest months including January,
June and December, and top 1 to 300. 1,876 tables with 113,347 figures: 0 wrong.

**Golden values:** the script gives the same file again, byte for byte. My own query on the bulk files, with trade
areas from a list of countries instead of Eurostat's column, matches all 18. Each value says that Claude
chose it and that it isn't from the workbooks. With one value 1% off, `publish` stopped with exit code 1 and changed nothing.
With 0.4% off it passed, as documented.

**Phase 6 findings 8 to 11** are fixed, and undoing the main fixes fails a test.

**Do the tests notice broken code?** 89 changes: 49 fail a test, 40 pass. 10 of those 40 don't change
any result, or are caught by `publish` instead. The other 30 are finding 4.

**Diff review:** no secrets, workbooks or licensed data. The Excel and PNG files name only openpyxl and Matplotlib as
their maker.

## Findings (numbered, file:line)

1. **Not blocking — `pipeline/scripts/sample_pack.py:109-118`: two charts of report D hide a large partner.** The
   specification says the chart names the first seven partners that reach 1% in either period. The code only looks at
   the top 10, not at watch-list rows below it. In `76069100`, Bahrain has 5.6% of Jan–Sep 2026, the third
   largest share, but is part of "All others", while South Africa with 1.6% is named. In `76061193` the same happens to Oman
   with 5.2%. Both charts had room for another name. The tables are right. Also decide whether "first
   seven" should follow size in either period: in `76061292`, Oman (5.7%) is grey and Korea (1.5%) is named.
2. **Not blocking — `sample_pack.py:293,310,325`: footers miss notes that the specification requires**
   (`docs/ANALYSIS_SPEC.md:72-80`). No report explains confidential trade, not even the `7606 XX` block. Reports A and D
   show Switzerland, Norway and the United Kingdom without the note that they don't report to Comext. The Excel footer
   explains `–`, but the Excel tables show an empty cell instead.
3. **Not blocking — `docs/ANALYSIS_SPEC.md:110,115`: report C contradicts itself.** It uses data from January 2022, but the
   12-month average needs the 11 months before. Someone else could start the line in December 2022, or average fewer
   months, or read 2021 as well. The base has 2021, so say which.
4. **Not blocking — `pipeline/tests/test_analysis.py`: report D and the settings are weakly tested.** The code is right
   today. These changes, among others, pass every test:
   - `cn8_breakdown.sql`: `ytd_prior` as the whole year or one month short, months after the latest month
     included, other headings included, the partners setting ignored, `share_y` divided by the wrong total, high seas
     taking a place in the top 10, watch rows sorted by code, "Rest of world" for Intra-EU
   - `supplier_destinations.sql` and `cn8_breakdown.sql`: no second sort on `ytd_current`, names with Eurostat's notes
   - `analysis.py`: wrong years in the headers of `y1`, `share_y` and `share_ytd`
   - `config/views.yaml`: another default measure, partners setting or top N, a shorter watch list, euros not divided by
     1000, other chart series, another first year
   - `deploy_pages.sh`: a default limit of 9,000 MB, and not clearing a half-copied live base

   `docs/VALIDATION.md` says a test checks that `views.yaml` and the specification are the same. It compares only titles,
   columns, file names and the order of report A. Fix this in Phase 8, before the SQL is reused.
5. **Not blocking — `sql/views/cn8_breakdown.sql:33`, `partner_summary.sql:40`, `supplier_destinations.sql:37`: exact ties
   can be sorted wrongly.** Sums of decimals differ in the last digit, so two equal partners don't count as equal, and
   the rule "then on `ytd_current`" is skipped. Example: Austria, imports, `76071990`, latest month 2026-09. China and the
   United States have the same tonnes in 2025, and China has more in 2026, but the United States comes first. I found 25
   such pairs in 7606 and 7607, all small. The last digit also changed between two builds of the pack, in
   112 cells. Rounding the sums to 3 decimals would solve both, and helps the comparison with the browser in Phase 8.
6. **Not blocking — the three queries, `regexp_replace(geo.name, ' \(.*', '')`: one name keeps its notes.** `EH` is shown as
   "Western Sahara(2013-2500);Ceuta and Melilla, Spanish Sahara(1976-1976)", because it has no space before the
   bracket. It has only 40 rows in the base and is in none of the top 10 lists I ran.
7. **Not blocking — `pipeline/src/comext_pipeline/golden.py:54`: a golden value outside the scope ends in a traceback.**
   Try product `87`. Nothing is published, so only the message is unclear.

## Not verified
- The comparison with Jonbesh's workbooks. Nobody has done it.
- Reports B, C and G with real data: their SQL comes in Phase 8. Report F only through its query.
- The other 8 images by eye. They are identical to a new build from the same data.
- The Excel files in Microsoft Excel. I opened one in LibreOffice and read the others with a script.
- The raw downloads against Eurostat again, apart from the 18 golden values. Phase 6 covered that.
- The queries in a browser, and a real deploy to GitHub.

## Verdict: APPROVED
The three criteria are met, and every number I calculated again is right. Fix findings 1 to 3 before
Jonbesh looks at the pack, and findings 4 and 5 in Phase 8.

---

# Re-check

Commit: `26a6fa1` (`phase-7-analysis-spec`), changes since `8cda639`. Date: 2026-12-28. New clone, new venv. The
review above is unchanged and applies to `8cda639`.

`uv sync --locked`, `ruff check`, `ruff format --check`, `mypy`, `pytest` (242 passed, 3 live tests
deselected) and gitleaks pass. **CI is green** for this commit: `python`, `web` and `secret-scan`.

## The seven findings

1. **Fixed.** The charts of `76069100` and `76061193` now name Bahrain and Oman, and `76061292` and `76061293` name Oman. I
   worked out from the Excel files which partners each of the 15 charts should name. The 6 charts I looked at match.
2. **Fixed for reports A and D, not completely for E** (finding 8).
3. **Fixed.** The specification says that the average for early 2022 uses months of 2021.
4. **Mostly fixed.** Of the 30 breaks that were real gaps, 25 now fail a test (finding 9).
5. **Fixed.** All pairs of equal partners in 7606 and 7607 that were at risk are now in the right order. Two
   builds of the pack give the same value in every cell. No figure in the base has more than 3 decimals, so rounding
   loses nothing.
6. **Fixed.** `EH` is shown as "Western Sahara". No name in the geography table keeps a bracket or becomes empty.
7. **Fixed.** Product `87` gives a clear message and exit code 1, and the base stays as it was.

## Repeated checks
- **The new pack:** all 1,374 figures calculated again from the raw downloads, 0 different. Order, headers, blank cells and
  the `data` sheets are right. No displayed number changed. A rebuild gives pixel-identical images.
- **Other settings:** 150 random rounds of the three queries, 1,901 tables with 120,155 figures: 0 wrong.
- **The Excel and image metadata** still hold no personal details.

## New findings

8. **Not blocking — `pipeline/scripts/sample_pack.py`, notes of report E: the note on confidential trade is still
   missing.** The table includes `XX` codes of 7604 and 7608: 133 rows in the `data` sheet, 0.3 t in 2025. So the note
   applies, and `docs/VALIDATION.md` says that the footers are complete. The effect on the numbers is negligible.
9. **Not blocking — `pipeline/tests/test_analysis.py`: a few breaks still pass every test.** The code is right today.
   - `cn8_breakdown.sql`: `ytd_current` ignored when choosing the top 10, high seas shown as a partner when there is
     room in the top 10, blocks with only older trade included, and no protection against a total of 0
   - `supplier_destinations.sql`: names with Eurostat's notes
   - `partner_summary.sql` and `cn8_breakdown.sql`: sums rounded to whole tonnes instead of 3 decimals
   - `sample_pack.py`: watch-list partners left out of the chart again, or notes removed. The script has no tests. The app
     will need its own for both rules

   `docs/VALIDATION.md` says that its 35 breaks include the ones that the review found to pass. Two that the review
   named are not caught: the second sort in `cn8_breakdown.sql`, and the names in `supplier_destinations.sql`.

## Not verified
- The comparison with Jonbesh's workbooks. Nobody has done it.
- 9 of the 17 new images by eye. They are identical to a new build from the same data.
- The new Excel files in Excel or LibreOffice. I read them with a script.
- Reports B, C and G with real data, the queries in a browser, and a real deploy to GitHub.
- The live golden test and the bulk files, not repeated: the golden values didn't change.

## Final verdict: APPROVED
The fixes caused no new errors in the numbers. Findings 8 and 9 can be handled in Phase 8.
