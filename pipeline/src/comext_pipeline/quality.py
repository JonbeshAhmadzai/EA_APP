"""Checks a batch must pass before it is published: table schemas, and Eurostat's own totals."""

from collections.abc import Sequence
from datetime import date

import pandera.polars as pa
import polars as pl
from pandera.errors import SchemaErrors

from comext_pipeline.transform import (
    HIDDEN_PARTNER,
    HIDDEN_PRODUCT,
    KEYS,
    MEASURES,
)
from comext_pipeline.units import INDICATORS

# Eurostat's totals match to the last unit. This only absorbs floating-point noise.
TOLERANCE = {"value_eur": 0.5, "qty_tonnes": 0.001, "supp_qty": 0.5}
EXAMPLES = 5
# Alumina and bauxite have no supplementary unit.
WITH_SUPPLEMENTARY = ("76", "8708")


class QualityError(Exception):
    """The data failed a check. The message says which, and shows examples."""


def _is_month() -> pa.Check:
    return pa.Check(
        lambda data: data.lazyframe.select(pl.col(data.key).dt.day() == 1),
        error="must be the first day of a month",
    )


def _is_finite() -> pa.Check:
    return pa.Check(
        lambda data: data.lazyframe.select(pl.col(data.key).is_finite()),
        error="must be a finite number",
    )


def _starts_product(length: int) -> pa.Check:
    return pa.Check(
        lambda data: data.lazyframe.select(
            pl.col(f"hs{length}") == pl.col("product_cn8").str.head(length)
        ),
        error=f"hs{length} must be the start of product_cn8",
    )


def _code(pattern: str) -> pa.Column:
    return pa.Column(pl.String, pa.Check.str_matches(pattern))


def _amount(dtype: type[pl.DataType]) -> pa.Column:
    return pa.Column(dtype, pa.Check.ge(0), nullable=True)


GEO, FLOW = r"^[A-Z][A-Z0-9_]+$", r"^[12]$"

RAW_TABLE = pa.DataFrameSchema(
    {
        "period": pa.Column(pl.Date, _is_month()),
        "reporter": _code(GEO),
        "partner": _code(GEO),
        "product": _code(r"^[0-9]{2}([0-9X]{2}){0,3}$"),
        "flow": _code(FLOW),
        "indicator": pa.Column(
            pl.String, pa.Check.isin([i.comext_code for i in INDICATORS.values()])
        ),
        "value": pa.Column(pl.Float64, [_is_finite(), pa.Check.ge(0)], nullable=True),
        "source_updated": pa.Column(pl.Datetime("us")),
    },
    unique=["period", "reporter", "partner", "product", "flow", "indicator"],
    strict=True,
)

FACT_TABLE = pa.DataFrameSchema(
    {
        "period": pa.Column(pl.Date, _is_month()),
        "reporter": _code(GEO),
        "partner": _code(r"^[A-Z]{2}$"),
        "product_cn8": _code(r"^[0-9]{2}[0-9X]{6}$"),
        "hs6": pa.Column(pl.String),
        "hs4": pa.Column(pl.String),
        "hs2": pa.Column(pl.String),
        "division": pa.Column(pl.String),
        "flow": _code(FLOW),
        "value_eur": _amount(pl.Int64),
        "qty_tonnes": _amount(pl.Float64),
        "supp_qty": _amount(pl.Float64),
        "flags": pa.Column(
            pl.String,
            pa.Check.isin([HIDDEN_PRODUCT, HIDDEN_PARTNER, f"{HIDDEN_PRODUCT},{HIDDEN_PARTNER}"]),
            nullable=True,
        ),
    },
    checks=[_starts_product(length) for length in (2, 4, 6)],
    unique=list(KEYS),
    strict=True,
    ordered=True,
)


def validate(schema: pa.DataFrameSchema, table: pl.DataFrame, name: str) -> None:
    """Check a table against its schema, reporting every problem at once."""
    try:
        schema.validate(table, lazy=True)
    except SchemaErrors as error:
        cases = error.failure_cases
        lines = []
        for (column, check), group in cases.group_by("column", "check", maintain_order=True):
            examples = group["failure_case"].unique(maintain_order=True).head(EXAMPLES).to_list()
            lines.append(f"  {column or 'row'}: {check}. {group.height} found, such as {examples}")
        raise QualityError(f"The {name} table is not valid:\n" + "\n".join(lines)) from error


def require_complete(
    facts: pl.DataFrame, geo: pl.DataFrame, months: Sequence[date], products: Sequence[str]
) -> None:
    """Raise if a whole slice of the EU27's trade is missing.

    The totals can't show this: when a slice is missing everywhere, there is nothing to compare.
    Every month needs both flows and trade areas, with EUR and tonnes for each start of a product
    code in ``products``. ``WITH_SUPPLEMENTARY`` products also need a supplementary quantity.
    """
    areas = ["extra_eu", "intra_eu"]
    expected = (
        pl.DataFrame({"period": months}, schema={"period": pl.Date})
        .join(pl.DataFrame({"flow": ["1", "2"]}), how="cross")
        .join(pl.DataFrame({"trade_area": areas}), how="cross")
        .join(pl.DataFrame({"product": products}), how="cross")
    )
    start = pl.coalesce(
        pl.when(pl.col("product_cn8").str.starts_with(p)).then(pl.lit(p)) for p in products
    )
    slices = ["period", "flow", "trade_area", "product"]
    found = (
        facts.filter(pl.col("reporter") == "EU27_2020")
        .join(geo.select("trade_area", partner="code"), on="partner", how="left")
        .with_columns(product=start)
        .group_by(slices)
        .agg(pl.col(m).count() for m in MEASURES)
    )
    counts = expected.join(found, on=slices, how="left")
    needed = (pl.col("measure") != "supp_qty") | pl.col("product").is_in(WITH_SUPPLEMENTARY)
    missing = counts.unpivot(MEASURES, index=slices, variable_name="measure").filter(
        needed, pl.col("value").fill_null(0) == 0
    )
    if not missing.is_empty():
        examples = [
            f"  {r['period']:%Y-%m} flow {r['flow']} {r['trade_area']} "
            f"{r['product']} {r['measure']}"
            for r in missing.sort(slices).head(EXAMPLES).iter_rows(named=True)
        ]
        raise QualityError(
            f"{missing.height} parts of the EU27's trade are missing:\n" + "\n".join(examples)
        )


def check_products(raw: pl.DataFrame, facts: pl.DataFrame, products: pl.DataFrame) -> pl.DataFrame:
    """Compare 8-character codes, added up, with every published HS2, HS4 and HS6 total.

    ``products`` says which totals to check. Totals that are only partly in scope, such as 2818,
    have no scope group and are skipped. Supplementary quantity has no such totals.
    """
    totals = products.filter(pl.col("level") != "CN8", pl.col("scope_group").is_not_null())["code"]
    keys = ["period", "reporter", "partner", "flow", "code"]
    parts = [
        _added_up(facts.with_columns(code=pl.col("product_cn8").str.head(length)), keys)
        for length in sorted({len(code) for code in totals})
    ]
    published = raw.filter(pl.col("partner").is_in(facts["partner"].unique().to_list())).rename(
        {"product": "code"}
    )
    wanted = pl.col("code").is_in(totals.to_list())
    return _compare(
        "products",
        pl.concat(parts).filter(wanted, pl.col("measure") != "supp_qty"),
        _published(published.filter(wanted), keys),
        keys,
    )


def check_partners(
    raw: pl.DataFrame, facts: pl.DataFrame, geo: pl.DataFrame, totals: dict[str, str]
) -> pl.DataFrame:
    """Compare partners, added up, with the published Extra-EU and Intra-EU totals.

    ``totals`` gives the total's code for each trade area.
    """
    keys = ["period", "reporter", "partner", "flow", "code"]
    area = geo.select(partner="code", total=pl.col("trade_area").replace_strict(totals))
    parts = facts.join(area, on="partner", how="left").select(
        pl.exclude("partner", "total"), partner="total", code="product_cn8"
    )
    published = raw.filter(
        pl.col("partner").is_in(list(totals.values())), pl.col("product").str.len_chars() == 8
    ).rename({"product": "code"})
    return _compare("partners", _added_up(parts, keys), _published(published, keys), keys)


def check_members(facts: pl.DataFrame, total: str = "EU27_2020") -> pl.DataFrame:
    """Compare the member states, added up, with the published EU27."""
    keys = ["period", "reporter", "partner", "flow", "code"]
    named = facts.rename({"product_cn8": "code"})
    members = named.filter(pl.col("reporter") != total).with_columns(reporter=pl.lit(total))
    published = _added_up(named.filter(pl.col("reporter") == total), keys)
    return _compare(
        "members",
        _added_up(members, keys),
        published.drop("hidden", "added_up").with_columns(published=published["added_up"]),
        keys,
    )


def require_match(checks: Sequence[pl.DataFrame]) -> None:
    """Raise unless every total matches. Having nothing to compare is a failure too."""
    for check in checks:
        if check.is_empty():
            raise QualityError("A check found no totals to compare")
        off = check.filter(~pl.col("matches"))
        if off.is_empty():
            continue
        lines = [
            f"  {r['period']:%Y-%m} {r['reporter']} {r['partner']} flow {r['flow']} {r['code']} "
            f"{r['measure']}: added up {r['added_up']} (of which hidden {r['hidden']}), "
            f"published {r['published']}"
            for r in off.sort("difference", descending=True).head(EXAMPLES).iter_rows(named=True)
        ]
        raise QualityError(
            f"{off.height} of {check.height} {check['check'][0]} totals don't match:\n"
            + "\n".join(lines)
        )


def _added_up(facts: pl.DataFrame, keys: list[str]) -> pl.DataFrame:
    """Sum of each measure, and the part of it under "not elsewhere specified" codes."""
    long = facts.with_columns(pl.col(m).cast(pl.Float64) for m in MEASURES).unpivot(
        MEASURES, index=[*keys, "flags"], variable_name="measure", value_name="amount"
    )
    hidden = pl.col("flags").str.contains(HIDDEN_PRODUCT, literal=True).fill_null(False)
    return (
        long.drop_nulls("amount")
        .group_by(*keys, "measure")
        .agg(added_up=pl.col("amount").sum(), hidden=pl.col("amount").filter(hidden).sum())
    )


def _published(raw: pl.DataFrame, keys: list[str]) -> pl.DataFrame:
    names = {i.comext_code: name for name, i in INDICATORS.items()}
    divisors = {i.comext_code: i.divisor for i in INDICATORS.values()}
    return raw.drop_nulls("value").select(
        *keys,
        measure=pl.col("indicator").replace_strict(names, return_dtype=pl.String),
        published=pl.col("value")
        / pl.col("indicator").replace_strict(divisors, return_dtype=pl.Float64),
    )


def _compare(
    name: str, parts: pl.DataFrame, published: pl.DataFrame, keys: list[str]
) -> pl.DataFrame:
    """Join both sides. A total missing on either side never matches."""
    on = [*keys, "measure"]
    limit = pl.col("measure").replace_strict(TOLERANCE, return_dtype=pl.Float64)
    difference = (pl.col("added_up").fill_null(0) - pl.col("published").fill_null(0)).abs()
    both = pl.col("added_up").is_not_null() & pl.col("published").is_not_null()
    return (
        parts.join(published, on=on, how="full", coalesce=True)
        .with_columns(difference=difference)
        .select(pl.lit(name).alias("check"), pl.all(), matches=both & (difference <= limit))
    )
