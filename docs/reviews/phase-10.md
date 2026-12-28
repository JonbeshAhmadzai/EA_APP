# Review — Phase 10 — Build the web app

Environment: the builder's working copy, Linux, Node 22.23.2, Playwright Chromium, one browser at a time with 1.8 GB of memory.
Commit: `ab000a8`. Date: 2026-12-28. Written down by the builder from the report of the reviewer.

| # | Criterion | Builder said | Reviewer result | Evidence |
|---|---|---|---|---|
| – | Python and web checks | pass | **PASS** | 296 Python tests, 57 unit tests, lint, types and formatting |
| – | Browser tests | 39 + 4 | **PASS, 43 of 43** | Run in four parts, without retries |
| 1, 1b | Analysis and Data explorer to Excel | PASS | **PASS** | Gate tests and own comparison |
| 2 | Persistence | PASS | **PASS** | Gate test |
| 3 | Backup and restore | PASS | **PASS as written**, see 1 | Five altered backups did no harm |
| 4 | Extract outside the base | PASS | **PASS as written**, see 2 and 3 | One live extract |
| 5, 6, 7 | Offline, performance, accessibility | PASS | **PASS** | App again 0.5 s, settings 0.4 s, first figures 3.8 s |
| 8 | No figures in components | PASS | **PASS** | Gaps of the rule in 9 |

## Reviewer-only checks
- 11 selections in all seven reports, compared with own SQL on the live base: 8,263 figures in tables, 0 different.
- 8 Excel files: 2,563 cells, 0 different from the screen. Data explorer: 17,047 rows, 0 different.
- 90 quick changes of settings, wrong addresses, SQL and HTML in the address and in a backup: no wrong figure, no harm.
- No secrets, workbooks or licensed data. Invented test figures can't reach the published base.

## Findings
1. **Blocking:** "Back up" failed when the workspace is only in memory: in other browsers, in a second tab, or when it is damaged.
2. **Blocking:** an extract of the newest month has no trade inside the EU yet, and nothing said so. For 7604, October 2026 looked
   like a fifth of September. Months without any figures counted as extracted.
3. The date of "My pull" could belong to an extract of another product.
4. A report could load forever after many others were opened.
5. With an extract in the address, nothing checked that it covers the query.
6. Copied SQL didn't run when all months are outside the shared base.
7. An open tab broke after a new version of the app.
8. An edited sentence stayed when its figures changed.
9. Gaps in the lint rule `app/no-figures`. No code uses them.
10. Small points: the count of tested states, a fixed text in Data status, "Stop" during saving, unknown partners in the address, and
    direct addresses on Render.

Not checked: a clean checkout, CI, other browsers, a screen reader, Excel itself, very large extracts, long sessions, and the
figures inside pictures.

## Verdict: CHANGES REQUESTED
