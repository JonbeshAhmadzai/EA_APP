-- Report B: one row per period and column. Columns are the top partners, the rest and the total.
-- Section 'month' has every month from $first_year on. Section 'ytd' has, for every year, January to
-- the latest month.
-- $codes is a comma-separated list of code beginnings, such as '7604,7608'.
-- Sums are rounded to Eurostat's 3 decimals, so that equal amounts are exactly equal.
WITH params AS (
    SELECT $latest::DATE AS latest, year($latest::DATE) - 1 AS y,
        make_date($first_year::INTEGER, 1, 1) AS first_month
),
codes AS (
    SELECT DISTINCT products.code
    FROM products, (SELECT unnest(string_split($codes, ',')) AS prefix)
    WHERE length(products.code) = 8 AND starts_with(products.code, prefix)
),
amounts AS (
    SELECT facts.partner, facts.period, facts.year,
        CASE $measure WHEN 'qty_tonnes' THEN facts.qty_tonnes WHEN 'value_eur' THEN facts.value_eur
        END AS amount
    FROM facts, params
    WHERE facts.reporter = $reporter AND facts.flow = $flow
        AND facts.product_cn8 IN (SELECT code FROM codes)
        AND facts.year >= $first_year::INTEGER AND facts.period <= latest
        AND ($partners = 'all'
            OR facts.partner IN (SELECT code FROM geo WHERE trade_area = $partners))
),
-- High seas, stores and hidden partners are not countries: they only count in the rest.
ranked AS (
    SELECT partner, geo.kind = 'country' AS is_country, row_number() OVER (
        ORDER BY geo.kind = 'country' DESC,
            round(sum(amount) FILTER (year = y), 3) DESC NULLS LAST,
            round(sum(amount) FILTER (year = y + 1), 3) DESC NULLS LAST,
            partner
    ) AS place
    FROM amounts
    CROSS JOIN params
    JOIN geo ON geo.code = amounts.partner
    GROUP BY partner, geo.kind
),
top AS (SELECT partner, place FROM ranked WHERE place <= $top_n AND is_country),
columns AS (
    SELECT 1 AS part, top.place, 'partner' AS kind, geo.code,
        -- Without Eurostat's notes on history, such as "(incl. Liechtenstein 'LI' -> 1994)".
        regexp_replace(geo.name, '\s*\(.*', '') AS name
    FROM top
    JOIN geo ON geo.code = top.partner
    UNION ALL
    SELECT 2, 0, 'rest', NULL,
        CASE $partners WHEN 'intra_eu' THEN 'Rest of EU' ELSE 'Rest of world' END
    UNION ALL
    SELECT 3, 0, 'total', NULL, 'Total'
),
-- Every amount counts twice: in the column of its partner or the rest, and in the total.
placed AS (
    SELECT amounts.period, amounts.year, amounts.amount,
        CASE WHEN top.partner IS NULL THEN 2 ELSE 1 END AS part, coalesce(top.place, 0) AS place
    FROM amounts
    LEFT JOIN top ON top.partner = amounts.partner
    UNION ALL
    SELECT period, year, amount, 3, 0
    FROM amounts
),
months AS (
    SELECT unnest(generate_series(first_month, latest, INTERVAL 1 MONTH))::DATE AS period
    FROM params
),
lines AS (
    SELECT 'month' AS section, strftime(months.period, '%Y-%m') AS period, columns.*,
        round(sum(placed.amount), 3) AS amount
    FROM months
    CROSS JOIN columns
    LEFT JOIN placed ON placed.period = months.period AND placed.part = columns.part
        AND placed.place = columns.place
    GROUP BY ALL
    UNION ALL
    SELECT 'ytd', strftime(months.period, '%Y'), columns.*, round(sum(placed.amount), 3)
    FROM months
    CROSS JOIN columns
    CROSS JOIN params
    LEFT JOIN placed ON placed.year = year(months.period) AND placed.part = columns.part
        AND placed.place = columns.place AND month(placed.period) <= month(latest)
    WHERE month(months.period) = 1
    GROUP BY ALL
)
SELECT section, period, kind, code, name, amount
FROM lines
ORDER BY section, period, part, place
