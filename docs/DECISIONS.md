# Decisions

## Phase 0

1. **One Python project at the repo root.** `pyproject.toml` sits at the root, with the code in
   `pipeline/`, so the brief's gate command `uv run pytest` works from the root.
2. **TypeScript 6.0.x, not 7.** `typescript-eslint` 8.77 supports TypeScript below 6.1 only.
   Upgrade when it supports 7.
3. **Playwright pinned to 1.61.1.** It uses Chromium build 1228, already installed on the
   development machine, which is short of disk space. Nothing else depends on this version.
4. **Secret scan runs the gitleaks binary, checked by SHA-256,** rather than a third-party
   action. It scans the whole git history.
5. **Dependencies arrive with the phase that uses them.** DuckDB, ECharts, ExcelJS, Tailwind and
   the rest of section 4.1 are not installed yet. `refresh.yml`, `backfill.yml` and
   `deploy-check.yml` are likewise left to their own phases.
6. **Brief renamed** from `AGENT_BUILD_BRIEF_v2.md` to `AGENT_BUILD_BRIEF.md`, the name its own
   instructions use.
7. **The repo is public for now** (Jonbesh, 2026-12-28). The brief specifies a private repo. While
   it is public, the brief, the code and commit author emails can be read by anyone, so no secrets,
   workbooks or licensed data may be committed. Actions usage stays lean in case it becomes private
   again.
