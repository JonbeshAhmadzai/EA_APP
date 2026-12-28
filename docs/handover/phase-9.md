# Handover: Phase 9

**Built:**
- `docs/DESIGN.md`: colours, type, numbers, charts, states and wording.
- `web/src/design/tokens.css`: the same as code, for both themes.
- `web/src/ui/`: the components. `web/src/report/`: tables, charts and findings of the reports.
- `web/src/screens/`: all sections and the first-run guide.
- `web/src/prototype/`: example figures and what the person did. Phase 10 replaces this folder.
- `docs/handover/phase-9/`: pictures of every screen and state.

**Try it:**
```bash
cd web && pnpm install && pnpm build && pnpm preview
```
The yellow bar at the top switches to the other states: loading, nothing found, error, offline, another browser.

**Gate commands:**
```bash
cd web && pnpm test && pnpm build && pnpm build:gallery && pnpm test:e2e
```

**For Phase 10:**
- `web/src/report/build.ts` turns rows of the shared queries into tables, charts and findings. It needs no changes for real data.
- `hasFigures`, the yellow bar and `/checks` go away.
- Report titles and settings are copied in `prototype/reports.ts`. Load them from `config/views.yaml`.

**Limitations:** see `docs/VALIDATION.md`.
