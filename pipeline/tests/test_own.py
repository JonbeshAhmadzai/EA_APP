"""The analyses of a file that somebody plugs in (sql/own)."""

from collections.abc import Callable
from pathlib import Path
from typing import Any

import duckdb
import pytest

from comext_pipeline.analysis import FIXTURE, run
from comext_pipeline.own import analyse, read_file

NAMES = ("period", "reporter", "partner", "flow", "product")
SHORT = {name: name for name in NAMES} | {"value": "value_eur", "quantity": "qty_tonnes"}
Row = dict[str, Any]
MONTHS = [f"{year}-{month:02}" for year in (2024, 2025) for month in range(1, 13)]


@pytest.fixture
def connection() -> duckdb.DuckDBPyConnection:
    connection = duckdb.connect()
    for table in ("geo", "products", "facts", "divisions"):
        connection.execute(f"CREATE TEMP VIEW {table} AS FROM '{FIXTURE / table}.parquet'")
    return connection


@pytest.fixture
def read(connection: duckdb.DuckDBPyConnection, tmp_path: Path) -> Callable[..., list[Row]]:
    """Reads a small file, and returns its profile."""

    def work(*lines: str, columns: dict[str, str] = SHORT, **settings: Any) -> list[Row]:
        path = tmp_path / "file.csv"
        path.write_text("\n".join([",".join(columns.values()), *lines, ""]))
        read_file(connection, path, columns, **settings)
        return analyse(connection, "profile")

    return work


def part(rows: list[Row], what: str) -> list[tuple[Any, Any, Any]]:
    return [(row["code"], row["name"], row["n"]) for row in rows if row["what"] == what]


def ask(connection: duckdb.DuckDBPyConnection, query: str, **changes: Any) -> list[Row]:
    usual = {
        "level": "4", "flow": "1", "reporter": "EU27_2020", "partners": "all", "products": "all",
        "measure": "qty_tonnes", "kind": "full", "first": "2025-01-01", "last": "2025-01-01",
        "top_n": 10, "by": "partner", "sort": "amount", "partner": "CN", "rows": "partner",
        "columns": "product", "top_columns": 8,
    }  # fmt: skip
    return analyse(connection, query, **(usual | changes))


def year(partner: str, product: str, tonnes: float, when: int = 2025, flow: str = "1") -> list[str]:
    """Twelve months with the same trade, at €2 for a kilogram."""
    return [
        f"{when}-{month:02},EU27_2020,{partner},{flow},{product},{tonnes * 2000},{tonnes}"
        for month in range(1, 13)
    ]


@pytest.mark.parametrize(
    ("written", "month"),
    [
        ("2025-03", "2025-03"), ("2025-03-01", "2025-03"), ("2025M03", "2025-03"),
        ("2025-M3", "2025-03"), ("202503", "2025-03"), ("202503.0", "2025-03"),
        ("2025/3", "2025-03"), ("03/2025", "2025-03"), ("01/03/2025", "2025-03"),
        ("3/1/2025", "2025-03"), ("Mar 2025", "2025-03"), ("Mar-25", "2025-03"),
        ("march 2025", "2025-03"), ("2025 Mar", "2025-03"), ("2025-03-01T00:00:00", "2025-03"),
    ],
)  # fmt: skip
def test_months(read: Callable[..., list[Row]], written: str, month: str) -> None:
    [(first, last, _)] = part(read(f"{written},EU27_2020,CN,1,7604,1,1"), "span")
    assert (first, last) == (month, month)


@pytest.mark.parametrize("written", ["2025-13", "202552", "soon", "15/03/2025", ""])
def test_unreadable_months(read: Callable[..., list[Row]], written: str) -> None:
    rows = read(f"{written},EU27_2020,CN,1,7604,1,1")
    assert [(code, n) for code, _, n in part(rows, "left out")] == [("month", 1)]


def test_countries_flows_and_codes(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]]
) -> None:
    read(
        "2025-01,EU27,Turkey,IMPORT,7604,1,1",
        "2025-01,EU27_2020,TR - Türkiye,Imports,7604.29.10,1,2",
        "2025-01,European Union,tr,1,7606 12,1,3",
        "2025-01,EU27_2020,TR,export,281820,1,4",
        "2025-01,EU27_2020,South Korea,2,87089997 parts,1,5",
        "2025-01,EU27_2020,Atlantis,2,76XXXXXX,1,6",
        "2025-01,EU27_2020,Serbia,2,1012100,1,7",
        "2025-01,EU27_2020,TR,sideways,7604,1,8",
        "2025-01,EU27_2020,TR,1,all,1,9",
        "2025-01,EU27_2020,TR,1,7604,many,9",
    )
    found = connection.sql(
        "SELECT reporter, partner, flow, product FROM own_rows ORDER BY qty_tonnes"
    ).fetchall()
    assert found == [
        ("EU27_2020", "TR", "1", "7604"), ("EU27_2020", "TR", "1", "76042910"),
        ("EU27_2020", "TR", "1", "760612"), ("EU27_2020", "TR", "2", "281820"),
        ("EU27_2020", "KR", "2", "87089997"), ("EU27_2020", "Atlantis", "2", "76XXXXXX"),
        ("EU27_2020", "XS", "2", "01012100"),
    ]  # fmt: skip
    problems = connection.sql(
        "SELECT problem FROM own_read WHERE problem IS NOT NULL ORDER BY line"
    ).fetchall()
    assert problems == [("flow",), ("product code",), ("number",)]


@pytest.mark.parametrize(
    ("figures", "expected"),
    [
        (('"1,234.5"', "7"), 1234.5),
        (('"1.234,5"', "7"), 1234.5),
        # The other column shows that the comma is a decimal one.
        (('"1,234"', '"0,75"'), 1.234),
        (("1 234", "7"), 1234),
        (("-5", "7"), -5),
        # A number that starts with 0 has no thousands.
        (('"0,123"', "7"), 0.123),
        (("0.123", "7"), 0.123),
        (("1.234.567", "7"), 1234567),
        (("1.234", '"0,75"'), 1234),
        # From Excel, where it was a number. A text cell elsewhere doesn't change it.
        (("1234.5\u2060", '"0,5"'), 1234.5),
        (("1.234\u2060", '"0,5"'), 1.234),
        (('"+1,5"', "7"), 1.5),
        (('"1,5E+06"', "7"), 1_500_000),
        (("1.23E+08", '"2,5"'), 123_000_000),
        (("1\u00a0234", "7"), 1234),
        (("\u22125", "7"), -5),
    ],
)
def test_numbers(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]],
    figures: tuple[str, str], expected: float,
) -> None:  # fmt: skip
    read(f"2025-01,EU27_2020,CN,1,7604,{figures[1]},{figures[0]}")
    assert connection.sql("SELECT qty_tonnes FROM own_rows").fetchall() == [(expected,)]


@pytest.mark.parametrize("written", ["1.234", '"1,234"'])
def test_figures_that_can_mean_two_things(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]], written: str
) -> None:
    """The app asks. It doesn't guess: a mistake would be a factor of 1,000."""
    line = f"2025-01,EU27_2020,CN,1,7604,,{written}"
    assert part(read(line), "left out") == [("unclear number", written.strip('"'), 1)]
    for unclear in ".,":
        expected = 1.234 if unclear in written else 1234
        read(line, unclear=unclear)
        assert connection.sql("SELECT qty_tonnes FROM own_rows").fetchall() == [(expected,)]


def test_one_decimal_sign_for_the_file(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]]
) -> None:
    """In "500,000" and "52.500" one of the signs is the decimal one."""
    line = '2025-01,EU27_2020,CN,1,7604,"500,000",52.500'
    rows = read(line)
    assert part(rows, "unclear") == [("quantity", "52.500", 1), ("value", "500,000", 1)]
    for unclear, expected in ((".", (500_000, 52.5)), (",", (500, 52_500))):
        read(line, unclear=unclear)
        assert connection.sql("SELECT value_eur, qty_tonnes FROM own_rows").fetchall() == [expected]


@pytest.mark.parametrize("written", ["1.234.5", '"1,234.567.8"', '"12,34,5"', "5 t", "€5"])
def test_figures_that_are_no_numbers(read: Callable[..., list[Row]], written: str) -> None:
    rows = read(f"2025-01,EU27_2020,CN,1,7604,0.75,{written}")
    assert [(code, n) for code, _, n in part(rows, "left out")] == [("number", 1)]


@pytest.mark.parametrize(
    ("name", "code"),
    [
        ("Congo (Kinshasa)", "CD"), ("Congo (Brazzaville)", "CG"), ("Congo", "CG"),
        ("Congo - Kinshasa", "CD"), ("Guinea (Bissau)", "GW"), ("Samoa (American)", "AS"),
        ("Türkiye (TR)", "TR"), ("Germany (from 1991)", "DE"), ("China (excl. Hong Kong)", "CN"),
        ("Burma", "MM"), ("Korea (South)", "KR"), ("South Korea", "KR"), ("CN: China", "CN"),
        ("NA", "NA"), ("Iran, Islamic Republic of", "IR"), ("EU15", "EU15"), ("EA20", "EA20"),
        ("European Union (EU)", "EU27_2020"), ("European Union - 28 countries (2013-2020)", "EU28"),
    ],
)  # fmt: skip
def test_names(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]], name: str, code: str
) -> None:
    rows = read(f'2025-01,EU27_2020,"{name}",1,7604,1,1')
    assert [found for found, _, _ in part(rows, "partner")] == [code]
    assert part(rows, "unknown") == []


@pytest.mark.parametrize("name", ["Ireland (Northern)", "Samoa (US)", "Congo (CD)", "Asia"])
def test_names_that_are_not_understood(read: Callable[..., list[Row]], name: str) -> None:
    rows = read(f"2025-01,EU27_2020,{name},1,7604,1,1")
    assert part(rows, "unknown") == [(name, None, 1)]
    assert [found for found, _, _ in part(rows, "partner")] == [name]


@pytest.mark.parametrize("name", ["N/A", "n.a.", "#N/A", "-"])
def test_no_partner(read: Callable[..., list[Row]], name: str) -> None:
    rows = read(f"2025-01,EU27_2020,{name},1,7604,1,1")
    assert part(rows, "left out") == [("partner", name, 1)]


def test_every_name_of_the_app(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]]
) -> None:
    """The names and codes of Eurostat are read back, and no country is taken for a total."""
    places = connection.sql("SELECT code, name FROM geo").fetchall()
    ways = [written for code, name in places for written in (code, name, f"{code} - {name}")]
    read(*(f'2025-01,EU27_2020,"{written}",1,7604,1,1' for written in ways))
    wrong = connection.sql("""
        SELECT geo.code, own_names.code FROM geo
        JOIN own_names ON own_names.written IN (geo.code, geo.name, geo.code || ' - ' || geo.name)
        WHERE own_names.is_total <> (geo.kind = 'total') OR own_names.code IS DISTINCT FROM geo.code
    """).fetchall()
    assert wrong == [("XM", "ME")]


def test_different_totals_are_not_added_up(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]]
) -> None:
    names = ("Asia total", "Total Europe", "World total", "Extra-EU28")
    rows = read(*year("CN", "7604", 6), *(row for name in names for row in year(name, "7604", 10)))
    totals = [row["code"] for row in rows if row["what"] == "partner" and row["note"] == "total"]
    assert sorted(totals) == ["Asia total", "Extra-EU28", "Total Europe", "WORLD"]
    assert ask(connection, "table")[-1]["amount"] == 72
    assert ask(connection, "table", partners="WORLD")[-1]["amount"] == 120


@pytest.mark.parametrize("name", ["EU27 total", "EU total", "EU15", "EA20", "Euro area", "EU28"])
def test_a_total_is_not_a_member_state(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]], name: str
) -> None:
    lines = [
        f"2025,{reporter},CN,1,7604,1,{tonnes}"
        for reporter, tonnes in ((name, 100), ("DE", 60), ("Atlantis", 40))
    ]
    rows = read(*lines)
    assert ask(connection, "table", reporter="members")[-1]["amount"] == 100
    assert part(rows, "unknown reporter") == [("Atlantis", None, 1)]
    compared = ask(connection, "table", reporter="members", by="reporter")
    assert [(row["name"], row["amount"]) for row in compared[:2]] == [
        ("Germany", 60),
        ("Atlantis", 40),
    ]


def test_partner_with_a_comma(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]]
) -> None:
    read('2025,EU27_2020,"Atlantis, Republic of",1,7604,1,5', "2025,EU27_2020,CN,1,7604,1,7")
    chosen = ask(connection, "table", partners="Atlantis, Republic of\x1fCN")
    assert chosen[-1]["amount"] == 12
    assert ask(connection, "table", partners="Atlantis, Republic of")[-1]["amount"] == 5


def test_trade_that_only_one_measure_shows(read: Callable[..., list[Row]]) -> None:
    rows = read("2025,EU27_2020,CN,1,76061110,100,", "2025,EU27_2020,TR,1,7606,,50")
    assert {row["code"]: row["lost"] for row in rows if row["what"] == "level"}["8"] == 1


@pytest.mark.parametrize(
    ("written", "code"),
    [
        ("760612.9\u2060", "76061290"), ("760612.90", "76061290"), ("760410 Xrays", "760410"),
        ("7604XXXX", "7604XXXX"), ("7604XX", "7604XX"), ("76XXXXXX - secret", "76XXXXXX"),
    ],
)  # fmt: skip
def test_codes(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]], written: str, code: str
) -> None:
    read(f"2025-01,EU27_2020,CN,1,{written},1,1")
    assert connection.sql("SELECT product FROM own_rows").fetchall() == [(code,)]


@pytest.mark.parametrize(
    "name",
    [
        "World total", "Grand total", "All countries", "All partners", "_World", "WORLD", "Total",
        "Extra EU", "Extra EU27", "EXTRA_EU", "Extra-EU27 (from 2020)", "EU27_2020_EXTRA",
        "Intra-EU28", "EU-27", "EU28", "EU27_2020", "European Union", "Non-EU countries",
    ],
)  # fmt: skip
def test_totals_are_not_countries(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]], name: str
) -> None:
    rows = read(*year("CN", "7604", 6), *year("TR", "7604", 4), *year(name, "7604", 10))
    assert part(rows, "unknown") == []
    assert ask(connection, "table")[-1]["amount"] == 120


def test_unknown_partner(read: Callable[..., list[Row]]) -> None:
    assert part(read(*year("Atlantis", "7604", 1)), "unknown") == [("Atlantis", None, 12)]


def test_levels_that_differ_between_partners_and_years(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]]
) -> None:
    rows = read(
        "2024,EU27_2020,CN,1,7606,1,5000", "2025,EU27_2020,CN,1,76061110,1,6000",
        "2025,EU27_2020,TR,1,7606,1,3000",
    )  # fmt: skip
    lost = {row["code"]: row["lost"] for row in rows if row["what"] == "level"}
    assert (lost["2"], lost["4"]) == (0, 0)
    assert lost["8"] == pytest.approx(2 / 3)
    assert part(rows, "not split") == [("6", "7606", 1), ("8", "7606", 1)]
    assert ask(connection, "table")[-1]["amount"] == 9000


def gaps(rows: list[Row]) -> list[tuple[str, str, str]]:
    return [(row["code"], row["name"], row["note"]) for row in rows if row["what"] == "gap"]


def test_missing_year(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]]
) -> None:
    """A year that isn't in the file is not a year without trade."""
    rows = read("2023,EU27_2020,CN,1,7604,1,5000", "2025,EU27_2020,CN,1,7604,1,6000")
    assert gaps(rows) == [("", "", "2024")]
    assert [label for _, label, _ in part(rows, "period")] == ["2023", "2025"]
    last = ask(connection, "table", first="2023-01-01")[-1]
    assert (last["amount"], last["amount_change"], last["pct_year"]) == (6000, None, None)


def test_flows_reporters_and_areas_that_stop_earlier(read: Callable[..., list[Row]]) -> None:
    exports = year("CN", "7604", 1, flow="2")[:-1]
    germany = [line.replace("EU27_2020", "DE") for line in year("CN", "7604", 1)][:-2]
    rows = read(*year("CN", "7604", 1), *exports, *germany, *year("FR", "7604", 1)[:-1])
    assert gaps(rows) == [
        ("1", "Germany", "Nov 2025, Dec 2025"), ("1", "partners in the EU", "Dec 2025"),
        ("2", "", "Dec 2025"),
    ]  # fmt: skip


def test_line_below_the_table(read: Callable[..., list[Row]]) -> None:
    rows = read("2025,EU27_2020,CN,1,7604,1,10", "Source: Eurostat 2026,,,,,,")
    assert [label for _, label, _ in part(rows, "period")] == ["2025"]


def test_zeros_that_excel_drops(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]]
) -> None:
    rows = read(
        "2024.02\u2060,EU27_2020,CN,1,7606.1\u2060,1,1", "2024.1\u2060,EU27_2020,CN,1,7606,1,1"
    )
    assert connection.sql("SELECT product FROM own_rows").fetchall() == [("760610",)]
    assert [(code, n) for code, _, n in part(rows, "left out")] == [("month", 1)]


def test_same_trade_with_different_figures(read: Callable[..., list[Row]]) -> None:
    rows = read("2025-01,EU27_2020,CN,1,7604,1,100", "2025-01,EU27_2020,CN,1,7604,1,120")
    assert part(rows, "different") == [(None, None, 1)]


def test_units_and_missing_columns(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]]
) -> None:
    columns = {"period": "m", "partner": "c", "product": "p", "value": "v", "quantity": "q"}
    read("2025-01,CN,7604,2.5,300", columns=columns, flow="2", value_factor=1000,
         quantity_factor=0.001)  # fmt: skip
    assert connection.sql(
        "SELECT reporter, flow, value_eur, qty_tonnes FROM own_rows"
    ).fetchall() == [("Not stated", "2", 2500, 0.3)]


def test_eurostat_file(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]]
) -> None:
    """Eurostat's own CSV has a row for each figure, and can have names next to the codes."""
    columns = {name: name for name in (*NAMES, "indicator", "figure")}
    rows = read(
        "2025-01,EU27_2020: EU,CN:China,1:IMPORT,7604: Bars,VALUE_IN_EUROS:Value,2000",
        "2025-01,EU27_2020,CN,1,7604,QUANTITY_IN_100KG,15.5",
        "2025-01,EU27_2020,CN,1,7604,SUPPLEMENTARY_QUANTITY,99",
        columns=columns,
    )
    assert connection.sql("SELECT partner, value_eur, qty_tonnes FROM own_rows").fetchall() == [
        ("CN", 2000, 1.55)
    ]
    assert [(code, n) for code, _, n in part(rows, "left out")] == [("other unit", 1)]


def test_trade_is_never_counted_twice(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]]
) -> None:
    """A heading, its parts, area totals and repeated rows in one file."""
    rows = read(
        *year("CN", "7604", 100),
        *year("CN", "760429", 90),
        *year("CN", "76042910", 60),
        *year("CN", "76061193", 7),
        *year("EXT_EU27_2020", "7604", 500),
        *year("CN", "7604", 100)[:3],
    )
    assert part(rows, "repeated") == [(None, None, 3)]
    amounts = {
        level: {
            row["code"]: row["amount"]
            for row in ask(connection, "table", level=level, by="product")
        }
        for level in ("2", "4", "6", "8")
    }
    assert amounts == {
        "2": {"76": 1284, "": 1284},
        "4": {"7604": 1200, "7606": 84, "": 1284},
        "6": {"760429": 1080, "760611": 84, "": 1164},
        "8": {"76042910": 720, "76061193": 84, "": 804},
    }
    [total] = [
        r for r in ask(connection, "table", partners="EXT_EU27_2020") if r["kind"] == "total"
    ]
    assert total["amount"] == 6000


def test_codes_that_are_not_split(read: Callable[..., list[Row]]) -> None:
    rows = read(*year("CN", "7604", 1), *year("CN", "76061193", 1))
    assert part(rows, "not split") == [("6", "7604", 1), ("8", "7604", 1)]


def test_periods(read: Callable[..., list[Row]]) -> None:
    """Only complete periods are compared."""
    lines = [f"{m},EU27_2020,CN,1,7604,1,1" for m in ("2023-11", *MONTHS, "2026-01", "2026-02")]
    rows = part(read(*lines), "period")
    labels: dict[str, list[str]] = {}
    for code, label, _ in rows:
        labels.setdefault(code.split()[0], []).append(label)
    assert labels.pop("month")[0] == "Nov 2023"
    assert labels == {
        "full": ["2024", "2025"],
        "half": ["H1 2024", "H2 2024", "H1 2025", "H2 2025"],
        "quarter": [f"Q{q} {y}" for y in (2024, 2025) for q in (1, 2, 3, 4)],
        "rolling": ["Mar 2024–Feb 2025", "Mar 2025–Feb 2026"],
        "ytd": ["Jan–Feb 2024", "Jan–Feb 2025", "Jan–Feb 2026"],
    }


def test_file_by_year(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]]
) -> None:
    rows = read("2024,EU27_2020,CN,1,7604,1,10", "2025,EU27_2020,CN,1,7604,1,15")
    assert [label for _, label, _ in part(rows, "period")] == ["2024", "2025"]
    [item, _] = ask(connection, "table")
    assert (item["amount"], item["pct_year"]) == (15, 0.5)


def test_whole_years_next_to_months(read: Callable[..., list[Row]]) -> None:
    rows = read("2025,EU27_2020,CN,1,7604,1,120", *year("CN", "7604", 10))
    assert part(rows, "left out") == [("whole year", "1 / 120", 1)]


def test_table(connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]]) -> None:
    read(
        *year("CN", "7604", 100, 2023), *year("CN", "7604", 110, 2024), *year("CN", "7604", 121),
        *year("TR", "7604", 50, 2024), *year("TR", "7604", 30),
        *year("NO", "7604", 20, 2024), *year("NO", "7604", 40),
        *year("QP", "7604", 9),
    )  # fmt: skip
    rows = ask(connection, "table", first="2023-01-01", top_n=2)
    last = {row["name"]: row for row in rows if row["label"] == "2025"}
    # High seas are not a country, so they are in the rest.
    assert [row["name"] for row in rows if row["label"] == "2025"] == [
        "China", "Norway", "All others", "Total",
    ]  # fmt: skip
    assert last["China"]["amount"] == 1452
    assert last["China"]["pct_year"] == pytest.approx(0.1)
    assert last["China"]["pct_span"] == pytest.approx(0.21)
    assert last["China"]["pct_per_year"] == pytest.approx(0.1)
    assert last["China"]["share_total"] == pytest.approx(121 / 200)
    assert last["China"]["share_points"] == pytest.approx(121 / 200 - 110 / 180)
    assert last["China"]["pct_points"] == pytest.approx(11 / 180)
    assert last["China"]["eur_per_tonne"] == pytest.approx(2000)
    assert last["All others"]["amount"] == (30 + 9) * 12
    assert last["Total"]["amount"] == 2400
    # The first year has nothing to compare with.
    assert next(row for row in rows if row["label"] == "2023")["pct_year"] is None

    def names(sort: str) -> list[str]:
        found = ask(connection, "table", sort=sort)
        return [row["name"] for row in found if row["kind"] == "item"]

    assert names("increase") == ["Norway", "China"]
    assert names("decrease") == ["Türkiye"]
    assert names("growth") == ["Norway", "China", "Türkiye"]


def test_balance(connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]]) -> None:
    read(
        *year("CN", "7604", 10), *year("CN", "7604", 4, flow="2"), *year("CH", "7604", 3, flow="2")
    )
    [total] = ask(connection, "balance", by="none")
    assert (total["imports"], total["exports"], total["balance"]) == (120, 84, -36)
    assert total["share_covered"] == pytest.approx(0.7)
    rows = ask(connection, "balance", by="partner")
    assert [(row["name"], row["balance"]) for row in rows] == [
        ("China", -72), ("Switzerland", 36), ("Total", -36),
    ]  # fmt: skip


def test_pivot(connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]]) -> None:
    read(
        *year("CN", "7604", 3),
        *year("CN", "7606", 1),
        *year("TR", "7604", 4),
        *year("NO", "7601", 1),
    )
    rows = ask(connection, "pivot", top_n=2, top_columns=1)
    cells = {(row["name"], row["column_code"] or row["column_name"]): row for row in rows}
    assert cells["Türkiye", "7604"]["amount"] == 48
    assert cells["China", "7604"]["share_row"] == pytest.approx(3 / 4)
    assert cells["China", "7604"]["share_column"] == pytest.approx(3 / 7)
    assert cells["All others", "All others"]["share_all"] == pytest.approx(1 / 9)
    assert cells["Total", "Total"]["amount"] == 108


def test_concentration(
    connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]]
) -> None:
    read(
        *year("CN", "7604", 6),
        *year("TR", "7604", 3),
        *year("QZ", "7604", 1),
        *year("CN", "7606", 5),
    )
    heading, _, total = ask(connection, "concentration")
    assert (heading["code"], heading["partners"], heading["largest"]) == ("7604", 2, "China")
    assert heading["share_largest"] == pytest.approx(0.6)
    assert heading["share_three"] == pytest.approx(0.9)
    assert heading["index_hhi"] == pytest.approx(3600 + 900)
    assert heading["share_hidden"] == pytest.approx(0.1)
    assert total["share_largest"] == pytest.approx(11 / 15)


def test_focus(connection: duckdb.DuckDBPyConnection, read: Callable[..., list[Row]]) -> None:
    read(*year("CN", "7604", 6), *year("CN", "7604", 5, 2024), *year("TR", "7604", 18),
         *year("CN", "7606", 2))  # fmt: skip
    first, second, total = ask(connection, "focus")
    assert (first["code"], first["amount"], first["before"], first["place"]) == ("7604", 72, 60, 2)
    assert first["share_partner"] == pytest.approx(6 / 8)
    assert first["share_market"] == pytest.approx(6 / 24)
    assert second["place"] == 1
    assert total["share_market"] == pytest.approx(8 / 26)
    _, rest, _ = ask(connection, "focus", top_n=1)
    assert (rest["kind"], rest["amount"], rest["share_partner"]) == (
        "rest",
        24,
        pytest.approx(1 / 4),
    )


@pytest.mark.parametrize("measure", ["qty_tonnes", "value_eur"])
def test_same_as_the_ready_made_report(
    connection: duckdb.DuckDBPyConnection, tmp_path: Path, measure: str
) -> None:
    """A file with the figures of the shared base gives what report A gives."""
    path = tmp_path / "base.csv"
    connection.execute(f"""COPY (
        SELECT strftime(period, '%Y-%m') AS period, reporter, partner, flow, product_cn8 AS product,
            value_eur, qty_tonnes
        FROM facts JOIN geo ON geo.code = facts.partner
        WHERE product_cn8[:4] IN ('7604', '7608') AND trade_area = 'extra_eu'
    ) TO '{path}'""")  # noqa: S608
    report = run(
        connection, "partner_summary", latest="2026-09-01", codes="7604,7608", reporter="EU27_2020",
        flow="1", partners="extra_eu", measure=measure, top_n=10,
    )  # fmt: skip
    read_file(connection, path, SHORT)
    own = ask(connection, "table", measure=measure)
    ytd = ask(connection, "table", measure=measure, kind="ytd", first="2026-01-01",
              last="2026-01-01")  # fmt: skip
    assert len(own) == 12
    for expected, row in zip(report, own, strict=True):
        assert row["amount"] == expected["y"]
        assert row["pct_year"] == pytest.approx(expected["pct_year"])
        if row["kind"] == "item":
            assert row["code"] == expected["code"]
    assert ytd[-1]["amount"] == report[-1]["ytd_current"]
    assert ytd[-1]["pct_year"] == pytest.approx(report[-1]["pct_ytd"])
