# Runbook

For whoever looks after the app. The app has no server of its own, and no passwords or keys.

| Part | Where |
|---|---|
| App | Render, a free static site, from `render.yaml` |
| Shared base (the figures) | GitHub Pages, branch `gh-pages`: <https://jonbeshahmadzai.github.io/EA_APP/base/v1/manifest.json> |
| Monthly refresh, backfill, checks | GitHub Actions: <https://github.com/JonbeshAhmadzai/EA_APP/actions> |
| Raw downloads | GitHub release `raw-data` |
| People's presets, notes and extracts | Only in their own browser |

## A refresh failed

GitHub sends an email, and Data status in the app warns after 45 days. The old figures stay online.

1. Open the run under Actions. The reason is under "Annotations".
2. Decide by the message:

| Message | What to do |
|---|---|
| `No answer after … attempts`, `still not complete` | Eurostat was down or slow. "Re-run failed jobs", if needed on the next day |
| `golden values don't match` | Eurostat may have corrected a figure from 2024-06 or 2025-03. Compare it with Eurostat's website. If the new figure is right there, change `reference/golden_values.csv`, merge, and start again. Otherwise don't publish |
| `totals don't match`, `parts of the EU27's trade are missing` | Eurostat's figures don't add up. Try again after a few days. The raw file is in the release `raw-data` |
| `Eurostat now has … partners`, `Add these totals to aggregate_partners` | Eurostat changed its lists. Update `config/settings.yaml`. A new total must be in `aggregate_partners`, or it would be counted twice |
| `Codes without a division` | Eurostat added a code. Put it in a division in `config/product_groups.yaml` |
| `Facts and products have different divisions` | See "Changing divisions" below |
| `The base would use …% of the limit` | See "Storage" below |
| `GitHub Pages doesn't show it after 20 minutes` | The new figures are on the branch. Look at <https://www.githubstatus.com>, then start the run again |

**Start a refresh by hand:** Actions, "Refresh", "Run workflow". Or push a tag such as `refresh-2027-01-21`.

**The schedule stopped:** GitHub pauses it after 60 days without activity in the repository. Actions, "Refresh", "Enable workflow". From then
on, the emails about failures go to whoever clicked that.

**Once a year:** Actions, "Backfill", "Run workflow". It brings corrections of older months.

## Go back to an earlier base

There is no history of the shared base. To replace wrong figures, fix the cause and run "Backfill" from the first wrong year. The app
shows the old figures until then.

## Storage

GitHub Pages allows 1 GB for a site. The base has 95 MB and grows by about 11 MB a year. While a new version is published, the changed files of the
version before stay too. A publish warns at 700 MB and stops at 900 MB. One file may have 100 MB; the largest has less than 8 MB.
If it ever gets full, raise `scope.start` in `config/settings.yaml`, then follow "Publish everything from a computer" below, with
`ALLOW_OLDER=1` before the last command, because months are missing on purpose. Start
the downloads at the new first month. `ALLOW_OLDER=1` also hides a refresh that ran in the meantime, so look at Actions again just before. Merge
the changed settings before the next refresh.

**Traffic on Render:** the free plan has 5 GB and 500 build minutes a month. A first visit takes roughly 10 MB, so that is enough for about 500 new visitors.
Above it, Render stops the site until the next month. **Don't add a payment method:** with one, Render charges for more traffic instead. The figures
come from GitHub and don't count.

A person's workspace is limited by their browser. The status line of the app shows its size, and extracts can be deleted under Workspace.

## Changing reports: `config/views.yaml`

It holds the names, questions, default settings, columns and charts of the reports. `docs/ANALYSIS_SPEC.md` describes every report, and a
test checks that both agree. After a change: `uv run pytest`, `pnpm -C web test`, then release. Columns with new calculations also need SQL in `sql/views/`.

## Changing divisions: `config/product_groups.yaml`

- **Only a name:** change it and release. The next refresh updates the list in the shared base.
- **Which codes belong to a division:** every month must change at the same time, so refresh and backfill refuse it. Follow
  "Publish everything from a computer", and release the app right after that, because it has the divisions too.

## Publish everything from a computer

Only for the two cases above. It replaces the whole shared base.

1. Under Actions, make sure that no refresh or backfill is running or waiting.
2. Download everything again, because corrections since the last download would be lost otherwise. Several hours:
   ```bash
   uv run python -m comext_pipeline reference
   uv run python -m comext_pipeline extract 2018-01 2018-12     # and so on, until the last complete month
   ```
3. Move the old `data/site` away. Transform each new batch, and publish all of them in one command:
   ```bash
   uv run python -m comext_pipeline transform BATCH_ID
   uv run python -m comext_pipeline publish BATCH_ID BATCH_ID …
   pipeline/scripts/deploy_pages.sh
   ```
   The last command refuses to replace months that are newer on the live site.

## Somebody lost their presets, notes or extracts

They are only in that person's browser, on that computer. Nobody else can see or restore them without a backup file.

- **With a backup file:** Workspace, "Restore a backup". This replaces everything in the workspace. A damaged file is refused, and nothing changes then.
- **Without one:** if the site data of the browser was cleared, they are gone.
- **"The app is already open in another tab":** close the other tabs of the app and reload.
- **"Your workspace could not be opened":** the app offers a new, empty workspace. Restore the last backup into it.

Advise people to make a backup now and then, and before they get a new computer.

## Keys

There are none to rotate. The workflows use GitHub's own token, which ends with each run. The app reads public addresses only. Every push
is scanned for secrets, and so is the finished app. If a secret is ever committed: withdraw it where it was made first, because it stays
in the history of the repository.

What needs protection are the two accounts, GitHub and Render: use two-factor authentication for both.

## Release a new version

1. Work on a branch `phase-…`, or open a pull request, so that GitHub runs all checks.
2. Merge into `main`. When the checks have passed, Render builds and publishes the app by itself.
3. Test the real site. This needs `uv sync`, `pnpm -C web install`, `pnpm -C web exec playwright install chromium`, and both builds
   (`pnpm -C web build`, `pnpm -C web build:gallery`):
   ```bash
   cd web && APP_URL=https://ADDRESS pnpm exec playwright test
   ```
   A computer with 8 GB may run out of memory. Then run it in parts: add `--project=chromium` and one of `site`, `analysis`, `flows`, `workspace`, `screens` or `real`. `real` is the only one with
   real figures. The last part is `--project=performance --no-deps`.
4. People get the new version at their next visit with a connection. Open tabs keep the old one until they are reloaded.

**Go back:** in Render, open the site, "Deploys", and "Rollback" next to the last good one. **This switches automatic publishing off.** When
the cause is fixed, go to "Settings" and set "Auto-Deploy" back to "After CI Checks Pass". Otherwise no later version appears.

**The figures and the app are independent.** A new `schema_version` of the manifest would lock out older versions of the app, so release the
app first.

## Addresses

The app may only talk to itself, the shared base and Eurostat. If the address of the shared base changes, change
`Content-Security-Policy` in `render.yaml`, `web/src/data/base.ts` and `web/e2e/app.ts` as well.
