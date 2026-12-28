# Handover: Phase 11

**Built:** the monthly refresh.

- `pipeline/src/comext_pipeline/refresh.py`: finds the newest complete month, and decides which months to download.
- `python -m comext_pipeline refresh [--start 2024-01 --end 2024-12]`: downloads, checks and adds the figures to the local base.
- `publish.py`: compares each month with the version before, and keeps the result in `history` in the manifest.
- `.github/workflows/refresh.yml`: on the 20th of each month, by button, or by a tag `refresh-...`.
- `.github/workflows/backfill.yml`: every year again, by button, or by a tag `backfill-2018-...`.
- The app: Data status shows the refreshes and warns when one is late. Countries without trade come last. An extract stays complete
  when Eurostat adds a code later.

**Try it:** `git tag refresh-YYYY-MM-DD && git push origin refresh-YYYY-MM-DD`, then look at Actions on GitHub. This publishes to the live
base when every check passes.

**Gate commands:**
```bash
uv run pytest && uv run ruff check . && uv run mypy
pnpm -C web lint && pnpm -C web test && pnpm -C web build && pnpm -C web build:gallery && pnpm -C web test:e2e
uv run python -m comext_pipeline verify https://jonbeshahmadzai.github.io/EA_APP/base/v1
```

**For Phase 12:**
- After the merge, run the first complete backfill, so that the raw files of all years are on GitHub.
- Ask Jonbesh whether GitHub's email about the failed test runs arrived.

**Limitations:** see `docs/VALIDATION.md`.
