-- Data explorer, and the sheet `data` of an exported report: the rows as Eurostat publishes them.
-- $codes is a comma-separated list of code beginnings, such as '7604,7608'.
-- $partners is 'all', or a comma-separated list of partners and trade areas.
-- $reporter is one reporter, or 'members' for every member state.
WITH codes AS (
    SELECT DISTINCT products.code
    FROM products, (SELECT unnest(string_split($codes, ',')) AS prefix)
    WHERE length(products.code) = 8 AND starts_with(products.code, prefix)
)
SELECT strftime(facts.period, '%Y-%m') AS period, facts.reporter, facts.partner,
    regexp_replace(geo.name, '\s*\(.*', '') AS partner_name,
    facts.product_cn8 AS product, facts.hs4, facts.division, facts.flow,
    facts.value_eur::DOUBLE AS value_eur, facts.qty_tonnes, facts.flags
FROM facts
JOIN geo ON geo.code = facts.partner
WHERE facts.product_cn8 IN (SELECT code FROM codes)
    AND ($partners = 'all' OR facts.partner IN (SELECT unnest(string_split($partners, ',')))
        OR geo.trade_area IN (SELECT unnest(string_split($partners, ','))))
    AND CASE $reporter WHEN 'members' THEN facts.reporter <> 'EU27_2020'
        ELSE facts.reporter = $reporter END
    AND facts.flow = $flow
    AND facts.period BETWEEN $first::DATE AND $last::DATE
ORDER BY facts.period DESC, facts.product_cn8, partner_name, facts.partner, facts.reporter
