"""Report definitions, their specification, and the report queries on small tables."""

import re
from datetime import date
from typing import Any

import duckdb
import polars as pl
import pytest

from comext_pipeline.analysis import ROOT, SQL, Column, Views, labels, load_views, run
from comext_pipeline.reference import load_divisions

SPEC = (ROOT / "docs" / "ANALYSIS_SPEC.md").read_text(encoding="utf-8")
LATEST = date(2026, 3, 1)
PARTNERS = {
    **{f"C{n:02}": (f"Country {n} (old name)", "country", "extra_eu") for n in range(1, 14)},
    "CH": ("Switzerland (incl. LI)", "country", "extra_eu"),
    "OM": ("Oman", "country", "extra_eu"),
    "QP": ("High seas", "unspecified", "extra_eu"),
    "FR": ("France", "country", "intra_eu"),
    "DE": ("Germany", "country", "intra_eu"),
    "EU27_2020": ("EU27", "total", None),
}
PRODUCTS = {"76042100": False, "76081000": False, "76061130": False, "7606XXXX": True}
Fact = tuple[str, str, str, str, date, float | None]


@pytest.fixture(scope="module")
def views() -> Views:
    return load_views()


def tables(*facts: Fact, flow: str = "1") -> duckdb.DuckDBPyConnection:
    """The three tables. A fact is reporter, partner, product, measure, month and amount."""
    connection = duckdb.connect()
    connection.execute(
        "CREATE TABLE facts (reporter VARCHAR, partner VARCHAR, product_cn8 VARCHAR, hs4 VARCHAR, "
        "flow VARCHAR, period DATE, year INTEGER, qty_tonnes DOUBLE, value_eur BIGINT);"
        "CREATE TABLE geo (code VARCHAR, name VARCHAR, kind VARCHAR, trade_area VARCHAR);"
        "CREATE TABLE products (code VARCHAR, is_residual BOOLEAN)"
    )
    for code, row in PARTNERS.items():
        connection.execute("INSERT INTO geo VALUES (?, ?, ?, ?)", [code, *row])
    for code, residual in PRODUCTS.items():
        connection.execute("INSERT INTO products VALUES (?, ?)", [code, residual])
    for reporter, partner, product, measure, period, amount in facts:
        tonnes = amount if measure == "t" else None
        euros = amount if measure == "eur" else None
        connection.execute(
            "INSERT INTO facts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [reporter, partner, product, product[:4], flow, period, period.year, tonnes, euros],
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
    assert (SQL / f"{report.sql}.sql").exists() or "Phase 8" in parts["SQL"]


@pytest.mark.parametrize(
    ("month", "prior"), [(1, "Jan 2025"), (6, "H1 2025"), (9, "Jan–Sep 2025"), (12, "Jan–Dec 2025")]
)
def test_labels(month: int, prior: str) -> None:
    found = labels(date(2026, month, 1))
    assert (found["y2"], found["y"], found["ytd_prior"]) == ("2023", "2025", prior)
    assert found["pct_year"] == "2025 vs 2024 %"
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
    from comext_pipeline.publish import BaseFile, FactFile, Manifest

    folder = tmp_path / "it's here" / "hs2=76" / "year=2025"
    folder.mkdir(parents=True)
    pl.DataFrame({"hs2": ["76"], "value_eur": [5]}).write_parquet(folder / "part.parquet")
    pl.DataFrame({"code": ["x"]}).write_parquet(folder / "dim.parquet")
    described: dict[str, Any] = {"rows": 1, "bytes": 1, "sha256": ""}
    dimension = BaseFile(path="hs2=76/year=2025/dim.parquet", **described)
    fact = FactFile(path="hs2=76/year=2025/part.parquet", hs2="76", year=2025, **described)
    manifest = Manifest.model_construct(
        facts=(fact,), dimensions={"geo": dimension, "products": dimension}
    )
    monkeypatch.setattr(analysis, "verify", lambda base: manifest)
    connection = analysis.connect(f"{tmp_path}/it's here/")
    assert connection.execute("SELECT hs2, year, value_eur FROM facts").fetchall() == [
        ("76", 2025, 5)
    ]
