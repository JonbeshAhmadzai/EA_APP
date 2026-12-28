-- Imports against exports, for each period, partner or product.
-- $by is 'none', 'partner' or 'product'. Partners and products are for the last period, the largest first.
, sums AS (
    SELECT period, CASE $by WHEN 'partner' THEN partner WHEN 'product' THEN product ELSE '' END AS code,
        any_value(CASE $by WHEN 'partner' THEN partner_name END) AS name,
        any_value($by <> 'partner' OR partner_kind <> 'unspecified') AS is_named,
        round(sum(amount) FILTER (flow = '1'), 3) AS imports,
        round(sum(amount) FILTER (flow = '2'), 3) AS exports
    FROM trade
    WHERE period BETWEEN $first::DATE AND $last::DATE AND ($by = 'none' OR period = $last::DATE)
    GROUP BY ALL
),
ranked AS (
    SELECT *, CASE WHEN is_named THEN row_number() OVER (ORDER BY is_named DESC,
        coalesce(imports, 0) + coalesce(exports, 0) DESC, code) END AS place
    FROM sums WHERE $by <> 'none'
),
lines AS (
    SELECT CASE WHEN grouping(kept) = 1 THEN 3 WHEN kept IS NULL THEN 2 ELSE 1 END AS section, kept AS place,
        any_value(code) AS code, any_value(name) AS name, $last::DATE AS period,
        round(sum(imports), 3) AS imports, round(sum(exports), 3) AS exports
    FROM (SELECT *, CASE WHEN place <= $top_n THEN place END AS kept FROM ranked)
    GROUP BY GROUPING SETS ((kept), ())
    HAVING count(*) > 0
    UNION ALL
    SELECT 1, 0, '', NULL, own_periods.period, sums.imports, sums.exports
    FROM own_periods LEFT JOIN sums USING (period)
    WHERE $by = 'none' AND own_periods.kind = $kind AND own_periods.period BETWEEN $first::DATE AND $last::DATE
)
SELECT CASE section WHEN 1 THEN 'item' WHEN 2 THEN 'rest' ELSE 'total' END AS kind,
    CASE section WHEN 1 THEN coalesce(lines.code, '') ELSE '' END AS code,
    CASE WHEN section = 2 THEN 'All others' WHEN section = 3 THEN 'Total' WHEN $by = 'none' THEN own_periods.label
        ELSE coalesce(lines.name, own_products.name) END AS name,
    strftime(lines.period, '%Y-%m-%d') AS period, own_periods.label, imports, exports,
    CASE WHEN imports IS NOT NULL OR exports IS NOT NULL
        THEN round(coalesce(exports, 0) - coalesce(imports, 0), 3) END AS balance,
    CASE WHEN round(imports / unit) > 0 THEN coalesce(exports, 0) / imports END AS share_covered
FROM lines
CROSS JOIN shown
JOIN own_periods ON own_periods.kind = $kind AND own_periods.period = lines.period
LEFT JOIN own_products ON $by = 'product' AND own_products.code = lines.code
ORDER BY section, place, lines.period
