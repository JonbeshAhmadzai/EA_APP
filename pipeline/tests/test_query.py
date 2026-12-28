from dataclasses import replace

import pytest

from comext_pipeline.eurostat import Query

QUERY = Query(
    reporters=("DE", "FR"),
    partners=("TR",),
    products=("7604", "7608"),
    flows=("1",),
    indicators=("VALUE_IN_EUROS",),
    start="2024-11",
    end="2025-02",
)


def test_path_puts_dimensions_in_contract_order() -> None:
    assert QUERY.path("DS-045409") == (
        "/sdmx/2.1/data/DS-045409/M.DE+FR.TR.7604+7608.1.VALUE_IN_EUROS"
        "?format=SDMX-CSV&startPeriod=2024-11&endPeriod=2025-02"
    )


def test_cells_multiplies_selected_positions() -> None:
    assert QUERY.cells(partner_count=278) == 2 * 1 * 2 * 1 * 1 * 4
    assert replace(QUERY, partners=()).cells(partner_count=278) == 2 * 278 * 2 * 4


@pytest.mark.parametrize("limit", [1, 3, 5, 16])
def test_split_covers_every_cell_once_within_the_limit(limit: int) -> None:
    query = replace(QUERY, flows=("1", "2"), indicators=("VALUE_IN_EUROS",))
    seen = []
    for part in query.split(limit, partner_count=278):
        assert part.cells(278) <= limit
        year, month = map(int, part.start.split("-"))
        for offset in range(part.months):
            index = year * 12 + month - 1 + offset
            period = f"{index // 12}-{index % 12 + 1:02d}"
            seen += [
                (r, p, f, period) for r in part.reporters for p in part.products for f in part.flows
            ]
    expected = [
        (r, p, f, m)
        for r in query.reporters
        for p in query.products
        for f in query.flows
        for m in ("2024-11", "2024-12", "2025-01", "2025-02")
    ]
    assert sorted(seen) == sorted(expected)


def test_split_reports_a_query_that_cannot_shrink() -> None:
    single = Query(("DE",), ("7604",), ("1",), ("VALUE_IN_EUROS",), "2025-01", "2025-01")
    with pytest.raises(ValueError, match="cannot be split"):
        list(single.split(max_cells=100, partner_count=278))


def test_rejects_reversed_periods_and_empty_dimensions() -> None:
    with pytest.raises(ValueError, match="after end"):
        replace(QUERY, start="2025-03")
    with pytest.raises(ValueError, match="products"):
        replace(QUERY, products=())
