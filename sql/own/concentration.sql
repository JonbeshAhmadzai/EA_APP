-- How much depends on a few partners, in total and for each product, in the last period.
-- The index is the sum of the squared shares in percent: 10,000 when everything comes from one partner.
-- Trade with hidden partners is part of the total, but is not a partner.
, items AS (
    SELECT CASE WHEN grouping(product) = 1 THEN '' ELSE product END AS code, partner,
        any_value(partner_name) AS partner_name, any_value(partner_kind) AS partner_kind,
        round(sum(amount), 3) AS amount
    FROM trade WHERE flow = $flow AND period = $last::DATE
    GROUP BY GROUPING SETS ((product, partner), (partner))
),
shares AS (
    SELECT *, sum(amount) OVER (PARTITION BY code) AS total,
        amount / nullif(sum(amount) OVER (PARTITION BY code), 0) AS share,
        row_number() OVER (PARTITION BY code ORDER BY partner_kind = 'unspecified', amount DESC NULLS LAST,
            partner) AS place
    FROM items
),
lines AS (
    SELECT code, round(any_value(total), 3) AS amount,
        count(*) FILTER (partner_kind <> 'unspecified' AND amount > 0)::DOUBLE AS partners,
        any_value(partner_name) FILTER (place = 1 AND partner_kind <> 'unspecified') AS largest,
        sum(share) FILTER (place = 1 AND partner_kind <> 'unspecified') AS share_largest,
        sum(share) FILTER (place <= 3 AND partner_kind <> 'unspecified') AS share_three,
        coalesce(sum(share) FILTER (partner_kind = 'unspecified'), 0) AS share_hidden,
        10000 * sum(share * share) FILTER (partner_kind <> 'unspecified') AS index_hhi
    FROM shares GROUP BY code
),
ranked AS (SELECT *, row_number() OVER (ORDER BY code = '', amount DESC NULLS LAST, code) AS place FROM lines)
SELECT CASE ranked.code WHEN '' THEN 'total' ELSE 'item' END AS kind, ranked.code,
    CASE ranked.code WHEN '' THEN 'All products together' ELSE own_products.name END AS name,
    amount, partners, largest, share_largest, share_three, share_hidden, index_hhi
FROM ranked LEFT JOIN own_products ON own_products.code = ranked.code
WHERE (place <= $top_n OR ranked.code = '') AND amount > 0
ORDER BY place
