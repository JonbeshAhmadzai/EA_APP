-- One partner: its products, and its share and place among all partners of the file for each of them.
-- $partner is its code. $partners must be 'all'.
, sums AS (
    SELECT CASE WHEN grouping(product) = 1 THEN '' ELSE product END AS code, partner,
        any_value(partner_kind) AS partner_kind,
        round(sum(amount) FILTER (period = $last::DATE), 3) AS amount,
        round(sum(amount) FILTER (period = $last::DATE - INTERVAL 1 YEAR), 3) AS before
    FROM trade
    WHERE flow = $flow AND period IN ($last::DATE, ($last::DATE - INTERVAL 1 YEAR)::DATE)
    GROUP BY GROUPING SETS ((product, partner), (partner))
),
market AS (
    SELECT *, sum(amount) OVER (PARTITION BY code) AS market,
        rank() OVER (PARTITION BY code ORDER BY partner_kind = 'unspecified', amount DESC NULLS LAST) AS place
    FROM sums
),
own AS (
    SELECT *, sum(amount) FILTER (code = '') OVER () AS everything,
        row_number() OVER (ORDER BY code = '', amount DESC NULLS LAST, before DESC NULLS LAST, code) AS line
    FROM market WHERE partner = $partner
)
SELECT CASE own.code WHEN '' THEN 'total' ELSE 'item' END AS kind, own.code,
    CASE own.code WHEN '' THEN 'All products together' ELSE own_products.name END AS name,
    before, amount,
    CASE WHEN round(before / unit) > 0 THEN (coalesce(amount, 0) - before) / before END AS pct_year,
    CASE WHEN everything > 0 THEN coalesce(amount, 0) / everything END AS share_partner,
    CASE WHEN market > 0 THEN coalesce(amount, 0) / market END AS share_market,
    CASE WHEN amount > 0 THEN place::DOUBLE END AS place
FROM own CROSS JOIN shown
LEFT JOIN own_products ON own_products.code = own.code
WHERE line <= $top_n OR own.code = ''
ORDER BY line
