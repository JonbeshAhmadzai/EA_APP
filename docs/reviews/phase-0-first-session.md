# Review — Phase 0 — Monorepo and tooling

Environment: Linux x86_64, Python 3.12.3, uv 0.11.17, Node 22.23.2, pnpm 12.31.0 (corepack),
Playwright 1.61.1 / Chromium build 1228, gitleaks 8.30.1. Fresh clone from GitHub with a new venv,
new `node_modules` and a new browser profile. The uv and pnpm download caches and the installed
Chromium were reused.
Commit: `2487e90` (head of PR #1). Date: 2026-12-28.

| # | Criterion | Builder said | Reviewer result | Evidence |
|---|---|---|---|---|
| 1 | `uv run pytest` and `pnpm -C web test` pass | PASS | **PASS** | 1 passed; 1 passed; both exit 0 |
| 2 | `pnpm -C web build` produces a static `dist/` | PASS | **PASS** | `index.html` and `assets/index-C40g-bkF.js` (218.48 kB), same as the builder's output; `test:e2e` against it: 1 passed |
| 3 | CI is green on the PR, with the run URL | PASS | **PASS** | [Run 52188402445](https://github.com/JonbeshAhmadzai/EA_APP/actions/runs/52188402445) on `2487e90`: `python`, `web` and `secret-scan` all succeeded, every step. Read from the GitHub API |
| 4 | The secret scan passes | PASS | **PASS** | Local: gitleaks, checked against the SHA-256 in `ci.yml`: 7 commits scanned, no leaks, exit 0. CI: `secret-scan` job succeeded |

Also run, all exit 0: `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy`,
`pnpm install --frozen-lockfile`, `format:check`, `lint`.

## Reviewer-only checks

- **Fresh clone: PASS.** All of the above ran from it, and the tree stayed clean afterwards.
- **`.env` is ignored: PASS.** `git check-ignore` matches `.env`, `.env.local`, `web/.env`,
  `web/.env.production` and `pipeline/.env`. `.env.example` is tracked and has empty values only.
- **No secrets in git history: PASS.** gitleaks is clean over the full history. A manual search of
  history for secret-like file names and assignments found nothing. Control: a random GitHub-style
  token committed to a throwaway clone was detected (exit 1).

Diff review:

- **Tests are meaningful.** Each of these changes, made in the scratch clone, caused a failure:
  - a hard-coded CLI version (pytest)
  - a hard-coded version in `App.tsx` (Vitest)
  - an error thrown at startup (Playwright)
  - an unawaited promise (ESLint)
- **`live` tests** are excluded by default and selected by `-m live`.
- **Layout** matches section 4.2. Files that belong to later phases are absent, as
  `docs/DECISIONS.md` records.
- **CI** covers lint, test and build for both stacks, plus the secret scan. All four pinned action
  tags exist.
- **Hard-coded values, SQL bypass, untested numbers in the UI:** none. There is no trade logic yet.

## Findings (numbered, file:line)

1. **Resolved — `docs/VALIDATION.md:42`: no CI run URL was recorded.** The log links to the PR's
   `/checks` page and relies on a screenshot, and the reviewer could not reach the private repo's CI
   results, so the first verdict was CHANGES REQUESTED. Jonbesh then made the repo public, and the
   reviewer confirmed the run on the PR head (row 3) and the builder's earlier run on `78bebb8`
   ([52188065266](https://github.com/JonbeshAhmadzai/EA_APP/actions/runs/52188065266)), both green. The builder should copy the run URL into
   `docs/VALIDATION.md`.
2. **Minor — `.gitignore:27-28`: other workbook formats are not ignored.** `*.xls` and `*.xlsx` are
   covered, but `.xlsm` and `.xlsb` files can be committed. The brief says no workbooks enter the
   repo.

3. **Note — repo visibility.** The brief specifies a private repo, and it is currently public.
   Jonbesh should either make it private again or record the change in `docs/DECISIONS.md`.

## Verdict: APPROVED

All four gates and the reviewer-only checks pass. Findings 2 and 3 do not block the merge.
