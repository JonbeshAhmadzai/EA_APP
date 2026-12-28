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

---

# Re-review

Commit: `c0dd77f` (`phase-4-extraction`). Date: 2026-12-28. New clone from GitHub, new venv. The review
above is unchanged and applies to `8eda7d3`.

| # | Criterion | Result | Evidence |
|---|---|---|---|
| 1 | Three routes tested, asserting the route | **PASS** | As before |
| 2 | Retries, `partial`, and a resume that doesn't re-fetch completed chunks | **PASS** | See finding 1 below |
| 3 | Raw row count equals batch row count | **PASS** | Missing rows and repeated rows now each have a test |
| 4 | Live chunked download within the time limit | **PASS** | `3 seconds`, `complete 2 chunks 212370 rows`. Probably cached by Eurostat again |

Also passing: `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy`, `pytest` (72 passed, 3 live
tests deselected; five runs, same result) and gitleaks over the whole history.

**CI is still unverified.** There is no pull request or workflow run for this commit yet.

## The five findings

1. **Fixed (was blocking): interruptions.** Real `SIGINT` to the `extract` command, against a local fake
   server, during request 10 of 56:

   | Presses | Requests in total | Recorded / files on disk | Exit after | Requests by `resume` |
   |---|---|---|---|---|
   | 1 (two runs) | 11 | 11 / 11 | 0.9 s | 45 |
   | 2 | 11 | 11 / 11 | 0.9 s | 45 |
   | 3 | 11 | 11 / 11 | 0.9 s | 45 |
   | 8 | 11 | 8 / 10 | 0.9 s | 48 |

   Every resume completed. Before the fix, one press led to all 56 requests, and the resume made 50.
   - **Disk full** from the first chunk, or after three: 2 and 5 requests of 12. The original error is
     raised, finished chunks are recorded, and the resume fetches only the rest.
   - **Waiting for a queued job** with a 60-second poll: Ctrl-C ended it at once, with no further request.
   - **Random timing:** 285 runs, each with 1 to 3 Ctrl-C presses at random moments. No deadlock, no request
     after the stop, no chunk recorded wrongly, and every batch resumed to the right raw file.
2. **Fixed for the cases reported.** Missing, empty, truncated and zero-filled chunk files are downloaded
   again, and only those. See finding 6 for a rarer case.
3. **Fixed.** Every code-breaking change from the first review now makes a test fail, including the ones that
   passed before.
4. **Fixed.** A second `resume` on a running batch stops with "already being downloaded". The first one
   finished, with never more than 2 requests at once. `docs/DECISIONS.md` says that two different batches can
   still add up to 4, and that the lock doesn't work on Windows.
5. **Fixed.** The live test now fails above 900 seconds.

## New findings

6. **Not blocking — `pipeline/src/comext_pipeline/extract.py`, `has_chunk`: damage inside a chunk file is
   missed.** The check reads only the row count, which Parquet keeps at the end of the file. With 200 bytes
   overwritten near the start, the check passes and `resume` fails every time with a `ComputeError`, as in finding 2.
   No wrong data is written. This needs disk corruption, so it is unlikely. Reading the whole chunk
   in the check would cover it.
7. **Not blocking — `pipeline/tests/test_extract.py`: one part of the fix is untested.** With the
   `client.cancel()` call removed from `_download`, all tests pass. Ctrl-C would then wait for queued Eurostat
   jobs, up to 15 minutes. `test_cancel_ends_a_long_wait` tests the client alone.

Several quick Ctrl-C presses can leave a few finished chunks unrecorded (at most 4 in my runs), so they are
downloaded again. That is harmless.

## Not verified
- CI.
- A live interruption against Eurostat on this commit. All interruption tests above used a fake server.
- The backfill estimate, as before.

## Final verdict: APPROVED
All five findings are fixed. Findings 6 and 7 can be handled later. CI should be green before merging.
