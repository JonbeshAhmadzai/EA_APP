-- Data explorer: one line per month, partner and chosen product. A chosen product can be a heading such as
-- '7604'. Its line adds up all of its 8-character codes.
-- $codes is a comma-separated list of code beginnings.
-- $partners is 'all', or a comma-separated list of partners and trade areas.
-- $reporter is one reporter, or 'members' for every member state.
-- Sums are rounded to Eurostat's 3 decimals, so that equal amounts are exactly equal.
WITH chosen AS (SELECT DISTINCT unnest(string_split($codes, ',')) AS prefix),
codes AS (
    SELECT chosen.prefix, products.code
    FROM products
    JOIN chosen ON starts_with(products.code, chosen.prefix)
    WHERE length(products.code) = 8
)
SELECT strftime(facts.period, '%Y-%m') AS period, facts.reporter, facts.partner,
    regexp_replace(geo.name, '\s*\(.*', '') AS partner_name,
    codes.prefix AS product, left(codes.prefix, 4) AS hs4, any_value(facts.division) AS division,
    facts.flow, sum(facts.value_eur)::DOUBLE AS value_eur,
    round(sum(facts.qty_tonnes), 3) AS qty_tonnes,
    -- Hidden trade is only part of a sum.
    CASE WHEN count(*) = 1 THEN any_value(facts.flags) END AS flags
FROM facts
JOIN codes ON codes.code = facts.product_cn8
JOIN geo ON geo.code = facts.partner
WHERE ($partners = 'all' OR facts.partner IN (SELECT unnest(string_split($partners, ',')))
        OR geo.trade_area IN (SELECT unnest(string_split($partners, ','))))
    AND CASE $reporter WHEN 'members' THEN facts.reporter <> 'EU27_2020'
        ELSE facts.reporter = $reporter END
    AND facts.flow = $flow
    AND facts.period BETWEEN $first::DATE AND $last::DATE
GROUP BY facts.period, facts.reporter, facts.partner, geo.name, codes.prefix, facts.flow
ORDER BY facts.period DESC, codes.prefix, partner_name, facts.partner, facts.reporter
