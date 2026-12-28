# Review — Phase 11 — Scheduler and refresh

Commit: `e9e82bd`. Date: 2026-12-28. A fresh clone on the same laptop. No request to Eurostat. Written down by the builder from the report of the
reviewer.

| # | Criterion | Builder said | Reviewer result | Evidence |
|---|---|---|---|---|
| 1 | A run by hand succeeds, and the app shows it | PASS, by tag | **PASS, by tag** | GitHub's API, the live manifest, and the app on a copy of the base. A new month was only seen with an invented Eurostat |
| 2 | An altered value is corrected and logged | PASS | **PASS** | Repeated with real figures |
| 3 | A failing check blocks publishing | PASS, email open | **PASS, email open** | Steps and messages of the run |
| 4 | Minutes | PASS | **PASS** | Calculated again |

308 Python tests, 67 unit tests and 42 browser tests passed. GitHub's three checks were green, and gitleaks found nothing.

## Reviewer-only checks
With an invented Eurostat: failures halfway, missed months, six kinds of missing figures, a newest month that disappears, a gap before the base, NULL and 0
in the log of corrections. Also nine wrong years for the backfill, with commands in them. "I found no way to publish wrong, partial or
older figures."

## Findings, none blocking
1. An extract could count as complete for a code that Eurostat adds later, even if it never asked for that heading.
2. The first requests to Eurostat had no long retry.
3. A waiting refresh could be replaced by a newer run.
4. A backfill hid that a refresh was late.
5. One date of extraction stood for all months.
6. A run with nothing to download still published, and showed old corrections as new.
7. Five statements in the documents were not exact.
8. Every step of the workflow had GitHub's token.
9. No test for the late warning and the history, and two slips in the wording.

Not checked: the schedule, the button, the email, a backfill of several years, "Re-run failed jobs", full logs, the performance test on the laptop,
Eurostat's calendar, other browsers, and a screen reader.

## Verdict: APPROVED
The reviewer recommended fixing 1 before the merge, and 2, 3 and 4 before 2027-01-20. All nine are handled.
