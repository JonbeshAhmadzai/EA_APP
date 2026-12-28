# Handover: Phase 6

**Built:**
- `pipeline/src/comext_pipeline/publish.py`: the shared base and its manifest, `publish` and `verify`.
- `pipeline/scripts/deploy_pages.sh`: puts the base on GitHub Pages.

**Online:** 2018-01 to 2026-09, 12.5 million rows, 95.1 MB, at
`https://jonbeshahmadzai.github.io/EA_APP/base/v1/manifest.json`. The layout and rules are in
`docs/DATA_CONTRACT.md`, section 11.

**Use it,** after `extract` and `transform`:
```bash
uv run python -m comext_pipeline publish BATCH_ID...
uv run python -m comext_pipeline verify
pipeline/scripts/deploy_pages.sh            # needs push access to the repository
```

**Gate commands:**
```bash
uv sync --locked && uv run pytest
uv run python -m comext_pipeline verify https://jonbeshahmadzai.github.io/EA_APP/base/v1
```

**Limitations:** see `docs/VALIDATION.md`.
