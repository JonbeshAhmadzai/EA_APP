# Review — Phase 5 — Transform, quality and reconciliation

Environment: Linux x86_64, Python 3.12, uv, gitleaks. Fresh clone from GitHub, new venv. No web files
changed, so no web checks were run locally.
Commit: `0045dee` (`phase-5-transform`, PR #6). Date: 2026-12-28.

| # | Criterion | Builder said | Reviewer result | Evidence |
|---|---|---|---|---|
| 1 | `pandera` passes on every cassette; a corrupted table fails readably | PASS | **PASS** | `108 passed, 3 deselected`. My own corruptions of the full raw file (negative, NULL code, repeated row) are refused with a clear message. Exception: NaN and infinity (finding 4) |
| 2 | CN8 adds up to the published HS4 for 7604, 7606 and 8708, hidden lines explaining any gap | PASS, exactly | **PASS** | The test passes with gaps of 190, 409 and 56,014 EUR. My own SQL on the full month: no HS4 value differs, all reporters, partners and flows |
| 3 | Unit conversion tested with known values | PASS | **PASS** | Removing the division makes tests fail. Tonnes also match a direct Eurostat request and the bulk file |
| 4 | Missing values stay NULL with their flags | PASS | **PASS** | Replacing NULL by 0 makes tests fail. In 2025-03, 121,582 supplementary quantities are NULL and 61 published values are 0, the same in my own table |
| 5 | Golden values match after the transform | POSTPONED | **POSTPONED, stated honestly** | `golden_values.csv` has only its header. The lookup works: 400 random published figures, no mismatch. Nothing runs it on the real file yet (finding 3) |

Also passing: `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy`, and gitleaks over the whole
history. `transform` on 2025-03 gives the builder's counts and a byte-identical file, in 2 seconds.
`compare_facts_with_bulk.py` gives the builder's result.

I did not repeat `reference` or the full-scope `extract`: I used copies of the builder's files.

**CI on PR #6 is green** for this commit: `python`, `web` and `secret-scan`.

## Reviewer-only checks

**Against Eurostat, by hand.** Two direct `curl` requests, picked by a hash, compared with the facts:

| 2025-03 imports | Eurostat, EUR / 100 kg | Facts, EUR / tonnes |
|---|---|---|
| Denmark from Türkiye, 76071111 | 461,458 / 1,116.65 | 461,458 / 111.665 |
| Same, 76071119 | 170,646 / 392.03 | 170,646 / 39.203 |
| Same, 76071190 | 161,765 / 385.69 | 161,765 / 38.569 |
| Same, **760711XX** | 1 / 0.03 | 1 / 0.003, `hidden_product` |
| Same, 76071990 | 111,753 / 172.59 | 111,753 / 17.259 |
| Sweden from Estonia, 76101000 | 98,224 / 126.79, supplementary 75 | 98,224 / 12.679, supplementary 75 |

The Danish lines add up to the published 7607 (905,623 EUR, 2,066.99) only with the residual code.
The bulk file has the same Danish import lines, in kg.

**Whole table recomputed** with my own DuckDB SQL, every column, including divisions and flags:

| Month | Rows | Missing or extra | Different |
|---|---|---|---|
| 2025-03 | 127,008 | 0 | 0 |
| 2019-06 (downloaded during this review) | 112,335 | 0 | 0 |

2019-06 also passes all three reconciliation checks. The builder's two raw files for 2025-03 are identical.

**Damaged data.** Changes to the full 2025-03 raw file, run through the same steps as `transform`:

| Change | Result |
|---|---|
| One value or quantity missing, NULL, or 1 EUR too high | Refused |
| Repeated row, negative value, NULL partner, empty table | Refused |
| Malta missing; EU27 missing; only EU27 | Refused |
| HS totals, HS4 totals or partner totals missing | Refused |
| Türkiye, code 76042100, 7604, or all residual codes missing | Refused |
| Two months, Germany missing in the second | Refused |
| All values, all quantities or all supplementary quantities missing | **Accepted** (finding 1) |
| All imports, all exports, all of 8708 or all of 2606 missing | **Accepted** (finding 1) |
| All Intra-EU trade missing, with its total | **Accepted** (finding 1) |

**Do the tests notice broken code?** 35 changes in a scratch copy: 20 fail a test, including those I
repeated from the builder's list. 15 pass every test (finding 2).

**Diff review:** no secrets, personal details or licensed data. The code is small and has no needless parts.

## Findings (numbered, file:line)

1. **Not blocking — `pipeline/src/comext_pipeline/quality.py:109-177`: a whole slice can be missing
   unnoticed.** The checks compare what is there. If a measure, a flow, 8708, 2606 or Intra-EU is missing
   everywhere, totals included, both sides are empty and the rest passes. With every value in EUR
   gone, the command would report "111866 totals match" and write a table with no values. This needs the same gap in every
   chunk, so it is unlikely, and none of it is in the two months checked. Missing Intra-EU is normal for the
   latest month, but `docs/VALIDATION.md` says the phase proves "that nothing was lost". Before Phase 6
   publishes anything, require every month to have both flows, all measures and every product scope, or
   list this as a limitation.
2. **Not blocking — `pipeline/tests/test_transform.py`: important steps can be removed without a test
   failing.** All of these leave 108 tests passing:
   - in `build_facts`: removing the products check, the partners check, or either table check. The only
     failing-case test there is for members
   - in `main`: `transform` doing nothing, or exiting with 0 after a failed check
   - checking HS4 only, instead of HS2, HS4 and HS6
   - a tolerance of 1,000 tonnes, or of a billion supplementary units
   - in `check_golden_facts`: ignoring the month, the reporter or the flow, because the test data has only
     one of each
   - `QX` no longer flagged, and the uniqueness and strict-column rules of the raw table

   The code itself is right today. The first two matter most, because they are what stops bad data.
3. **Not blocking — `pipeline/src/comext_pipeline/golden.py:49`: nothing runs the golden check on the real
   file.** Only a test with Bulgarian totals calls it. The live test in `test_golden.py` compares the API, not
   the facts. Once `golden_values.csv` is filled, criterion 5 still won't run by itself. Say so in
   `docs/VALIDATION.md`, and connect it in Phase 7.
4. **Not blocking — `quality.py:46`, `transform.py:63-78`: NaN and infinity pass the raw check.** `parse_csv`
   accepts `NaN`, and `ge(0)` lets it through. In a value it ends in a Polars traceback; in a quantity, in a
   misleading "totals don't match". No facts are written, and Eurostat sends none today. A
   finite-number check on the raw table would give a clear message.
5. **Not blocking — `docs/DECISIONS.md`, Phase 5, item 1: claims more than is checked.** It says all nine partner
   totals can be added up exactly from the kept rows. Only Extra-EU and Intra-EU are checked. The
   geography table can't build the euro-area totals or `EXT_EU` and `INT_EU`, and
   `check_golden_facts` refuses them for that reason. Name the totals that can be rebuilt.

## Not verified
- Criterion 5 with real golden values.
- The Eurostat data browser itself. I used the API directly, and the bulk file.
- Months other than 2025-03 and 2019-06, and memory use on the full backfill. The builder says the second.
- `reference` and the full-scope `extract`, not repeated to spare Eurostat.

## Verdict: APPROVED
Criteria 1 to 4 are met, and the facts are correct in every row I could check. Criterion 5 stays open until
Phase 7. Findings 1 and 2 should be handled before Phase 6 publishes data.

---

# Re-check

Commit: `28a3795` (`phase-5-transform`, PR #6), changes since `0045dee`. Date: 2026-12-28. New clone from
GitHub, new venv. The review above is unchanged and applies to `0045dee`.

`uv sync --locked`, `ruff check`, `ruff format --check`, `mypy`, `pytest` (131 passed, 3 live tests
deselected) and gitleaks pass. **CI on PR #6 is green** for this commit: `python`, `web` and `secret-scan`.
`transform` still accepts 2025-03 and 2019-06, and writes byte-identical files to those I checked before.

## The five findings

1. **Fixed, except for part of the supplementary quantities (finding 6).** On the full 2025-03 file, every
   gap that was accepted before is now refused: all values, all quantities, all supplementary quantities,
   either flow, 8708, 2606, Intra-EU. So are 76, 281820, Extra-EU, 2606 exports to Intra-EU alone, the tonnes of 8708
   imports alone, a missing second month, and a second month without Intra-EU.
2. **Fixed.** All 15 code breaks that passed every test now fail at least one.
3. **Fixed.** `docs/VALIDATION.md` says that Phase 7 must connect the golden check.
4. **Fixed.** NaN and infinity are refused with "must be a finite number".
5. **Fixed.** `docs/DECISIONS.md` names the totals that can be rebuilt, and those that can't.

**Could `require_complete` refuse a valid month?** Not in the data so far. Two small Eurostat requests for the EU27, with the
Extra-EU and Intra-EU totals, 2018-01 to 2026-10:
- **EUR and tonnes:** 76, 8708, 281820 and 2606 have both, in both flows and areas, in all 105 months to
  2026-09.
- **Supplementary quantity:** present in both flows and areas in the same 105 months.
- **2026-10:** no Intra-EU figures, so it is refused, as intended.

The thinnest slice is bauxite (2606). If a future month really had no bauxite trade in one flow and area, the
batch would be refused. That is a visible stop, not wrong data.

## New findings

6. **Not blocking — `pipeline/src/comext_pipeline/quality.py`, `require_complete`: supplementary quantity can
   still be partly missing.** It only has to exist somewhere in each month, flow and area. If it is missing
   for all of 8708, all of 76, or one code, totals included, the batch passes. Eurostat publishes no HS
   totals for it, so nothing else can show this. `docs/DATA_CONTRACT.md`, section 10, says facts are written
   "only if nothing is missing", and its completeness paragraph doesn't mention the supplementary rule.
   Describe the rule and this limit there. Requiring it for 76 and 8708 separately may be possible; I did
   not check that for every month.
7. **Not blocking — `pipeline/tests/test_transform.py`: three breaks of the new check pass every test:**
   checking imports only, accepting any reporter instead of the EU27, and taking the end month from the first
   chunk only. The other seven I tried are caught. A case without exports would cover the first.
8. **Not blocking — `quality.py`, `require_complete`: one message can mislead.** When supplementary quantity
   is missing, it lists `2606 supp_qty` and `281820 supp_qty`, which never exist.

## Not verified
- Criterion 5 with real golden values, as before.
- `transform` on months other than 2025-03 and 2019-06, and on a real batch of several months. I simulated the second month.

## Final verdict: APPROVED
All five findings are handled, and the new check is right for every month published so far. Findings 6 to 8
can be handled later.
