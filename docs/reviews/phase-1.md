# Review — Phase 1 — Browser feasibility proof-of-concept

Environment: Linux x86_64, Python 3.12.3, Node 22.23.2, pnpm 12.31.0 (corepack), Playwright 1.61.1
(headless Chromium), gitleaks 8.30.1. Fresh clone from GitHub, new venv, new `node_modules`, new browser
profiles. The uv and pnpm download caches and the installed Chromium were reused.
Commit: `376610f` (head of PR #2). Date: 2026-12-28.

| # | Criterion | Builder said | Reviewer result | Evidence |
|---|---|---|---|---|
| 1 | OPFS data survives a reload and a browser restart | PASS | **PASS** | Test passes. In a separate script, the visit count rose 0 to 7 without a gap over a reload and six browser restarts |
| 2 | Parquet over 20 MB read with range requests (GitHub Pages instead of R2, `docs/DECISIONS.md` Phase 1, item 7) | PASS | **PASS** | Local stand-in and the real Pages file: 6 GETs, all `206`, 1,408,865 of 48,021,344 bytes (2.9%) |
| 3 | Comext from the browser: direct or proxy, with headers | Direct OK | **PASS: direct OK** | `@live` test passed (run once). `HTTP/1.1 200`, `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: GET` |
| 4 | Proxy rejects other URLs | Not applicable | **Not applicable** | Criterion 3 passes directly; `proxy/` has no code |
| 5 | Exported `.xlsx` has header style, number format and image in `openpyxl` | PASS | **PASS** | Bold header, fill `FF1F3A5F`, `#,##0`, `0.0%`, one PNG |
| 6 | Deployed preview works in Chrome and Edge; Firefox/Safari documented | Deferred | **DEFERRED to Phase 12, not passed** | Jonbesh's decision (`docs/DECISIONS.md`, Phase 1, item 8). The work-laptop check moves with it |

Also run, all exit 0: `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy`, `pytest`,
`pnpm install --frozen-lockfile`, `format:check`, `lint`, `test`, `build`, `test:e2e` (5 passed),
gitleaks (no leaks). CI on `376610f` is green, every step of `python`, `web` and `secret-scan`:
[run 52197761272](https://github.com/JonbeshAhmadzai/EA_APP/actions/runs/52197761272).

## Reviewer-only checks

The brief lists none for Phase 1. Each change below was made temporarily in the scratch clone:

| Change | Result |
|---|---|
| `forceFullHTTPReads: true`, or no `filesystem` settings at all | Range test fails: one GET of the whole file |
| `allowFullHTTPReads: false` | Range test fails: the file can't be opened |
| Data server ignores ranges | Range test fails: whole file downloaded |
| Workspace opened in memory instead of OPFS | Persistence test fails |
| `CHECKPOINT` removed | Persistence test fails (finding 1) |
| Parquet extension not self-hosted | Host allowlist test fails |
| Number format changed; image removed | `openpyxl` test fails in both cases |
| CORS header removed from the mocked Comext response | Test **still passes** (finding 2) |

- **Hosts contacted:** Chromium's own network log, with the real Pages file and Comext mocked, lists
  only the app's origin, `jonbeshahmadzai.github.io` and `ec.europa.eu`.
- **Published file:** the Pages file has the same SHA-256 as the one the script generates here.
- **Diff review:** no secrets, no SQL bypass, no trade figures in the UI. The Excel sample uses made-up
  numbers and its chart says so.

## Findings (numbered, file:line)

1. **Not blocking — `web/src/feasibility/checks.ts:9`, `docs/VALIDATION.md:135-142`: saved data
   depends on `CHECKPOINT`, and this isn't documented.** Without that line, committed rows were lost
   after a browser restart: over successive visits the count went 0, 1, 0, 1, 0 instead of rising, and
   no error was shown. The current code is safe. Phase 10 will write presets, notes and pulls, so
   record in `docs/DECISIONS.md` that every write must be followed by a checkpoint, and say why in the
   code.
2. **Not blocking — `web/e2e/feasibility.spec.ts:28-33`: the mocked test can't detect a CORS
   problem.** It passes even when the mock sends no CORS header. Only the `@live` test proves
   criterion 3, and it isn't in CI. Say so in a comment, and re-run `@live` before the Phase 12
   release.
3. **Not blocking — `docs/DECISIONS.md:41-50`: two GitHub limits are missing from the Pages
   decision.** GitHub rejects files over 100 MB, and data committed to `gh-pages` stays in git history,
   so monthly refreshes would keep growing the repo. The secret scan fetches every branch
   (`.github/workflows/ci.yml:68`), so CI would slow down too. Settle the publishing method in Phase 6.
4. **Not blocking — `docs/VALIDATION.md:142`: the Phase 1 entry has no date or commit SHA**, which
   the section 9 template asks for. Add them, with the CI run above.
5. **Not blocking — `.env.example:3-6`: still lists the `R2_*` secrets**, which
   `docs/DECISIONS.md:50` says are no longer needed.

**Not verified:** Edge, Firefox, Safari, a normal (not headless) Chrome window, any company network and
`render.yaml`. The builder's claim that DuckDB-Wasm 1.33.1-dev57.0 loses data was not reproduced; npm
does tag that build `latest`.

## Verdict: APPROVED

Criteria 1, 2, 3 and 5 pass, 4 doesn't apply, and 6 is deferred by Jonbesh. No finding blocks the merge.
Jonbesh's approval to continue is still needed, because this phase has a human checkpoint. Until
Phase 12 there is no evidence that the app works on his work laptop.
