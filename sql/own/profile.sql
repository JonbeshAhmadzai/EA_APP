-- What is in the file, so that the app only offers what it can answer.
WITH levels AS (SELECT unnest([2, 4, 6, 8]) AS level),
parts AS (
    SELECT DISTINCT flow, 'reporter' AS side, reporter_name AS name, period FROM own_rows
    UNION ALL
    SELECT DISTINCT flow, 'area', CASE trade_area WHEN 'intra_eu' THEN 'partners in the EU'
        ELSE 'partners outside the EU' END, period
    FROM own_rows WHERE trade_area IS NOT NULL
),
usable AS (
    SELECT level, left(product, level) AS code, partner, kind, period FROM own_rows, levels
    WHERE length(product) >= level AND above < level
)
-- `lost` is the part of the trade that a level leaves out, because the file has it only under shorter codes.
SELECT 'level' AS what, level::VARCHAR AS code, NULL AS name, count(DISTINCT code)::DOUBLE AS n,
    -- Whether some of its codes are added up from longer ones.
    CASE WHEN bool_or(length(product) > level) THEN 'added up' END AS note,
    greatest(0, 1 - coalesce(sum(value_eur), 0) / nullif((SELECT sum(value_eur) FROM own_rows WHERE above = 0), 0),
        1 - coalesce(sum(qty_tonnes), 0) / nullif((SELECT sum(qty_tonnes) FROM own_rows WHERE above = 0), 0)) AS lost
FROM (SELECT level, left(product, level) AS code, product, value_eur, qty_tonnes FROM own_rows, levels
    WHERE length(product) >= level AND above < level)
GROUP BY level
UNION ALL
-- Codes that are not split into this level in some month, for some partner.
SELECT 'not split', level::VARCHAR, string_agg(DISTINCT product, ', ' ORDER BY product),
    count(DISTINCT product), NULL, NULL
FROM own_rows AS whole, levels
WHERE length(product) < level AND NOT EXISTS (
    FROM own_rows AS part WHERE part.period = whole.period AND part.reporter = whole.reporter
        AND part.partner = whole.partner AND part.flow = whole.flow AND length(part.product) >= level
        AND left(part.product, 2) = left(whole.product, 2) AND starts_with(part.product, whole.product))
GROUP BY level
UNION ALL
SELECT 'flow', flow, NULL, count(*), NULL, NULL FROM own_rows GROUP BY flow
UNION ALL
SELECT 'reporter', reporter, reporter_name, count(*), reporter_kind, NULL FROM own_rows GROUP BY ALL
UNION ALL
SELECT 'partner', partner, partner_name, count(*), kind, NULL FROM own_rows GROUP BY ALL
UNION ALL
SELECT 'product', usable.code, any_value(own_products.name), count(*), level::VARCHAR, NULL
FROM usable JOIN own_products USING (code) GROUP BY level, usable.code
UNION ALL
SELECT 'span', strftime(min(period), '%Y-%m'), strftime(max(period), '%Y-%m'), count(*),
    CASE WHEN (SELECT any_value(yearly) FROM own_marks) THEN 'yearly' END, NULL FROM own_rows
UNION ALL
SELECT 'period', kind || ' ' || strftime(period, '%Y-%m-%d'), label, 0, NULL, NULL FROM own_periods
UNION ALL
-- Months without any row, for the whole file, or only for one flow, reporter or group of partners.
SELECT 'gap', flow, name, count(*), string_agg(
    CASE WHEN yearly THEN strftime(period, '%Y') ELSE strftime(period, '%b %Y') END, ', ' ORDER BY period), NULL
FROM (
    SELECT '' AS flow, '' AS name, period FROM own_dates
    WHERE period NOT IN (SELECT period FROM own_rows)
    UNION ALL
    SELECT flows.flow, '', period FROM own_dates, (SELECT DISTINCT flow FROM own_rows) AS flows
    WHERE period IN (SELECT period FROM own_rows)
        AND (flows.flow, period) NOT IN (SELECT (flow, period) FROM own_rows)
    UNION ALL
    SELECT part.flow, part.name, own_dates.period
    FROM own_dates, (SELECT DISTINCT flow, side, name FROM parts) AS part
    WHERE (part.flow, own_dates.period) IN (SELECT (flow, period) FROM own_rows)
        AND (part.flow, part.side, part.name, own_dates.period) NOT IN (SELECT (flow, side, name, period) FROM parts)
), own_marks
GROUP BY ALL
UNION ALL
SELECT 'area', trade_area, NULL, count(*), NULL, NULL FROM own_rows WHERE trade_area IS NOT NULL GROUP BY trade_area
UNION ALL
SELECT 'unknown', partner, NULL, count(*), NULL, NULL FROM own_read WHERE is_unknown AND problem IS NULL GROUP BY partner
UNION ALL
SELECT 'unknown reporter', reporter, NULL, count(*), NULL, NULL FROM own_read
WHERE is_unknown_reporter AND problem IS NULL GROUP BY reporter
UNION ALL
-- One figure of each column that only the decimal sign of the file can explain.
SELECT 'unclear', field, min(written), count(*), NULL, NULL FROM (
    SELECT unnest(['value', 'quantity', 'figure']) AS field, unnest([value, quantity, figure]) AS written,
        unnest([value_sign, quantity_sign, figure_sign]) AS sign, file_sign
    FROM file_rows, own_marks)
WHERE own_sign(own_figure(written)) = 'unclear' AND coalesce(sign, file_sign) IS NULL GROUP BY field
UNION ALL
-- The same trade with different figures, such as an old and a revised one.
SELECT 'different', NULL, NULL, count(*), NULL, NULL FROM (
    SELECT 1 FROM own_read WHERE problem IS NULL GROUP BY month, reporter, partner, flow, product
    HAVING count(DISTINCT value_eur) > 1 OR count(DISTINCT qty_tonnes) > 1)
UNION ALL
SELECT 'left out', problem, min(example), count(*), NULL, NULL FROM own_read
WHERE problem IS NOT NULL GROUP BY problem
UNION ALL
SELECT 'repeated', NULL, NULL, count(*) - count(DISTINCT (month, reporter, partner, flow, product,
    value_eur, qty_tonnes)), NULL, NULL
FROM own_read WHERE problem IS NULL AND (value_eur IS NOT NULL OR qty_tonnes IS NOT NULL)
UNION ALL
SELECT 'measure', 'value_eur', NULL, count(value_eur), NULL, NULL FROM own_rows
UNION ALL
SELECT 'measure', 'qty_tonnes', NULL, count(qty_tonnes), NULL, NULL FROM own_rows
ORDER BY what, code, name, note
