-- Turns a Eurostat answer into the rows of the file that a person gets.
-- `observations` holds the answer, with every column as text. Every product level is Eurostat's own figure.
-- $areas is empty, or a comma-separated list of 'extra_eu' and 'intra_eu'. $partners lists more countries.
SELECT TIME_PERIOD AS period, observations.reporter,
    CASE observations.reporter WHEN 'EU27_2020' THEN 'EU27'
        ELSE regexp_replace(reporters.name, '\s*\(.*', '') END AS reporter_name,
    observations.partner, regexp_replace(geo.name, '\s*\(.*', '') AS partner_name,
    CASE observations.flow WHEN '1' THEN 'import' ELSE 'export' END AS flow,
    products.level, products.code AS product, products.description,
    max(OBS_VALUE::DOUBLE) FILTER (indicators = 'VALUE_IN_EUROS') AS value_eur,
    round(max(OBS_VALUE::DOUBLE) FILTER (indicators = 'QUANTITY_IN_100KG') / 10, 3) AS qty_tonnes
FROM observations
JOIN products ON products.code = observations.product
JOIN geo ON geo.code = observations.partner AND geo.kind <> 'total'
LEFT JOIN geo AS reporters ON reporters.code = observations.reporter
WHERE $areas || $partners = '' OR geo.trade_area IN (SELECT unnest(string_split($areas, ',')))
    OR geo.code IN (SELECT unnest(string_split($partners, ',')))
GROUP BY ALL
ORDER BY period DESC, product, flow, partner_name, observations.partner, observations.reporter
