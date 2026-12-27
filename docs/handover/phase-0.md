# Handover: Phase 0

**Built:** the repo layout; Python tooling (uv, ruff, mypy, pytest); web tooling (Vite, React,
TypeScript, ESLint, Prettier, Vitest, Playwright); `ci.yml` with Python, web and secret-scan jobs.

**Run it:** see the README for setup, then `pnpm -C web dev`.

**Gate commands:**
```bash
uv sync --locked && uv run pytest
pnpm -C web install --frozen-lockfile && pnpm -C web test
pnpm -C web build && pnpm -C web test:e2e
gitleaks git --redact --no-banner .
```
CI also runs `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy`,
`pnpm -C web format:check` and `pnpm -C web lint`.

**Limitations:** the app is a placeholder. Empty layout folders hold a `.gitkeep`.

**Open:** gate criterion 3. Push `main` and `phase-0-tooling` to a private GitHub repo, open the
PR, and add the CI run URL to `docs/VALIDATION.md`.
