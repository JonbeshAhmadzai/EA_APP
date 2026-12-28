-- What is in the file, so that the app only offers what it can answer.
WITH levels AS (SELECT unnest([2, 4, 6, 8]) AS level),
usable AS (
    SELECT level, left(product, level) AS code, partner, kind, period FROM own_rows, levels
    WHERE length(product) >= level AND above < level
)
SELECT 'level' AS what, level::VARCHAR AS code, NULL AS name, count(DISTINCT code)::DOUBLE AS n,
    -- Whether some of its codes are added up from longer ones.
    CASE WHEN bool_or(length(product) > level) THEN 'added up' END AS note
FROM (SELECT level, left(product, level) AS code, product FROM own_rows, levels
    WHERE length(product) >= level AND above < level)
GROUP BY level
UNION ALL
-- Codes that are not split into this level, so that they are left out there.
SELECT 'not split', level::VARCHAR, string_agg(DISTINCT product, ', ' ORDER BY product),
    count(DISTINCT product), NULL
FROM own_rows AS whole, levels
WHERE length(product) < level AND NOT EXISTS (
    FROM own_rows AS part WHERE length(part.product) >= level AND starts_with(part.product, whole.product))
GROUP BY level
UNION ALL
SELECT 'flow', flow, NULL, count(*), NULL FROM own_rows GROUP BY flow
UNION ALL
SELECT 'reporter', reporter, reporter_name, count(*), NULL FROM own_rows GROUP BY ALL
UNION ALL
SELECT 'partner', partner, partner_name, count(*), kind FROM own_rows GROUP BY ALL
UNION ALL
SELECT 'product', usable.code, any_value(own_products.name), count(*), level::VARCHAR
FROM usable JOIN own_products USING (code) GROUP BY level, usable.code
UNION ALL
SELECT 'span', strftime(min(period), '%Y-%m'), strftime(max(period), '%Y-%m'), count(*),
    CASE WHEN (SELECT any_value(yearly) FROM own_marks) THEN 'yearly' END FROM own_rows
UNION ALL
SELECT 'period', kind || ' ' || strftime(period, '%Y-%m-%d'), label, 0, NULL FROM own_periods
UNION ALL
-- Months inside the span without any row.
SELECT 'gap', strftime(period, '%Y-%m'), label, 0, NULL FROM own_periods
WHERE kind = 'month' AND period NOT IN (SELECT period FROM own_rows)
UNION ALL
SELECT 'left out', problem, min(example), count(*), NULL FROM own_read
WHERE problem IS NOT NULL GROUP BY problem
UNION ALL
SELECT 'repeated', NULL, NULL, count(*) - count(DISTINCT (month, reporter, partner, flow, product,
    value_eur, qty_tonnes)), NULL
FROM own_read WHERE problem IS NULL AND (value_eur IS NOT NULL OR qty_tonnes IS NOT NULL)
UNION ALL
SELECT 'measure', 'value_eur', NULL, count(value_eur), NULL FROM own_rows
UNION ALL
SELECT 'measure', 'qty_tonnes', NULL, count(qty_tonnes), NULL FROM own_rows
ORDER BY what, code, note
