"""Reference tables: products with their parents and division, geography, and divisions."""

from collections.abc import Mapping, Sequence
from pathlib import Path

import polars as pl
import yaml
from pydantic import BaseModel, ConfigDict, Field

from comext_pipeline.eurostat import EurostatClient, Query
from comext_pipeline.eurostat.structure import parse_codelist, parse_constraint
from comext_pipeline.settings import DEFAULT_PATH, ScopeSettings, Settings
from comext_pipeline.units import INDICATORS

GROUPS_PATH = DEFAULT_PATH.parent / "product_groups.yaml"

# Eurostat counts these "no named partner" codes as Intra-EU (docs/DATA_CONTRACT.md, section 3).
INTRA_EU_UNSPECIFIED = frozenset({"QR", "QV", "QY"})


class ReferenceDataError(Exception):
    """The reference data is inconsistent."""


class Division(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    id: str = Field(pattern=r"^[a-z_]+$")
    name: str
    codes: tuple[str, ...] = Field(min_length=1)


def load_divisions(path: Path = GROUPS_PATH) -> list[Division]:
    groups = yaml.safe_load(path.read_text(encoding="utf-8"))["divisions"]
    divisions = [Division.model_validate(group) for group in groups]
    for field in ("id", "name"):
        values = [getattr(d, field) for d in divisions]
        if repeated := sorted({v for v in values if values.count(v) > 1}):
            raise ReferenceDataError(f"Several divisions share the {field}: {repeated}")
    return divisions


def assign_divisions(cn8_codes: Sequence[str], divisions: Sequence[Division]) -> dict[str, str]:
    """Division of each code. Raises, listing the codes, unless each has exactly one."""
    matches = {
        code: [d.id for d in divisions for start in d.codes if code.startswith(start)]
        for code in cn8_codes
    }
    unmapped = [code for code, found in matches.items() if not found]
    duplicates = {code: found for code, found in matches.items() if len(found) > 1}
    if unmapped or duplicates:
        raise ReferenceDataError(
            f"Codes without a division: {unmapped}. With several: {duplicates}"
        )
    return {code: found[0] for code, found in matches.items()}


def scope_group(code: str, scope: ScopeSettings) -> str | None:
    return next((p for p in scope.product_prefixes if code.startswith(p)), None)


def build_products(
    allowed: Sequence[str],
    names: Mapping[str, str],
    divisions: Sequence[Division],
    scope: ScopeSettings,
) -> pl.DataFrame:
    """One row per HS2, HS4, HS6 and CN8 code in scope, including its parents."""
    published = set(allowed)
    cn8 = [c for c in allowed if len(c) == 8 and scope_group(c, scope)]
    division = assign_divisions(cn8, divisions)
    codes = sorted({code[:length] for code in cn8 for length in (2, 4, 6, 8)})
    if absent := [c for c in codes if c not in published]:
        raise ReferenceDataError(f"Parent codes Eurostat does not publish: {absent}")
    if unnamed := [c for c in codes if not names.get(c)]:
        raise ReferenceDataError(f"Codes without a description: {unnamed}")
    return pl.DataFrame(
        {
            "code": codes,
            "level": [{2: "HS2", 4: "HS4", 6: "HS6", 8: "CN8"}[len(c)] for c in codes],
            "parent": [c[:-2] if len(c) > 2 else None for c in codes],
            "description": [names[c] for c in codes],
            "scope_group": [scope_group(c, scope) for c in codes],
            "division": [division.get(c) for c in codes],
            "is_residual": ["X" in c for c in codes],
        },
        schema_overrides={"parent": pl.String, "scope_group": pl.String, "division": pl.String},
    )


def build_geo(
    allowed: Mapping[str, Sequence[str]], names: Mapping[str, str], scope: ScopeSettings
) -> pl.DataFrame:
    """One row per reporter or partner code, saying what kind of code it is."""
    if absent := set(scope.reporters) - set(allowed["reporter"]):
        raise ReferenceDataError(f"Reporters Eurostat does not accept: {sorted(absent)}")
    if absent := set(scope.aggregate_partners) - set(allowed["partner"]):
        raise ReferenceDataError(f"Totals Eurostat does not accept: {sorted(absent)}")
    unlisted = {c for c in allowed["partner"] if len(c) > 2} - set(scope.aggregate_partners)
    if unlisted:
        raise ReferenceDataError(f"Add these totals to aggregate_partners: {sorted(unlisted)}")
    members = {r for r in scope.reporters if len(r) == 2}
    totals = {*scope.aggregate_partners, *(r for r in scope.reporters if len(r) > 2)}

    def kind(code: str) -> str:
        if code in totals:
            return "total"
        return "unspecified" if code[0] == "Q" and code != "QA" else "country"

    def trade_area(code: str) -> str | None:
        if code in totals:
            return None
        return "intra_eu" if code in members | INTRA_EU_UNSPECIFIED else "extra_eu"

    codes = sorted({*scope.reporters, *allowed["partner"]})
    if unnamed := [c for c in codes if not names.get(c)]:
        raise ReferenceDataError(f"Geography codes without a name: {unnamed}")
    return pl.DataFrame(
        {
            "code": codes,
            "name": [names[c] for c in codes],
            "kind": [kind(c) for c in codes],
            "trade_area": [trade_area(c) for c in codes],
            "is_reporter": [c in scope.reporters for c in codes],
            "is_partner": [c in allowed["partner"] for c in codes],
        }
    )


def build_division_table(divisions: Sequence[Division]) -> pl.DataFrame:
    return pl.DataFrame(
        {
            "id": [d.id for d in divisions],
            "name": [d.name for d in divisions],
            "position": range(1, len(divisions) + 1),
        }
    )


def add_months_with_trade(products: pl.DataFrame, observed: pl.DataFrame) -> pl.DataFrame:
    """Add the first and last month with EU27 trade. Both stay empty for codes never used."""
    months = observed.group_by(code="product").agg(
        first_month=pl.col("period").min(), last_month=pl.col("period").max()
    )
    return products.join(months, on="code", how="left").sort("code")


def fetch_reference(client: EurostatClient, settings: Settings) -> dict[str, pl.DataFrame]:
    """Build every reference table from Eurostat's current structure."""
    scope = settings.scope
    allowed = parse_constraint(
        client.get(f"/sdmx/2.1/contentconstraint/ESTAT/{settings.eurostat.dataset}")
    )
    if len(allowed["partner"]) != settings.eurostat.partner_count:
        raise ReferenceDataError(
            f"Eurostat now has {len(allowed['partner'])} partners: update partner_count in settings"
        )
    product_names = parse_codelist(client.get("/sdmx/2.1/codelist/ESTAT/CXT_NC"))
    geo_names = parse_codelist(client.get("/sdmx/2.1/codelist/ESTAT/CXT_FREE_ISO"))
    divisions = load_divisions()
    products = build_products(allowed["product"], product_names, divisions, scope)
    observed = client.fetch(
        Query(
            reporters=("EU27_2020",),
            partners=tuple(scope.partner_aggregates.values()),
            products=tuple(products["code"]),
            flows=tuple(scope.flows.values()),
            indicators=(INDICATORS["value_eur"].comext_code,),
            start=scope.start,
            end=max(m for m in allowed["TIME_PERIOD"] if len(m) == 7),
        )
    )
    return {
        "products": add_months_with_trade(products, observed),
        "geo": build_geo(allowed, geo_names, scope),
        "divisions": build_division_table(divisions),
    }


def write_reference(tables: Mapping[str, pl.DataFrame], folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    for name, table in tables.items():
        table.write_parquet(folder / f"{name}.parquet")
