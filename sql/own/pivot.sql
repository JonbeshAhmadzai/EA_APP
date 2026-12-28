-- One thing in rows against another in columns, such as partners by products.
-- $rows and $columns are 'partner', 'product', 'reporter', 'flow' or 'period'.
-- The largest $top_n rows and $top_columns columns have their own line. Periods all have one.
, cells AS (
    SELECT amount,
        CASE $rows WHEN 'partner' THEN partner WHEN 'product' THEN product WHEN 'reporter' THEN reporter
            WHEN 'flow' THEN flow ELSE strftime(period, '%Y-%m-%d') END AS r,
        CASE $rows WHEN 'partner' THEN partner_name WHEN 'reporter' THEN reporter_name
            WHEN 'flow' THEN (CASE flow WHEN '1' THEN 'Imports' ELSE 'Exports' END)
            WHEN 'period' THEN label END AS r_name,
        $rows = 'partner' AND partner_kind = 'unspecified' AS r_hidden,
        CASE $columns WHEN 'partner' THEN partner WHEN 'product' THEN product WHEN 'reporter' THEN reporter
            WHEN 'flow' THEN flow ELSE strftime(period, '%Y-%m-%d') END AS c,
        CASE $columns WHEN 'partner' THEN partner_name WHEN 'reporter' THEN reporter_name
            WHEN 'flow' THEN (CASE flow WHEN '1' THEN 'Imports' ELSE 'Exports' END)
            WHEN 'period' THEN label END AS c_name,
        $columns = 'partner' AND partner_kind = 'unspecified' AS c_hidden
    FROM trade
    WHERE period BETWEEN $first::DATE AND $last::DATE AND (flow = $flow OR 'flow' IN ($rows, $columns))
),
row_places AS (
    SELECT r, any_value(r_name) AS r_name, any_value(r_hidden) AS hidden,
        row_number() OVER (ORDER BY any_value(r_hidden), CASE WHEN $rows IN ('period', 'flow') THEN r END,
            sum(amount) DESC NULLS LAST, r) AS r_place
    FROM cells GROUP BY r
),
column_places AS (
    SELECT c, any_value(c_name) AS c_name, any_value(c_hidden) AS hidden,
        row_number() OVER (ORDER BY any_value(c_hidden), CASE WHEN $columns IN ('period', 'flow') THEN c END,
            sum(amount) DESC NULLS LAST, c) AS c_place
    FROM cells GROUP BY c
),
-- 0 is everything after the largest ones.
placed AS (
    SELECT amount,
        CASE WHEN NOT row_places.hidden AND (r_place <= $top_n OR $rows IN ('period', 'flow'))
            THEN r_place ELSE 0 END AS r_place,
        CASE WHEN NOT column_places.hidden AND (c_place <= $top_columns OR $columns IN ('period', 'flow'))
            THEN c_place ELSE 0 END AS c_place
    FROM cells JOIN row_places USING (r) JOIN column_places USING (c)
),
sums AS (
    SELECT r_place, c_place, round(sum(amount), 3) AS amount FROM placed GROUP BY CUBE (r_place, c_place)
)
SELECT CASE WHEN sums.r_place IS NULL THEN 'total' WHEN sums.r_place = 0 THEN 'rest' ELSE 'item' END AS kind,
    CASE WHEN sums.r_place > 0 THEN row_places.r ELSE '' END AS code,
    CASE WHEN sums.r_place IS NULL THEN 'Total' WHEN sums.r_place = 0 THEN 'All others'
        ELSE coalesce(r_name, row_products.name) END AS name,
    CASE WHEN sums.c_place IS NULL THEN 'total' WHEN sums.c_place = 0 THEN 'rest' ELSE 'item' END
        AS column_kind,
    CASE WHEN sums.c_place > 0 THEN column_places.c ELSE '' END AS column_code,
    CASE WHEN sums.c_place IS NULL THEN 'Total' WHEN sums.c_place = 0 THEN 'All others'
        ELSE coalesce(c_name, column_products.name) END AS column_name,
    sums.amount,
    CASE WHEN of_row.amount > 0 THEN sums.amount / of_row.amount END AS share_row,
    CASE WHEN of_column.amount > 0 THEN sums.amount / of_column.amount END AS share_column,
    CASE WHEN of_all.amount > 0 THEN sums.amount / of_all.amount END AS share_all
FROM sums
JOIN sums AS of_row ON of_row.c_place IS NULL AND of_row.r_place IS NOT DISTINCT FROM sums.r_place
JOIN sums AS of_column ON of_column.r_place IS NULL AND of_column.c_place IS NOT DISTINCT FROM sums.c_place
JOIN sums AS of_all ON of_all.r_place IS NULL AND of_all.c_place IS NULL
LEFT JOIN row_places ON row_places.r_place = sums.r_place
LEFT JOIN column_places ON column_places.c_place = sums.c_place
LEFT JOIN own_products AS row_products ON $rows = 'product' AND row_products.code = row_places.r
LEFT JOIN own_products AS column_products ON $columns = 'product' AND column_products.code = column_places.c
ORDER BY sums.r_place IS NULL, sums.r_place = 0, sums.r_place,
    sums.c_place IS NULL, sums.c_place = 0, sums.c_place
