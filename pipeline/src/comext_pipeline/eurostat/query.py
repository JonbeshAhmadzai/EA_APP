"""One Comext data request: its URL, its cost, and how to split it."""

from collections.abc import Iterator
from dataclasses import dataclass, replace
from math import prod


def _month_index(month: str) -> int:
    year, number = month.split("-")
    return int(year) * 12 + int(number) - 1


def _month(index: int) -> str:
    return f"{index // 12}-{index % 12 + 1:02d}"


@dataclass(frozen=True)
class Query:
    """Monthly data. An empty ``partners`` means all partners, including the aggregates."""

    reporters: tuple[str, ...]
    products: tuple[str, ...]
    flows: tuple[str, ...]
    indicators: tuple[str, ...]
    start: str
    end: str
    partners: tuple[str, ...] = ()

    def __post_init__(self) -> None:
        for name in ("reporters", "products", "flows", "indicators"):
            if not getattr(self, name):
                raise ValueError(f"{name} must not be empty")
        if self.months < 1:
            raise ValueError(f"start {self.start} is after end {self.end}")

    @property
    def months(self) -> int:
        return _month_index(self.end) - _month_index(self.start) + 1

    def path(self, dataset: str) -> str:
        dimensions = (
            ("M",),
            self.reporters,
            self.partners,
            self.products,
            self.flows,
            self.indicators,
        )
        key = ".".join("+".join(codes) for codes in dimensions)
        return (
            f"/sdmx/2.1/data/{dataset}/{key}"
            f"?format=SDMX-CSV&startPeriod={self.start}&endPeriod={self.end}"
        )

    def cells(self, partner_count: int) -> int:
        """Eurostat's cost estimate. ``partner_count`` applies when all partners are requested."""
        return prod(
            (
                len(self.reporters),
                len(self.partners) or partner_count,
                len(self.products),
                len(self.flows),
                len(self.indicators),
                self.months,
            )
        )

    def split(self, max_cells: int, partner_count: int) -> Iterator["Query"]:
        """Yield queries of at most ``max_cells`` that together cover this one exactly once."""
        if self.cells(partner_count) <= max_cells:
            yield self
            return
        for half in self._halves():
            yield from half.split(max_cells, partner_count)

    def _halves(self) -> tuple["Query", "Query"]:
        # Whole reporters and flows first, then time, then products: chunks stay easy to describe.
        for name in ("reporters", "flows"):
            codes = getattr(self, name)
            if len(codes) > 1:
                middle = len(codes) // 2
                return (
                    replace(self, **{name: codes[:middle]}),
                    replace(self, **{name: codes[middle:]}),
                )
        if self.months > 1:
            middle = _month_index(self.start) + self.months // 2
            return replace(self, end=_month(middle - 1)), replace(self, start=_month(middle))
        if len(self.products) > 1:
            middle = len(self.products) // 2
            return (
                replace(self, products=self.products[:middle]),
                replace(self, products=self.products[middle:]),
            )
        raise ValueError("The query cannot be split below the cell limit")
