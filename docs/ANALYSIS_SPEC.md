# Analysis specification

What every report in the Analysis section shows, and how each number is made. It refines section 6 of
`AGENT_BUILD_BRIEF.md`. The settings are in `config/views.yaml`, the calculations in `sql/views/`.

Jonbesh asked Claude to make the open choices. They are listed in [Choices](#choices) and can still be changed.

## Rules for every report

### Settings

| Setting | Default | Options |
|---|---|---|
| Reporter | EU27 (`EU27_2020`) | any EU member state |
| Partners | Extra-EU | Intra-EU, or all |
| Flow | imports | exports |
| Measure | tonnes | € thousand |
| Top N | 10 (report B: 5) | report B: 3 to 10 |

### Periods

The **latest month** is `data_as_of` in the manifest, the same for the whole app. With 2026-09 as an example:

| Name | Period | Header |
|---|---|---|
| `y2`, `y1`, `y` | the three full years before the latest month's year | `2023`, `2024`, `2025` |
| `ytd_prior` | January to the latest month, one year earlier | `Jan–Sep 2025` |
| `ytd_current` | January to the latest month | `Jan–Sep 2026` |

The YTD label is `Jan` when the latest month is January, `H1` when it is June, and `Jan–{Mon}` otherwise.

### Formulas

| Column | Formula | Header |
|---|---|---|
| `pct_year` | (`y` − `y1`) / `y1` | `2025 vs 2024 %` |
| `pct_ytd` | (`ytd_current` − `ytd_prior`) / `ytd_prior` | `Jan–Sep 2026 vs 2025 %` |
| `share_y` | `y` / the block's total `y` | `Share 2025 %` |
| `share_ytd` | `ytd_current` / the block's total `ytd_current` | `Share Jan–Sep 2026 %` |
| `eur_per_tonne` | value in EUR / tonnes | `€/t` |

- Sums are rounded to 3 decimals, as precise as Eurostat's own figures. Percentages use these, not the displayed
  figures.
- A change is blank when either figure is missing, or when the earlier one is displayed as 0. Otherwise 0.001 t
  growing to 24 t would show as +2,429,200%.
- €/t is blank when the tonnes are missing or displayed as 0.

### Numbers

- Tonnes, € thousand and €/t: thousands separator, no decimals. Percentages: 1 decimal.
- `–` means that no trade was recorded. `0` means trade of less than half a unit. In Excel, `–` is an empty cell.

### Rows

- Partners are sorted from largest to smallest on `y`, then on `ytd_current`, then by code.
- Only countries are ranked. High seas, stores and provisions, and partners that Eurostat doesn't name (codes
  `QP` to `QZ`) count only in the rest and the total. Otherwise high seas would be the 9th largest
  extrusion supplier.
- **Rest** is every partner without its own row, so the rows always add up to the **Total**. It is called
  "Rest of world", or "Rest of EU" when the partners are Intra-EU.
- **Total** is the sum of all partners. Phase 5 checks it against Eurostat's published totals.
- Names leave out Eurostat's notes on history: "Switzerland", not "Switzerland (incl. Liechtenstein 'LI' ->
  1994)". Codes are never changed.

### Products

A product is a division, a heading (HS4), or an 8-character code (CN8). Eurostat's "not elsewhere specified" codes,
which end in `XX`, count in the division or heading they start with. `76XXXXXX` belongs to none, and appears
only in report G as "Aluminium, not specified".

### Footer

Every report shows: Eurostat Comext DS-045409, the latest month, the extraction date, flow and measure. When
they apply, it also shows notes on:
- the rest row and the `–` sign
- the watch list
- confidential trade: hidden products are in the `XX` codes, hidden partners in the rest
- the United Kingdom, Switzerland, Norway, Iceland, Liechtenstein and Türkiye: they don't report to Comext, so the
  figures are what EU countries declare

## Reports

### A. Division summary
- **Question:** who are the main partners for each product group?
- **Inputs:** none. The settings above apply.
- **Filters:** reporter, flow, partners, the codes of the division, `y2` to `ytd_current`.
- **Rows:** one block per division: Primary, Extrusions, Wire, Rolled: plates, sheets, strip, Rolled: foil, Structures,
  Scrap, Alumina, Bauxite, Automotive parts. In each block the top 10 partners, the rest and the total.
- **Columns:** `y2`, `y1`, `y`, `ytd_prior`, `ytd_current`, `pct_year`, `pct_ytd`.
- **Sort and top N:** largest first on `y`, top 10.
- **Number format:** as above.
- **Chart:** per block, clustered columns for the top 10 partners. Series: `y`, `ytd_prior`, `ytd_current`.
- **SQL:** `partner_summary.sql`, once per block.

### B. Monthly trend by partner
- **Question:** how did trade with the main partners develop from month to month?
- **Inputs:** one product.
- **Filters:** reporter, flow, partners, product, January 2022 to the latest month.
- **Rows:** one block per year: a row with only the year, then a row per month up to the latest month. A second
  table has one row per partner, the rest and the total.
- **Columns:** the top partners, the rest and the total. The second table has one column per year, always January to
  the latest month, with the YTD label (`Jan–Sep 2022`, `Jan–Sep 2023`, …).
- **Sort and top N:** partners from left to right, largest first on `y`. Top 5, adjustable from 3 to 10.
- **Number format:** as above.
- **Chart:** one line per top partner, continuous over the years. The rest and the total are only in the table.
- **SQL:** `monthly_trend.sql`.

### C. Partner and product detail
- **Question:** how does trade in one product with one partner develop?
- **Inputs:** one partner and one product.
- **Filters:** reporter, flow, partner, product, January 2022 to the latest month.
- **Rows:** one per month, without gaps. A month without trade shows `–`.
- **Columns:** month, `qty_tonnes`, `value_eur` in € thousand, and `eur_per_tonne` if switched on.
- **Sort and top N:** oldest month first. No top N.
- **Number format:** as above.
- **Chart:** columns per month for the chosen measure, and a line with the 12-month average: the month and the 11
  before it, in the same unit and on the same axis. Months without trade count as 0 in the average.
  The average for early 2022 also uses months of 2021, which are not shown.
- **SQL:** `partner_product_detail.sql`.

### D. CN8 breakdown with market share
- **Question:** who are the main partners for each detailed product, and what is their share?
- **Inputs:** one heading (HS4), such as 7606 or 7607.
- **Filters:** reporter, flow, partners, heading, `y` to `ytd_current`.
- **Rows:** one block per CN8 code with trade in these periods, in the order of the codes. All `XX` codes of the
  heading share the last block, such as `7606 XX`, so the blocks add up to the heading. In each block: the
  top 10 partners, then watch-list partners outside the top 10, the rest and the total.
- **Columns:** `y`, `ytd_prior`, `ytd_current`, `pct_ytd`, `share_y`, `share_ytd`.
- **Sort and top N:** largest first on `y`, top 10. Watch-list rows are sorted the same way.
- **Watch list:** Switzerland, Norway, United Kingdom, Bahrain, Oman. Marked with ★ everywhere in this report, and
  shown even without trade. Those outside the chosen partners, for example with Intra-EU, are left out.
- **Number format:** as above.
- **Chart:** per block, two 100% bars, for `share_y` and `share_ytd`. It names the seven partners with the
  largest share in either period, if that is at least 1%, in the order of the table. This includes watch-list
  partners outside the top 10. The others share one grey part.
- **SQL:** `cn8_breakdown.sql`.

### E. Top EU destinations for a supplier
- **Question:** which member states trade most with one partner?
- **Inputs:** one partner and one product.
- **Filters:** flow, partner, product, all 27 member states, `y2` to `ytd_current`.
- **Rows:** the top 10 member states, "Rest of EU" and "EU27 total", which is the sum of the 27.
- **Columns:** `y2`, `y1`, `y`. Next to them a separate block: `ytd_prior`, `ytd_current`, `pct_ytd`.
- **Sort and top N:** largest first on `y`, top 10.
- **Number format:** as above.
- **Chart:** horizontal bars for the top 10 member states, `y` only.
- **SQL:** `supplier_destinations.sql`.

### F. Extra-EU and Intra-EU
- **Question:** how much trade is with the rest of the world, and how much inside the EU?
- **Inputs:** one product. The partners setting doesn't apply.
- **Filters:** reporter, flow, product, `y2` to `ytd_current`.
- **Rows:** a block for Extra-EU and a block for Intra-EU, both like report A. A third block has three rows:
  Extra-EU total, Intra-EU total and grand total, which is their sum.
- **Columns:** `y2`, `y1`, `y`, `ytd_prior`, `ytd_current`, `pct_year`, `pct_ytd`, in all three blocks.
- **Sort and top N:** largest first on `y`, top 10. The third block has a fixed order.
- **Number format:** as above.
- **Chart:** the chart of report A for the first two blocks. None for the third.
- **SQL:** `partner_summary.sql`, once with `extra_eu` and once with `intra_eu`. `extra_intra_totals.sql` for the third
  block.

### G. Country focus
- **Question:** what does the reporter trade with one partner?
- **Inputs:** one partner. The partners setting doesn't apply.
- **Filters:** reporter, flow, partner, `y2` to `ytd_current`.
- **Rows:** all 14 divisions. Each row links to report C for that division. There is no total row: adding
  tonnes of bauxite, metal and car parts means nothing.
- **Columns:** `y2`, `y1`, `y`, `ytd_prior`, `ytd_current`, `pct_year`, `pct_ytd`.
- **Sort and top N:** the order of `config/product_groups.yaml`. No top N.
- **Number format:** as above.
- **Chart:** none.
- **SQL:** `country_focus.sql`.

## Findings

A report can show up to 5 sentences made from templates, such as "Türkiye was the largest named supplier outside
the EU in 2025 with 222,655 t".
- **Every number in a sentence is a cell of the report, as displayed.** A test compares each sentence with its
  own cells, and with their periods and names. Clicking a sentence shows the cell.
- "Named", because a partner that Eurostat doesn't name can be larger. It counts in the rest row.
- A sentence says which trade it is about: "total imports from countries outside the EU", not "total imports".
- No sentence is made about an amount displayed as 0, or about the largest or highest when two look the same.
- Report G says "of the percentage changes shown". Trade that stopped has no percentage, so it gets its own
  sentence: "No imports of Wire from Russia were recorded in 2025, after 6,800 t in 2024."
- Changes are only quoted from a % column, shares only from a share column.
- Users can edit the sentences. Their version is saved with the report in their workspace.

## Excel export

- One sheet per block, with the title, the settings, a styled header, the table, the chart and the footer. The header and
  the first column stay visible while scrolling.
- `data`: the rows behind the report: `period, reporter, partner, product_cn8, hs4, division, flow, value_eur,
  qty_tonnes, flags`.
- `metadata`: settings, latest month, extraction date, sources, the meaning of the flags, and the app version.
- File name: `{Report}_{Group}_{Reporter}_{Flow}_{LatestMonth}.xlsx`, such as
  `Summary_Extrusions_EU27_Imports_2026-09.xlsx`.

## Choices

### Open in the brief
These are the brief's **[confirm]** items. Claude kept its defaults.

- [x] **Measure:** tonnes first, with a switch to euros.
- [x] **Euros:** shown in thousands. Millions would turn small partners into 0.
- [x] **Order of the blocks in report A:** Primary, Extrusions, Wire, Rolled: plates, sheets, strip, Rolled: foil, Structures,
  Scrap, Alumina, Bauxite, Automotive parts.
- [x] **Chart in report A:** clustered columns, for the latest full year and both YTD periods.
- [x] **Chart in report C:** monthly columns with a 12-month line. The line is an average, because a 12-month sum
  would need a second axis.
- [x] **Watch list in report D:** Switzerland, Norway, United Kingdom, Bahrain, Oman.

### Not covered by the brief
- [x] High seas, stores and unnamed partners are never ranked.
- [x] A change is blank when the earlier figure is displayed as 0.
- [x] Report A leaves out four divisions, as the brief does: Powders, Tube fittings, Other articles, and Aluminium, not specified.
  They are in report G.
- [x] Report D puts all `XX` codes of a heading in one last block.
- [x] The chart of report D names at most seven partners.
- [x] Report G has no total row and no chart.

## Analyses of a person's own file (`sql/own`)

`read.sql` reads the rows, `profile.sql` says what is in them, and `lines.sql` starts every analysis: it picks the level, the partners, the products and
the periods. Every figure on the page comes from one of these queries.

| Analysis | Query | Figures |
|---|---|---|
| Full report | several | total, top partners, top products, increases and decreases, balance, dependence |
| Top partners, Top products, EU countries | `table` | amount per period, change from a year earlier and from the first period, share |
| Market share | `table` | share per period, change in percentage points |
| Growth rates | `table`, sorted by change | change in amount and percent, part of the total's growth, average per year |
| Country focus | `focus`, `balance` | products of one country, its share and place among all countries of the file |
| Trend | `table` | total and the seven largest, by month, quarter, half-year or year |
| Price per tonne | `table` | euros ÷ tonnes, only of rows that have both |
| Trade balance | `balance` | exports − imports, exports ÷ imports |
| Pivot table | `pivot` | any two of partner, product, reporter, period and flow; amounts or % of row, column or total |
| Dependence | `concentration` | number of partners, share of the largest and of the three largest, sum of squared shares (0 to 10,000) |

Periods: full years, January to the latest month of each year, 12 months up to the latest, half-years, quarters, months.
"A year earlier" is always the same period one year before.
