# Review — Phase 12, part 1 — Preparation, before the app is online

Commit: `e93e10b`. Date: 2026-12-28. On copies, with a small server that imitates Render as its documentation describes it. Written down by the
builder from the report of the reviewer.

| # | Criterion | Builder said | Reviewer result | Evidence |
|---|---|---|---|---|
| 1 | The real address loads in under 3 s | OPEN | **OPEN** | Not online yet |
| 2 | Browser tests against the real site | OPEN | **OPEN.** `APP_URL` works | 44 tests passed against the imitation |
| 3 | CSP and CORS | PASS, doesn't apply | **PASS** on the build | A live extract worked under the rules |
| 4 | No credentials in the app | PASS | **PASS** | A planted token was found |
| 5 | Runbook | PASS | **Not yet** | Findings 1, 2 and 3 |

`render.yaml` is valid by Render's own schema, and its build command works in a clean copy.

## Findings
1. **Blocking:** Render ignores changes outside `web/`, so changes in `config/` and `sql/` would not have been published.
2. The runbook didn't say that a rollback switches automatic publishing off.
3. Two instructions in the runbook could replace newer figures on the live site with older ones, and the script allowed it.
4. The limits of Render's free plan were missing.
5. "Every browser test fails when the rules refuse something" was too strong, and two tests didn't look at refusals.
6. The tests against the real site always use test figures, and don't check the offline mode there.
7. A missing file in `/assets/` is probably answered with the start page, kept for a year. To check on the real site.
8. Four small mistakes in the runbook and `render.yaml`.

Not checked: Render itself, the performance tests, GitHub's statements in the runbook, and the long pipeline commands.

## Verdict: CHANGES REQUESTED

## After the review, by the builder
1: a build filter. 2, 4, 8: the runbook. 3: `deploy_pages.sh` refuses older figures, with a test, and the runbook downloads everything again. 5: the sentence is corrected,
and both tests check it. 6: `web/e2e/real.spec.ts`, only for the real site. **7 is still open:** that
test will probably fail until we see what Render does.

# Re-check

Commit: `a5e5d40`. Date: 2026-12-28. Findings 1 to 5 and 8 are fixed, 6 mostly, 7 is open on purpose. Seven of nine attempts to publish an older base behaved as
they should. `ALLOW_OLDER=0` and a damaged live base got past the protection; both are fixed in the next commit, with a test. Three more small
points in the documents are corrected.

**Verdict on merging: APPROVED.** Whether Render follows the build filter must be tried once, with a change in `config/` only.
