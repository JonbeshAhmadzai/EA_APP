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
pnpm -C web build && pnpm -C web build:accounts && pnpm -C web build:gallery
pnpm -C web test:e2e   # tests what the three builds made; needs about 2 GB of free memory
```

`docs/RUNBOOK.md` says what to do when something fails, and how to release.

## Accounts

[docs/ACCOUNTS.md](docs/ACCOUNTS.md): signing in, access levels, the activity log, and how to set them up.

## Data

`.github/workflows/refresh.yml` downloads the newest 13 months again on the 20th of each month, checks them, and publishes the shared base.
To start it by hand, use "Run workflow" on GitHub under Actions, or push a tag:
```bash
git tag refresh-2027-01-20 && git push origin refresh-2027-01-20
```
`backfill.yml` (tag `backfill-2018-...`) downloads everything since 2018, one year after the other, in several hours. Run it once a year,
for older corrections. If a check fails, the
old figures stay online. If only the last step fails, the new ones were published, but GitHub didn't show them in time. Either way,
GitHub sends an email. "Re-run failed jobs" tries again.

## Development

`pnpm -C web dev` starts the development server, `pnpm -C web gallery` shows every component.
