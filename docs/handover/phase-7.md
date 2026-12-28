# Handover: Phase 7

**Built:**
- `docs/ANALYSIS_SPEC.md`: what each report shows, and how every number is made.
- `config/views.yaml`: the settings of the reports.
- `sql/views/`: the queries for reports A, D, E and F. `pipeline/src/comext_pipeline/analysis.py` runs them.
- `docs/handover/phase-7/`: the sample pack.
- `reference/golden_values.csv`: 18 control values from Eurostat's bulk files. Every publish checks them.

## Sample pack

EU27 imports in tonnes, up to September 2026.

| Report | Excel | Image |
|---|---|---|
| A, extrusions (7604 + 7608) | [open](phase-7/Summary_Extrusions_EU27_Imports_2026-09.xlsx) | [open](phase-7/Summary_Extrusions_EU27_Imports_2026-09.png) |
| D, plates, sheets and strip (7606) | [open](phase-7/CN8_7606_EU27_Imports_2026-09.xlsx) | one per code, such as [76061292](phase-7/CN8_76061292_EU27_Imports_2026-09.png) |
| E, extrusions from Türkiye | [open](phase-7/Destinations_Extrusions_TR_EU27_Imports_2026-09.xlsx) | [open](phase-7/Destinations_Extrusions_TR_EU27_Imports_2026-09.png) |

The app will look different. Rows, order, periods and numbers will be the same.

## For Jonbesh

Nothing here blocks the next phase. When there is time:
1. Compare a few numbers with your own workbooks. Small differences can come from Eurostat's revisions.
2. Look through "Choices" in `docs/ANALYSIS_SPEC.md`, and say what should change.

**Gate commands:**
```bash
uv sync --locked && uv run pytest
uv run pytest -m live pipeline/tests/test_golden.py     # 18 small requests to Eurostat
uv run python pipeline/scripts/sample_pack.py           # rebuilds the pack from the live base
```

**Limitations:** see `docs/VALIDATION.md`.
