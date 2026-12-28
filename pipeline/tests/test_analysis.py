"""Report definitions, their specification, and the report queries on small tables."""

import re
from datetime import date
from typing import Any

import duckdb
import polars as pl
import pytest

from comext_pipeline.analysis import (
    FIXTURE,
    ROOT,
    SQL,
    Column,
    Views,
    connect_files,
    labels,
    load_views,
    run,
)
from comext_pipeline.golden import GoldenValue, load_golden
from comext_pipeline.reference import load_divisions
from comext_pipeline.settings import load_settings

SPEC = (ROOT / "docs" / "ANALYSIS_SPEC.md").read_text(encoding="utf-8")
LATEST = date(2026, 3, 1)
PARTNERS = {
    **{f"C{n:02}": (f"Country {n} (old name)", "country", "extra_eu") for n in range(1, 14)},
    "CH": ("Switzerland (incl. LI)", "country", "extra_eu"),
    "OM": ("Oman", "country", "extra_eu"),
    "EH": ("Western Sahara(2013-2500);Ceuta", "country", "extra_eu"),
    "QP": ("High seas", "unspecified", "extra_eu"),
    "FR": ("France", "country", "intra_eu"),
    "DE": ("Germany (incl. DD from 1991)", "country", "intra_eu"),
    "EU27_2020": ("EU27", "total", None),
}
PRODUCTS = {
    "76042100": False,
    "76071990": False,
    "76081000": False,
    "76061130": False,
    "76061150": False,
    "7606XXXX": True,
    "76XXXXXX": True,
}
Fact = tuple[str, str, str, str, date, float | None]


@pytest.fixture(scope="module")
def views() -> Views:
    return load_views()


def tables(*facts: Fact, flow: str = "1") -> duckdb.DuckDBPyConnection:
    """The four tables. A fact is reporter, partner, product, measure, month and amount."""
    connection = duckdb.connect()
    connection.execute(
        "CREATE TABLE facts (reporter VARCHAR, partner VARCHAR, product_cn8 VARCHAR, hs4 VARCHAR, "
        "flow VARCHAR, period DATE, year INTEGER, qty_tonnes DOUBLE, value_eur BIGINT, "
        "division VARCHAR);"
        "CREATE TABLE geo (code VARCHAR, name VARCHAR, kind VARCHAR, trade_area VARCHAR);"
        "CREATE TABLE products (code VARCHAR, is_residual BOOLEAN);"
        "CREATE TABLE divisions (id VARCHAR, name VARCHAR, position INTEGER)"
    )
    for code, row in PARTNERS.items():
        connection.execute("INSERT INTO geo VALUES (?, ?, ?, ?)", [code, *row])
    for code, residual in PRODUCTS.items():
        connection.execute("INSERT INTO products VALUES (?, ?)", [code, residual])
    divisions = load_divisions()
    connection.executemany(
        "INSERT INTO divisions VALUES (?, ?, ?)",
        [[division.id, division.name, n] for n, division in enumerate(divisions)],
    )
    for reporter, partner, product, measure, period, amount in facts:
        [division] = [d.id for d in divisions if product.startswith(tuple(d.codes))]
        tonnes = amount if measure == "t" else None
        euros = amount if measure == "eur" else None
        connection.execute(
            "INSERT INTO facts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [
                reporter,
                partner,
                product,
                product[:4],
                flow,
                period,
                period.year,
                tonnes,
                euros,
                division,
            ],
        )
    return connection


def eu(partner: str, year: int, amount: float | None, month: int = 1, **more: str) -> Fact:
    product, measure = more.get("product", "76042100"), more.get("measure", "t")
    return ("EU27_2020", partner, product, measure, date(year, month, 1), amount)


def summary(connection: duckdb.DuckDBPyConnection, **changes: object) -> list[dict[str, Any]]:
    parameters: dict[str, object] = {
        "latest": LATEST,
        "codes": "7604,7608",
        "reporter": "EU27_2020",
        "flow": "1",
        "partners": "extra_eu",
        "measure": "qty_tonnes",
        "top_n": 10,
    }
    return run(connection, "partner_summary", **(parameters | changes))


def breakdown(connection: duckdb.DuckDBPyConnection, **changes: object) -> list[dict[str, Any]]:
    parameters: dict[str, object] = {
        "latest": LATEST,
        "hs4": "7606",
        "watch": "CH,OM,FR",
        "reporter": "EU27_2020",
        "flow": "1",
        "partners": "extra_eu",
        "measure": "qty_tonnes",
        "top_n": 10,
    }
    return run(connection, "cn8_breakdown", **(parameters | changes))


def test_definitions_fit_the_divisions(views: Views) -> None:
    assert set(views.reports) == set("ABCDEFG")
    assert {letter: (r.sql, r.totals_sql) for letter, r in views.reports.items()} == {
        "A": ("partner_summary", None),
        "B": ("monthly_trend", None),
        "C": ("partner_product_detail", None),
        "D": ("cn8_breakdown", None),
        "E": ("supplier_destinations", None),
        "F": ("partner_summary", "extra_intra_totals"),
        "G": ("country_focus", None),
    }
    known = {division.id for division in load_divisions()}
    assert set(views.reports["A"].blocks) <= known
    assert {"NO", "GB"} <= set(views.watch_list) & set(views.mirror_partners)


# The columns that section 6.3 of the brief names for each report.
ALLOWED: dict[str, set[Column]] = {
    "A": {"y2", "y1", "y", "ytd_prior", "ytd_current", "pct_year", "pct_ytd"},
    "B": {"top_partners", "rest", "total"},
    "C": {"qty_tonnes", "value_eur", "eur_per_tonne"},
    "D": {"y", "ytd_prior", "ytd_current", "pct_ytd", "share_y", "share_ytd"},
    "E": {"y2", "y1", "y", "ytd_prior", "ytd_current", "pct_ytd"},
    "F": {"y2", "y1", "y", "ytd_prior", "ytd_current", "pct_year", "pct_ytd"},
    "G": {"y2", "y1", "y", "ytd_prior", "ytd_current", "pct_year", "pct_ytd"},
}


@pytest.mark.parametrize("letter", "ABCDEFG")
def test_every_report_is_fully_specified(views: Views, letter: str) -> None:
    report = {str(key): report for key, report in views.reports.items()}[letter]
    match = re.search(rf"^### {letter}\. (.+?)\n(.*?)(?=^##)", SPEC, re.MULTILINE | re.DOTALL)
    assert match, "no section"
    assert match[1] == report.title
    parts = dict(re.findall(r"^- \*\*(.+?):\*\* ((?:.|\n(?!- ))+)", match[2], re.MULTILINE))
    needed = {"Question", "Inputs", "Filters", "Rows", "Columns", "Sort and top N"}
    assert needed | {"Number format", "Chart", "SQL"} <= set(parts)
    assert {*report.columns, *report.optional_columns} == ALLOWED[letter]
    if letter != "B":
        named = set(re.findall(r"`(\w+)`", parts["Columns"]))
        assert named == ALLOWED[letter]
    assert f"`{report.sql}.sql`" in parts["SQL"]
    assert (SQL / f"{report.sql}.sql").exists()
    if report.totals_sql:
        assert f"`{report.totals_sql}.sql`" in parts["SQL"]
        assert (SQL / f"{report.totals_sql}.sql").exists()


@pytest.mark.parametrize(
    ("month", "prior"), [(1, "Jan 2025"), (6, "H1 2025"), (9, "Jan–Sep 2025"), (12, "Jan–Dec 2025")]
)
def test_labels(month: int, prior: str) -> None:
    found = labels(date(2026, month, 1))
    assert (found["y2"], found["y"], found["ytd_prior"]) == ("2023", "2025", prior)
    assert found["pct_year"] == "2025 vs 2024 %"
    assert (found["y1"], found["share_y"]) == ("2024", "Share 2025 %")
    assert found["share_ytd"] == f"Share {prior[:-5]} 2026 %"
    assert found["pct_ytd"] == f"{prior[:-5]} 2026 vs 2025 %"


def test_summary_periods_and_changes() -> None:
    rows = summary(
        tables(
            eu("C01", 2022, 900),
            eu("C01", 2023, 10, month=12),
            eu("C01", 2024, 40),
            eu("C01", 2025, 20, month=3),
            eu("C01", 2025, 30, month=4),
            eu("C01", 2026, 5, month=3),
            eu("C01", 2026, 900, month=4),
            eu("C01", 2025, 900, product="76061130"),
            eu("FR", 2025, 900),
            ("DE", "C01", "76042100", "t", date(2025, 1, 1), 900),
        )
    )
    amounts = {"y2": 10, "y1": 40, "y": 50, "ytd_prior": 20, "ytd_current": 5}
    changes = {"pct_year": 0.25, "pct_ytd": -0.75}
    empty = dict.fromkeys(["y2", "y1", "y", "ytd_prior", "ytd_current", "pct_year", "pct_ytd"])
    assert rows == [
        {"kind": "partner", "code": "C01", "name": "Country 1", **amounts, **changes},
        {"kind": "rest", "code": None, "name": "Rest of world", **empty},
        {"kind": "total", "code": None, "name": "Total", **amounts, **changes},
    ]


def test_summary_ranks_only_countries_and_adds_up() -> None:
    facts = [eu(f"C{n:02}", 2025, n * 10) for n in range(1, 14)]
    rows = summary(tables(*facts, eu("QP", 2025, 5000), eu("C01", 2024, 99999)))
    assert [row["code"] for row in rows[:10]] == [f"C{n:02}" for n in range(13, 3, -1)]
    assert [row["kind"] for row in rows[10:]] == ["rest", "total"]
    assert (rows[10]["y"], rows[11]["y"]) == (5000 + 60, 5000 + 910)
    assert sum(row["y"] for row in rows[:11]) == rows[11]["y"]
    assert len(summary(tables(*facts), top_n=3)) == 5
    # Also when there is room left in the top 10.
    few = summary(tables(eu("C01", 2025, 2), eu("QP", 2025, 5)))
    assert [(row["name"], row["y"]) for row in few] == [
        ("Country 1", 2), ("Rest of world", 5), ("Total", 7),
    ]  # fmt: skip


def test_summary_breaks_ties_and_ranks_new_partners() -> None:
    rows = summary(
        tables(
            eu("C03", 2025, 5),
            eu("C02", 2025, 5),
            eu("C01", 2025, 5),
            eu("C03", 2026, 1),
            eu("C05", 2026, 1),
            eu("C04", 2026, 2),
            eu("C06", 2025, 0),
        )
    )
    codes = [row["code"] for row in rows if row["code"]]
    assert codes == ["C03", "C01", "C02", "C06", "C04", "C05"]


@pytest.mark.parametrize(
    ("measure", "earlier", "blank"),
    [("t", 0.4, True), ("t", 0.6, False), ("eur", 400, True), ("eur", 600, False),
     ("t", 0, True), ("t", None, True)],
)  # fmt: skip
def test_no_change_when_the_earlier_figure_is_shown_as_zero(
    measure: str, earlier: float | None, blank: bool
) -> None:
    facts = [
        (reporter, partner, product, measure, date(year, 1, 1), amount)
        for reporter, partner in (("EU27_2020", "C01"), ("DE", "C01"))
        for product in ("76042100", "76061130")
        for year, amount in ((2024, earlier), (2025, earlier), (2026, 50))
    ]
    connection = tables(*facts)
    chosen = {"t": "qty_tonnes", "eur": "value_eur"}[measure]
    destination = run(
        connection, "supplier_destinations", latest=LATEST, codes="7604", partner="C01",
        flow="1", measure=chosen, top_n=10,
    )  # fmt: skip
    results = [summary(connection, measure=chosen), breakdown(connection, measure=chosen)]
    for rows in [*results, destination]:
        assert (rows[0]["pct_ytd"] is None) == blank
    assert (results[0][0]["pct_year"] is None) == blank


def test_summary_settings() -> None:
    connection = tables(eu("FR", 2025, 3), eu("C01", 2025, 5))
    intra = summary(connection, partners="intra_eu")
    assert [row["name"] for row in intra] == ["France", "Rest of EU", "Total"]
    everything = summary(connection, partners="all")
    assert [row["name"] for row in everything][-2:] == ["Rest of world", "Total"]
    assert everything[-1]["y"] == 8
    assert summary(connection, flow="2")[-1]["y"] is None


def test_breakdown_blocks_shares_and_watch_list() -> None:
    top = [eu(f"C{n:02}", 2025, 100 - n, product="76061130") for n in range(1, 12)]
    rows = breakdown(
        tables(
            *top,
            eu("CH", 2025, 1, product="76061130"),
            eu("CH", 2026, 3, product="76061130"),
            eu("QP", 2025, 9, product="76061130"),
            eu("OM", 2025, 7, product="7606XXXX"),
            eu("C01", 2024, 7, product="76042100"),
        )
    )
    first = [row for row in rows if row["block"] == "76061130"]
    assert [row["kind"] for row in first] == ["partner"] * 10 + ["watch"] * 2 + ["rest", "total"]
    assert [(row["code"], row["y"]) for row in first[10:]] == [
        ("CH", 1), ("OM", None), (None, 89 + 9), (None, sum(range(89, 100)) + 10),
    ]  # fmt: skip
    assert sum(row["y"] or 0 for row in first[:-1]) == first[-1]["y"]
    assert sum(row["share_y"] or 0 for row in first[:-1]) == pytest.approx(1)
    assert first[0]["share_y"] == pytest.approx(99 / first[-1]["y"])
    assert (first[10]["share_ytd"], first[0]["share_ytd"]) == (1, None)
    assert [row["code"] for row in first if row["watched"]] == ["CH", "OM"]
    last = [row for row in rows if row["block"] == "7606 XX"]
    assert rows[-len(last) :] == last
    # Oman is in the top 10 here: marked, and not repeated.
    assert [(row["code"], row["kind"], row["watched"]) for row in last] == [
        ("OM", "partner", True), ("CH", "watch", True), (None, "rest", False),
        (None, "total", False),
    ]  # fmt: skip
    assert last[-1]["y"] == 7


def test_breakdown_ranks_new_partners_and_skips_old_blocks() -> None:
    new: Any = {"product": "76061130"}
    rows = breakdown(
        tables(
            *[eu(f"C{n:02}", 2025, 5, **new) for n in range(1, 10)],
            eu("C10", 2026, 1, **new),
            eu("C11", 2026, 2, **new),
            eu("QP", 2025, 1, product="7606XXXX"),
            eu("C01", 2024, 5, product="76061150"),
        ),
        watch="",
    )
    # C11 traded more this year than C10, so it takes the last place.
    assert [row["code"] for row in rows[:10]][-1] == "C11"
    # High seas is no partner, also when there is room. Nothing in the current year: no share.
    last = [row for row in rows if row["block"] == "7606 XX"]
    assert [(row["name"], row["y"], row["share_y"], row["share_ytd"]) for row in last] == [
        ("Rest of world", 1, 1, None), ("Total", 1, 1, None),
    ]  # fmt: skip
    assert {row["block"] for row in rows} == {"76061130", "7606 XX"}


def test_breakdown_breaks_ties_by_code_and_keeps_three_decimals() -> None:
    sheet: Any = {"product": "76061130"}
    facts = [eu(code, year, 1.234, **sheet) for code in ("C02", "C01") for year in (2025, 2026)]
    rows = breakdown(tables(*facts), watch="", top_n=1)
    assert [(row["code"], row["y"], row["ytd_prior"], row["ytd_current"]) for row in rows] == [
        ("C01", 1.234, 1.234, 1.234), (None, 1.234, 1.234, 1.234), (None, 2.468, 2.468, 2.468),
    ]  # fmt: skip


def test_a_total_of_zero_has_no_shares() -> None:
    zeros = [eu("C01", year, 0, product="76061130") for year in (2025, 2026)]
    rows = breakdown(tables(*zeros), watch="")
    assert [(row["share_y"], row["share_ytd"]) for row in rows] == [(None, None)] * 3


def test_sums_keep_three_decimals() -> None:
    connection = tables(eu("C01", 2025, 1.234), eu("C01", 2025, 1.234, product="76061130"))
    assert [row["y"] for row in summary(connection)] == [1.234, None, 1.234]
    assert [row["y"] for row in breakdown(connection, watch="")] == [1.234, None, 1.234]


def test_destinations_leave_out_the_eu27() -> None:
    connection = tables(
        ("DE", "C01", "76042100", "t", date(2025, 1, 1), 4),
        ("FR", "C01", "76081000", "t", date(2025, 1, 1), 6),
        ("EU27_2020", "C01", "76042100", "t", date(2025, 1, 1), 10),
        ("FR", "C02", "76042100", "t", date(2025, 1, 1), 99),
    )
    rows = run(
        connection, "supplier_destinations", latest=LATEST, codes="7604,7608", partner="C01",
        flow="1", measure="qty_tonnes", top_n=1,
    )  # fmt: skip
    assert [(row["name"], row["y"]) for row in rows] == [
        ("France", 6), ("Rest of EU", 4), ("EU27 total", 10),
    ]  # fmt: skip


def test_destination_periods() -> None:
    months = {(2022, 1): 900, (2023, 12): 10, (2024, 1): 40, (2025, 3): 20, (2025, 4): 30,
              (2026, 3): 5, (2026, 4): 900}  # fmt: skip
    connection = tables(
        *[("DE", "C01", "76042100", "t", date(*month, 1), n) for month, n in months.items()]
    )
    rows = run(
        connection, "supplier_destinations", latest=LATEST, codes="7604,7608", partner="C01",
        flow="1", measure="qty_tonnes", top_n=10,
    )  # fmt: skip
    amounts = {"y2": 10, "y1": 40, "y": 50, "ytd_prior": 20, "ytd_current": 5, "pct_ytd": -0.75}
    assert rows[0] == {"kind": "reporter", "code": "DE", "name": "Germany", **amounts}
    assert rows[2] == {"kind": "total", "code": None, "name": "EU27 total", **amounts}


def test_report_a_uses_the_order_of_the_specification(views: Views) -> None:
    names = {division.id: division.name for division in load_divisions()}
    order = ", ".join(names[block] for block in views.reports["A"].blocks)
    text = " ".join(SPEC.split())
    assert f"one block per division: {order}." in text
    assert f"report A:** {order}." in text


def test_connect_reads_a_published_base(tmp_path: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    from comext_pipeline import analysis
    from comext_pipeline.publish import DIMENSIONS, BaseFile, FactFile, Manifest

    folder = tmp_path / "it's here" / "hs2=76" / "year=2025"
    folder.mkdir(parents=True)
    pl.DataFrame({"hs2": ["76"], "value_eur": [5]}).write_parquet(folder / "part.parquet")
    pl.DataFrame({"code": ["x"]}).write_parquet(folder / "dim.parquet")
    described: dict[str, Any] = {"rows": 1, "bytes": 1, "sha256": ""}
    dimension = BaseFile(path="hs2=76/year=2025/dim.parquet", **described)
    fact = FactFile(path="hs2=76/year=2025/part.parquet", hs2="76", year=2025, **described)
    manifest = Manifest.model_construct(
        facts=(fact,), dimensions=dict.fromkeys(DIMENSIONS, dimension)
    )
    monkeypatch.setattr(analysis, "verify", lambda base: manifest)
    connection = analysis.connect(f"{tmp_path}/it's here/")
    assert connection.execute("SELECT hs2, year, value_eur FROM facts").fetchall() == [
        ("76", 2025, 5)
    ]
    for name in ("geo", "products", "divisions"):
        assert connection.table(name).select("code").fetchall() == [("x",)]


def test_settings_are_those_of_the_specification(views: Views) -> None:
    text = " ".join(SPEC.split())
    defaults = views.defaults
    assert defaults.model_dump() == {
        "reporter": "EU27_2020",
        "partners": "extra_eu",
        "flow": "import",
        "measure": "qty_tonnes",
        "top_n": 10,
    }
    for row in ("EU27 (`EU27_2020`) |", "| Partners | Extra-EU |", "| Flow | imports |",
                "| Measure | tonnes | € thousand |", "| Top N | 10 (report B: 5) |"):  # fmt: skip
        assert row in text
    formats = {name: (m.label, m.divide_by) for name, m in views.measures.items()}
    assert formats == {"qty_tonnes": ("tonnes", 1), "value_eur": ("€ thousand", 1000)}
    assert views.watch_list == ("CH", "NO", "GB", "BH", "OM")
    assert "**Watch list:** Switzerland, Norway, United Kingdom, Bahrain, Oman." in text
    assert views.mirror_partners == ("GB", "CH", "NO", "IS", "LI", "TR")
    assert "United Kingdom, Switzerland, Norway, Iceland, Liechtenstein and Türkiye:" in text
    b, c = views.reports["B"], views.reports["C"]
    assert b.top_n
    assert b.top_n.model_dump() == {"default": 5, "min": 3, "max": 10}
    assert "Top 5, adjustable from 3 to 10." in text
    assert (b.first_year, c.first_year) == (2022, 2022)
    assert text.count("January 2022 to the latest month") == 2
    assert {letter: (r.chart.type, r.chart.series) for letter, r in views.reports.items()} == {
        "A": ("clustered_columns", ("y", "ytd_prior", "ytd_current")),
        "B": ("lines", ("top_partners",)),
        "C": ("columns_with_average", ("measure", "average_12_months")),
        "D": ("stacked_shares", ("share_y", "share_ytd")),
        "E": ("horizontal_bars", ("y",)),
        "F": ("clustered_columns", ("y", "ytd_prior", "ytd_current")),
        "G": ("none", ()),
    }


def test_breakdown_periods_and_filters() -> None:
    sheet: Any = {"product": "76061130"}
    connection = tables(
        eu("C01", 2024, 900, **sheet),
        eu("C01", 2025, 20, month=3, **sheet),
        eu("C01", 2025, 30, month=4, **sheet),
        eu("C01", 2026, 5, month=3, **sheet),
        eu("C01", 2026, 900, month=4, **sheet),
        eu("C02", 2025, 50, **sheet),
        eu("C02", 2026, 15, **sheet),
        eu("FR", 2025, 300, **sheet),
        eu("C01", 2025, 900, product="76042100"),
        ("DE", "C01", "76061130", "t", date(2025, 1, 1), 900),
    )
    rows = breakdown(connection, watch="")
    assert {row["block"] for row in rows} == {"76061130"}
    columns = ["name", "y", "ytd_prior", "ytd_current", "pct_ytd", "share_y", "share_ytd"]
    assert [tuple(row[c] for c in columns) for row in rows] == [
        ("Country 2", 50, 50, 15, -0.7, 0.5, 0.75),
        ("Country 1", 50, 20, 5, -0.75, 0.5, 0.25),
        ("Rest of world", None, None, None, None, None, None),
        ("Total", 100, 70, 20, pytest.approx(-5 / 7), 1, 1),
    ]
    intra = breakdown(connection, partners="intra_eu")
    # Of the watch list only France is in the EU, and it is in the top 10 already.
    assert [(row["name"], row["y"], row["watched"]) for row in intra] == [
        ("France", 300, True), ("Rest of EU", None, False), ("Total", 300, False),
    ]  # fmt: skip
    assert breakdown(connection, partners="all")[-1]["y"] == 400
    assert breakdown(connection, flow="2") == []


def test_breakdown_ranks_only_countries_and_sorts_the_watch_list() -> None:
    sheet: Any = {"product": "76061130"}
    rows = breakdown(
        tables(
            eu("QP", 2025, 99, **sheet),
            eu("C01", 2025, 9, **sheet),
            eu("CH", 2025, 1, **sheet),
            eu("OM", 2025, 2, **sheet),
        ),
        top_n=1,
    )
    assert [(row["kind"], row["code"], row["y"]) for row in rows] == [
        ("partner", "C01", 9), ("watch", "OM", 2), ("watch", "CH", 1), ("rest", None, 99),
        ("total", None, 111),
    ]  # fmt: skip


def test_equal_amounts_are_ties_and_names_have_no_notes() -> None:
    """0.1 + 0.2 is not exactly 0.3, but both partners traded the same."""
    facts: list[Fact] = []
    for product in ("76042100", "76061130"):
        facts += [
            eu("C01", 2025, 0.1, product=product),
            eu("C01", 2025, 0.2, month=2, product=product),
            eu("EH", 2025, 0.3, product=product),
            eu("EH", 2026, 5, product=product),
        ]
    connection = tables(*facts)
    for rows in (summary(connection), breakdown(connection, watch="")):
        assert [row["name"] for row in rows[:2]] == ["Western Sahara", "Country 1"]
    members = tables(
        ("DE", "C01", "76042100", "t", date(2025, 1, 1), 0.1),
        ("DE", "C01", "76042100", "t", date(2025, 2, 1), 0.2),
        ("FR", "C01", "76042100", "t", date(2025, 1, 1), 0.3),
        ("FR", "C01", "76042100", "t", date(2026, 1, 1), 1),
    )
    rows = run(
        members, "supplier_destinations", latest=LATEST, codes="7604", partner="C01",
        flow="1", measure="qty_tonnes", top_n=10,
    )  # fmt: skip
    assert [row["code"] for row in rows[:2]] == ["FR", "DE"]


def trend(connection: duckdb.DuckDBPyConnection, **changes: object) -> list[dict[str, Any]]:
    parameters: dict[str, object] = {
        "latest": LATEST,
        "first_year": 2025,
        "codes": "7604,7608",
        "reporter": "EU27_2020",
        "flow": "1",
        "partners": "extra_eu",
        "measure": "qty_tonnes",
        "top_n": 5,
    }
    return run(connection, "monthly_trend", **(parameters | changes))


def test_trend_months_columns_and_year_to_date() -> None:
    connection = tables(
        eu("C01", 2025, 10),
        eu("C01", 2025, 30, month=6),
        eu("C02", 2025, 20, month=3),
        eu("C02", 2026, 4),
        eu("C03", 2025, 1),
        eu("QP", 2025, 100),
        eu("FR", 2025, 500),
        eu("C01", 2024, 700),
        eu("C01", 2026, 700, month=4),
        eu("C01", 2025, 700, product="76061130"),
    )
    rows = trend(connection, top_n=2)
    names = ["Country 1", "Country 2", "Rest of world", "Total"]
    assert [row["name"] for row in rows] == names * (15 + 2)
    months = [row["period"] for row in rows if row["section"] == "month"][::4]
    assert months == [f"2025-{m:02}" for m in range(1, 13)] + ["2026-01", "2026-02", "2026-03"]
    table = {(r["section"], r["period"], r["name"]): r["amount"] for r in rows}

    def line(section: str, period: str) -> list[float | None]:
        return [table[section, period, name] for name in names]

    assert line("month", "2025-01") == [10, None, 101, 111]
    assert line("month", "2025-02") == [None, None, None, None]
    assert line("month", "2025-06") == [30, None, None, 30]
    assert line("month", "2026-01") == [None, 4, None, 4]
    # January to March of each year: without June.
    assert line("ytd", "2025") == [10, 20, 101, 131]
    assert line("ytd", "2026") == [None, 4, None, 4]
    # Fewer partners than columns: no empty ones, and high seas only in the rest.
    assert [row["name"] for row in trend(connection)[:5]] == [
        "Country 1", "Country 2", "Country 3", "Rest of world", "Total",
    ]  # fmt: skip
    assert trend(connection, partners="intra_eu")[1]["name"] == "Rest of EU"
    assert trend(connection, partners="all")[-1]["amount"] == 4
    assert {row["amount"] for row in trend(connection, flow="2")} == {None}


def test_trend_ranks_like_the_summary() -> None:
    connection = tables(
        eu("C01", 2025, 5),
        eu("C02", 2025, 5),
        eu("C02", 2026, 1),
        # After the latest month, and before the first year: neither counts.
        eu("C01", 2026, 900, month=4),
        eu("C03", 2024, 900),
    )
    names = [row["name"] for row in trend(connection) if row["period"] == "2025-01"]
    assert names == ["Country 2", "Country 1", "Rest of world", "Total"]


def test_trend_has_the_partners_of_the_summary() -> None:
    connection = connect_files(FIXTURE)
    latest = date(2026, 9, 1)
    for partners in ("extra_eu", "intra_eu", "all"):
        for measure in ("qty_tonnes", "value_eur"):
            chosen: Any = {"partners": partners, "measure": measure, "latest": latest}
            table = summary(connection, **chosen)
            rows = trend(connection, first_year=2022, top_n=10, **chosen)
            now = [row for row in rows if (row["section"], row["period"]) == ("ytd", "2026")]
            assert [(r["code"], r["amount"]) for r in now] == [
                (r["code"], r["ytd_current"]) for r in table
            ]


def detail(connection: duckdb.DuckDBPyConnection, **changes: object) -> list[dict[str, Any]]:
    parameters: dict[str, object] = {
        "latest": LATEST,
        "first_year": 2025,
        "codes": "7604,7608",
        "reporter": "EU27_2020",
        "partner": "C01",
        "flow": "1",
        "measure": "qty_tonnes",
    }
    return run(connection, "partner_product_detail", **(parameters | changes))


def test_detail_has_every_month_and_an_average_over_twelve() -> None:
    connection = tables(
        eu("C01", 2024, 900),
        eu("C01", 2024, 12, month=2),
        eu("C01", 2024, 24, month=3),
        eu("C01", 2025, 6),
        eu("C01", 2025, 6, product="76081000"),
        eu("C01", 2025, 300, measure="eur"),
        eu("C01", 2025, 0.4, month=2),
        eu("C01", 2025, 100, month=2, measure="eur"),
        eu("C02", 2025, 900),
        eu("C01", 2026, 900, month=4),
    )
    rows = detail(connection)
    assert [row["period"] for row in rows] == [
        *(f"2025-{m:02}" for m in range(1, 13)), "2026-01", "2026-02", "2026-03",
    ]  # fmt: skip
    assert rows[0] == {
        "period": "2025-01", "qty_tonnes": 12, "value_eur": 300, "eur_per_tonne": 25,
        "average_12_months": 4,
    }  # fmt: skip
    # Less than half a tonne is shown as 0, so there is no price.
    assert (rows[1]["qty_tonnes"], rows[1]["eur_per_tonne"]) == (0.4, None)
    assert rows[1]["average_12_months"] == pytest.approx(36.4 / 12)
    assert rows[2]["qty_tonnes"] is None
    assert rows[2]["average_12_months"] == pytest.approx(12.4 / 12)
    assert detail(connection, measure="value_eur")[1]["average_12_months"] == pytest.approx(
        400 / 12
    )
    empty = detail(connection, partner="C09")
    assert len(empty) == 15
    assert {row["qty_tonnes"] for row in empty} == {None}


def test_country_focus_lists_every_division_in_order() -> None:
    connection = tables(
        eu("C01", 2023, 10, month=12),
        eu("C01", 2024, 40),
        eu("C01", 2025, 20, month=3),
        eu("C01", 2025, 30, month=4, product="76081000"),
        eu("C01", 2026, 5),
        eu("C01", 2026, 900, month=4),
        eu("C01", 2022, 900),
        eu("C01", 2025, 7, product="76XXXXXX"),
        eu("C02", 2025, 900),
    )
    parameters: Any = {
        "latest": LATEST, "reporter": "EU27_2020", "partner": "C01", "flow": "1",
        "measure": "qty_tonnes",
    }  # fmt: skip
    rows = run(connection, "country_focus", **parameters)
    assert [(row["code"], row["name"]) for row in rows] == [
        (division.id, division.name) for division in load_divisions()
    ]
    found = {row["code"]: row for row in rows}
    assert found["extrusions"] == {
        "kind": "division", "code": "extrusions", "name": "Extrusions", "y2": 10, "y1": 40, "y": 50,
        "ytd_prior": 20, "ytd_current": 5, "pct_year": 0.25, "pct_ytd": -0.75,
    }  # fmt: skip
    assert found["aluminium_not_specified"]["y"] == 7
    assert found["bauxite"]["y"] is None
    assert "total" not in {row["kind"] for row in rows}


def test_extra_and_intra_totals() -> None:
    connection = tables(
        eu("C01", 2024, 40), eu("C01", 2025, 50), eu("QP", 2025, 10, month=4), eu("FR", 2025, 5),
        eu("FR", 2026, 8), eu("FR", 2023, 1), eu("FR", 2026, 900, month=4),
    )  # fmt: skip
    parameters: Any = {
        "latest": LATEST, "codes": "7604", "reporter": "EU27_2020", "flow": "1",
        "measure": "qty_tonnes",
    }  # fmt: skip
    rows = run(connection, "extra_intra_totals", **parameters)
    columns = ["name", "y2", "y1", "y", "ytd_prior", "ytd_current", "pct_year", "pct_ytd"]
    assert [tuple(row[c] for c in columns) for row in rows] == [
        ("Extra-EU total", None, 40, 60, 50, None, 0.5, None),
        ("Intra-EU total", 1, None, 5, 5, 8, None, pytest.approx(0.6)),
        ("Grand total", 1, 40, 65, 55, 8, 0.625, pytest.approx(-47 / 55)),
    ]


def test_the_three_blocks_of_report_f_agree() -> None:
    connection = connect_files(FIXTURE)
    latest = date(2026, 9, 1)
    for flow in ("1", "2"):
        totals = run(
            connection, "extra_intra_totals", latest=latest, codes="7604,7608",
            reporter="EU27_2020", flow=flow, measure="qty_tonnes",
        )  # fmt: skip
        for row in totals:
            block = summary(connection, latest=latest, flow=flow, partners=row["code"])[-1]
            for column in ("y2", "y1", "y", "ytd_prior", "ytd_current"):
                assert row[column] == pytest.approx(block[column], abs=1e-6)


@pytest.mark.parametrize(
    ("latest", "prior", "current"),
    [(date(2026, 1, 1), 1, 100), (date(2026, 12, 1), 78, 1200), (date(2026, 6, 1), 21, 600)],
)
def test_year_to_date_in_any_month(latest: date, prior: int, current: int) -> None:
    """Every month of 2025 has its number in tonnes, and every month of 2026 has 100."""
    facts = [eu("C01", 2025, m, month=m) for m in range(1, 13)]
    facts += [eu("C01", 2026, 100, month=m) for m in range(1, 13)]
    facts += [(r, p, "76061130", *rest) for r, p, _, *rest in facts]  # type: ignore[misc]
    connection = tables(*facts)
    settings: Any = {"latest": latest, "flow": "1", "measure": "qty_tonnes"}
    eu27: Any = {**settings, "reporter": "EU27_2020"}
    results = [
        summary(connection, latest=latest),
        breakdown(connection, latest=latest),
        run(connection, "country_focus", partner="C01", **eu27)[3:4],
        run(connection, "extra_intra_totals", codes="7604", **eu27),
    ]
    for rows in results:
        assert (rows[0]["y"], rows[0]["ytd_prior"], rows[0]["ytd_current"]) == (78, prior, current)
    ytd = [row for row in trend(connection, latest=latest) if row["section"] == "ytd"]
    assert [row["amount"] for row in ytd if row["kind"] == "total"] == [prior, current]
    assert len(detail(connection, latest=latest)) == 12 + latest.month


def focus(connection: duckdb.DuckDBPyConnection, **changes: object) -> dict[str, Any]:
    """The extrusions row of report G."""
    parameters: dict[str, object] = {
        "latest": LATEST, "reporter": "EU27_2020", "partner": "C01", "flow": "1",
        "measure": "qty_tonnes",
    }  # fmt: skip
    rows = run(connection, "country_focus", **(parameters | changes))
    return next(row for row in rows if row["code"] == "extrusions")


def area_total(connection: duckdb.DuckDBPyConnection, **changes: object) -> dict[str, Any]:
    """The Extra-EU row of report F's third block."""
    parameters: dict[str, object] = {
        "latest": LATEST, "codes": "7604", "reporter": "EU27_2020", "flow": "1",
        "measure": "qty_tonnes",
    }  # fmt: skip
    return run(connection, "extra_intra_totals", **(parameters | changes))[0]


def members(connection: duckdb.DuckDBPyConnection) -> list[dict[str, Any]]:
    return run(
        connection, "supplier_destinations", latest=LATEST, codes="7604", partner="C01",
        flow="1", measure="qty_tonnes", top_n=10,
    )  # fmt: skip


@pytest.mark.parametrize("report", [focus, area_total])
def test_focus_and_totals_in_euros(report: Any) -> None:
    facts = [eu("C01", year, year) for year in range(2023, 2027)]
    euros = [eu("C01", 2023 + n, (n + 1) * 1000, measure="eur") for n in range(4)]
    row = report(tables(*facts, *euros), measure="value_eur")
    columns = ("y2", "y1", "y", "ytd_prior", "ytd_current", "pct_year", "pct_ytd")
    assert [row[column] for column in columns] == [
        1000, 2000, 3000, 3000, 4000, 0.5, pytest.approx(1 / 3),
    ]  # fmt: skip


@pytest.mark.parametrize("report", [focus, area_total])
@pytest.mark.parametrize(
    ("measure", "earlier", "blank"),
    [("t", 0.4, True), ("t", 0.6, False), ("eur", 400, True), ("eur", 600, False)],
)
def test_focus_and_totals_without_a_change_from_zero(
    report: Any, measure: str, earlier: float, blank: bool
) -> None:
    facts = [eu("C01", year, earlier, measure=measure) for year in (2024, 2025)]
    chosen = {"t": "qty_tonnes", "eur": "value_eur"}[measure]
    row = report(tables(*facts, eu("C01", 2026, 50, measure=measure)), measure=chosen)
    assert [row[column] is None for column in ("pct_year", "pct_ytd")] == [blank, blank]


def test_every_period_keeps_three_decimals() -> None:
    years = range(2023, 2027)
    connection = tables(
        *[eu("C01", year, 1.234) for year in years],
        *[("DE", "C01", "76042100", "t", date(year, 1, 1), 1.234) for year in years],
    )
    for row in (focus(connection), area_total(connection), *members(connection)[::2]):
        for column in ("y2", "y1", "y", "ytd_prior", "ytd_current"):
            assert row[column] == 1.234, column
    amounts = {(row["section"], row["amount"]) for row in trend(connection) if row["amount"]}
    assert amounts == {("month", 1.234), ("ytd", 1.234)}


def test_destinations_break_ties_and_put_new_members_last() -> None:
    connection = tables(
        ("DE", "C01", "76042100", "t", date(2026, 1, 1), 99),
        ("FR", "C01", "76042100", "t", date(2025, 1, 1), 1),
    )
    assert [row["code"] for row in members(connection)[:2]] == ["FR", "DE"]
    connection = tables(
        ("FR", "C01", "76042100", "t", date(2025, 1, 1), 1),
        ("DE", "C01", "76042100", "t", date(2025, 1, 1), 1),
    )
    assert [row["code"] for row in members(connection)[:2]] == ["DE", "FR"]


def test_trend_breaks_ties_by_code_and_ranks_on_exact_tonnes() -> None:
    def order(*facts: Fact) -> list[str]:
        rows = trend(tables(*facts))
        return [row["code"] for row in rows if row["period"] == "2025-01"][:2]

    assert order(eu("C02", 2025, 5), eu("C01", 2025, 5)) == ["C01", "C02"]
    assert order(eu("C01", 2025, 5.1), eu("C02", 2025, 5.2)) == ["C02", "C01"]
    # The same in 2025, so the current year decides.
    same = [eu("C01", 2025, 5), eu("C02", 2025, 5)]
    assert order(*same, eu("C01", 2026, 1.1), eu("C02", 2026, 1.2)) == ["C02", "C01"]


def test_detail_prices_exact_tonnes_and_averages_to_zero() -> None:
    connection = tables(eu("C01", 2025, 1.6), eu("C01", 2025, 800, measure="eur"))
    assert detail(connection)[0]["eur_per_tonne"] == 500
    assert {row["average_12_months"] for row in detail(connection, partner="C09")} == {0}


def test_detail_averages_exact_sums() -> None:
    """Sums of DOUBLE would differ in the last digit for some of these months."""
    thousandths = [(n * 7919 * 7919) % 9_999_991 for n in range(1, 25)]
    connection = tables(
        *[
            eu("C01", 2024 + n // 12, amount / 1000, month=n % 12 + 1)
            for n, amount in enumerate(thousandths)
        ]
    )
    rows = detail(connection, latest=date(2025, 12, 1))
    assert [row["average_12_months"] for row in rows] == [
        sum(thousandths[n - 11 : n + 1]) / 1000 / 12 for n in range(12, 24)
    ]


def test_summary_leaves_out_partners_with_only_older_trade() -> None:
    rows = summary(tables(eu("C01", 2025, 5), eu("C02", 2022, 900)))
    assert [row["name"] for row in rows] == ["Country 1", "Rest of world", "Total"]


REPORTED = [g for g in load_golden() if g.indicator != "supp_qty"]


@pytest.mark.parametrize("golden", REPORTED, ids=lambda g: f"{g.product}-{g.partner}-{g.period}")
def test_reports_reproduce_the_golden_values(golden: GoldenValue) -> None:
    """Report B gives a trade area's total, report C a single partner. Both show single months."""
    scope = load_settings().scope
    month = date.fromisoformat(f"{golden.period}-01")
    settings: Any = {
        "latest": month,
        "first_year": month.year,
        "codes": golden.product,
        "reporter": golden.reporter,
        "flow": scope.flows[golden.flow],
        "measure": golden.indicator,
    }
    connection = connect_files(FIXTURE)
    areas = {code: area for area, code in scope.partner_aggregates.items()}
    if golden.partner in areas:
        rows = trend(connection, partners=areas[golden.partner], **settings)
        [actual] = [
            row["amount"]
            for row in rows
            if (row["period"], row["kind"]) == (golden.period, "total")
        ]
    else:
        rows = detail(connection, partner=golden.partner, **settings)
        [actual] = [row[golden.indicator] for row in rows if row["period"] == golden.period]
    assert actual == pytest.approx(golden.value, rel=0.005)


def test_only_supplementary_golden_values_have_no_report() -> None:
    """No report shows supplementary quantity. `publish` checks that value in the facts."""
    left = [g for g in load_golden() if g not in REPORTED]
    assert [g.product for g in left] == ["76101000"]


def test_breakdown_chart_names_the_seven_largest() -> None:
    sheet: Any = {"product": "76061130"}
    rows = breakdown(
        tables(
            *[eu(f"C{n:02}", 2025, 20 - n, **sheet) for n in range(1, 10)],
            # Small last year and large now, so C07 makes way.
            eu("C09", 2026, 99, **sheet),
            eu("CH", 2026, 1, **sheet),
            eu("OM", 2026, 0.5, **sheet),
        )
    )
    charted = [row["code"] for row in rows if row["charted"]]
    assert charted == ["C01", "C02", "C03", "C04", "C05", "C06", "C09"]
    total = rows[-1]
    named = [row for row in rows if row["charted"]]
    assert total["others_y"] == pytest.approx(1 - sum(row["share_y"] or 0 for row in named))
    assert total["others_ytd"] == pytest.approx(1.5 / 100.5)
    assert all(row["others_y"] is None for row in rows[:-1])


def test_breakdown_chart_includes_the_watch_list_but_not_small_shares() -> None:
    sheet: Any = {"product": "76061130"}
    rows = breakdown(
        tables(
            eu("C01", 2025, 98.1, **sheet),
            eu("CH", 2025, 1, **sheet),
            eu("C02", 2025, 0.9, **sheet),
        ),
        top_n=1,
    )  # fmt: skip
    assert [(row["code"], row["charted"]) for row in rows] == [
        ("C01", True), ("CH", True), ("OM", False), (None, False), (None, False),
    ]  # fmt: skip
    # Nothing in the current year: no grey bar that looks like a share.
    assert (rows[-1]["others_y"], rows[-1]["others_ytd"]) == (pytest.approx(0.009), None)


@pytest.fixture(scope="module")
def cut() -> duckdb.DuckDBPyConnection:
    return connect_files(FIXTURE)


def rows_of(connection: duckdb.DuckDBPyConnection, view: str, **changes: object) -> Any:
    parameters: dict[str, object] = {
        "codes": "7604",
        "partners": "all",
        "reporter": "EU27_2020",
        "flow": "1",
        "first": "2025-02-01",
        "last": "2025-03-01",
    }
    return run(connection, view, **(parameters | changes))


def test_rows_and_totals_agree_with_the_summary(cut: duckdb.DuckDBPyConnection) -> None:
    [total] = [
        row["y"]
        for row in summary(cut, latest="2026-09-01", codes="7604,7608")
        if row["kind"] == "total"
    ]
    period: Any = {"first": "2025-01-01", "last": "2025-12-01", "codes": "7604,7608"}
    for view in ("trade_rows", "trade_totals"):
        rows = rows_of(cut, view, partners="extra_eu", **period)
        assert sum(row["qty_tonnes"] or 0 for row in rows) == pytest.approx(total)


def test_rows_follow_every_filter(cut: duckdb.DuckDBPyConnection) -> None:
    rows = rows_of(cut, "trade_rows", partners="TR,intra_eu")
    assert {row["period"] for row in rows} == {"2025-02", "2025-03"}
    assert {row["product"][:4] for row in rows} == {"7604"}
    assert {"TR", "DE"} <= {row["partner"] for row in rows}
    assert "CN" not in {row["partner"] for row in rows}
    assert {row["flow"] for row in rows} == {"1"}
    members = rows_of(cut, "trade_rows", partners="TR", reporter="members")
    assert "EU27_2020" not in {row["reporter"] for row in members}
    # The member states add up to the EU27.
    eu27 = rows_of(cut, "trade_rows", partners="TR")
    assert sum(row["value_eur"] for row in members) == sum(row["value_eur"] for row in eu27)


def test_totals_have_one_line_per_chosen_product(cut: duckdb.DuckDBPyConnection) -> None:
    lines = rows_of(cut, "trade_totals", codes="7604,76042910", partners="CN")
    assert [(row["period"], row["product"]) for row in lines] == [
        ("2025-03", "7604"), ("2025-03", "76042910"), ("2025-02", "7604"), ("2025-02", "76042910"),
    ]  # fmt: skip
    detail = rows_of(cut, "trade_rows", partners="CN")
    march = [row["value_eur"] for row in detail if row["period"] == "2025-03"]
    assert lines[0]["value_eur"] == sum(march)
    assert len(march) > 1
