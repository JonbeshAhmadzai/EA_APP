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

---

# Re-check

Commit: `e76fa36` (`phase-9-design-prototype`), changes since `514f54f`. Date: 2026-12-28. New clone, new
`node_modules`, new venv. The review above is unchanged and applies to `514f54f`.

`uv sync --locked`, `ruff check`, `ruff format --check`, `mypy`, `pytest` (290 passed, 3 live tests deselected), `format:check`,
`lint`, `test` (39), `build`, `build:gallery`, `test:e2e` (22) and gitleaks pass. **CI is green** for this commit: `python`, `web`
and `secret-scan`.

| # | Gate criterion | Result |
|---|---|---|
| 1 | A gallery page for every core component | **PASS**, 15 pages, now with the results grid |
| 2 | Pictures of every screen in both themes | **PASS**, 46 pictures |
| 3 | No serious or critical `axe` violations | **PASS**, also on my own checks of the changed parts: the notice in Data explorer, "Opened recently", and three screens at 1280 px |

## The eight findings

1. **Fixed.** A heading above the results names the query they answer. After a change in the form, a notice says that the results
   are still for that query. Presets keep and show their query. The address is only partly done (finding 9).
2. **Fixed.** I measured six reports, all but C, in tonnes and euros, every 10 px from 1280 to 1430 px and every pixel from 1430 to
   1444 px. No table is cut off. The grid's headers fit too. The new place of the findings has a drawback (finding 10).
3. **Fixed.** The results grid has a gallery page.
4. **Fixed.** I opened all seven dialogs that I tried with the keyboard. The focus returns to the opener, or to the page if the opener is
   gone. Enter confirms in the dialogs with a field, but not with an empty name. Saving, restoring and Escape return to the pencil.
5. **Fixed.** The nine changes that passed last time now each fail a test.
6. **Fixed.** Recent analyses, 3 to 10 partners in report B, and settings that move along both ways. Details are in findings 11 and 12.
7. **Fixed.** All four texts.
8. **Fixed.** 2025 has the same blue in reports A and E.

**Figures again.** The same comparison as before on the 28 report pages: 15,055 table and share values and 2,360 chart figures,
0 different. All 562 sentences still mark the right cells. No requests to other hosts.

**Odd addresses.** I tried 17 for Data explorer and 7 for the reports, with unknown codes, wrong or reversed months, empty
lists and wrong numbers. Nothing crashed, and none showed figures for another query than the heading or the settings said.

**Do the tests notice broken code?** 19 changes, of which 15 are noticed. The other four are in finding 13.

## New findings

9. **Not blocking — `web/src/screens/Explorer.tsx:142,261,379`: "Show data" doesn't change the address.** Choose Germany, select "Show
   data", and reload: the EU27 example is back. After opening a link for France and selecting "Back to the example", the address still says
   France. Someone who copies the address then shares another query than the one on the screen. The reports do update theirs.
10. **Not blocking — `web/src/screens/Report.tsx:330-332`: under 1440 px, selecting a sentence makes the page jump.** The findings are
    below the chart, so the page scrolls up to the table and the sentence often leaves the screen. At 1280 × 720 px this
    happened with 6 of 12 sentences in report A and 8 of 12 in report D. The table's header can be out of sight too. All marked cells
    are visible. Findings between the table and the chart would be closer to the figures.
11. **Not blocking — `web/src/screens/Report.tsx:76,487`: the text of the settings leaves out the number of partners.** The comment says
    that the text has every setting. In report B, choose Top 8: "Opened recently" still opens Top 5, and a preset's text doesn't
    mention it. The preset itself does keep it.
12. **Not blocking — `web/src/prototype/query.ts:119`, `web/src/screens/Explorer.tsx:239`: "Open as report" widens the query without
    saying everything.** Two CN8 codes become the whole heading, 15 blocks for the example, but the message only mentions partners. A
    query for all partners opens as Extra-EU, without a message. The report's own settings are shown correctly.
    Smaller: an unknown reporter in the address (`?reporter=ZZ`) shows "ZZ" in the heading and EU27 in the list, and a
    query with a wrong month can be saved as a preset.
13. **Not blocking — four gaps in the tests.** The code is right today. These changes pass the unit tests and the seven click-through
    tests that I ran:
    - the heading above the results describes the form instead of the results, which is finding 1 again
    - "Open in Data explorer" sends no settings
    - "Opened recently" forgets a report's settings
    - choosing another number of partners in report B does nothing

    The first one matters most for Phase 10.

## Not verified
- The live site, a screen reader, and browsers other than Chromium.
- The colour blindness test.
- All new pictures by eye. I looked at one of them, and at five of my own of the changed screens.
- The owner's approval of the design, which is separate.

## Final verdict: APPROVED
The three blocking findings are fixed, and the fixes brought no wrong figures. Fix finding 9 and the first gap of finding 13
in Phase 10 at the latest, when Data explorer gets real queries.

# Review of the new look

Commit: `3682463`, compared with `e76fa36`. Date: 2026-12-28. **CHANGES REQUESTED**, 2 blocking.

Checked again on the rendered pages: Home against the stored rows (2,665 comparisons), reports A to G against the shared base
(15,055 values), chart figures (2,360) and all 562 sentences. No wrong figure. 25 of 25 browser tests, 39 of 39 unit tests, CI green.

14. **Blocking:** "All figures" on Home didn't open the chosen product group.
15. **Blocking:** a critical `axe` problem when the search, or a list to choose from, finds nothing.
16. The keyboard lost its place after the search.
17. Numbers under the lying bars ran together in 13 of 48 charts, and a month was cut off on Home.
18. On Home, the focus could be behind the toolbar.
19. In report C, a marked cell could be behind the header of the table.
20. The tests missed 7 of 10 deliberate breaks in the new code.
21. Three texts about the design didn't match the app.

15 and 19 were already in `e76fa36`.

**Re-check** at `d38df4a`: all eight are fixed, and the gate passes. **CHANGES REQUESTED** for one new problem:

22. **Blocking:** with the new search in lists, typing a country code and Enter often chose another country: NO gave Lebanon.
23. A mistyped block in the address (`#%E0`) broke the report.
24. The fixes of 17 and 19 had no test.
25. Cosmetic: some axes skip a number in the middle.

**Second re-check** at `0362291`: **APPROVED.** 22 to 24 are fixed: all 259 partner codes and all 289 product codes give the right
option. 29 of 29 browser tests, 41 of 41 unit tests, CI green. Two new findings, not blocking, for the start of Phase 10:

26. For 11 headings, typing the code and Enter chooses the division with the same single code. The figures are the same.
27. The highlighted option in a list can be out of view after typing. The list should scroll to the top.
