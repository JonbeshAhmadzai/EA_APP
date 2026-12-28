# Review — Phase 6 — Publish the shared base

Environment: Linux x86_64, Python 3.12, uv, gitleaks. Fresh clone of the local repository, new venv. No web
files changed, so no web checks were run locally.
Commit: `9e230e6` (`phase-6-publish`). Date: 2026-12-28.

| # | Criterion | Builder said | Reviewer result | Evidence |
|---|---|---|---|---|
| 1 | Size within budget | PASS, 95.1 MB | **PASS** | The manifest adds up to 95.1 MB in 39 files. The whole `gh-pages` branch takes 137 MB, because it also holds the 43 MB test file from Phase 1. The limit is 1 GB |
| 2 | Publishing twice gives identical files | PASS | **PASS** | On a copy of the real base: all nine batches again, then 2025-03 alone from another batch. Each time only `manifest.json` differed |
| 3 | A killed publish leaves the previous base valid | PASS | **PASS** for the base, no app yet | `kill -9` at 16 moments from 0.5 to 9.5 seconds, and a full disk at 4 sizes. The manifest stayed the old one and `verify` passed every time |
| 4 | Checksums match, tampering is detected | PASS | **PASS** for files | One bit flipped in 4 random fact files and all 3 dimension files: refused every time. Changes to the manifest itself mostly pass (finding 3) |
| 5 | A query for `hs2=76, year=2025` reads only those files | PASS, 1 of 36 | **PASS** | `Total Files Read: 1` out of 36, on the local copy and on the live base over HTTPS. A filter on `period` alone opens all 36, so the app must also filter on `year` |

Also passing: `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy`, `pytest` (159 passed, 3 live
tests deselected), and gitleaks on the history and on `gh-pages`. `verify` on the live address passes.

**CI is green** for this commit: `python`, `web` and `secret-scan`.

## Reviewer-only checks

**The live base** is identical to the builder's `data/site`, file by file. `gh-pages` has one commit. A range
request from another origin returns `206` with `access-control-allow-origin: *`.

**Against Eurostat's API,** with my own queries on the live files:

| Check | Figures compared | Different |
|---|---|---|
| 8 random samples, 2018 to 2024 and 2026: 3 reporters, 6 partners, 12 codes, all measures | 15,085 | 0 |
| EU27, Germany and Malta, Extra-EU and Intra-EU, all headings, all 105 months, EUR | 20,917 | 0 |
| The same, tonnes | 20,917 | 0 |

**Against the bulk files,** with my own SQL, all 27 countries:

| Month | Lines | Only in bulk | Only in base | Largest difference |
|---|---|---|---|---|
| 2024-06 | 107,130 | 0 | 0 | 0.5 EUR, rounding |
| 2025-03 | 109,562 | 0 | 3 | 0.5 EUR, rounding |

The three extra lines in 2025-03 have 0 EUR and 0 tonnes. Supplementary quantities match too, and are NULL
exactly where the bulk file has no unit.

**Logic:**
- 12,504,390 rows, no duplicate keys. All 28 reporters have all 105 months.
- The 27 countries add up to the EU27 in both flows and areas. No partner totals are in the base.
- Every partner and code is in the dimension files. Folder names match the rows inside.
- The United Kingdom is `GB`, outside the EU, in every year. Eurostat rejects `XI` and `XU` for this dataset.
- EUR and tonnes are never NULL. 8,294 values are a published 0.

**Transform** repeated on the raw files of 2021 and 2026: both facts files are byte-identical.

**`deploy_pages.sh`,** only against a local bare repository. It leaves one commit, keeps files outside
`base/`, and the result passes `verify`. It refuses a damaged base, a site over the limit, a branch changed
since the fetch, and a remote without `gh-pages`.

**Do the tests notice broken code?** 42 changes to publishing, the commands, the settings and the
supplementary rule: 23 fail a test, 19 pass every test (finding 4).

**Phase 5 findings:** 6 and 8 are fixed. Of the three breaks in 7, two are now caught. Taking the end month from
the first chunk still passes the tests.

**Diff review:** no secrets, workbooks or licensed data. The commit on `gh-pages` shows Jonbesh's name
and email address, like every commit in this public repository.

## Findings (numbered, file:line)

1. **Not blocking — `pipeline/src/comext_pipeline/publish.py:226-233`: two publishes before one deploy remove
   files the live site still uses.** "Previous" means the last local publish, not the last deployed one.
   I published a changed 2024 twice: after the second time, the 2024 file that is live now was gone from the
   folder. Deploying then breaks pages that are open. It also breaks new visits for up to 10 minutes, because GitHub
   lets browsers cache the manifest that long. `docs/DATA_CONTRACT.md`, section 11, promises the opposite. Let the
   deploy script keep the files named in the live manifest. Fix this before the app uses the base.
2. **Not blocking — `publish.py:75-124`: changing a division leaves the base inconsistent, without a warning.**
   The division is stored in the facts and in `products`. I moved 7608 to another division in
   `products.parquet` and published only 2026. The publish succeeded, and 68,637 rows of 2025 and 2026
   disagreed with the product table. The older years have the same problem. Phase 7 may change divisions. Compare the two
   before the switch, or document that every batch must be transformed and published again.
3. **Not blocking — `publish.py:127-134`: `verify` trusts most of the manifest.** These changes to the manifest
   all pass: `data_as_of` 2027-12, `golden_check` "pass", schema version 9, a wrong year or size for a file, a file
   listed twice (its rows would count double), chapter 76 of 2025 left out, no facts at all, and no
   dimensions. `publish` writes none of these itself. Comparing size, year, `hs2`, months and duplicates would
   be cheap. A changed `golden_check` can't be noticed without a separate checksum.
4. **Not blocking — `pipeline/tests/test_publish.py`: important steps can be removed without a test failing.**
   The code is right today. These pass every test:
   - writing files directly instead of through a temporary file, also the manifest
   - deleting old files before the manifest is replaced, or checking the size after it
   - `verify` skipping the dimension files, all facts after the fourth, or the row count
   - new dimension files not checked before the switch
   - the `publish` and `verify` commands doing nothing, `verify` ignoring the address, or `publish` exiting with
     0 after an error
   - previous files left out of the size, and blocking at 99% instead of 90%
   - a wrong `built_at` or `eurostat_extracted_at`, batches ordered by name instead of date, no compression, and one large
     row group

   `deploy_pages.sh` has no test at all, although it force-pushes. The first two matter most.
5. **Not blocking — `publish.py:80-110`: an older batch can silently replace newer data.** The newest batch wins
   only within one command. I published a newer 2024 batch and then the older one: the old figures came back, and
   `eurostat_extracted_at` still showed the newer date. Refuse this, or warn.
6. **Not blocking — `pipeline/scripts/deploy_pages.sh:27`: files that are not in the manifest are deployed too.**
   Only `.tmp` files are removed. A stray file in `base/`, for example from a killed publish, goes
   online. It is harmless for readers, and the next publish removes it.
7. **Not blocking — `publish.py:156-158`, `__main__.py:169`: two errors end in a Python traceback.** `publish`
   with a damaged local manifest, and `publish` with an unknown batch. Nothing is changed in either case.

## Not verified
- The app loading the base after a failed publish: there is no app yet. I did not read the live base from a browser.
- A real deploy to GitHub, and how Pages behaves while it switches.
- The download itself: 2 hours, 504 chunks. I repeated `transform` for 2021 and 2026 only.
- Real golden values, postponed to Phase 7.
- A power cut during a publish. I tested only killed processes and a full disk.
- Two publishes at the same moment: three tries went well, which proves little.

## Verdict: APPROVED
All five criteria are met, apart from the app in criterion 3, which doesn't exist yet. Every published figure I
compared is right. Handle finding 2 before divisions change in Phase 7, and finding 1 before the app
reads the live base.
