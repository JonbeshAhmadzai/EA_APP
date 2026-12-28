import time
from collections.abc import Callable, Iterator
from typing import Any

import httpx
import pytest

from comext_pipeline.eurostat import EurostatClient
from comext_pipeline.settings import Settings, load_settings

PARTNER_COUNT = 278


@pytest.fixture(scope="session")
def settings() -> Settings:
    return load_settings()


@pytest.fixture
def sleeps() -> list[float]:
    """Every pause the client asked for. Tests never really wait."""
    return []


@pytest.fixture
def client(
    request: pytest.FixtureRequest, settings: Settings, sleeps: list[float], record_mode: str
) -> Iterator[EurostatClient]:
    """A client on the normal network stack. It really waits whenever it may call Eurostat."""
    real = record_mode != "none" or request.node.get_closest_marker("live") is not None
    sleep = time.sleep if real else sleeps.append
    with EurostatClient(settings.eurostat, PARTNER_COUNT, sleep=sleep) as client:
        yield client


@pytest.fixture
def fake_client(
    settings: Settings, sleeps: list[float]
) -> Callable[[Callable[[httpx.Request], httpx.Response]], EurostatClient]:
    """Build a client whose answers come from a function."""

    def build(handler: Callable[[httpx.Request], httpx.Response]) -> EurostatClient:
        transport = httpx.MockTransport(handler)
        return EurostatClient(
            settings.eurostat, PARTNER_COUNT, transport=transport, sleep=sleeps.append
        )

    return build


@pytest.fixture(scope="module")
def vcr_config() -> dict[str, Any]:
    def keep_content_headers(response: dict[str, Any]) -> dict[str, Any]:
        keep = {"content-type", "content-encoding"}
        response["headers"] = {k: v for k, v in response["headers"].items() if k.lower() in keep}
        return response

    return {
        "before_record_response": keep_content_headers,
        "filter_headers": ["cookie"],
        "decode_compressed_response": True,
    }
