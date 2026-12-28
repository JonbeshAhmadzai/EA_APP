# Review — Phase 3 — Reference data and divisions

Environment: Linux x86_64, Python 3.12, uv, gitleaks 8.30.1. Fresh clone from GitHub, new venv. No web
files changed, so no web checks were run.
Commit: `707dd9d` (`phase-3-reference-data`). Date: 2026-12-28.

| # | Criterion | Builder said | Reviewer result | Evidence |
|---|---|---|---|---|
| 1 | All CN8 codes in scope present, counts per group printed | PASS | **PASS** | My own parse of the live constraint gives the same 269 codes. Counts match: 76: 113 + 55 residual, 8708: 77 + 19, 281820: 1 + 1, 2606: 1 + 2 |
| 2 | Every CN8 code in exactly one division; problem codes listed | PASS | **PASS** | All 269 match the brief's table plus "Aluminium, not specified". See finding 1 for a gap in the check |
| 3 | Parent links CN8 → HS6 → HS4 → HS2 | PASS | **PASS** | All 370 rows checked separately: every parent exists, one level up, no repeated codes |
| 4 | A refresh is idempotent | PASS | **PASS** | Two live refreshes in separate processes gave identical SHA-256 for all three files, equal to the builder's |

Also passing: `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy`, `pytest` (48 passed, 2 live
tests deselected) and gitleaks over the whole history.

**CI is unverified.** There is no pull request or workflow run for this branch yet.

## Reviewer-only checks

**Descriptions.** Ten codes compared with Eurostat's live code list, all identical: 870850XX, 87083910,
87089997, 760511XX, 87089499, 87089910, 87089435, 87086091, 76XXXXXX, 281820XX. A script then compared all
370 descriptions and 279 geography names: no differences.

**Duplicate mapping.** I added `76042910` to Wire in `config/product_groups.yaml`. The tests failed and named
it: `With several: {'76042910': ['extrusions', 'wire']}`. Removing 7608 from Extrusions also failed, listing
all 15 unmapped codes.

**Other changes made on purpose,** in a scratch copy:

| Change | Result |
|---|---|
| `first_month` calculated as the latest month | A test fails |
| Two divisions given the same `id` | All tests **still pass** (finding 1) |
| Codes of Wire and Rolled plate swapped, or Scrap and Powders | All tests **still pass** (finding 2) |
| Descriptions replaced by "x"; `QR` and `QV` moved to Extra-EU; division positions all 1 | All tests **still pass** (finding 2) |
| Partner-count check or missing-name check switched off; start month hard-coded | All tests **still pass** (finding 2) |
| Geography rows left unsorted, so the order differs per run | All tests **still pass** (finding 3) |

**Beyond the gate, on live data:**
- **Intra/Extra classification is right.** For EU27, the individual partners in `geo` sum exactly to
  Eurostat's Extra-EU and Intra-EU totals for 76, 8708, 281820 and 2606, in both flows and every month from
  2018-01 to 2026-10. `QQ`, `QU` and `QX` had no trade there, so their area is untested.
- **First and last months** match my own calculation for every code. The table of stopped and started codes
  in `docs/DATA_CONTRACT.md` is correct for ordinary CN8 codes, and so is the count of 174 used codes.
- **Test fixtures are genuine.** Running the fixture script on fresh downloads gives identical files.

**Diff review:** no secrets, no trade figures in the UI, no SQL bypassed. The User-Agent is as agreed.

## Findings (numbered, file:line)

1. **Not blocking — `pipeline/src/comext_pipeline/reference.py:33-35`: two divisions can share an `id`.**
   With Powders given the id `scrap`, all tests pass, 7603 moves into Scrap and the divisions table has two
   `scrap` rows. Joining on `id` then returns every Scrap and Powders row twice, which would double their
   totals. The handover presents the tests as the check after editing this file. Reject repeated ids, with a
   test, before anything joins to this table.
2. **Not blocking — `pipeline/tests/test_reference.py:76-95, 126-135`: wrong assignments can go unnoticed.**
   Only four of the 14 divisions have a code checked, and descriptions, `QR`/`QV`, division order and three
   safeguards are not checked at all. Test one code per heading, one description, and each safeguard.
3. **Not blocking — `pipeline/tests/test_reference.py:153-179`: the idempotency test runs in one process,**
   where unsorted sets keep the same order. It can't catch output that changes between runs. The code sorts
   correctly today. Assert that each table is sorted.
4. **Not blocking — `docs/DATA_CONTRACT.md:92-103`: the list of new codes leaves out the residual codes.**
   Apart from `76XXXXXX`, every residual code in use first appears in 2022-01 or later. Hidden trade
   was therefore reported differently before 2022, which matters when comparing years. Add this.
5. **Not blocking — `docs/VALIDATION.md:201-243`: the Phase 3 entry has no date or commit SHA,** which the
   brief's template requires.

## Verdict: APPROVED

All four criteria pass on independent checks. The approval covers `707dd9d` only. CI still has to be green
on the pull request before merging. Fix finding 1 before Phase 5 uses the divisions.
