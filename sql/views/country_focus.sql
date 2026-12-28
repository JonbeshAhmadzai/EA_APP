-- Report G: every division's trade with one partner. There is no total: adding tonnes of bauxite, metal
-- and car parts means nothing.
-- Sums are rounded to Eurostat's 3 decimals, so that equal amounts are exactly equal.
WITH params AS (
    SELECT $latest::DATE AS latest, year($latest::DATE) - 1 AS y,
        CASE $measure WHEN 'value_eur' THEN 1000 ELSE 1 END AS unit -- € thousand, or tonnes
),
amounts AS (
    SELECT facts.division, facts.year, month(facts.period) AS month,
        CASE $measure WHEN 'qty_tonnes' THEN facts.qty_tonnes WHEN 'value_eur' THEN facts.value_eur
        END AS amount
    FROM facts, params
    WHERE facts.reporter = $reporter AND facts.partner = $partner AND facts.flow = $flow
        AND facts.year BETWEEN y - 2 AND y + 1 AND facts.period <= latest
),
lines AS (
    SELECT division,
        round(sum(amount) FILTER (year = y - 2), 3) AS y2,
        round(sum(amount) FILTER (year = y - 1), 3) AS y1,
        round(sum(amount) FILTER (year = y), 3) AS y,
        round(sum(amount) FILTER (year = y AND month <= month(latest)), 3) AS ytd_prior,
        round(sum(amount) FILTER (year = y + 1), 3) AS ytd_current
    FROM amounts, params
    GROUP BY division
)
-- A change is left out when the earlier figure is shown as 0.
SELECT 'division' AS kind, divisions.id AS code, divisions.name,
    lines.y2, lines.y1, lines.y, lines.ytd_prior, lines.ytd_current,
    CASE WHEN round(lines.y1 / unit) > 0 THEN (lines.y - lines.y1) / lines.y1 END AS pct_year,
    CASE WHEN round(lines.ytd_prior / unit) > 0
        THEN (lines.ytd_current - lines.ytd_prior) / lines.ytd_prior
    END AS pct_ytd
FROM divisions
CROSS JOIN (SELECT unit FROM params)
LEFT JOIN lines ON lines.division = divisions.id
ORDER BY divisions.position
