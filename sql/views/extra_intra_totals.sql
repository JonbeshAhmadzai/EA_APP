-- Report F, third block: one product's trade with the rest of the world, inside the EU, and together.
-- $codes is a comma-separated list of code beginnings, such as '7604,7608'.
-- Sums are rounded to Eurostat's 3 decimals, so that equal amounts are exactly equal.
WITH params AS (
    SELECT $latest::DATE AS latest, year($latest::DATE) - 1 AS y,
        CASE $measure WHEN 'value_eur' THEN 1000 ELSE 1 END AS unit -- € thousand, or tonnes
),
codes AS (
    SELECT DISTINCT products.code
    FROM products, (SELECT unnest(string_split($codes, ',')) AS prefix)
    WHERE length(products.code) = 8 AND starts_with(products.code, prefix)
),
areas (place, code, name) AS (
    VALUES (1, 'extra_eu', 'Extra-EU total'), (2, 'intra_eu', 'Intra-EU total'),
        (3, 'all', 'Grand total')
),
amounts AS (
    SELECT geo.trade_area, facts.year, month(facts.period) AS month,
        CASE $measure WHEN 'qty_tonnes' THEN facts.qty_tonnes WHEN 'value_eur' THEN facts.value_eur
        END AS amount
    FROM facts
    CROSS JOIN params
    JOIN geo ON geo.code = facts.partner
    WHERE facts.reporter = $reporter AND facts.flow = $flow
        AND facts.product_cn8 IN (SELECT code FROM codes)
        AND facts.year BETWEEN y - 2 AND y + 1 AND facts.period <= latest
),
lines AS (
    SELECT areas.place, areas.code, areas.name,
        round(sum(amount) FILTER (year = y - 2), 3) AS y2,
        round(sum(amount) FILTER (year = y - 1), 3) AS y1,
        round(sum(amount) FILTER (year = y), 3) AS y,
        round(sum(amount) FILTER (year = y AND month <= month(latest)), 3) AS ytd_prior,
        round(sum(amount) FILTER (year = y + 1), 3) AS ytd_current
    FROM areas
    CROSS JOIN params
    LEFT JOIN amounts ON areas.code IN ('all', amounts.trade_area)
    GROUP BY areas.place, areas.code, areas.name
)
-- A change is left out when the earlier figure is shown as 0.
SELECT 'total' AS kind, code, name, y2, y1, y, ytd_prior, ytd_current,
    CASE WHEN round(y1 / unit) > 0 THEN (y - y1) / y1 END AS pct_year,
    CASE WHEN round(ytd_prior / unit) > 0 THEN (ytd_current - ytd_prior) / ytd_prior END AS pct_ytd
FROM lines
CROSS JOIN (SELECT unit FROM params)
ORDER BY place
