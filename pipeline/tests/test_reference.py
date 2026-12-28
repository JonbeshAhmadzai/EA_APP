"""Reference data, checked against trimmed copies of Eurostat's real structure files."""

import hashlib
from collections.abc import Callable
from datetime import date
from pathlib import Path

import httpx
import polars as pl
import pytest
import yaml

from comext_pipeline.eurostat import EurostatClient, EurostatSchemaError
from comext_pipeline.eurostat.structure import parse_codelist, parse_constraint
from comext_pipeline.reference import (
    Division,
    ReferenceDataError,
    add_months_with_trade,
    assign_divisions,
    build_geo,
    build_products,
    fetch_reference,
    load_divisions,
    write_reference,
)
from comext_pipeline.settings import ScopeSettings, Settings

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture(scope="module")
def allowed() -> dict[str, tuple[str, ...]]:
    return parse_constraint((FIXTURES / "constraint.xml").read_bytes())


@pytest.fixture(scope="module")
def names() -> dict[str, str]:
    return parse_codelist((FIXTURES / "products.xml").read_bytes())


@pytest.fixture(scope="module")
def products(
    allowed: dict[str, tuple[str, ...]], names: dict[str, str], settings: Settings
) -> pl.DataFrame:
    return build_products(allowed["product"], names, load_divisions(), settings.scope)


@pytest.fixture(scope="module")
def geo(allowed: dict[str, tuple[str, ...]], settings: Settings) -> pl.DataFrame:
    names = parse_codelist((FIXTURES / "geo.xml").read_bytes())
    return build_geo(allowed, names, settings.scope)


def test_all_codes_in_scope_are_present(
    products: pl.DataFrame, allowed: dict[str, tuple[str, ...]], settings: Settings
) -> None:
    cn8 = products.filter(level="CN8")
    expected = {
        c
        for c in allowed["product"]
        if len(c) == 8 and c.startswith(settings.scope.product_prefixes)
    }
    assert set(cn8["code"]) == expected
    counts = cn8.group_by("scope_group", "is_residual").len().sort("scope_group", "is_residual")
    print(counts)
    assert counts.rows() == [
        ("2606", False, 1),
        ("2606", True, 2),
        ("281820", False, 1),
        ("281820", True, 1),
        ("76", False, 113),
        ("76", True, 55),
        ("8708", False, 77),
        ("8708", True, 19),
    ]


def test_every_cn8_code_has_exactly_one_division(products: pl.DataFrame) -> None:
    assert products.filter(level="CN8")["division"].null_count() == 0
    assert set(products["division"].drop_nulls()) == {d.id for d in load_divisions()}


# Section 3 of the brief, plus "Aluminium, not specified".
DIVISION_OF_HEADING = {
    "7601": "primary",
    "7602": "scrap",
    "7603": "powders",
    "7604": "extrusions",
    "7605": "wire",
    "7606": "rolled_plate",
    "7607": "rolled_foil",
    "7608": "extrusions",
    "7609": "tube_fittings",
    "7610": "structures",
    **{f"76{i}": "other_articles" for i in range(11, 17)},
    "76XX": "aluminium_not_specified",
    "8708": "automotive_parts",
    "2818": "alumina",
    "2606": "bauxite",
}


def test_every_code_is_in_the_division_the_brief_gives(products: pl.DataFrame) -> None:
    cn8 = products.filter(level="CN8")
    assert dict(cn8.select("code", "division").iter_rows()) == {
        code: DIVISION_OF_HEADING[code[:4]] for code in cn8["code"]
    }


def test_descriptions_belong_to_their_codes(products: pl.DataFrame) -> None:
    descriptions = dict(products.select("code", "description").iter_rows())
    assert descriptions["76011000"] == "Aluminium, not alloyed, unwrought"
    assert descriptions["76042910"] == "Bars and rods of aluminium alloys"
    assert descriptions["7601XXXX"] == "Trade of heading 7601, not elsewhere specified"


@pytest.mark.parametrize("field", ["id", "name"])
def test_divisions_cannot_share_an_id_or_name(tmp_path: Path, field: str) -> None:
    first = {"id": "a", "name": "A", "codes": ["7601"]}
    second = {"id": "b", "name": "B", "codes": ["7602"]} | {field: first[field]}
    file = tmp_path / "groups.yaml"
    file.write_text(yaml.safe_dump({"divisions": [first, second]}))
    with pytest.raises(ReferenceDataError, match=f"share the {field}"):
        load_divisions(file)


def test_mapping_errors_list_the_codes() -> None:
    divisions = [
        Division(id="a", name="A", codes=("7601",)),
        Division(id="b", name="B", codes=("76",)),
    ]
    with pytest.raises(
        ReferenceDataError, match=r"without a division: \['26060000'\].*76011000.*a.*b"
    ):
        assign_divisions(["26060000", "76011000", "76020000"], divisions)


def test_every_parent_exists_one_level_up(products: pl.DataFrame) -> None:
    levels = {row["code"]: row["level"] for row in products.iter_rows(named=True)}
    above = {"CN8": "HS6", "HS6": "HS4", "HS4": "HS2"}
    for row in products.filter(pl.col("level") != "HS2").iter_rows(named=True):
        assert row["code"].startswith(row["parent"])
        assert levels[row["parent"]] == above[row["level"]]
    assert set(products.filter(level="HS2")["code"]) == {"26", "28", "76", "87"}


def test_missing_parent_is_reported(
    allowed: dict[str, tuple[str, ...]], names: dict[str, str], settings: Settings
) -> None:
    without = [c for c in allowed["product"] if c != "760429"]
    with pytest.raises(ReferenceDataError, match=r"does not publish.*760429"):
        build_products(without, names, load_divisions(), settings.scope)


def test_geography_separates_countries_from_totals(geo: pl.DataFrame, settings: Settings) -> None:
    kinds = {row["code"]: (row["kind"], row["trade_area"]) for row in geo.iter_rows(named=True)}
    assert kinds["DE"] == ("country", "intra_eu")
    assert kinds["TR"] == ("country", "extra_eu")
    assert kinds["QA"] == ("country", "extra_eu")
    unspecified = {code: area for code, (kind, area) in kinds.items() if kind == "unspecified"}
    assert {c for c, area in unspecified.items() if area == "intra_eu"} == {"QR", "QV", "QY"}
    assert {c for c, area in unspecified.items() if area == "extra_eu"} == {
        "QP",
        "QQ",
        "QS",
        "QU",
        "QW",
        "QX",
        "QZ",
    }
    totals = {code for code, (kind, _) in kinds.items() if kind == "total"}
    assert totals == {*settings.scope.aggregate_partners, "EU27_2020"}
    assert geo.filter("is_reporter").height == 28


def test_a_new_eurostat_total_is_reported(
    allowed: dict[str, tuple[str, ...]], settings: Settings
) -> None:
    scope: ScopeSettings = settings.scope.model_copy(update={"aggregate_partners": ("WORLD",)})
    with pytest.raises(ReferenceDataError, match="EXT_EU27_2020"):
        build_geo(allowed, {}, scope)


def test_unaccepted_reporters_and_totals_are_reported(
    allowed: dict[str, tuple[str, ...]], settings: Settings
) -> None:
    for field in ("reporters", "aggregate_partners"):
        scope = settings.scope.model_copy(update={field: ("NOSUCH",)})
        with pytest.raises(ReferenceDataError, match="NOSUCH"):
            build_geo(allowed, {}, scope)


def test_missing_names_are_reported(
    allowed: dict[str, tuple[str, ...]], names: dict[str, str], settings: Settings
) -> None:
    with pytest.raises(ReferenceDataError, match=r"without a description.*76011000"):
        build_products(
            allowed["product"], names | {"76011000": ""}, load_divisions(), settings.scope
        )
    with pytest.raises(ReferenceDataError, match="without a name"):
        build_geo(allowed, {}, settings.scope)


def test_changed_partner_count_stops_the_refresh(
    fake_client: Callable[[Callable[[httpx.Request], httpx.Response]], EurostatClient],
    settings: Settings,
) -> None:
    body = (FIXTURES / "constraint.xml").read_bytes()
    client = fake_client(lambda _request: httpx.Response(200, content=body))
    changed = settings.model_copy(
        update={"eurostat": settings.eurostat.model_copy(update={"partner_count": 277})}
    )
    with pytest.raises(ReferenceDataError, match="278 partners"):
        fetch_reference(client, changed)


def test_tables_are_sorted_so_row_order_never_changes(
    products: pl.DataFrame, geo: pl.DataFrame
) -> None:
    shuffled = add_months_with_trade(
        products.sample(fraction=1, shuffle=True, seed=1),
        pl.DataFrame({"product": ["7601"], "period": [date(2025, 1, 1)]}),
    )
    assert shuffled["code"].to_list() == sorted(products["code"])
    assert geo["code"].to_list() == sorted(geo["code"])


def test_changed_structure_is_reported() -> None:
    with pytest.raises(EurostatSchemaError, match="no English names"):
        parse_codelist(b"<a/>")
    with pytest.raises(EurostatSchemaError, match="partner"):
        parse_constraint(b"<a/>")


def test_refresh_is_idempotent(
    fake_client: Callable[[Callable[[httpx.Request], httpx.Response]], EurostatClient],
    settings: Settings,
    tmp_path: Path,
) -> None:
    files = {"contentconstraint": "constraint", "CXT_NC": "products", "CXT_FREE_ISO": "geo"}
    data = (
        "DATAFLOW,LAST UPDATE,freq,reporter,partner,product,flow,indicators,TIME_PERIOD,OBS_VALUE\n"
        "X,16/12/26 11:00:00,M,EU27_2020,EXT_EU27_2020,76042910,1,VALUE_IN_EUROS,2026-09,5\n"
        "X,16/12/26 11:00:00,M,EU27_2020,EXT_EU27_2020,76042910,1,VALUE_IN_EUROS,2018-02,5\n"
    )

    def handler(request: httpx.Request) -> httpx.Response:
        for part, name in files.items():
            if part in request.url.path:
                return httpx.Response(200, content=(FIXTURES / f"{name}.xml").read_bytes())
        return httpx.Response(200, text=data)

    hashes = []
    for run in ("first", "second"):
        tables = fetch_reference(fake_client(handler), settings)
        write_reference(tables, tmp_path / run)
        hashes.append(
            {f.name: hashlib.sha256(f.read_bytes()).hexdigest() for f in (tmp_path / run).iterdir()}
        )
    assert hashes[0] == hashes[1]
    assert sorted(hashes[0]) == ["divisions.parquet", "geo.parquet", "products.parquet"]
    used = tables["products"].filter(code="76042910").row(0, named=True)
    assert (used["first_month"], used["last_month"]) == (date(2018, 2, 1), date(2026, 9, 1))
    assert tables["products"].filter(code="76011000")["first_month"].to_list() == [None]
