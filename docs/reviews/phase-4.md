# Review — Phase 4 — Extraction pipeline

Environment: Linux x86_64, Python 3.12, uv, gitleaks 8.30.1. Fresh clone from GitHub, new venv. No web
files changed, so no web checks were run.
Commit: `8eda7d3` (`phase-4-extraction`). Date: 2026-12-28.

| # | Criterion | Builder said | Reviewer result | Evidence |
|---|---|---|---|---|
| 1 | Three routes tested on recorded responses, asserting the route | PASS | **PASS** | All three tests pass. Recording every chunk as `sync` makes `test_async_route` fail |
| 2 | Retries, `partial`, and a resume that doesn't re-fetch completed chunks | PASS | **FAIL** | Works after Eurostat errors and `kill -9`. After Ctrl-C or a disk error, finished chunks are downloaded again (finding 1) |
| 3 | Raw row count equals batch row count | PASS | **PASS** | Checked in code and in the route tests. The missing-row half has no failing-case test (finding 3) |
| 4 | Live chunked download within the time limit | PASS, 23 s of 900 | **PASS** | `complete 2 chunks 212370 rows`, 1.3 s. Eurostat probably answered from its cache, so this doesn't confirm the 23 s |

Also passing: `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy`, `pytest` (60 passed, 3 live
tests deselected) and gitleaks over the whole history.

**CI is unverified.** There is no pull request or workflow run for this branch yet.

## Reviewer-only checks

The brief lists none for this phase. These are my own, against a local fake Eurostat server unless marked live.

**Interruptions**

| Interruption | Result |
|---|---|
| `kill -9` between saving a chunk and saving `batch.json` | Resumes. Only the unrecorded chunks are repeated (2 of 20) |
| `kill -9` while `batch.json` or a chunk is being written | Resumes, same |
| `kill -9` while the raw file is written, or just after | Resumes with no new requests |
| `kill -9` while chunks are being deleted | Batch is complete and correct. Leftover chunk files stay on disk |
| Ctrl-C | **Keeps downloading, and loses the record** (finding 1) |
| Disk full when saving a chunk | **Same** (finding 1) |
| Chunk file missing or empty, chunk marked complete | **Resume fails every time** (finding 2) |
| Two `resume` commands on one batch | **4 requests at once, both crash** (finding 4) |

One process never had more than 2 requests running. Batch state is changed only by the main thread, so I
found no thread-safety problem within a process.

**Do the tests notice broken code?** Changes made in a scratch copy:

| Change | Result |
|---|---|
| Resume repeats everything; no save after each chunk | A test fails |
| Early stop removed; limit of three failures removed | A test fails |
| Row check removed; uniqueness check removed; partner left out of the key | A test fails |
| Stop at once on a rejected request, removed | All tests **still pass** (finding 3) |
| Row-count comparison removed, uniqueness kept | All tests **still pass** (finding 3) |
| `batch.json` written in place; chunks deleted before the batch is marked complete | All tests **still pass** (finding 3) |
| `extract` limited to EU27 or to imports; exit code 0 for an unfinished batch | All tests **still pass** (finding 3) |

**The builder's full-scope month.** I read the two raw files in the working folder. Both have 674,390 rows,
all unique, and they are identical. A small live request, parsed separately (Malta and Ireland, 6 codes, both
flows, value and quantity, 2025-03), matched the raw file exactly: 1,438 rows.

**Diff review:** no secrets, no trade figures in the UI, no SQL bypassed. Scope and limits come from settings.
The local raw folder is recorded in `docs/DECISIONS.md`.

## Findings (numbered, file:line)

1. **Blocking — `pipeline/src/comext_pipeline/extract.py:151-180`: after Ctrl-C or a disk error, the batch
   keeps downloading and forgets what it downloaded.** Leaving the `with ThreadPoolExecutor` block waits for
   every queued chunk. The breaker is not opened, and results are no longer written to `batch.json`.
   - Ctrl-C on `extract` for one month, at request 8 of 56: the process made all 56 requests before exiting.
     It recorded 6 chunks as complete, although 56 chunk files were on disk. `resume` then made 50 requests.
     Three presses made no difference; in one run, two presses did end it early.
   - Disk full while saving chunks (`save_chunk` is outside the `try`): all 20 requests of a test batch were
     sent, and none was recorded.

   This fails criterion 2 for the most ordinary interruption, and breaks the politeness rule. On the
   backfill it could mean hours of unwanted requests, then the same again. On any unexpected
   exception, stop queued chunks from starting, and record those that finished. Add tests for both cases.
2. **Not blocking — `extract.py:162, 186-195`: a missing or damaged chunk file can't be recovered.** If a
   chunk is marked complete but its file is missing or empty, `resume` stops with a `FileNotFoundError` or
   `ComputeError` traceback every time, without downloading it again. The only way out is a new batch, or
   editing `batch.json`. Files are not flushed to disk, so a power cut could cause this. Check
   the files of completed chunks when resuming, and download bad ones again.
3. **Not blocking — `pipeline/tests/test_extract.py:158-192`: some safeguards are untested.**
   - `test_rejected_request_stops_the_batch` allows 3 calls, which the three-failure limit gives anyway.
   - `docs/VALIDATION.md` cites `test_repeated_rows_are_refused` for missing rows too, but it only covers
     repeated ones.
   - `full_scope_queries` and the exit code in `__main__.py` have no test. A lost flow or reporter would go
     unnoticed.
4. **Not blocking — `extract.py:142-147`: two processes can run the same batch.** Two `resume` commands made
   4 requests at once and crashed on each other's temporary files. A lock file per batch would prevent it.
5. **Not blocking — `test_extract.py:215-236`: the live test doesn't check the time limit** that criterion 4
   names. It only prints the result.

## Not verified
- CI.
- The builder's live `kill -9` run and its timings. I tested the same behaviour offline and did not repeat the
  full-scope download.
- The 2.7-hour backfill estimate, which rests on one timing, as the builder says.

## Verdict: CHANGES REQUESTED
Finding 1 must be fixed. The normal path is sound, and the downloaded data is correct.
