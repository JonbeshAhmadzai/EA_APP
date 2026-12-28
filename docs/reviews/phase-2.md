# Review — Phase 2 — Data contract and Eurostat client

Environment: Linux x86_64, Python 3.12.3, uv, gitleaks 8.30.1. Fresh clone from GitHub, new venv. The
unpacked bulk files were reused, not downloaded again. No web files changed, so no local web checks.
Commit: `52c52b1` (head of PR #3). Date: 2026-12-28.

| # | Criterion | Builder said | Reviewer result | Evidence |
|---|---|---|---|---|
| 1 | Every contract item is backed by real responses, with URLs | PASS | **FAIL** | Nearly every figure reproduced, but the `WORLD` statement is wrong (finding 1) and some items have no URL (finding 2) |
| 2 | Live tiny query returns rows with the documented columns | PASS | **PASS** | `pytest -m live -k smoke`: 1 passed, 78,149,322 EUR |
| 3 | Golden values within 0.5% | Postponed | **POSTPONED to Phase 7, not passed** | The file has a header only, and the live golden test fails as intended. Substitute check assessed below |
| 4 | Retry and concurrency unit tests | PASS | **PASS** | 30 passed. The tests fail when the behaviour is broken (table below) |

Also run, all passing: `uv sync`, `ruff check`, `ruff format --check`, `mypy`, and gitleaks over the
whole history. CI on `52c52b1` is green for `python`, `web` and `secret-scan`:
[run 52201568675](https://github.com/JonbeshAhmadzai/EA_APP/actions/runs/52201568675).

## Substitute check for criterion 3

Sound for what it covers, and both months reproduce the recorded output exactly. It compares HS4
headings (plus 281820) for value and quantity. It doesn't cover CN8 codes, supplementary quantity or
the Extra/Intra aggregates, and `docs/VALIDATION.md` doesn't say so (finding 3).

I checked part of that gap separately, for 2025-03:
- **Italy, every in-scope CN8 code, both flows:** 6,830 values and 6,830 quantities, all identical to
  the bulk file. All 320 supplementary quantities returned by the API also match.
- **7604, Extra-EU and Intra-EU, both flows:** the API aggregates are within 8 EUR of the bulk sums.

Both sources are Eurostat, so this can't replace Jonbesh's golden values.

## Reviewer-only checks

**Contract URLs opened independently** (more than the three required):

| Source | Result |
|---|---|
| DSD | Version 7.0, dimension order as documented, no attributes |
| Constraint | 278 partners, three indicators, periods to 2026-12, and all product counts in section 4 match |
| Section 2 example | Same rows |
| Section 3 request | 87,225 rows, 1,493 zeros, and the same totals and residual values |
| 27 reporters against `EU27_2020`; Germany 7601, 7604, 7606 and 76 | Same figures |
| Section 7 | Same figures for `EU27_2020` |
| `WORLD` | **Contradicts the contract** (finding 1) |

**Golden value altered by 5%.** There are no golden values, so I took ten figures from the bulk file, in
the scratch clone only. Nine passed. The tenth (7607, Germany from China, tonnes), raised by 5%, was
reported as FAIL and the test failed.

**Code broken on purpose,** in the scratch clone:

| Change | Result |
|---|---|
| 429 not retried; three request slots; another error after three 503s | The matching test fails each time |
| Wrong tonnes divisor; 5% tolerance; overlapping chunks; `SUBMITTED` not recognised | Tests fail |
| Partner column filled from the reporter column | All tests **still pass** (finding 4) |
| Missing value turned into 0 | All tests **still pass** (finding 4) |
| Jitter removed | All tests **still pass** (finding 4) |

**Diff review:** no secrets, no personal details in the recorded answers, no trade figures in the UI.

## Findings (numbered, file:line)

1. **Blocking — `docs/DATA_CONTRACT.md:44-45`: `WORLD` does return rows.** It is empty for `EU27_2020`,
   but all 27 member states have it. For Germany (7604, imports, 2025-03) an all-partner request returns
   nine aggregates: `WORLD`, `EXT_EU27_2020`, `INT_EU27_2020`, `EXT_EU`, `INT_EU`, `EXT_EA`, `INT_EA`,
   `EXT_EA21` and `INT_EA21`. The contract names only two that return data. Anyone who excludes just those two
   would count German trade several times. Correct the statement and list every aggregate to leave out.
2. **Blocking — `docs/DATA_CONTRACT.md:44, 57-65, 87-89, 139`: items without a request URL.** The gate asks
   for one per item. Missing: `WORLD`, the 27-reporter check, the Germany checks and the HTTP 413 answer.
3. **Not blocking — `docs/VALIDATION.md:192`: the bulk check doesn't test unit conversion.**
   `pipeline/scripts/compare_with_bulk.py:24` compares units of 100 kg and never uses `units.py`. The
   conversion is covered by a unit test instead. Correct the sentence, and state the gaps listed above.
4. **Not blocking — `pipeline/tests/test_client.py:157-199`: the parsed columns are barely tested.** No test
   checks the partner column, that a missing value stays empty, or that jitter is applied. Add an
   assertion on one complete parsed row and one for each of the other two.
5. **Not blocking — `docs/DATA_CONTRACT.md:139`: HTTP 413 isn't guaranteed above 5 million cells.** A
   10.8 million cell request was refused with 413, but a 94 million cell request was queued and still
   `SUBMITTED` after 900 seconds. The client splits requests first, so it is safe. Note it in the contract.
6. **Not blocking — `docs/DATA_CONTRACT.md:118-125`, `docs/DECISIONS.md:74-78`: say that the latest month is
   judged on `EU27_2020`.** Eight member states (CZ, EE, ES, GR, IE, LT, LV, PT) already have Intra-EU
   data for 2026-10. Applied per country, the rule would give different months, against Jonbesh's decision.

Not verified: agreement with Jonbesh's own figures, and the 504-job backfill estimate beyond its
arithmetic. The human checkpoint is still open: Jonbesh needs to approve the contract.

## First verdict, at `52c52b1`: CHANGES REQUESTED (superseded by the re-review below)

The client is sound. Findings 1 and 2 are corrections to the contract, with no code change needed.

---

# Re-review — Phase 2

Commit: `c5b949b`. Date: 2026-12-28. Same scratch clone, checked out at this commit. Changes reviewed:
`52c52b1..c5b949b`.

Criteria 1, 2 and 4: **PASS**. Criterion 3: still **POSTPONED to Phase 7, not passed**. The default tests
(33 passed), `ruff`, `mypy`, gitleaks and the live smoke test pass. The live golden test still fails because
the file is empty, as intended. CI is green for all three jobs:
[run 52204186317](https://github.com/JonbeshAhmadzai/EA_APP/actions/runs/52204186317).

## Status of the first findings

| # | Status | Evidence |
|---|---|---|
| 1 | **Resolved** | The nine codes in `config/settings.yaml` are exactly the constraint's partner codes longer than two letters. Live, for 7604 in 2025-03: every member state's individual partners sum to its `WORLD`, in both flows. Germany's figures match (234,142,161 and 1,404,852,966) |
| 2 | **Resolved** | URLs or URL patterns added for all four items. The `WORLD` example, the 27-reporter request and the chapter 76 request for Germany return the stated figures |
| 3 | **Resolved** | `docs/VALIDATION.md:192` now states what the bulk check leaves out |
| 4 | **Resolved** | Repeating the three changes (wrong partner column, missing value to 0, no jitter) now makes a test fail each time |
| 5 | **Resolved** | The contract says a refusal isn't guaranteed |
| 6 | **Resolved** | The contract and `docs/DECISIONS.md` both name `EU27_2020` |

## New findings

7. **Not blocking — `docs/DATA_CONTRACT.md:48`: "Member states return all nine" isn't always true.** They
   return only the totals for which they have trade. Malta's 7604 exports in 2025-03 have five. Later code
   must not expect all nine.
8. **Not blocking — `docs/DECISIONS.md:69-70`: say who agreed the division for `76XXXXXX`.** Other
   decisions name Jonbesh. This one only says "agreed", and it adds a division to the brief's list, so
   confirm it with him in Phase 3, or name him here.

Not verified: the new HTTP 413 example, which I did not send, to avoid another oversized request. Its
estimate of 247,544,544 matches the arithmetic, and a smaller request got 413 in the first review. Also not
verified: agreement with Jonbesh's own figures. His approval of the contract is a separate checkpoint.

## Final verdict: APPROVED

Phase 2 is approved at `c5b949b`, with criterion 3 postponed to Phase 7.
