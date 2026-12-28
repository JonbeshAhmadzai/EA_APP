-- Turns a Eurostat answer into rows like those of the shared base. The pipeline's transform.py does the same.
-- `observations` holds the answer, with every column as text.
SELECT (TIME_PERIOD || '-01')::DATE AS period, observations.reporter, observations.partner,
    products.code AS product_cn8, observations.flow,
    -- Each figure is one row. A figure that Eurostat didn't publish stays NULL.
    max(OBS_VALUE::DOUBLE) FILTER (indicators = 'VALUE_IN_EUROS')::BIGINT AS value_eur,
    max(OBS_VALUE::DOUBLE) FILTER (indicators = 'QUANTITY_IN_100KG') / 10 AS qty_tonnes,
    nullif(concat_ws(',',
        CASE WHEN any_value(products.is_residual) THEN 'hidden_product' END,
        CASE WHEN observations.partner IN ('QX', 'QY', 'QZ') THEN 'hidden_partner' END
    ), '') AS flags
FROM observations
JOIN products ON products.code = observations.product AND length(products.code) = 8
JOIN geo ON geo.code = observations.partner AND geo.kind <> 'total'
GROUP BY TIME_PERIOD, observations.reporter, observations.partner, products.code, observations.flow
