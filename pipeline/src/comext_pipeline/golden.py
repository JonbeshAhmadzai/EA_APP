"""Compare the human-provided golden values with what Eurostat returns."""

import csv
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import polars as pl
from pydantic import BaseModel, ConfigDict, Field

from comext_pipeline.eurostat import EurostatClient, Query
from comext_pipeline.settings import DEFAULT_PATH, Month, ScopeSettings
from comext_pipeline.units import INDICATORS

GOLDEN_PATH = DEFAULT_PATH.parents[1] / "reference" / "golden_values.csv"
TOLERANCE = 0.005


class GoldenValue(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, str_strip_whitespace=True)

    product: str = Field(pattern=r"^[0-9X]{2,8}$")
    reporter: str
    partner: str
    flow: Literal["import", "export"]
    period: Month
    indicator: Literal["value_eur", "qty_tonnes", "supp_qty"]
    value: float
    source_note: str = Field(min_length=1)


@dataclass(frozen=True)
class GoldenResult:
    golden: GoldenValue
    actual: float | None

    @property
    def matches(self) -> bool:
        if self.actual is None:
            return False
        return abs(self.actual - self.golden.value) <= TOLERANCE * abs(self.golden.value)


def load_golden(path: Path = GOLDEN_PATH) -> list[GoldenValue]:
    with path.open(encoding="utf-8", newline="") as file:
        return [GoldenValue.model_validate(row) for row in csv.DictReader(file)]


def check_golden_facts(
    facts: pl.DataFrame, geo: pl.DataFrame, scope: ScopeSettings, golden: GoldenValue
) -> GoldenResult:
    """Look the value up in the fact table, after the transform. HS2 to HS6 codes are added up."""
    if not golden.product.startswith(scope.product_prefixes):
        raise ValueError(f"{golden.product} is not fully in scope, so it can't be added up")
    areas = {code: area for area, code in scope.partner_aggregates.items()}
    if golden.partner in areas:
        members = geo.filter(pl.col("trade_area") == areas[golden.partner])["code"].to_list()
        partner = pl.col("partner").is_in(members)
    elif golden.partner == "WORLD":
        partner = pl.lit(True)
    elif golden.partner in scope.aggregate_partners:
        raise ValueError(f"The fact table can't add up {golden.partner}")
    else:
        partner = pl.col("partner") == golden.partner
    values = facts.filter(
        partner,
        pl.col("product_cn8").str.starts_with(golden.product),
        pl.col("reporter") == golden.reporter,
        pl.col("flow") == scope.flows[golden.flow],
        pl.col("period").dt.to_string("%Y-%m") == golden.period,
    )[golden.indicator].drop_nulls()
    return GoldenResult(golden, float(values.sum()) if len(values) else None)


def check_golden(client: EurostatClient, scope: ScopeSettings, golden: GoldenValue) -> GoldenResult:
    indicator = INDICATORS[golden.indicator]
    observed = client.fetch(
        Query(
            reporters=(golden.reporter,),
            partners=(golden.partner,),
            products=(golden.product,),
            flows=(scope.flows[golden.flow],),
            indicators=(indicator.comext_code,),
            start=golden.period,
            end=golden.period,
        )
    )
    values = observed["value"].to_list()
    return GoldenResult(golden, indicator.convert(values[0]) if values else None)
