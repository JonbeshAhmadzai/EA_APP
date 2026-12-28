-- Reports A and F: the largest partners of one product group, the rest, and the total.
-- $codes is a comma-separated list of code beginnings, such as '7604,7608'.
-- Sums are rounded to Eurostat's 3 decimals, so that equal amounts are exactly equal.
WITH params AS (
    SELECT
        $latest::DATE AS latest, -- first day of the latest month
        year($latest::DATE) - 1 AS y, -- latest full year
        CASE $measure WHEN 'value_eur' THEN 1000 ELSE 1 END AS unit -- shown in € thousand, or tonnes
),
codes AS (
    SELECT DISTINCT products.code
    FROM products, (SELECT unnest(string_split($codes, ',')) AS prefix)
    WHERE length(products.code) = 8 AND starts_with(products.code, prefix)
),
rows_in_scope AS (
    -- Without Eurostat's notes on history, such as "(incl. Liechtenstein 'LI' -> 1994)".
    SELECT facts.partner, regexp_replace(geo.name, '\s*\(.*', '') AS name, geo.kind,
        facts.year, month(facts.period) AS month,
        CASE $measure WHEN 'qty_tonnes' THEN facts.qty_tonnes WHEN 'value_eur' THEN facts.value_eur
        END AS amount
    FROM facts
    JOIN geo ON geo.code = facts.partner
    WHERE facts.reporter = $reporter AND facts.flow = $flow
        AND facts.product_cn8 IN (SELECT code FROM codes)
        AND ($partners = 'all' OR geo.trade_area = $partners)
        AND facts.period <= (SELECT latest FROM params)
),
partners AS (
    SELECT partner, name, kind,
        round(sum(amount) FILTER (year = y - 2), 3) AS y2,
        round(sum(amount) FILTER (year = y - 1), 3) AS y1,
        round(sum(amount) FILTER (year = y), 3) AS y,
        round(sum(amount) FILTER (year = y AND month <= month(latest)), 3) AS ytd_prior,
        round(sum(amount) FILTER (year = y + 1), 3) AS ytd_current
    FROM rows_in_scope, params
    WHERE year BETWEEN y - 2 AND y + 1
    GROUP BY partner, name, kind
),
-- High seas, stores and hidden partners are not countries: they only count in the rest.
ranked AS (
    SELECT *, row_number() OVER (
        ORDER BY (kind = 'country') DESC, y DESC NULLS LAST, ytd_current DESC NULLS LAST, partner
    ) AS place
    FROM partners
),
lines AS (
    SELECT 1 AS section, place, 'partner' AS kind, partner AS code, name,
        y2, y1, y, ytd_prior, ytd_current
    FROM ranked
    WHERE place <= $top_n AND kind = 'country'
    UNION ALL
    SELECT 2, 0, 'rest', NULL,
        CASE $partners WHEN 'intra_eu' THEN 'Rest of EU' ELSE 'Rest of world' END,
        round(sum(y2), 3), round(sum(y1), 3), round(sum(y), 3), round(sum(ytd_prior), 3),
        round(sum(ytd_current), 3)
    FROM ranked
    WHERE place > $top_n OR kind <> 'country'
    UNION ALL
    SELECT 3, 0, 'total', NULL, 'Total',
        round(sum(y2), 3), round(sum(y1), 3), round(sum(y), 3), round(sum(ytd_prior), 3),
        round(sum(ytd_current), 3)
    FROM ranked
)
-- A change is left out when the earlier figure is shown as 0.
SELECT kind, code, name, y2, y1, y, ytd_prior, ytd_current,
    CASE WHEN round(y1 / unit) > 0 THEN (y - y1) / y1 END AS pct_year,
    CASE WHEN round(ytd_prior / unit) > 0 THEN (ytd_current - ytd_prior) / ytd_prior END AS pct_ytd
FROM lines, (SELECT unit FROM params)
ORDER BY section, place
