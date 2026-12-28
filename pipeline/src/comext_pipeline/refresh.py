"""Decide which months a refresh downloads again."""

from collections.abc import Iterator
from datetime import date

import polars as pl

from comext_pipeline.eurostat import EurostatClient, Query
from comext_pipeline.settings import ScopeSettings
from comext_pipeline.units import INDICATORS


class RefreshError(Exception):
    """The months to download can't be decided."""


def shift(month: str, by: int) -> str:
    """The month ``by`` months later, or earlier when negative."""
    index = int(month[:4]) * 12 + int(month[5:]) - 1 + by
    return f"{index // 12}-{index % 12 + 1:02d}"


def latest_complete_month(
    client: EurostatClient, scope: ScopeSettings, since: str, today: date
) -> str:
    """The newest month in which the EU27 has trade with both areas (docs/DATA_CONTRACT.md, 7)."""
    observed = client.fetch(
        Query(
            reporters=("EU27_2020",),
            partners=tuple(scope.partner_aggregates.values()),
            products=scope.product_prefixes,
            flows=tuple(scope.flows.values()),
            indicators=(INDICATORS["value_eur"].comext_code,),
            start=since,
            end=f"{today:%Y-%m}",
        )
    )
    needed = len(scope.partner_aggregates) * len(scope.product_prefixes) * len(scope.flows)
    complete = (
        observed.drop_nulls("value")
        .group_by("period")
        .len()
        .filter(pl.col("len") == needed)["period"]
    )
    if complete.is_empty():
        raise RefreshError(f"Eurostat has no complete month since {since}")
    return max(f"{month:%Y-%m}" for month in complete.to_list())


def first_month(scope: ScopeSettings, data_as_of: str | None, newest: str, months: int) -> str:
    """Where a refresh starts: ``months`` back, or earlier if the base would get a gap."""
    if data_as_of is None:
        raise RefreshError("There is no base yet. Say from which month to download: --start")
    if newest < data_as_of:
        raise RefreshError(f"The base ends in {data_as_of}, but Eurostat's figures in {newest}")
    return max(scope.start, min(shift(newest, 1 - months), shift(data_as_of, 1)))


def batches(first: str, last: str, longest: int) -> Iterator[tuple[str, str]]:
    """The first and last month of each download. A long period goes year by year."""
    if shift(first, longest - 1) >= last:
        yield first, last
        return
    while first <= last:
        end = min(f"{first[:4]}-12", last)
        yield first, end
        first = shift(end, 1)
