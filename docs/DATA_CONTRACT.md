# Data contract: Comext DS-045409

What Eurostat really returns, checked on 2026-12-28. `{API}` is
`https://ec.europa.eu/eurostat/api/comext/dissemination`. Settings live in `config/settings.yaml`.

## 1. Structure

Source: `{API}/sdmx/2.1/datastructure/ESTAT/DS-045409?references=none` (DSD version 7.0)

| Position | Dimension | Code list | Values we use |
|---|---|---|---|
| 1 | `freq` | CXT_FREQ | `M` |
| 2 | `reporter` | CXT_FREE_ISO | `EU27_2020` and the 27 member states. Greece is `GR` |
| 3 | `partner` | CXT_FREE_ISO | All |
| 4 | `product` | CXT_NC | Prefixes 76, 8708, 281820, 2606 |
| 5 | `flow` | CXT_EU_FLUX | `1` import, `2` export |
| 6 | `indicators` | CXT_INDICATORS | See section 5 |
| 7 | `TIME_PERIOD` | | `YYYY-MM` |

The only measure is `OBS_VALUE`. **There are no attributes, so there are no flags** (section 6).

Code lists: `{API}/sdmx/2.1/codelist/ESTAT/{code list}`. A code list also holds codes this dataset
rejects. The codes really allowed are in the constraint:
`{API}/sdmx/2.1/contentconstraint/ESTAT/DS-045409`.

## 2. Request and answer

`{API}/sdmx/2.1/data/DS-045409/M.EU27_2020.TR.7604.1.VALUE_IN_EUROS?format=SDMX-CSV&startPeriod=2025-01&endPeriod=2025-03`

```
DATAFLOW,LAST UPDATE,freq,reporter,partner,product,flow,indicators,TIME_PERIOD,OBS_VALUE
ESTAT:DS-045409(1.0),16/12/26 11:00:00,M,EU27_2020,TR,7604,1,VALUE_IN_EUROS,2025-01,78149322
```

- Several codes in one dimension are joined with `+`. An empty dimension means all codes.
- A valid request without data returns the header only, with HTTP 200.
- An unknown code, or a period outside the constraint, returns HTTP 400 and
  `INVALID_QUERY_DIMENSION_VALUE`, naming the code.

## 3. Partners

- **Extra-EU is `EXT_EU27_2020` and Intra-EU is `INT_EU27_2020`.** `EU27_2020_EXTRA` and
  `EU27_2020_INTRA` are in the code list, but the dataset rejects them.
- **Nine partner codes are totals, not partners:** `WORLD`, `EXT_EU27_2020`, `INT_EU27_2020`,
  `EXT_EU`, `INT_EU`, `EXT_EA`, `INT_EA`, `EXT_EA21` and `INT_EA21`. An all-partner request returns
  them next to the countries, so leave all nine out of any sum. They are listed in
  `config/settings.yaml` as `aggregate_partners`.
- A member state returns each total it has trade for, up to all nine. `EU27_2020` returns only `EXT_EU27_2020` and `INT_EU27_2020`, so its
  world total is the sum of those two.
- Intra-EU also contains `QR`, `QV` and `QY` (trade with no named EU partner). `QP`, `QS`, `QW` and
  `QZ` are among the Extra-EU equivalents.

Example: `{API}/sdmx/2.1/data/DS-045409/M.DE+EU27_2020..7604.1.VALUE_IN_EUROS?format=SDMX-CSV&startPeriod=2025-03&endPeriod=2025-03`.
Germany's individual partners sum to 234,142,161, equal to its `WORLD`. Adding all rows, totals
included, would give 1,404,852,966.

Check: EU27 imports of chapter 76 at CN8 level, 2024, value. Request:
`M.EU27_2020..{all 8-character codes starting 76}.1.` for 2024-01 to 2024-12.

| | Sum of partners | Eurostat aggregate |
|---|---|---|
| Intra-EU (27 members, QR, QV, QY) | 57,098,475,812 | 57,098,475,812 |
| Extra-EU (all others) | 29,615,831,809 | 29,615,831,809 |

**Individual countries.** All 27 member states are separate reporters, and each partner country is a
separate row. Check: 7604, 2025-03, value, the 27 reporters against `EU27_2020`, from
`{API}/sdmx/2.1/data/DS-045409/M.{the 28 reporters}..7604.1+2.VALUE_IN_EUROS?format=SDMX-CSV&startPeriod=2025-03&endPeriod=2025-03`
(reporters joined with `+`, as in `config/settings.yaml`):

| Flow | Partner | Sum of 27 countries | EU27_2020 |
|---|---|---|---|
| Import | Extra-EU | 174,312,775 | 174,312,775 |
| Import | Intra-EU | 687,197,723 | 687,197,723 |
| Export | Extra-EU | 182,448,708 | 182,448,708 |
| Export | Intra-EU | 784,502,113 | 784,502,113 |

## 4. Products

Allowed 8-character codes, from the constraint:

| Scope | CN8 | Residual (`XX`) |
|---|---|---|
| 76 | 113 | 55 |
| 8708 | 77 | 19 |
| 281820 | 1 | 1 |
| 2606 | 1 | 2 |

HS2, HS4 and HS6 totals are published as 2-, 4- and 6-character codes. The constraint covers all
years since 1988, so it includes discontinued codes. Of the 269 codes above, 174 had EU27 trade
between 2018-01 and 2026-10.

**Codes change over time.** These stopped or started since 2018. Eurostat does not link old codes to
new ones, so a CN8 series can break even when trade does not. HS4 and HS6 totals are unaffected.

| Last month | Stopped | Started the next month, same HS6 |
|---|---|---|
| 2021-12 | 76061110 | 76061130, 76061150 |
| 2021-12 | 76061220 | 76061230, 76061250 |
| 2021-12 | 76072090 | 76072091, 76072099 |
| 2022-12 | 76011000 | 76011010, 76011090 |
| 2022-12 | 76012020 | 76012030, 76012040 |

Also new: 76061211 and 76061219 (2019-01), 87082210 and 87082290 (2022-01).

**Hidden trade was reported differently before 2022.** Apart from `76XXXXXX`, every residual code in
use first appears in 2022-01 or later. Until 2021, all hidden chapter 76 trade is under `76XXXXXX`.
Comparisons of a heading across that date can shift
slightly. EU27 trade, value, Extra-EU plus Intra-EU, as a share of chapter 76:

| Year | Import `76XXXXXX` | Import, other residuals | Export `76XXXXXX` |
|---|---|---|---|
| 2018 | 2.76% | none | 1.85% |
| 2019 | 3.67% | none | 1.91% |
| 2020 | 2.57% | none | 1.83% |
| 2021 | 2.60% | none | 1.48% |
| 2022 | 1.61% | 0.15% | 1.75% |
| 2023 | 2.19% | 0.19% | 1.85% |
| 2024 | 2.08% | 0.14% | 1.80% |
| 2025 | 1.01% | 0.12% | 1.72% |
| 2026, to September | 1.45% | 0.05% | 1.97% |

EU27 exports in chapter 76 have no other residual codes. Request:
`M.EU27_2020.EXT_EU27_2020+INT_EU27_2020.{76 and its residual codes in use}.1+2.VALUE_IN_EUROS` for
2018-01 to 2026-09.

**Residual codes must be kept.** `760120XX` means "Trade of subheading 760120, not elsewhere
specified": trade published without its exact CN8 code. `7601XXXX` does the same for a heading and
`76XXXXXX` for the chapter.

- They were 1,918,388,101 of 86,714,307,621 EUR, or 2.2%, of the 2024 imports in section 3. Of
  that, `76XXXXXX` was 1,799,992,743 EUR, which belongs to no HS4 heading.
- Germany, imports, 2025-03, value: the CN8 codes of 7601 sum to 503,555,756. Adding `760120XX`
  (4,992,926) gives 508,548,682, exactly the published 7601. 7604 and 7606 match without residuals.
- For the same month, the 16 headings plus `76XX` sum to 1,784,902,729, exactly the published 76.

Requests for the two Germany checks, both ending in
`?format=SDMX-CSV&startPeriod=2025-03&endPeriod=2025-03`:
`{API}/sdmx/2.1/data/DS-045409/M.DE..{7601, 7604, 7606 and their 8-character codes}.1.` and
`{API}/sdmx/2.1/data/DS-045409/M.DE..76+7601+7602+7603+7604+7605+7606+7607+7608+7609+7610+7611+7612+7613+7614+7615+7616+76XX.1.`

## 5. Indicators and units

| App column | Comext code | Conversion |
|---|---|---|
| `value_eur` | `VALUE_IN_EUROS` | None |
| `qty_tonnes` | `QUANTITY_IN_100KG` | Divide by 10 |
| `supp_qty` | `SUPPLEMENTARY_QUANTITY` | None. Unit depends on the CN8 code |

These are the only three allowed. Supplementary quantity exists for some CN8 codes only, and was
absent at HS4 level for 7601, 7604 and 7606.

## 6. Flags and confidentiality

**DS-045409 publishes no flags.** Confidential, provisional or missing data is never marked, so the
"c" marker in section 6.4 of the brief can't be shown. What we can see instead:

- **Hidden product:** the trade is under a residual `XX` code.
- **Hidden partner:** the trade is under `QX`, `QY` or `QZ`, "countries and territories not
  specified for commercial or military reasons".
- **No row** means no published trade. It must stay empty, not become 0. Eurostat does publish real
  zeros: 1,493 of the 87,225 rows in the section 3 request.

## 7. Latest month

Member states report trade with non-EU countries earlier than trade with each other. For
`M.EU27_2020..7604.1.VALUE_IN_EUROS` from 2026-07, last updated 2026-12-16:

| Month | `EXT_EU27_2020` | `INT_EU27_2020` |
|---|---|---|
| 2026-08 | 173,814,300 | 540,615,745 |
| 2026-09 | 191,306,305 | 752,374,081 |
| 2026-10 | 177,792,467 | none |

The latest **complete** month is therefore 2026-09. The app uses it everywhere, and ignores the
partial 2026-10. **It is judged on `EU27_2020` only.** Some member states report earlier: CZ, EE, ES,
GR, IE, LT, LV and PT already have Intra-EU data for 2026-10, so a rule per country would give
different months.
The constraint lists periods up to 2026-12, so it can't be used to find the latest month. `refresh` asks for the EU27's totals of
76, 8708, 281820 and 2606 instead, and takes the last month that has all of them.

## 8. Limits and queued jobs

Source: Eurostat's
[asynchronous API guide](https://ec.europa.eu/eurostat/web/user-guides/data-browser/api-data-access/api-detailed-guidelines/asynchronous-api),
confirmed with real requests. Cost in cells = positions selected per dimension, multiplied. All
partners count as 278.

| Cost | Answer |
|---|---|
| Up to 500,000 | The data, directly |
| Up to 5,000,000 | HTTP 200 with an XML job number, or the data if Eurostat has it cached |
| More | HTTP 413, `EXTRACTION_TOO_BIG` |

Example of a refusal:
`{API}/sdmx/2.1/data/DS-045409/M.EU27_2020....VALUE_IN_EUROS?format=SDMX-CSV&startPeriod=2025-01&endPeriod=2025-12`
(estimated 247,544,544 rows). A refusal isn't guaranteed: the Phase 2 reviewer had a 94 million cell
request queued, and it was still not ready after 900 seconds. The client always splits first.

A queued job is followed at `{API}/1.0/async/status/{id}` (we saw `SUBMITTED`, then
`AVAILABLE`; the client also accepts `PROCESSING`) and downloaded from `{API}/1.0/async/data/{id}`.

Time limit for a queued request: 900 seconds. The section 3 request (1.7 million cells, 87,225 rows,
8.5 MB) was ready after about 30 seconds.

One reporter, flow and year at 8-character level, all partners and indicators, costs about 2.7
million cells: one queued job. The full backfill is 28 reporters x 2 flows x 9 years, or 504 jobs.

## 9. Bulk files

Used only to check the client: `https://ec.europa.eu/eurostat/api/dissemination/files?file=comext/COMEXT_DATA/PRODUCTS/full_v2_{YYYYMM}.7z`
(about 47 MB, 420 MB unpacked). Values have decimals and quantities are in kg (`QUANTITY_KG`).
Summed by reporter, partner, flow and heading, they match the API.

## 10. Fact table

`python -m comext_pipeline transform BATCH_ID` turns a complete batch into
`data/facts/{batch_id}.parquet`. One row per month, reporter, partner, 8-character code and flow.

| Column | Type | Meaning |
|---|---|---|
| `period` | DATE | First day of the month |
| `reporter`, `partner`, `product_cn8`, `flow` | VARCHAR | Eurostat's codes, unchanged. Flow `1` is import, `2` export |
| `hs6`, `hs4`, `hs2` | VARCHAR | First 6, 4 and 2 characters of `product_cn8` |
| `division` | VARCHAR | From `config/product_groups.yaml` |
| `value_eur` | BIGINT | EUR |
| `qty_tonnes` | DOUBLE | Tonnes |
| `supp_qty` | DOUBLE | Supplementary unit of the code |
| `flags` | VARCHAR | **Set by us, not by Eurostat:** `hidden_product` for `XX` codes, `hidden_partner` for `QX`, `QY` and `QZ`, both separated by a comma, or NULL |

- **NULL means not published.** It is never replaced by 0. A 0 is a real, published 0.
- **Partner totals and HS2 to HS6 totals are left out,** so that no sum can count them twice. Get them
  by adding up rows: Extra-EU and Intra-EU through `trade_area` in the geography table.
- **`EU27_2020` and the member states are both in `reporter`.** Always pick one or the other.

### Reconciliation
Facts are written only if they are complete, as described below, and match the totals Eurostat publishes, for each month, partner and measure:

1. **Products:** 8-character codes add up to every HS2, HS4 and HS6 total. This leaves out 26, 28, 2818
   and 87, which are only partly in scope.
2. **Partners:** partners add up to `EXT_EU27_2020` and `INT_EU27_2020`.
3. **Members:** the 27 member states add up to `EU27_2020`.

**Completeness:** the EU27 must have every month of the batch, with both flows, both trade areas, and EUR and
tonnes for each of 76, 8708, 281820 and 2606. 76 and 8708 also need a supplementary quantity. A slice missing
everywhere, totals included, would otherwise leave nothing to compare. One limit remains: a
supplementary quantity missing for a single code, everywhere, can't be noticed, because Eurostat
publishes no HS totals for it. The partial latest month (section 7) therefore fails: end the batch at the
latest complete month.

**Tolerance: none in practice.** Eurostat's own figures match to the last unit, so the limits only absorb
floating-point noise: 0.5 EUR, 0.001 tonnes, 0.5 supplementary units. A total missing on either side
is a failure, even if the other side is 0. Residual codes must be included for the products to match.
Supplementary quantity has no HS totals, so only checks 2 and 3 cover it.

## 11. Shared base

`publish BATCH_ID...` adds checked facts to `data/site/base/v1/`, and `pipeline/scripts/deploy_pages.sh` puts that
folder on GitHub Pages at `https://jonbeshahmadzai.github.io/EA_APP/base/v1/`.

```
manifest.json
fact_trade/hs2=76/year=2025/part-{hash}.parquet     also hs2=87 (8708), 28 (281820) and 26 (2606)
dims/products-{hash}.parquet, geo-{hash}.parquet, divisions-{hash}.parquet
```

- **Always start from `manifest.json`.** It lists every file with its rows, bytes and SHA-256, and the first
  and last month (`data_from`, `data_as_of`). File names change with their content, so never guess them.
- **A publish replaces whole months.** A month missing between the first and the last is refused.
- **An older batch can't replace newer figures.** `months_extracted_at` says when each month was extracted.
  Before publishing from a computer, get the live base first, as `refresh.yml` does. To go back on purpose, remove `data/site` and publish every batch again.
- **The manifest is replaced last.** The deploy script keeps the files of the version that was live, for one
  more deploy: pages may still be open, and browsers may cache the manifest for 10 minutes.
- **After changing a division, run `transform` for every batch, then publish all batches in one command.** The
  division is in the facts and in `products`, and a base where they differ is refused.
- **Filter on `year` as well as `period`.** Only `hs2` and `year` decide which files are read.
- `golden_check` is `pass` when every value in `reference/golden_values.csv` matched before the switch. A value
  that differs by more than 0.5% stops the publish.
- `history` lists the last 36 publications, the newest last: when, which months (`first`, `last`), the last month of the base after it
  (`data_as_of`), and `revised`, the number of rows `added`, `removed` and `changed` for each month that the base already had.
- `geo` has `first_month` and `last_month`: when a partner had any trade in the base, or NULL.
- Files are sorted by reporter, code, partner, month and flow.
- `hs2` and `year` come from the folder names, and DuckDB reads both as numbers. Pass
  `hive_types = {'hs2': VARCHAR}` to get `hs2` as text, like the other codes.
- `verify [FOLDER or URL]` compares every file with the manifest: checksum, size, rows, `hs2`, year, months and
  divisions. It can't tell whether the dates of extraction or `golden_check` are right.
