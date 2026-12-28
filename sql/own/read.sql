-- Reads the rows of a file that somebody plugs in. `file_rows` holds them, with every column as text:
-- period, reporter, partner, flow, product, description, value, quantity, indicator, figure.
-- A column that the file doesn't have is NULL. Eurostat's own files have one figure in each row, and
-- `indicator` says which.
-- $flow and $reporter are for files without these columns.
-- $value_factor turns the values into euros, and $quantity_factor the quantities into tonnes.
-- Statements end with a semicolon at the end of a line.
CREATE OR REPLACE TEMP TABLE own_aliases AS
SELECT * FROM (VALUES
    ('turkey', 'TR'), ('czech republic', 'CZ'), ('usa', 'US'), ('united states of america', 'US'),
    ('uk', 'GB'), ('great britain', 'GB'), ('south korea', 'KR'), ('north korea', 'KP'),
    ('russia', 'RU'), ('vietnam', 'VN'), ('iran', 'IR'), ('syria', 'SY'), ('moldova', 'MD'),
    ('venezuela', 'VE'), ('bolivia', 'BO'), ('tanzania', 'TZ'), ('laos', 'LA'), ('uae', 'AE'),
    ('macedonia', 'MK'), ('el', 'GR'), ('world', 'WORLD'), ('total', 'WORLD'),
    ('eu', 'EU27_2020'), ('eu27', 'EU27_2020'), ('european union', 'EU27_2020')
) AS aliases (name, code);

-- Each name of a country or area once, in small letters.
CREATE OR REPLACE TEMP TABLE own_places AS
WITH names AS (
    SELECT lower(code) AS name, code, 1 AS choice FROM geo
    UNION ALL
    SELECT name, code, 2 FROM own_aliases
    UNION ALL
    SELECT lower(name), code, 3 FROM geo
    UNION ALL
    SELECT lower(regexp_replace(name, '\s*\(.*', '')), code, 4 FROM geo
)
SELECT names.name, arg_min(names.code, (choice, names.code)) AS code FROM names GROUP BY names.name;

CREATE OR REPLACE TEMP TABLE own_marks AS
SELECT
    -- "1.234,5" and "0,75" have a decimal comma. In "1,234" the comma separates thousands.
    coalesce(bool_or(regexp_matches(figures.figure, ',\d+$')
        AND NOT regexp_matches(figures.figure, '^-?\d{1,3}(,\d{3})+$')), false) AS decimal_comma,
    -- A file by year has no months at all.
    (SELECT bool_and(regexp_full_match(trim(period), '\d{4}(\.0)?')) FROM file_rows
        WHERE trim(period) <> '') AS yearly
FROM (
    SELECT regexp_replace(unnest([value, quantity, figure]), '[\s ]', '', 'g') AS figure
    FROM file_rows
) AS figures;

CREATE OR REPLACE TEMP MACRO own_number(written, decimal_comma) AS try_cast(
    CASE WHEN decimal_comma
        THEN replace(replace(regexp_replace(written, '[\s '']', '', 'g'), '.', ''), ',', '.')
        ELSE replace(regexp_replace(written, '[\s '']', '', 'g'), ',', '')
    END AS DOUBLE);
CREATE OR REPLACE TEMP MACRO own_months() AS
    ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
CREATE OR REPLACE TEMP MACRO own_empty(written) AS
    written IS NULL OR lower(trim(written)) IN ('', ':', '-', '–', 'n/a', 'na', 'null', 'nan');
-- "CN", "China", "CN - China" and "CN: China" are all China.
CREATE OR REPLACE TEMP MACRO own_place(written) AS lower(trim(
    regexp_replace(written, '^\s*([A-Za-z0-9_]{2,})\s*(:| - )\s*\S.*$', '\1')));

CREATE OR REPLACE TEMP TABLE own_read AS
WITH written AS (
    SELECT row_number() OVER () AS line, *,
        regexp_replace(upper(trim(period)), '\.0$', '') AS p,
        lower(trim(coalesce(nullif(trim(flow), ''), $flow))) AS f,
        coalesce(nullif(trim(reporter), ''), $reporter) AS r,
        nullif(regexp_replace(regexp_extract(upper(trim(regexp_replace(trim(product), '^(\d+)\.0$', '\1'))),
            '^\d[\dX. ]*'), '[. ]', '', 'g'), '') AS digits,
        upper(split_part(trim(indicator), ':', 1)) AS i
    FROM file_rows
),
dated AS (
    SELECT *,
        CASE
            WHEN regexp_full_match(p, '\d{4}') THEN [p, '1']
            WHEN regexp_full_match(p, '\d{6}') THEN [left(p, 4), right(p, 2)]
            WHEN regexp_full_match(p, '\d{4}[-M/. ]{1,2}\d{1,2}([-/.]\d{1,2})?([ T].*)?')
                THEN [left(p, 4), regexp_extract(p, '^\d{4}[-M/. ]+(\d+)', 1)]
            WHEN regexp_full_match(p, '\d{1,2}[-/.]\d{4}')
                THEN [right(p, 4), regexp_extract(p, '^\d+')]
            -- The first day of a month, as 01/09/2026 or 9/1/2026.
            WHEN regexp_full_match(p, '0?1[-/.]\d{1,2}[-/.]\d{4}')
                THEN [right(p, 4), regexp_extract(p, '^\d+[-/.](\d+)', 1)]
            WHEN regexp_full_match(p, '\d{1,2}[-/.]0?1[-/.]\d{4}')
                THEN [right(p, 4), regexp_extract(p, '^\d+')]
            WHEN regexp_full_match(p, '[A-Z]{3,9}[-. ''/]*(\d{2}|\d{4})')
                THEN [right('20' || regexp_extract(p, '\d+$'), 4),
                    list_position(own_months(), left(p, 3))::VARCHAR]
            WHEN regexp_full_match(p, '\d{4}[-. /]*[A-Z]{3,9}')
                THEN [left(p, 4),
                    list_position(own_months(), left(regexp_extract(p, '[A-Z]+'), 3))::VARCHAR]
        END AS found
    FROM written
),
matched AS (
    SELECT dated.*, own_marks.decimal_comma,
        CASE WHEN found[1]::INTEGER BETWEEN 1950 AND 2100 AND try_cast(found[2] AS INTEGER) BETWEEN 1 AND 12
            THEN make_date(found[1]::INTEGER, found[2]::INTEGER, 1) END AS month,
        regexp_full_match(p, '\d{4}') AND NOT own_marks.yearly AS whole_year,
        CASE WHEN regexp_full_match(f, '1|1\D.*|i|m|imp.*|arriv.*') THEN '1'
            WHEN regexp_full_match(f, '2|2\D.*|e|x|exp.*|disp.*') THEN '2' END AS way,
        -- Excel drops the zero at the start of a code.
        CASE WHEN length(digits) % 2 = 1 THEN '0' || digits ELSE digits END AS code,
        reporters.code AS reporter_code, partners.code AS partner_code
    FROM dated
    CROSS JOIN own_marks
    LEFT JOIN own_places AS reporters ON reporters.name = own_place(dated.r)
    LEFT JOIN own_places AS partners ON partners.name = own_place(dated.partner)
)
SELECT line, month, way AS flow, code AS product, nullif(trim(description), '') AS description,
    coalesce(reporter_code, trim(r)) AS reporter, coalesce(partner_code, trim(partner)) AS partner,
    CASE WHEN i IS NULL OR i = 'VALUE_IN_EUROS'
        THEN own_number(CASE WHEN i IS NULL THEN value ELSE figure END, decimal_comma)
            * (CASE WHEN i IS NULL THEN $value_factor::DOUBLE ELSE 1 END) END AS value_eur,
    CASE WHEN i IS NULL THEN own_number(quantity, decimal_comma) * $quantity_factor::DOUBLE
        WHEN i = 'QUANTITY_IN_100KG' THEN own_number(figure, decimal_comma) / 10 END AS qty_tonnes,
    CASE
        WHEN month IS NULL THEN 'month'
        WHEN whole_year THEN 'whole year'
        WHEN way IS NULL THEN 'flow'
        WHEN code IS NULL OR length(code) NOT IN (2, 4, 6, 8) THEN 'product code'
        WHEN coalesce(trim(partner), '') = '' THEN 'partner'
        WHEN i NOT IN ('VALUE_IN_EUROS', 'QUANTITY_IN_100KG') THEN 'other unit'
        WHEN (i IS NULL AND ((NOT own_empty(value) AND own_number(value, decimal_comma) IS NULL)
                OR (NOT own_empty(quantity) AND own_number(quantity, decimal_comma) IS NULL)))
            OR (i IS NOT NULL AND NOT own_empty(figure) AND own_number(figure, decimal_comma) IS NULL)
            THEN 'number'
    END AS problem,
    CASE WHEN month IS NULL THEN period WHEN way IS NULL THEN flow
        WHEN code IS NULL OR length(code) NOT IN (2, 4, 6, 8) THEN product
        WHEN i IS NULL THEN concat_ws(' / ', value, quantity) ELSE figure END AS example
FROM matched;

-- One row for each month, reporter, partner, flow and product. A row that is there twice counts once.
CREATE OR REPLACE TEMP TABLE own_rows AS
WITH different AS (
    SELECT DISTINCT month, reporter, partner, flow, product, value_eur, qty_tonnes FROM own_read
    WHERE problem IS NULL AND (value_eur IS NOT NULL OR qty_tonnes IS NOT NULL)
),
cells AS (
    SELECT month AS period, reporter, partner, flow, product,
        round(sum(value_eur), 3) AS value_eur, round(sum(qty_tonnes), 3) AS qty_tonnes
    FROM different GROUP BY ALL
),
parents AS (
    SELECT cells.*,
        -- The longest code above this one that has a figure of its own for the same trade. Adding up both
        -- would count the trade twice.
        CASE
            WHEN length(cells.product) > 6 AND six.product IS NOT NULL THEN 6
            WHEN length(cells.product) > 4 AND four.product IS NOT NULL THEN 4
            WHEN length(cells.product) > 2 AND two.product IS NOT NULL THEN 2
            ELSE 0
        END AS above
    FROM cells
    LEFT JOIN cells AS six ON six.product = left(cells.product, 6) AND six.period = cells.period
        AND six.reporter = cells.reporter AND six.partner = cells.partner AND six.flow = cells.flow
    LEFT JOIN cells AS four ON four.product = left(cells.product, 4) AND four.period = cells.period
        AND four.reporter = cells.reporter AND four.partner = cells.partner AND four.flow = cells.flow
    LEFT JOIN cells AS two ON two.product = left(cells.product, 2) AND two.period = cells.period
        AND two.reporter = cells.reporter AND two.partner = cells.partner AND two.flow = cells.flow
)
SELECT parents.*, coalesce(geo.kind, 'country') AS kind,
    coalesce(regexp_replace(geo.name, '\s*\(.*', ''), parents.partner) AS partner_name,
    CASE parents.reporter WHEN 'EU27_2020' THEN 'EU27'
        ELSE coalesce(regexp_replace(reporters.name, '\s*\(.*', ''), parents.reporter) END AS reporter_name
FROM parents
LEFT JOIN geo ON geo.code = parents.partner
LEFT JOIN geo AS reporters ON reporters.code = parents.reporter;

-- The names of the codes at every level. The app's own come first, so that they are the same everywhere.
CREATE OR REPLACE TEMP TABLE own_products AS
WITH codes AS (
    SELECT DISTINCT left(product, level) AS code
    FROM own_rows, (SELECT unnest([2, 4, 6, 8]) AS level)
    WHERE length(product) >= level
),
written AS (SELECT product AS code, min(description) AS name FROM own_read GROUP BY product)
SELECT codes.code, coalesce(products.description, written.name) AS name
FROM codes LEFT JOIN products USING (code) LEFT JOIN written USING (code);

-- The periods that can be compared. Only complete ones, inside the first and last month of the file.
-- `period` is the first month. No two periods of one kind have a month in common.
CREATE OR REPLACE TEMP TABLE own_periods AS
WITH span AS (
    SELECT min(period) AS first, max(period) AS last, any_value(yearly) AS yearly
    FROM own_rows, own_marks
),
-- `begins` are the months in which a period of this kind can begin, and `months` is its length.
kinds AS (
    SELECT 'month' AS kind, 1 AS months UNION ALL SELECT 'quarter', 3 UNION ALL SELECT 'half', 6
    UNION ALL SELECT 'full', 12 UNION ALL SELECT 'rolling', 12
    UNION ALL SELECT 'ytd', month(last) FROM span WHERE month(last) < 12
),
begins AS (SELECT unnest(generate_series(first, last, INTERVAL 1 MONTH))::DATE AS period FROM span),
found AS (
    SELECT kinds.kind, begins.period,
        (begins.period + to_months(kinds.months - 1))::DATE AS last_period
    FROM begins, kinds, span
    WHERE NOT span.yearly AND begins.period + to_months(kinds.months - 1) <= span.last
        AND CASE kinds.kind
            WHEN 'rolling' THEN datediff('month', begins.period, span.last) % 12 = 11
            WHEN 'ytd' THEN month(begins.period) = 1
            ELSE (month(begins.period) - 1) % kinds.months = 0
        END
    UNION ALL
    SELECT 'full', period, period FROM begins, span WHERE span.yearly AND month(period) = 1
)
SELECT kind, period, last_period,
    CASE kind
        WHEN 'full' THEN strftime(period, '%Y')
        WHEN 'month' THEN strftime(period, '%b %Y')
        WHEN 'quarter' THEN 'Q' || quarter(period) || strftime(period, ' %Y')
        WHEN 'half' THEN 'H' || (CASE month(period) WHEN 1 THEN 1 ELSE 2 END) || strftime(period, ' %Y')
        WHEN 'rolling' THEN strftime(period, '%b %Y') || '–' || strftime(last_period, '%b %Y')
        ELSE CASE month(last_period) WHEN 1 THEN 'Jan' WHEN 6 THEN 'H1'
            ELSE 'Jan–' || strftime(last_period, '%b') END || strftime(period, ' %Y')
    END AS label
FROM found;
