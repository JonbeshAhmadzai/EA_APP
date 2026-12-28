"""Comext indicators, and their conversion to the app's units. The only place this is defined."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Indicator:
    comext_code: str
    divisor: float
    unit: str

    def convert(self, value: float) -> float:
        return value / self.divisor


INDICATORS = {
    "value_eur": Indicator("VALUE_IN_EUROS", 1, "EUR"),
    "qty_tonnes": Indicator("QUANTITY_IN_100KG", 10, "tonnes"),
    "supp_qty": Indicator("SUPPLEMENTARY_QUANTITY", 1, "supplementary unit of the CN8 code"),
}
