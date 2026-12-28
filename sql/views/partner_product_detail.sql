-- Report C: every month of one partner and one product, from $first_year on.
-- $codes is a comma-separated list of code beginnings, such as '7604,7608'.
-- The average covers $measure in the month and the 11 months before it. It needs data from February of
-- the year before $first_year.
WITH codes AS (
    SELECT DISTINCT products.code
    FROM products, (SELECT unnest(string_split($codes, ',')) AS prefix)
    WHERE length(products.code) = 8 AND starts_with(products.code, prefix)
),
months AS (
    SELECT unnest(generate_series(
        make_date($first_year::INTEGER - 1, 2, 1), $latest::DATE, INTERVAL 1 MONTH
    ))::DATE AS period
),
amounts AS (
    SELECT period, round(sum(qty_tonnes), 3) AS qty_tonnes, sum(value_eur)::DOUBLE AS value_eur
    FROM facts
    WHERE reporter = $reporter AND partner = $partner AND flow = $flow
        AND product_cn8 IN (SELECT code FROM codes)
        AND year >= $first_year::INTEGER - 1
    GROUP BY period
),
lines AS (
    SELECT months.period, qty_tonnes, value_eur,
        -- A month without trade counts as 0 in the average. DECIMAL adds up exactly: sums of DOUBLE
        -- differ in the last digit between versions of DuckDB.
        sum(coalesce(CASE $measure
            WHEN 'qty_tonnes' THEN qty_tonnes WHEN 'value_eur' THEN value_eur
        END, 0)::DECIMAL(18, 3)) OVER (ORDER BY months.period ROWS 11 PRECEDING)::DOUBLE / 12
            AS average_12_months
    FROM months
    LEFT JOIN amounts ON amounts.period = months.period
)
SELECT strftime(period, '%Y-%m') AS period, qty_tonnes, value_eur,
    -- Left out when the tonnes are shown as 0.
    CASE WHEN round(qty_tonnes) > 0 THEN value_eur / qty_tonnes END AS eur_per_tonne,
    average_12_months
FROM lines
WHERE period >= make_date($first_year::INTEGER, 1, 1)
ORDER BY period
