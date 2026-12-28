# Handover: Phase 1

**Built:** a page that runs four checks on load: saved workspace, remote Parquet, direct Comext
request and Excel export. The code is in `web/src/feasibility/`, and `render.yaml` describes the
preview site.

**Gate commands:**
```bash
uv sync --locked && pnpm -C web install --frozen-lockfile
pnpm -C web build && pnpm -C web test:e2e
LIVE=1 pnpm -C web test:e2e --grep @live    # one small request to Eurostat
```
The first run creates `web/test-data/range-test.parquet` (48 MB, synthetic).

**Still to do:**
1. Publish `range-test.parquet` on GitHub Pages: push it to a `gh-pages` branch, then select that
   branch under Settings → Pages. Its address will be
   `https://jonbeshahmadzai.github.io/EA_APP/range-test.parquet`.
2. Create the Render static site from `render.yaml`, with `VITE_RANGE_TEST_URL` set to the file's
   public address.
3. Check the preview in Chrome and Edge, note Firefox and Safari behaviour, and have Jonbesh try it
   on the work laptop.

**Limitations:** see `docs/VALIDATION.md`.
