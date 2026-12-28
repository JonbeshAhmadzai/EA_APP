-- Reads the rows of a file that somebody plugs in. `file_rows` holds them, with every column as text:
-- period, reporter, partner, flow, product, description, value, quantity, indicator, figure.
-- A column that the file doesn't have is NULL. Eurostat's own files have one figure in each row, and
-- `indicator` says which.
-- $flow and $reporter are for files without these columns.
-- $unclear says what "1.234" and "1,234" mean when nothing else in the file shows it: 'decimal', 'thousands',
-- or '' to leave such rows out, so that the app can ask.
-- A figure that ends in the sign U+2060 was a number in Excel, not text. So its dot is a decimal point.
-- $value_factor turns the values into euros, and $quantity_factor the quantities into tonnes.
-- Statements end with a semicolon at the end of a line.
CREATE OR REPLACE TEMP MACRO own_plain(written) AS
    regexp_replace(lower(regexp_replace(written, '\s*\(.*', '')), '[^\p{L}\p{N}]', '', 'g');
CREATE OR REPLACE TEMP TABLE own_aliases AS
SELECT * FROM (VALUES
    ('turkey', 'TR'), ('czechrepublic', 'CZ'), ('usa', 'US'), ('unitedstatesofamerica', 'US'),
    ('uk', 'GB'), ('greatbritain', 'GB'), ('southkorea', 'KR'), ('northkorea', 'KP'),
    ('russia', 'RU'), ('vietnam', 'VN'), ('iran', 'IR'), ('iranislamicrep', 'IR'), ('syria', 'SY'),
    ('moldova', 'MD'), ('venezuela', 'VE'), ('bolivia', 'BO'), ('tanzania', 'TZ'), ('laos', 'LA'),
    ('uae', 'AE'), ('macedonia', 'MK'), ('el', 'GR')
) AS aliases (name, code);

-- Each name of a country or area once, without spaces and signs.
CREATE OR REPLACE TEMP TABLE own_places AS
WITH names AS (
    SELECT own_plain(code) AS name, code, 1 AS choice FROM geo
    UNION ALL
    SELECT name, code, 2 FROM own_aliases
    UNION ALL
    SELECT own_plain(name), code, 3 FROM geo
)
SELECT names.name, arg_min(names.code, (choice, names.code)) AS code FROM names GROUP BY names.name;

-- Totals have many names. None of them may be taken for a country.
CREATE OR REPLACE TEMP MACRO own_total(plain) AS CASE
    WHEN regexp_full_match(plain, '(extra(eu|european).*|(eu|europeanunion)(27|28)?(2020)?extra|ext(eu|ea).*|(outside|non)eu.*)')
        THEN 'EXT_EU27_2020'
    WHEN regexp_full_match(plain, '(intra(eu|european).*|(eu|europeanunion)(27|28)?(2020)?intra|int(eu|ea).*)')
        THEN 'INT_EU27_2020'
    WHEN regexp_full_match(plain, '(eu|europeanunion)28.*') THEN 'EU28'
    WHEN regexp_full_match(plain, 'eu(27)?(2020)?|europeanunion.*') THEN 'EU27_2020'
    WHEN regexp_full_match(plain, 'w?world.*|.*totals?|total.*|sum|all|all(countries|partners|theworld)')
        THEN 'WORLD'
END;

CREATE OR REPLACE TEMP MACRO own_figure(written) AS regexp_replace(written, '[\s '']', '', 'g');
-- The decimal sign that a figure itself shows: "0,75" and "1.234,5" have a comma, "0.75" and "1,234,567" a
-- dot. "1,234" and "1.234" can mean two things, and "1234" shows nothing.
CREATE OR REPLACE TEMP MACRO own_sign(f) AS CASE
    WHEN regexp_matches(f, '\x{2060}$') THEN NULL
    WHEN regexp_full_match(f, '-?[1-9]\d{0,2}[.,]\d{3}') THEN 'unclear'
    WHEN regexp_full_match(f, '-?[1-9]\d{0,2}(,\d{3}){2,}')
        OR regexp_full_match(f, '-?[1-9]\d{0,2}(,\d{3})+\.\d*') OR regexp_full_match(f, '-?\d*\.\d+') THEN '.'
    WHEN regexp_full_match(f, '-?[1-9]\d{0,2}(\.\d{3}){2,}')
        OR regexp_full_match(f, '-?[1-9]\d{0,2}(\.\d{3})+,\d*') OR regexp_full_match(f, '-?\d*,\d+') THEN ','
END;
-- What the clear figures of each column say, and those of the whole file. NULL when they disagree or are silent.
CREATE OR REPLACE TEMP TABLE own_marks AS
WITH figures AS (
    SELECT unnest([value, quantity, figure]) AS written, unnest(['value', 'quantity', 'figure']) AS field
    FROM file_rows
),
signs AS (SELECT field, own_sign(own_figure(written)) AS sign FROM figures),
clear AS (SELECT field, sign FROM signs WHERE sign IN ('.', ',')),
agreed AS (
    SELECT coalesce(field, 'all') AS field, CASE WHEN min(sign) = max(sign) THEN min(sign) END AS sign
    FROM clear GROUP BY GROUPING SETS ((field), ())
)
SELECT
    (SELECT sign FROM agreed WHERE field = 'value') AS value_sign,
    (SELECT sign FROM agreed WHERE field = 'quantity') AS quantity_sign,
    (SELECT sign FROM agreed WHERE field = 'figure') AS figure_sign,
    (SELECT sign FROM agreed WHERE field = 'all') AS file_sign,
    -- A file by year has no months at all. A line below the table, such as "Source: 2025", has no product.
    (SELECT coalesce(bool_and(regexp_full_match(rtrim(trim(period), '⁠'), '\d{4}(\.0)?')), false) FROM file_rows
        WHERE trim(period) <> '' AND trim(product) <> '') AS yearly;

CREATE OR REPLACE TEMP MACRO own_read_as(f, sign) AS try_cast(
    CASE sign WHEN ',' THEN replace(replace(f, '.', ''), ',', '.') ELSE replace(f, ',', '') END AS DOUBLE);
CREATE OR REPLACE TEMP MACRO own_number(f, column_sign, file_sign, unclear) AS CASE
    WHEN regexp_matches(f, '\x{2060}$') THEN try_cast(rtrim(f, '⁠') AS DOUBLE)
    WHEN own_sign(f) = 'unclear' THEN CASE
        WHEN coalesce(column_sign, file_sign) IS NOT NULL
            THEN own_read_as(f, coalesce(column_sign, file_sign))
        WHEN unclear = 'decimal' THEN try_cast(replace(f, ',', '.') AS DOUBLE)
        WHEN unclear = 'thousands' THEN try_cast(regexp_replace(f, '[.,]', '') AS DOUBLE) END
    ELSE own_read_as(f, coalesce(own_sign(f), '.'))
END;
CREATE OR REPLACE TEMP MACRO own_months() AS
    ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
CREATE OR REPLACE TEMP MACRO own_empty(written) AS
    written IS NULL OR lower(trim(written)) IN ('', ':', '-', '–', 'n/a', 'na', 'null', 'nan');
-- "CN", "China", "CN - China" and "CN: China" are all China.
CREATE OR REPLACE TEMP MACRO own_place(written) AS own_plain(
    regexp_replace(written, '^\s*([A-Za-z0-9_]{2,})\s*(:| - )\s*\S.*$', '\1'));

CREATE OR REPLACE TEMP TABLE own_read AS
WITH written AS (
    SELECT row_number() OVER () AS line, *,
        -- Excel turns 2024.10 into 2024.1, which could also be January. So that stays unread.
        CASE WHEN regexp_full_match(trim(period), '\d{4}\.1\x{2060}') THEN 'unclear'
            ELSE regexp_replace(rtrim(upper(trim(period)), '⁠'), '\.0$', '') END AS p,
        lower(trim(coalesce(nullif(rtrim(trim(flow), '⁠'), ''), $flow))) AS f,
        coalesce(nullif(trim(reporter), ''), $reporter) AS r,
        nullif(regexp_replace(regexp_extract(
            -- Excel drops the zero at the end of 7606.10.
            regexp_replace(regexp_replace(rtrim(upper(trim(product)), '⁠'), '^(\d+)\.0$', '\1'),
                '^(\d{4}\.(\d|\d{3}))$', '\10'),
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
    SELECT dated.*, own_figure(value) AS v, own_figure(quantity) AS q, own_figure(figure) AS o,
        own_marks.* EXCLUDE (yearly),
        CASE WHEN found[1]::INTEGER BETWEEN 1950 AND 2100 AND try_cast(found[2] AS INTEGER) BETWEEN 1 AND 12
            THEN make_date(found[1]::INTEGER, found[2]::INTEGER, 1) END AS month,
        regexp_full_match(p, '\d{4}') AND NOT own_marks.yearly AS whole_year,
        CASE WHEN regexp_full_match(f, '1|1\D.*|i|m|imp.*|arriv.*') THEN '1'
            WHEN regexp_full_match(f, '2|2\D.*|e|x|exp.*|disp.*') THEN '2' END AS way,
        -- Excel drops the zero at the start of a code.
        CASE WHEN length(digits) % 2 = 1 THEN '0' || digits ELSE digits END AS code,
        coalesce(own_total(own_place(dated.r)), reporters.code) AS reporter_code,
        coalesce(partners.code, own_total(own_place(dated.partner))) AS partner_code
    FROM dated
    CROSS JOIN own_marks
    LEFT JOIN own_places AS reporters ON reporters.name = own_place(dated.r)
    LEFT JOIN own_places AS partners ON partners.name = own_place(dated.partner)
),
numbers AS (
    SELECT *, own_number(v, value_sign, file_sign, $unclear) AS value_number,
        own_number(q, quantity_sign, file_sign, $unclear) AS quantity_number,
        own_number(o, figure_sign, file_sign, $unclear) AS figure_number
    FROM matched
)
SELECT line, month, way AS flow, code AS product, nullif(trim(description), '') AS description,
    coalesce(reporter_code, trim(r)) AS reporter, coalesce(partner_code, trim(partner)) AS partner,
    partner_code IS NULL AS is_unknown,
    CASE WHEN i IS NULL THEN value_number * $value_factor::DOUBLE
        WHEN i = 'VALUE_IN_EUROS' THEN figure_number END AS value_eur,
    CASE WHEN i IS NULL THEN quantity_number * $quantity_factor::DOUBLE
        WHEN i = 'QUANTITY_IN_100KG' THEN figure_number / 10 END AS qty_tonnes,
    CASE
        WHEN month IS NULL THEN 'month'
        WHEN whole_year THEN 'whole year'
        WHEN way IS NULL THEN 'flow'
        WHEN code IS NULL OR length(code) NOT IN (2, 4, 6, 8) THEN 'product code'
        WHEN coalesce(trim(partner), '') = '' THEN 'partner'
        WHEN i NOT IN ('VALUE_IN_EUROS', 'QUANTITY_IN_100KG') THEN 'other unit'
        WHEN i IS NULL AND ((NOT own_empty(value) AND value_number IS NULL)
            OR (NOT own_empty(quantity) AND quantity_number IS NULL))
            THEN CASE WHEN 'unclear' IN (own_sign(v), own_sign(q)) THEN 'unclear number' ELSE 'number' END
        WHEN i IS NOT NULL AND NOT own_empty(figure) AND figure_number IS NULL
            THEN CASE own_sign(o) WHEN 'unclear' THEN 'unclear number' ELSE 'number' END
    END AS problem,
    CASE WHEN month IS NULL THEN period WHEN way IS NULL THEN flow
        WHEN code IS NULL OR length(code) NOT IN (2, 4, 6, 8) THEN product
        WHEN i IS NOT NULL THEN figure
        WHEN own_sign(v) = 'unclear' AND value_number IS NULL THEN value
        WHEN own_sign(q) = 'unclear' AND quantity_number IS NULL THEN quantity
        ELSE concat_ws(' / ', value, quantity) END AS example
FROM numbers;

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
SELECT parents.*, CASE parents.partner WHEN 'EU28' THEN 'total' ELSE coalesce(geo.kind, 'country') END AS kind,
    geo.trade_area,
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

-- Every month from the first to the last one. In a file by year, every year.
CREATE OR REPLACE TEMP TABLE own_dates AS
SELECT unnest(generate_series(min(period), max(period),
    CASE WHEN any_value(yearly) THEN INTERVAL 1 YEAR ELSE INTERVAL 1 MONTH END))::DATE AS period
FROM own_rows, own_marks;

-- The periods that can be compared. Only complete ones, inside the first and last month of the file,
-- and only with at least one row: a missing year is not a year without trade.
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
FROM found
WHERE EXISTS (FROM own_rows WHERE own_rows.period BETWEEN found.period AND found.last_period);
