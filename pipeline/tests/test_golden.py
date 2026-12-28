from collections.abc import Callable
from pathlib import Path

import httpx
import pytest
from pydantic import ValidationError

from comext_pipeline.eurostat import EurostatClient
from comext_pipeline.golden import GoldenResult, GoldenValue, check_golden, load_golden
from comext_pipeline.settings import Settings

GOLDEN = GoldenValue(
    product="7604",
    reporter="EU27_2020",
    partner="TR",
    flow="import",
    period="2025-01",
    indicator="qty_tonnes",
    value=1000,
    source_note="invented for this test",
)


@pytest.mark.parametrize(
    ("actual", "expected"),
    [(1000, True), (1005, True), (1005.1, False), (950, False), (None, False)],
)
def test_tolerance_is_half_a_percent(actual: float | None, expected: bool) -> None:
    assert GoldenResult(GOLDEN, actual).matches is expected


def test_quantity_is_converted_to_tonnes(
    fake_client: Callable[[Callable[[httpx.Request], httpx.Response]], EurostatClient],
    settings: Settings,
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert "M.EU27_2020.TR.7604.1.QUANTITY_IN_100KG" in str(request.url)
        return httpx.Response(
            200,
            text="DATAFLOW,LAST UPDATE,freq,reporter,partner,product,flow,indicators,"
            "TIME_PERIOD,OBS_VALUE\n"
            "X,16/12/26 11:00:00,M,EU27_2020,TR,7604,1,QUANTITY_IN_100KG,2025-01,10000\n",
        )

    assert check_golden(fake_client(handler), settings.scope, GOLDEN).actual == 1000


def test_golden_file_errors_are_reported(tmp_path: Path) -> None:
    file = tmp_path / "golden.csv"
    file.write_text(
        "product,reporter,partner,flow,period,indicator,value,source_note\n"
        "7604,EU27_2020,TR,imports,2025-01,value_eur,1,note\n"
    )
    with pytest.raises(ValidationError, match="flow"):
        load_golden(file)


@pytest.mark.live
def test_live_golden_values(client: EurostatClient, settings: Settings) -> None:
    golden = load_golden()
    assert len(golden) >= 10
    results = [check_golden(client, settings.scope, g) for g in golden]
    for r in results:
        print("PASS" if r.matches else "FAIL", r.golden, "actual:", r.actual)
    assert all(r.matches for r in results)


def test_golden_values_cover_the_scope_and_name_their_source() -> None:
    golden = load_golden()
    assert len(golden) >= 10
    for code in ("7601", "7604", "7606", "7607", "7608", "8708", "281820", "2606"):
        assert any(g.product.startswith(code) for g in golden), code
    assert all("Eurostat" in g.source_note and "Chosen by Claude" in g.source_note for g in golden)
