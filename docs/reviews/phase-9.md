# Review — Phase 9 — Design system and clickable prototype

Environment: Linux x86_64, Python 3.12, uv, Node 22, pnpm 12.31, headless Chromium, gitleaks. Fresh clone of the local
repository, new venv, new `node_modules`.
Commit: `514f54f` (`phase-9-design-prototype`), compared with `main`. Date: 2026-12-28.

| # | Criterion | Builder said | Reviewer result | Evidence |
|---|---|---|---|---|
| 1 | A gallery page for every core component, light and dark | PASS, 14 pages | **FAIL** | `pnpm build:gallery` works and the 14 pages pass in both themes. The results grid of Data explorer (`web/src/ui/Grid.tsx`) has no page (finding 3) |
| 2 | Pictures of every screen in both themes | PASS, 46 pictures | **PASS** | All 46 are there: 15 screens and 8 states, twice. I looked at 22 of them, and at my own of other widths and states. At 1440 px the design is calm, clear and readable. At 1280 px it isn't (finding 2) |
| 3 | No serious or critical `axe` violations on any screen | PASS | **PASS** | The builder's tests pass. My own checks of cases they don't cover: 0 serious or critical |

Also passing: `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy`, `pytest` (290 passed, 3 live tests
deselected), `pnpm install --frozen-lockfile`, `format:check`, `lint`, `test` (25), `build`, `test:e2e` (18) and gitleaks on
the history. **CI is green** for this commit: `python`, `web` and `secret-scan`.

## Reviewer-only checks

**Figures.** I read the rendered pages of reports A to G, for imports and exports, in tonnes and euros (28 pages), and
calculated everything again from the local shared base with my own script, not with our SQL.

| What | Compared | Different |
|---|---|---|
| Table cells, with rows, order and names (report G: figures only), and the shares in the charts of report D | 15,055 | 0 |
| Chart figures on hover against the table, reports A, B, E and F | 2,360 | 0 |
| 12-month average in report C, on hover | 180 months | 0 |
| Data explorer: all rows of the grid | 263 | 0 |
| Data explorer: chart on hover, one product in tonnes | 132 | 0 |

The seven-partner rule of the share chart is followed in every block of report D, including watch-list partners.

**Sentences.** I clicked all 562. Each marks exactly the cells it quotes, in its own block. Editing, restoring and keeping an
edit apart per flow and measure work.

**Accessibility beyond the tests.** `axe` on all 15 screens at 1280 px (both themes), 1024, 1920 and 640 px. Also the explorer's
chart, the countries list, an empty search, wrong addresses, editing a sentence, the dialogs for saving, renaming, restoring,
extracting, deleting data and "What's new", and five states on six other screens. Only moderate remarks: the yellow
bar is outside a landmark, and some regions share a name.

**Do the tests notice broken code?** I made 16 changes. For the first 13 I ran the unit tests and the four click-through
tests. For the last three I ran the `axe` test of the screens.

| Changed | Changes | Not noticed |
|---|---|---|
| Figures, marks, notes, settings | 13 | 9 |
| Accessibility: a button without a name, a list without a label, low contrast | 3 | 0 |

**Screens and states.** All sections of 5.1 and all states of 5.2 exist. Missing parts are in finding 6.

**Files and dependencies.** No secrets, workbooks, licensed data or personal details. The new packages in the app have open
licences (MIT, ISC, Apache, OFL for the typeface). The reports and Data explorer make no request to another host.
`pnpm audit` reports one high and one moderate problem, both through ExcelJS, which `main` already has.

**Deviations** 1 to 7 in `docs/DECISIONS.md` are reasonable.

## Findings (numbered, file:line)

1. **Blocking — `web/src/screens/Explorer.tsx:88,141,209,228` and `web/src/screens/Home.tsx:80`: Data explorer shows figures
   under settings that they don't belong to.**
   - Choose Germany and Exports, and don't select "Show data". The form says Germany, Exports. The table still has EU27
     imports, and nothing says so. Only the chart has a title with "EU27 imports".
   - "Save as preset" saves only a name and the months of that query. The preset then opens the example: EU27, imports.
     The presets screen doesn't show reporter or flow either.

   Say above the results which query they answer, and that the form has changed since. Let a preset keep its query.
2. **Blocking — `web/src/report/ReportTable.tsx:67`, `web/src/screens/Report.tsx:276`: at 1280 px the last column is cut off.**
   `docs/DESIGN.md:66` says that the app is made for 1280 px and wider. There, in report G the whole column
   "Jan–Sep 2026 vs 2025 %" is out of sight, while two sentences next to it quote it. Nothing shows that the table scrolls.
   In report A it is cut through the figures: 4 of 10 blocks in tonnes by 19 to 77 px, 8 of 10 in euros by 10 to 84 px. Report F's
   Extra-EU block in euros has it too. The headers also break into four or five lines. At 1366 px nearly everything fits.
   Put the findings below the table on such screens, or make the columns narrower, and test it.
3. **Blocking — `web/src/ui/ui.stories.tsx`: the results grid has no gallery page.** `Grid.tsx` is the main component of Data
   explorer, with its own theme. Gate 1 asks for every core component, and `docs/DESIGN.md` says that the gallery has them all.
4. **Not blocking — `web/src/ui/Dialog.tsx:18`, `web/src/report/Findings.tsx:37,54`: the keyboard loses its place.** After closing
   the "Save as preset" dialog with Escape, or saving a sentence, the focus is on nothing, so Tab starts at the top of the page.
   All dialogs share this component. Return the focus to the button that opened it. Also, Enter doesn't confirm in the
   rename dialog, and Escape doesn't cancel editing a sentence.
5. **Not blocking — `web/src/report/build.ts`: almost nothing tests that the right figure is in the right place.** The handover says
   that Phase 10 keeps this file. The figures are right today, but these changes pass the tests that I ran:
   - both YTD columns swapped in every table
   - wrong series in the column charts, wrong partners in the line chart, a wrong grey part in the share chart
   - import figures shown for exports
   - another reporter, or another explorer query, with the example's figures
   - the source line or the note on Türkiye removed

   Unit tests of `build.ts` with a few invented rows would catch most of them.
6. **Not blocking — parts of the brief and the specification that are missing, and not in `docs/DECISIONS.md`:**
   - Home has no recent analyses (5.1).
   - Report B has no setting for 3 to 10 partners (`docs/ANALYSIS_SPEC.md:103`, `config/views.yaml:40`).
   - "Open as report" and "Open in Data explorer" drop the settings and open the example (`Explorer.tsx:239`, `Report.tsx:577`).
     For the prototype this is fine, but it should say so.
7. **Not blocking — wording that is wrong or unclear:**
   - `web/src/screens/Help.tsx:16`: flags are "Eurostat's remarks on a figure, such as confidential or provisional". This
     dataset has no flags from Eurostat. We set them ourselves, for hidden products and partners (`docs/DATA_CONTRACT.md`, section 6).
   - `web/src/screens/Report.tsx:336`: in report E, "the rest is every partner without its own row". Those rows are member states.
   - `web/src/screens/Explorer.tsx:379-383`: the question before extracting leaves out the reporter and the flow, and shows
     partners as codes.
   - `web/src/prototype/reports.ts:38`: "Who supplies each detailed product" is also shown for exports.
8. **Not blocking — `web/src/report/charts.ts:185`: 2025 has two colours.** It is light blue in report A and dark blue in report E,
   where dark means "now" according to `docs/DESIGN.md:52`.

## Not verified
- The live site and its data. I used the local copy of the shared base.
- A screen reader, Edge, Firefox and Safari.
- The colour blindness test that `docs/DESIGN.md` mentions.
- The other 24 pictures by eye. Many are the same screen in the other theme.
- Whether the nine unnoticed changes would fail another end-to-end test. The remaining ones check accessibility and earlier phases.
- The owner's approval of the design, which is separate.

## Verdict: CHANGES REQUESTED
The figures, charts and sentences are right everywhere I looked, and the design suits its users. Findings 1 to 3 must be fixed:
an analyst could copy EU27 imports as German exports, a main column is out of sight at a supported width, and one gate
criterion isn't met. All three are small. Findings 4 to 8 can be fixed at the same time.
