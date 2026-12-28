-- Partners, products or reporters by period: amounts, shares, growth and price per tonne.
-- $by is 'partner', 'product', 'reporter', or 'none' for the total only.
-- $sort is 'amount', 'increase', 'decrease' or 'growth', all in the last period.
-- 'growth' leaves out what is below 1% of the total in both periods: there, any change is a large percentage.
-- $first and $last are the first months of the first and last period.
-- Sums are rounded to Eurostat's 3 decimals, so that equal amounts are exactly equal.
, items AS (
    SELECT period,
        CASE $by WHEN 'partner' THEN partner WHEN 'product' THEN product WHEN 'reporter' THEN reporter
            WHEN 'none' THEN '' END AS code,
        CASE $by WHEN 'partner' THEN partner_name WHEN 'reporter' THEN reporter_name END AS name,
        -- High seas, stores and hidden partners are not countries: they only count in the rest.
        $by <> 'partner' OR partner_kind <> 'unspecified' AS is_named,
        amount, value_eur, qty_tonnes
    FROM trade WHERE flow = $flow
),
sums AS (
    SELECT code, any_value(name) AS name, any_value(is_named) AS is_named, period,
        round(sum(amount), 3) AS amount
    FROM items GROUP BY code, period
),
-- The last period next to the one a year before it.
latest AS (
    SELECT now.code, now.name, now.is_named, now.amount, now.before,
        coalesce(now.amount, 0) - coalesce(now.before, 0) AS change,
        greatest(now.amount, now.before) >= 0.01 * nullif(greatest(sum(now.amount) OVER (),
            sum(now.before) OVER ()), 0) AS counts
    FROM (
        SELECT code, any_value(name) AS name, any_value(is_named) AS is_named,
            sum(amount) FILTER (period = $last::DATE) AS amount,
            sum(amount) FILTER (period = $last::DATE - INTERVAL 1 YEAR) AS before
        FROM sums WHERE period BETWEEN $first::DATE - INTERVAL 1 YEAR AND $last::DATE GROUP BY code
    ) AS now
),
ranked AS (
    SELECT *, row_number() OVER (ORDER BY CASE $sort
            WHEN 'increase' THEN change WHEN 'decrease' THEN -change
            WHEN 'growth' THEN CASE WHEN before > 0 AND counts THEN change / before END
            ELSE amount END DESC NULLS LAST, amount DESC NULLS LAST, code) AS place
    FROM latest
    WHERE is_named AND CASE $sort WHEN 'increase' THEN change > 0 WHEN 'decrease' THEN change < 0
        WHEN 'growth' THEN before > 0 AND counts ELSE true END
),
grouped AS (
    SELECT items.period, items.amount, items.value_eur, items.qty_tonnes,
        CASE WHEN ranked.place <= $top_n THEN ranked.place END AS place,
        CASE WHEN ranked.place <= $top_n THEN items.code END AS code,
        CASE WHEN ranked.place <= $top_n THEN items.name END AS name
    FROM items LEFT JOIN ranked USING (code)
),
lines AS (
    SELECT CASE WHEN grouping(place) = 1 THEN 3 WHEN place IS NULL THEN 2 ELSE 1 END AS section, place,
        any_value(code) AS code, any_value(name) AS name, period,
        round(sum(amount), 3) AS amount,
        -- Only trade with a quantity has a price.
        round(sum(value_eur) FILTER (qty_tonnes IS NOT NULL), 3) AS priced,
        round(sum(qty_tonnes) FILTER (value_eur IS NOT NULL), 3) AS tonnes
    FROM grouped GROUP BY GROUPING SETS ((place, period), (period))
),
-- Every line has every period, also those without trade. The year before the first is only for its growth.
places AS (
    SELECT section, place, CASE section WHEN 1 THEN max(code) END AS code,
        CASE section WHEN 1 THEN max(name) END AS name
    FROM lines GROUP BY section, place
),
filled AS (
    SELECT places.*, own_periods.period, own_periods.label, lines.amount,
        CASE WHEN round(lines.tonnes) > 0 THEN lines.priced / lines.tonnes END AS eur_per_tonne
    FROM places
    JOIN own_periods ON own_periods.kind = $kind
        AND own_periods.period BETWEEN $first::DATE - INTERVAL 1 YEAR AND $last::DATE
    LEFT JOIN lines ON lines.section = places.section AND lines.place IS NOT DISTINCT FROM places.place
        AND lines.period = own_periods.period
),
measured AS (
    SELECT now.*, year_ago.amount AS before, year_ago.eur_per_tonne AS price_before,
        year_ago.period IS NOT NULL AS has_before,
        origin.amount AS first_amount, year(now.period) - year($first::DATE) AS years,
        total.amount AS total, total_before.amount AS total_before
    FROM filled AS now
    LEFT JOIN filled AS year_ago ON year_ago.section = now.section
        AND year_ago.place IS NOT DISTINCT FROM now.place AND year_ago.period = now.period - INTERVAL 1 YEAR
    LEFT JOIN filled AS origin ON origin.section = now.section
        AND origin.place IS NOT DISTINCT FROM now.place AND origin.period = $first::DATE
    LEFT JOIN filled AS total ON total.section = 3 AND total.period = now.period
    LEFT JOIN filled AS total_before ON total_before.section = 3
        AND total_before.period = now.period - INTERVAL 1 YEAR
)
SELECT CASE section WHEN 1 THEN 'item' WHEN 2 THEN 'rest' ELSE 'total' END AS kind,
    coalesce(place, 0)::INTEGER AS place, coalesce(measured.code, '') AS code,
    CASE section WHEN 1 THEN coalesce(measured.name, own_products.name) WHEN 2 THEN 'All others'
        ELSE 'Total' END AS name,
    strftime(period, '%Y-%m-%d') AS period, label, amount, eur_per_tonne,
    CASE WHEN total > 0 THEN coalesce(amount, 0) / total END AS share_total,
    CASE WHEN total > 0 AND total_before > 0
        THEN coalesce(amount, 0) / total - coalesce(before, 0) / total_before END AS share_points,
    CASE WHEN has_before THEN round(coalesce(amount, 0) - coalesce(before, 0), 3) END AS amount_change,
    -- A change is left out when the earlier figure is shown as 0.
    CASE WHEN round(before / unit) > 0 THEN (coalesce(amount, 0) - before) / before END AS pct_year,
    CASE WHEN round(price_before) > 0 THEN (eur_per_tonne - price_before) / price_before END AS pct_price,
    CASE WHEN period > $first::DATE AND round(first_amount / unit) > 0
        THEN (coalesce(amount, 0) - first_amount) / first_amount END AS pct_span,
    CASE WHEN years > 1 AND month(period) = month($first::DATE) AND round(first_amount / unit) > 0
        AND amount >= 0 THEN pow(amount / first_amount, 1 / years) - 1 END AS pct_per_year,
    CASE WHEN total_before > 0 THEN (coalesce(amount, 0) - coalesce(before, 0)) / total_before
        END AS pct_points
FROM measured
CROSS JOIN shown
LEFT JOIN own_products ON $by = 'product' AND own_products.code = measured.code
WHERE period >= $first::DATE
ORDER BY section, place, period
