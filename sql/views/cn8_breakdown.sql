-- Report D: one block per 8-character code of a heading, with market shares.
-- $watch is a comma-separated list of partners that are always shown.
-- Sums are rounded to Eurostat's 3 decimals, so that equal amounts are exactly equal.
WITH params AS (
    SELECT $latest::DATE AS latest, year($latest::DATE) - 1 AS y,
        CASE $measure WHEN 'value_eur' THEN 1000 ELSE 1 END AS unit -- shown in € thousand, or tonnes
),
rows_in_scope AS (
    -- Eurostat's "not elsewhere specified" codes, such as 760612XX, share one block.
    SELECT CASE WHEN products.is_residual THEN $hs4 || ' XX' ELSE facts.product_cn8 END AS block,
        products.is_residual, facts.partner, geo.kind, facts.year,
        month(facts.period) AS month,
        CASE $measure WHEN 'qty_tonnes' THEN facts.qty_tonnes WHEN 'value_eur' THEN facts.value_eur
        END AS amount
    FROM facts
    JOIN geo ON geo.code = facts.partner
    JOIN products ON products.code = facts.product_cn8
    WHERE facts.reporter = $reporter AND facts.flow = $flow AND facts.hs4 = $hs4
        AND ($partners = 'all' OR geo.trade_area = $partners)
        AND facts.period <= (SELECT latest FROM params)
),
partners AS (
    SELECT block, is_residual, partner, kind,
        round(sum(amount) FILTER (year = y), 3) AS y,
        round(sum(amount) FILTER (year = y AND month <= month(latest)), 3) AS ytd_prior,
        round(sum(amount) FILTER (year = y + 1), 3) AS ytd_current
    FROM rows_in_scope, params
    WHERE year BETWEEN y AND y + 1
    GROUP BY block, is_residual, partner, kind
),
ranked AS (
    SELECT *, row_number() OVER (
        PARTITION BY block
        ORDER BY (kind = 'country') DESC, y DESC NULLS LAST, ytd_current DESC NULLS LAST, partner
    ) AS place
    FROM partners
),
blocks AS (
    SELECT block, is_residual, round(sum(y), 3) AS y, round(sum(ytd_prior), 3) AS ytd_prior,
        round(sum(ytd_current), 3) AS ytd_current
    FROM partners
    GROUP BY block, is_residual
),
watched AS (
    SELECT code AS partner
    FROM geo
    WHERE code IN (SELECT unnest(string_split($watch, ',')))
        AND ($partners = 'all' OR trade_area = $partners)
),
top AS (SELECT * FROM ranked WHERE place <= $top_n AND kind = 'country'),
extra AS (
    SELECT blocks.block, blocks.is_residual, watched.partner,
        ranked.y, ranked.ytd_prior, ranked.ytd_current
    FROM blocks
    CROSS JOIN watched
    LEFT JOIN ranked ON ranked.block = blocks.block AND ranked.partner = watched.partner
    WHERE (blocks.block, watched.partner) NOT IN (SELECT (block, partner) FROM top)
),
lines AS (
    SELECT block, is_residual, 1 AS section, 'partner' AS kind, partner,
        y, ytd_prior, ytd_current
    FROM top
    UNION ALL
    SELECT block, is_residual, 2, 'watch', partner, y, ytd_prior, ytd_current
    FROM extra
    UNION ALL
    -- Every block gets a rest row, also when nothing is left.
    SELECT blocks.block, blocks.is_residual, 3, 'rest', NULL,
        round(sum(other.y), 3), round(sum(other.ytd_prior), 3), round(sum(other.ytd_current), 3)
    FROM blocks
    LEFT JOIN (
        SELECT * FROM ranked
        WHERE (block, partner) NOT IN (SELECT (block, partner) FROM top)
            AND (block, partner) NOT IN (SELECT (block, partner) FROM extra)
    ) AS other ON other.block = blocks.block
    GROUP BY blocks.block, blocks.is_residual
    UNION ALL
    SELECT block, is_residual, 4, 'total', NULL, y, ytd_prior, ytd_current
    FROM blocks
),
shares AS (
    SELECT lines.*, unit, lines.y / nullif(blocks.y, 0) AS share_y,
        lines.ytd_current / nullif(blocks.ytd_current, 0) AS share_ytd
    FROM lines
    CROSS JOIN (SELECT unit FROM params)
    JOIN blocks ON blocks.block = lines.block
),
-- The chart names the seven partners with the largest share in either period, if it is at least 1%.
sized AS (
    SELECT *, kind IN ('partner', 'watch') AS is_named,
        coalesce(greatest(share_y, share_ytd), 0) AS largest
    FROM shares
),
charted AS (
    SELECT *, is_named AND largest >= 0.01 AND row_number() OVER (
        PARTITION BY block
        ORDER BY is_named DESC, largest DESC, section, y DESC NULLS LAST,
            ytd_current DESC NULLS LAST, partner
    ) <= 7 AS charted
    FROM sized
)
-- A change is left out when the earlier figure is shown as 0.
SELECT charted.block, charted.kind, charted.partner AS code,
    CASE charted.kind
        WHEN 'rest' THEN CASE $partners WHEN 'intra_eu' THEN 'Rest of EU' ELSE 'Rest of world' END
        WHEN 'total' THEN 'Total'
        -- Without Eurostat's notes on history, such as "(incl. Liechtenstein 'LI' -> 1994)".
        ELSE regexp_replace(geo.name, '\s*\(.*', '')
    END AS name,
    coalesce(charted.partner IN (SELECT partner FROM watched), false) AS watched,
    charted.y, charted.ytd_prior, charted.ytd_current,
    CASE WHEN round(charted.ytd_prior / unit) > 0
        THEN (charted.ytd_current - charted.ytd_prior) / charted.ytd_prior
    END AS pct_ytd,
    share_y, share_ytd, charted,
    -- What the chart leaves unnamed, on the row of the total. Rounded, because the order of a sum of
    -- DOUBLE changes its last digits.
    CASE WHEN charted.kind = 'total' AND share_y IS NOT NULL THEN greatest(0, round(
        1 - coalesce(sum(share_y) FILTER (charted) OVER (PARTITION BY charted.block), 0), 9))
    END AS others_y,
    CASE WHEN charted.kind = 'total' AND share_ytd IS NOT NULL THEN greatest(0, round(
        1 - coalesce(sum(share_ytd) FILTER (charted) OVER (PARTITION BY charted.block), 0), 9))
    END AS others_ytd
FROM charted
LEFT JOIN geo ON geo.code = charted.partner
ORDER BY charted.is_residual, charted.block, charted.section, charted.y DESC NULLS LAST,
    charted.ytd_current DESC NULLS LAST, charted.partner
