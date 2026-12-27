# Validation log

## Phase 0 — Monorepo and tooling   Status: PASS (builder; awaiting review)

**Goal:** the section 4.2 layout, with working Python and web tooling and CI.

**Acceptance criteria:**
1. `uv run pytest` and `pnpm -C web test` pass.
2. `pnpm -C web build` produces a static `dist/`.
3. CI is green on the PR, with the run URL.
4. The secret scan passes.

### Evidence

Run on commit `e6166ea`, in the working tree and in a fresh `git clone` with a new venv and
`node_modules`. All nine checks exited 0 in both. Output below is from the working tree.

**1. Smoke tests — PASS**
```
$ uv run pytest
pipeline/tests/test_smoke.py .                                           [100%]
============================== 1 passed in 0.35s ===============================
$ pnpm -C web test
 Test Files  1 passed (1)
      Tests  1 passed (1)
```
Control: changing the reported version in the CLI, and the version text in `App.tsx`, made the
respective test fail.

**2. Static build — PASS**
```
$ pnpm -C web build
dist/index.html                  0.33 kB │ gzip:  0.24 kB
dist/assets/index-C40g-bkF.js  218.48 kB │ gzip: 68.42 kB
✓ built in 347ms
$ pnpm -C web test:e2e
  ✓  1 [chromium] › e2e/smoke.spec.ts › the production build renders without console errors
```

**3. CI green on the PR — PASS**

PR #1, commit `78bebb8`. Runs: https://github.com/JonbeshAhmadzai/EA_APP/pull/1/checks
```
CI / python (pull_request)        Successful in 11s
CI / secret-scan (pull_request)   Successful in 6s
CI / web (pull_request)           Successful in 41s
```
Source: a screenshot of the PR page supplied by Jonbesh. The builder has no API access to the
private repo, so the reviewer should open the link and confirm.

**4. Secret scan — PASS locally** (the CI job is covered by criterion 3)
```
$ gitleaks git --redact --no-banner .
5 commits scanned.
no leaks found
```
Control: a random GitHub-style token committed to a throwaway clone was detected (exit 1).
`.env` is ignored; `.env.example` is not.

**Also run:** `ruff check`, `ruff format --check`, `mypy` (strict), `prettier --check` and
`eslint` — all exit 0.

### Known limitations
- The app is a placeholder page showing its name and version.

### Date / commit SHA
2026-12-28 / code `e6166ea`, CI run on `78bebb8`
