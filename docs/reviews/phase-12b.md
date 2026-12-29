# Review of Phase 12b

An independent reviewer checked `61c2d58` on 2026-12-28 in a copy of its own.

**First verdict: CHANGES REQUIRED.** The calculations were right: 530,786 comparisons with an independent calculation in plain Python gave no
difference. The problems were in reading files.

| # | Severity | Finding | Now |
|---|---|---|---|
| 1 | blocker | Units such as "€ '000" or "1000 kg" were read as euros or kg | Every word of the name must be understood, otherwise the app asks |
| 2 | blocker | Trade disappeared when partners or years have codes of different lengths | Checked for each month and partner. The page starts at a level that has everything, and says what others leave out |
| 3 | should fix | "1.234" and "0,123" could be read wrongly by a factor of 1,000 | Decided per column from clear figures. When there are none, the app asks. Numbers in Excel cells are never read as text |
| 4 | should fix | Missing years and months counted as no trade | Missing years are left out, and gaps are named for each flow, reporter and group of partners |
| 5 | should fix | "World total" and similar names counted as a country | Recognised as totals. Unknown names are listed |
| 6 | should fix | A price or a change could be taken for the value | Such columns are skipped. When several fit, the app asks |
| 7 | should fix | Only one sheet was read, without saying so | The page names the others |
| 8 | should fix | Partner names with a comma could not be chosen | Fixed |
| 9 | should fix | Comparing reporters showed only the EU27 | Compares the EU countries |
| 10 | minor | Zeros that Excel drops, a line below the table, two versions of the same trade, "All others" in Country focus, hidden partners in Dependence, files with only partners outside the EU, quotes and `sep=` in CSV, limitations | Fixed or documented |

## Second check

The reviewer checked `3727317` on 2026-12-29.

**Second verdict: CHANGES REQUIRED.** The ten findings were fixed for the files in the report, except two leftovers in row 10, and the calculations were
still right (530,786 comparisons, no difference). But the fixes brought new mistakes in reading files:

| # | Severity | Finding | Now |
|---|---|---|---|
| 1 | should fix | One answer about "1.234" was used for two columns that need opposite answers | The app asks for the decimal sign of the file |
| 2 | should fix | No question for files with the app's own column names | It asks there too. Only "Analyse this data" doesn't need it |
| 3 | should fix | "+1,5" and "1,5E+06" were read with a decimal dot | Read with the right sign. A figure without the form of a number is left out and named |
| 4 | should fix | "EU27 total", "EU15" or "Euro area" as a reporter counted as a member state | Recognised as totals. Unknown reporters are listed |
| 5 | should fix | "Congo (Kinshasa)" became Congo, and "N/A" Namibia | Brackets are only left away when they hold a code or an addition. "N/A" is no partner |
| 6 | minor | A small part could be left out at the first level without a notice | The codes are always named |
| 7 | minor | Codes such as 760612.90 and "760410 Xrays"; subtotals of different areas; the sentence in Dependence; a column "MT" | Fixed. For "MT" the app asks for the unit |

It also found that VALIDATION claimed a test for every finding, while rows 7, 8 and 9 of the first review and the `sep=` line had none. They have
one now. After the changes, the reviewer's comparison was run again by the builder: 530,786 comparisons, no difference.

## Third check

**APPROVED** for `a3cd529` on 2026-12-29. All seven findings are fixed, a spot-check of the first ten found nothing, and the comparison (530,786 checks) shows
no difference. Four minor points are known limitations in VALIDATION: a code in front of another country's name, rows without a reporter, codes with
a single X, and some spellings that are listed as unknown. The reviewer also asked for a test of "Compare: Reporters", which `own.test.ts` now has.

GitHub's run on `a3cd529` failed in one older test, `test_interruption_stops_requests_and_keeps_finished_chunks`: the made-up Eurostat answered all 12
requests before the interruption came. The test now waits for it. Only this test, the test above and documents changed after the approval.
