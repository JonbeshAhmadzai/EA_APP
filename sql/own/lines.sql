-- The trade that an analysis is about. Every analysis starts with this.
-- $level is 2, 4, 6 or 8 digits. Longer codes are added up to it, unless the file has the shorter code too.
-- $reporter is one reporter, or 'members' for every one except the EU as a whole.
-- $partners is 'all' for every single country, or a list separated by the sign U+001F, which can have totals too.
-- $products is 'all', or a comma-separated list of codes at this level.
-- $kind is the kind of period: month, quarter, half, full, ytd or rolling.
WITH trade AS (
    SELECT own_rows.flow, own_rows.reporter, own_rows.reporter_name, own_rows.partner,
        own_rows.partner_name, own_rows.kind AS partner_kind, left(own_rows.product, $level::INTEGER) AS product,
        own_periods.period, own_periods.label, own_rows.value_eur, own_rows.qty_tonnes,
        CASE $measure WHEN 'value_eur' THEN own_rows.value_eur WHEN 'qty_tonnes' THEN own_rows.qty_tonnes
        END AS amount
    FROM own_rows
    JOIN own_periods ON own_periods.kind = $kind
        AND own_rows.period BETWEEN own_periods.period AND own_periods.last_period
    WHERE length(own_rows.product) >= $level::INTEGER AND own_rows.above < $level::INTEGER
        AND CASE $reporter WHEN 'members' THEN own_rows.reporter NOT IN ('EU27_2020', 'EU28')
            ELSE own_rows.reporter = $reporter END
        AND CASE $partners WHEN 'all' THEN own_rows.kind <> 'total'
            ELSE own_rows.partner IN (SELECT unnest(string_split($partners, chr(31)))) END
        AND ($products = 'all'
            OR left(own_rows.product, $level::INTEGER) IN (SELECT unnest(string_split($products, ','))))
),
-- Amounts are shown in € thousand, or tonnes.
shown AS (SELECT CASE $measure WHEN 'value_eur' THEN 1000 ELSE 1 END AS unit)
