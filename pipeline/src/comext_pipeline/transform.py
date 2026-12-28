"""Turn raw observations into the fact table the app reads (docs/DATA_CONTRACT.md, section 10)."""

import polars as pl

from comext_pipeline.units import INDICATORS

KEYS = ("period", "reporter", "partner", "product_cn8", "flow")
MEASURES = tuple(INDICATORS)
HIDDEN_PRODUCT = "hidden_product"
HIDDEN_PARTNER = "hidden_partner"
# "Not specified for commercial or military reasons" (docs/DATA_CONTRACT.md, section 6).
HIDDEN_PARTNERS = ("QX", "QY", "QZ")

FACT_SCHEMA = pl.Schema(
    {
        "period": pl.Date(),
        "reporter": pl.String(),
        "partner": pl.String(),
        "product_cn8": pl.String(),
        "hs6": pl.String(),
        "hs4": pl.String(),
        "hs2": pl.String(),
        "division": pl.String(),
        "flow": pl.String(),
        "value_eur": pl.Int64(),
        "qty_tonnes": pl.Float64(),
        "supp_qty": pl.Float64(),
        "flags": pl.String(),
    }
)


class TransformError(Exception):
    """The raw data can't be turned into facts without guessing."""


def to_facts(raw: pl.DataFrame, products: pl.DataFrame, geo: pl.DataFrame) -> pl.DataFrame:
    """One row per month, reporter, partner, 8-character code and flow, in the app's units.

    Partner totals and HS2 to HS6 totals are left out, so that nothing can be counted twice.
    A value Eurostat didn't publish stays NULL.
    """
    _refuse_unknown("product", raw["product"], products["code"])
    _refuse_unknown("partner", raw["partner"], geo["code"])
    _refuse_unknown("reporter", raw["reporter"], geo.filter("is_reporter")["code"])
    _refuse_unknown(
        "indicator", raw["indicator"], pl.Series([i.comext_code for i in INDICATORS.values()])
    )
    detail = raw.filter(
        pl.col("product").str.len_chars() == 8,
        ~pl.col("partner").is_in(geo.filter(pl.col("kind") == "total")["code"].to_list()),
    ).rename({"product": "product_cn8"})
    if detail.select(*KEYS, "indicator").is_duplicated().any():
        raise TransformError("The raw data holds several values for the same figure")

    # Each figure is one row. first() keeps its NULL, where sum() would turn it into 0.
    facts = detail.group_by(KEYS).agg(
        (pl.col("value").filter(pl.col("indicator") == i.comext_code).first() / i.divisor).alias(
            name
        )
        for name, i in INDICATORS.items()
    )
    if fractions := facts.filter(pl.col("value_eur") != pl.col("value_eur").round()).height:
        raise TransformError(f"{fractions} values in EUR are not whole numbers")

    codes = products.select("division", "is_residual", product_cn8="code")
    hidden_product = pl.when("is_residual").then(pl.lit(HIDDEN_PRODUCT))
    hidden_partner = pl.when(pl.col("partner").is_in(HIDDEN_PARTNERS)).then(pl.lit(HIDDEN_PARTNER))
    flags = pl.concat_str(hidden_product, hidden_partner, separator=",", ignore_nulls=True)
    return (
        facts.join(codes, on="product_cn8", how="left")
        .with_columns(
            hs6=pl.col("product_cn8").str.head(6),
            hs4=pl.col("product_cn8").str.head(4),
            hs2=pl.col("product_cn8").str.head(2),
            flags=pl.when(flags != "").then(flags),
        )
        .select(pl.col(name).cast(dtype) for name, dtype in FACT_SCHEMA.items())
        .sort("reporter", "product_cn8", "partner", "period", "flow")
    )


def _refuse_unknown(column: str, found: pl.Series, known: pl.Series) -> None:
    if unknown := sorted(set(found.unique()) - set(known)):
        raise TransformError(
            f"Unknown {column} codes: {unknown[:10]}. Refresh the reference data first"
        )
