# Review — Phase 0 — Monorepo and tooling

Environment: Linux x86_64, Python 3.12.3, uv 0.11.17, Node 22.23.2, pnpm 12.31.0 (corepack),
Playwright 1.61.1, gitleaks 8.30.1. Fresh clone from GitHub, new venv, new `node_modules`, new browser
profile. The uv and pnpm download caches and the installed Chromium were reused.
Commit: `2487e90` (head of PR #1). Date: 2026-12-28.

This replaces an earlier uncommitted review of the same commit. Every result below was re-run or
re-read for this review.

| # | Criterion | Builder said | Reviewer result | Evidence |
|---|---|---|---|---|
| 1 | `uv run pytest` and `pnpm -C web test` pass | PASS | **PASS** | 1 passed; 1 passed; both exit 0 |
| 2 | `pnpm -C web build` produces a static `dist/` | PASS | **PASS** | `index.html` and `assets/index-C40g-bkF.js` (218.48 kB); `test:e2e` against it: 1 passed |
| 3 | CI is green on the PR, with the run URL | PASS | **PASS**, URL missing from the log (finding 2) | [Run 52188402445](https://github.com/JonbeshAhmadzai/EA_APP/actions/runs/52188402445) on `2487e90`: `python`, `web` and `secret-scan` succeeded, every step |
| 4 | The secret scan passes | PASS | **PASS** | Local: 7 commits scanned, no leaks, exit 0. CI: `secret-scan` succeeded |

Also run, all exit 0: `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy`,
`pnpm install --frozen-lockfile`, `format:check`, `lint`.

**What was verified about CI.** The repo is currently public, so run, job and step results were read
from the GitHub API without credentials. The builder's run on `78bebb8`
([52188065266](https://github.com/JonbeshAhmadzai/EA_APP/actions/runs/52188065266)) is also green.
Not verified: the job log text (not opened) and the builder's screenshot (not seen).

## Reviewer-only checks

- **Fresh clone: PASS.** Everything above ran from it, and the tree stayed clean.
- **`.env` is ignored: PASS.** `git check-ignore` matches `.env` and `.env.local` at the root,
  `web/.env`, `web/.env.production`, `pipeline/.env` and `proxy/.env`. `.env.example` is tracked, with
  empty values.
- **No secrets in git history: PASS.** gitleaks and a manual search of history found none. Control: a
  random GitHub-style token, committed and then deleted in a throwaway clone, was detected (exit 1).

Diff review:

- **Tests are meaningful.** Each of these temporary changes in the scratch clone caused a failure:
  a hard-coded CLI version (pytest), a hard-coded version in `App.tsx` (Vitest), a type error (build),
  an untyped function (mypy), an unawaited promise (ESLint), an error thrown at startup (Playwright).
- **`live` tests** are excluded by default and selected by `-m live`.
- **Layout** matches section 4.2; later-phase files are absent, as `docs/DECISIONS.md` records.
- **CI** covers lint, test and build for both stacks, plus the secret scan. The pinned gitleaks
  SHA-256 matches the 8.30.1 archive used here.
- **Hard-coded values, SQL bypass, untested numbers in the UI:** none. There is no trade logic yet.

## Findings (numbered, file:line)

1. **Not blocking, needs Jonbesh's decision — the repo is public.** `AGENT_BUILD_BRIEF.md:589`
   specifies a private repo, and `.github/workflows/ci.yml:11` and `docs/VALIDATION.md:49` describe it
   as private. The brief, code and commit author email are readable by anyone. Make it private again,
   or record the change in `docs/DECISIONS.md` and correct those two lines.
2. **Not blocking — `docs/VALIDATION.md:42`: no CI run URL.** The gate asks for the run URL; the log
   links to the PR's `/checks` page and cites a screenshot. Add the run URL from row 3.
3. **Not blocking — `.gitignore:27-28`: `.xlsm` and `.xlsb` are not ignored.** The brief says no
   workbooks enter the repo, but only `*.xls` and `*.xlsx` are covered.

## Verdict: APPROVED

All four gates and the reviewer-only checks pass. No finding blocks the merge.
