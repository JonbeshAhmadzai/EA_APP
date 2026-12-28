# Comext Aluminium Trade App

Web app for aluminium trade analysis on Eurostat Comext data. The full specification is in
[AGENT_BUILD_BRIEF.md](AGENT_BUILD_BRIEF.md); progress is in [docs/VALIDATION.md](docs/VALIDATION.md).

## Setup

Needs [uv](https://docs.astral.sh/uv/), Node 22.22.2 or later, and pnpm (`corepack enable pnpm`).

```bash
uv sync
pnpm -C web install
pnpm -C web exec playwright install chromium
```

## Checks

```bash
uv run ruff check . && uv run ruff format --check . && uv run mypy && uv run pytest
pnpm -C web format:check && pnpm -C web lint && pnpm -C web test
pnpm -C web build && pnpm -C web build:gallery
pnpm -C web test:e2e   # tests what the two builds made; needs about 2 GB of free memory
```

`pnpm -C web dev` starts the development server, `pnpm -C web gallery` shows every component.
