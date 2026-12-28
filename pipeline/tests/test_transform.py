"""Transform, table checks and reconciliation. See docs/DATA_CONTRACT.md, sections 4 and 10."""

from collections.abc import Callable, Mapping, Sequence
from datetime import UTC, date, datetime
from pathlib import Path

import polars as pl
import pytest
import yaml

from comext_pipeline.__main__ import build_facts
from comext_pipeline.eurostat import EurostatClient, Query
from comext_pipeline.eurostat.parse import CSV_COLUMNS, is_xml, parse_csv
from comext_pipeline.eurostat.structure import parse_codelist, parse_constraint
from comext_pipeline.extract import Batch, BatchStore, Status
from comext_pipeline.golden import GoldenValue, check_golden_facts
from comext_pipeline.quality import (
    FACT_TABLE,
    RAW_TABLE,
    QualityError,
    check_members,
    check_partners,
    check_products,
    require_match,
    validate,
)
from comext_pipeline.reference import build_geo, build_products, load_divisions
from comext_pipeline.settings import Settings
from comext_pipeline.transform import FACT_SCHEMA, TransformError, to_facts

FIXTURES = Path(__file__).parent / "fixtures"
CASSETTES = Path(__file__).parent / "cassettes"
HEADINGS = ("7604", "7606", "8708")
BULGARIA = CASSETTES / "test_transform/bulgaria.yaml"


@pytest.fixture(scope="module")
def allowed() -> Mapping[str, Sequence[str]]:
    return parse_constraint((FIXTURES / "constraint.xml").read_bytes())


@pytest.fixture(scope="module")
def products(settings: Settings, allowed: Mapping[str, Sequence[str]]) -> pl.DataFrame:
    names = parse_codelist((FIXTURES / "products.xml").read_bytes())
    return build_products(allowed["product"], names, load_divisions(), settings.scope)


@pytest.fixture(scope="module")
def geo(settings: Settings, allowed: Mapping[str, Sequence[str]]) -> pl.DataFrame:
    names = parse_codelist((FIXTURES / "geo.xml").read_bytes())
    return build_geo(allowed, names, settings.scope)


@pytest.fixture
def bulgaria(client: EurostatClient, products: pl.DataFrame) -> pl.DataFrame:
    """Recorded: Bulgaria's imports of 7604, 7606 and 8708 in 2025-03, HS4 to CN8.

    All three headings have trade under residual codes that month.
    """
    codes = products.filter(pl.col("code").str.head(4).is_in(HEADINGS))["code"]
    return client.fetch(
        Query(
            reporters=("BG",),
            products=tuple(codes),
            flows=("1",),
            indicators=("VALUE_IN_EUROS", "QUANTITY_IN_100KG", "SUPPLEMENTARY_QUANTITY"),
            start="2025-03",
            end="2025-03",
        )
    )


def in_headings(products: pl.DataFrame) -> pl.DataFrame:
    return products.filter(pl.col("code").str.head(4).is_in(HEADINGS))


def observations(*rows: tuple[str, str, str, str, str]) -> pl.DataFrame:
    """Raw data for 2025-03 imports: reporter, partner, product, indicator, OBS_VALUE."""
    lines = [
        f"X,16/12/26 11:00:00,M,{reporter},{partner},{product},1,{indicator},2025-03,{value}"
        for reporter, partner, product, indicator, value in rows
    ]
    return parse_csv("\n".join([",".join(CSV_COLUMNS), *lines]).encode())


VALUE, QUANTITY, SUPPLEMENTARY = "VALUE_IN_EUROS", "QUANTITY_IN_100KG", "SUPPLEMENTARY_QUANTITY"


def recorded_data() -> list[tuple[str, bytes]]:
    """Every recorded answer that holds data, in any cassette."""
    found = []
    for path in sorted(CASSETTES.rglob("*.yaml")):
        for i, item in enumerate(yaml.safe_load(path.read_text())["interactions"]):
            body = item["response"]["body"]["string"]
            body = body.encode() if isinstance(body, str) else body
            if item["response"]["status"]["code"] == 200 and not is_xml(body):
                found.append((f"{path.stem}-{i}", body))
    return found


RECORDED = recorded_data()


@pytest.mark.parametrize("body", [b for _, b in RECORDED], ids=[n for n, _ in RECORDED])
def test_every_recorded_answer_is_valid(
    body: bytes, products: pl.DataFrame, geo: pl.DataFrame
) -> None:
    raw = parse_csv(body)
    validate(RAW_TABLE, raw, "raw")
    validate(FACT_TABLE, to_facts(raw, products, geo), "fact")


@pytest.mark.vcr(str(BULGARIA))
def test_cn8_codes_add_up_to_the_published_headings(
    bulgaria: pl.DataFrame, products: pl.DataFrame, geo: pl.DataFrame, settings: Settings
) -> None:
    facts = to_facts(bulgaria, products, geo)
    validate(FACT_TABLE, facts, "fact")
    by_product = check_products(bulgaria, facts, in_headings(products))
    by_partner = check_partners(bulgaria, facts, geo, settings.scope.partner_aggregates)
    require_match([by_product, by_partner])

    # Against the published WORLD total: only the residual codes close the gap.
    for heading, hidden in {"7604": 190, "7606": 409, "8708": 56014}.items():
        published = bulgaria.filter(partner="WORLD", product=heading, indicator="VALUE_IN_EUROS")[
            "value"
        ].item()
        parts = facts.filter(hs4=heading)
        named = parts.filter(~pl.col("product_cn8").str.contains("X"))
        assert parts["value_eur"].sum() == published
        assert published - named["value_eur"].sum() == hidden
        assert by_product.filter(code=heading, measure="value_eur")["hidden"].sum() == hidden


@pytest.mark.vcr(str(BULGARIA))
@pytest.mark.parametrize("change", ["value", "missing"])
def test_a_wrong_or_missing_line_is_reported(
    bulgaria: pl.DataFrame,
    products: pl.DataFrame,
    geo: pl.DataFrame,
    settings: Settings,
    change: str,
) -> None:
    facts = to_facts(bulgaria, products, geo)
    line = (pl.col("partner") == "TR") & (pl.col("hs4") == "7604")
    assert facts.filter(line).height > 0
    if change == "missing":
        facts = facts.filter(~line)
    else:
        value = pl.when(line).then(pl.col("value_eur") + 1).otherwise("value_eur")
        facts = facts.with_columns(value_eur=value)
    with pytest.raises(QualityError, match=r"products totals don't match:\n  2025-03 BG TR flow 1"):
        require_match([check_products(bulgaria, facts, in_headings(products))])
    with pytest.raises(QualityError, match="partners totals don't match"):
        require_match([check_partners(bulgaria, facts, geo, settings.scope.partner_aggregates)])


def test_member_states_must_add_up_to_the_eu(products: pl.DataFrame, geo: pl.DataFrame) -> None:
    rows = [("DE", "TR", "76042100", VALUE, "3"), ("FR", "TR", "76042100", VALUE, "4")]
    right = observations(*rows, ("EU27_2020", "TR", "76042100", VALUE, "7"))
    require_match([check_members(to_facts(right, products, geo))])
    wrong = observations(*rows, ("EU27_2020", "TR", "76042100", VALUE, "8"))
    with pytest.raises(QualityError, match=r"added up 7\.0 .* published 8\.0"):
        require_match([check_members(to_facts(wrong, products, geo))])


def test_a_missing_line_is_reported_even_if_the_total_is_zero(
    products: pl.DataFrame, geo: pl.DataFrame
) -> None:
    raw = observations(("EU27_2020", "TR", "76042100", VALUE, "0"))
    with pytest.raises(QualityError, match=r"added up None .* published 0\.0"):
        require_match([check_members(to_facts(raw, products, geo))])


def test_nothing_to_compare_is_a_failure(products: pl.DataFrame, geo: pl.DataFrame) -> None:
    with pytest.raises(QualityError, match="no totals"):
        require_match([check_members(to_facts(observations(), products, geo))])


def test_units_are_converted(products: pl.DataFrame, geo: pl.DataFrame) -> None:
    raw = observations(
        ("DE", "TR", "76101000", VALUE, "1234"),
        ("DE", "TR", "76101000", QUANTITY, "8435.41"),
        ("DE", "TR", "76101000", SUPPLEMENTARY, "17"),
    )
    assert to_facts(raw, products, geo).to_dicts() == [
        {
            "period": date(2025, 3, 1),
            "reporter": "DE",
            "partner": "TR",
            "product_cn8": "76101000",
            "hs6": "761010",
            "hs4": "7610",
            "hs2": "76",
            "division": "structures",
            "flow": "1",
            "value_eur": 1234,
            "qty_tonnes": pytest.approx(843.541),
            "supp_qty": 17,
            "flags": None,
        }
    ]


def test_missing_stays_null_and_zero_stays_zero(products: pl.DataFrame, geo: pl.DataFrame) -> None:
    raw = observations(
        ("DE", "TR", "76042100", VALUE, ""),
        ("DE", "TR", "76042100", QUANTITY, "0"),
        ("DE", "QZ", "760120XX", VALUE, "5"),
        ("DE", "QY", "76042100", VALUE, ""),
    )
    facts = to_facts(raw, products, geo)
    validate(FACT_TABLE, facts, "fact")
    columns = ["product_cn8", "partner", "value_eur", "qty_tonnes", "supp_qty", "flags"]
    assert facts.select(columns).rows() == [
        ("760120XX", "QZ", 5, None, None, "hidden_product,hidden_partner"),
        ("76042100", "QY", None, None, None, "hidden_partner"),
        ("76042100", "TR", None, 0, None, None),
    ]


def test_totals_never_reach_the_facts(products: pl.DataFrame, geo: pl.DataFrame) -> None:
    totals = geo.filter(kind="total", is_partner=True)["code"].to_list()
    assert len(totals) == 9
    rows = [("DE", partner, "76042100", VALUE, "5") for partner in [*totals, "TR"]]
    rows += [("DE", "TR", code, VALUE, "5") for code in ("76", "7604", "760421")]
    facts = to_facts(observations(*rows), products, geo)
    assert facts.select("partner", "product_cn8", "value_eur").rows() == [("TR", "76042100", 5)]


@pytest.mark.parametrize(
    ("row", "message"),
    [
        (("DE", "TR", "76049999", VALUE, "1"), "Unknown product codes: \\['76049999'\\]"),
        (("DE", "??", "76042100", VALUE, "1"), "Unknown partner"),
        (("TR", "DE", "76042100", VALUE, "1"), "Unknown reporter"),
        (("DE", "TR", "76042100", "PRICE", "1"), "Unknown indicator"),
        (("DE", "TR", "76042100", VALUE, "1.5"), "not whole numbers"),
    ],
)
def test_unexpected_raw_data_is_refused(
    products: pl.DataFrame, geo: pl.DataFrame, row: tuple[str, str, str, str, str], message: str
) -> None:
    with pytest.raises(TransformError, match=message):
        to_facts(observations(row), products, geo)


def test_repeated_figures_are_refused(products: pl.DataFrame, geo: pl.DataFrame) -> None:
    row = ("DE", "TR", "76042100", VALUE, "1")
    with pytest.raises(TransformError, match="several values"):
        to_facts(observations(row, row), products, geo)


FACT = {
    "period": date(2025, 3, 1),
    "reporter": "DE",
    "partner": "TR",
    "product_cn8": "76042100",
    "hs6": "760421",
    "hs4": "7604",
    "hs2": "76",
    "division": "extrusions",
    "flow": "1",
    "value_eur": 5,
    "qty_tonnes": 1.5,
    "supp_qty": None,
    "flags": None,
}


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"value_eur": -7}, r"value_eur: .*1 found, such as \['-7'\]"),
        ({"period": date(2025, 3, 2)}, "period: must be the first day of a month"),
        ({"hs4": "7606"}, "hs4 must be the start of product_cn8"),
        ({"partner": "WORLD"}, "partner: .*WORLD"),
        ({"division": None}, "division: "),
        ({"flow": "3"}, "flow: "),
        ({"flags": "c"}, "flags: "),
    ],
)
def test_corrupted_facts_fail_with_a_readable_message(
    change: dict[str, object], message: str
) -> None:
    good = pl.DataFrame([FACT], schema=FACT_SCHEMA)
    validate(FACT_TABLE, good, "fact")
    bad = pl.DataFrame([FACT | change], schema=FACT_SCHEMA)
    with pytest.raises(QualityError, match=message) as error:
        validate(FACT_TABLE, bad, "fact")
    print(error.value)


def test_corrupted_structure_fails_with_a_readable_message() -> None:
    good = pl.DataFrame([FACT], schema=FACT_SCHEMA)
    with pytest.raises(QualityError, match="value_eur"):
        validate(FACT_TABLE, good.drop("value_eur"), "fact")
    with pytest.raises(QualityError, match="Float64"):
        validate(FACT_TABLE, good.cast({"value_eur": pl.Float64}), "fact")
    with pytest.raises(QualityError, match=r"duplicate|unique"):
        validate(FACT_TABLE, pl.concat([good, good]), "fact")


@pytest.mark.vcr(str(BULGARIA))
def test_golden_values_after_the_transform(
    bulgaria: pl.DataFrame, products: pl.DataFrame, geo: pl.DataFrame, settings: Settings
) -> None:
    """Uses published totals as golden values, until reference/golden_values.csv is filled."""
    facts = to_facts(bulgaria, products, geo)

    def check(partner: str, product: str, indicator: str, value: float) -> bool:
        golden = GoldenValue.model_validate(
            {
                "product": product,
                "reporter": "BG",
                "partner": partner,
                "flow": "import",
                "period": "2025-03",
                "indicator": indicator,
                "value": value,
                "source_note": "published by Eurostat",
            }
        )
        return check_golden_facts(facts, geo, settings.scope, golden).matches

    for partner in ("TR", "WORLD", "EXT_EU27_2020", "INT_EU27_2020"):
        for product in HEADINGS:
            row = bulgaria.filter(partner=partner, product=product)
            value = row.filter(indicator=VALUE)["value"].item()
            hundreds = row.filter(indicator=QUANTITY)["value"].item()
            assert check(partner, product, "value_eur", value)
            assert check(partner, product, "qty_tonnes", hundreds / 10)
            assert not check(partner, product, "value_eur", value * 1.01)
    assert not check("AQ", "7604", "value_eur", 0), "no trade is not the same as zero"
    with pytest.raises(ValueError, match="EXT_EA"):
        check("EXT_EA", "7604", "value_eur", 1)
    with pytest.raises(ValueError, match="2818"):
        check("TR", "2818", "value_eur", 1)


@pytest.fixture
def complete_batch(
    tmp_path: Path, products: pl.DataFrame, geo: pl.DataFrame
) -> Callable[[str], BatchStore]:
    """A small batch in which every total is published. The argument is the EU27's CN8 value."""

    def build(eu_value: str) -> BatchStore:
        rows = [
            (reporter, partner, product, VALUE, value)
            for reporter, value in (("DE", "5"), ("EU27_2020", eu_value))
            for partner in ("TR", "EXT_EU27_2020")
            for product in ("76", "7604", "760421", "76042100")
        ]
        raw = observations(*rows)
        store = BatchStore(tmp_path)
        batch = Batch(
            batch_id="b",
            dataset="DS-045409",
            created_at=datetime(2026, 12, 28, tzinfo=UTC),
            chunks=[],
        )
        batch.status = Status.COMPLETE
        store.save(batch)
        store.raw_path(batch).parent.mkdir(parents=True, exist_ok=True)
        raw.write_parquet(store.raw_path(batch))
        (tmp_path / "reference").mkdir()
        products.write_parquet(tmp_path / "reference/products.parquet")
        geo.write_parquet(tmp_path / "reference/geo.parquet")
        return store

    return build


def test_facts_are_written_only_when_every_check_passes(
    complete_batch: Callable[[str], BatchStore], settings: Settings, tmp_path: Path
) -> None:
    store = complete_batch("5")
    path = build_facts(settings, store, tmp_path / "reference", "b")
    assert pl.read_parquet(path)["value_eur"].to_list() == [5, 5]


def test_no_facts_are_written_when_a_check_fails(
    complete_batch: Callable[[str], BatchStore], settings: Settings, tmp_path: Path
) -> None:
    store = complete_batch("6")
    with pytest.raises(QualityError, match="members"):
        build_facts(settings, store, tmp_path / "reference", "b")
    assert not (tmp_path / "facts").exists()


def test_an_unfinished_batch_is_refused(
    complete_batch: Callable[[str], BatchStore], settings: Settings, tmp_path: Path
) -> None:
    store = complete_batch("5")
    batch = store.load("b")
    batch.status = Status.PARTIAL
    store.save(batch)
    with pytest.raises(TransformError, match="partial"):
        build_facts(settings, store, tmp_path / "reference", "b")
