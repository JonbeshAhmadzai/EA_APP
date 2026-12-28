import threading
import time
from collections.abc import Callable
from dataclasses import replace
from datetime import date, datetime

import httpx
import pytest

from comext_pipeline.eurostat import (
    EurostatClient,
    EurostatRequestError,
    EurostatSchemaError,
    EurostatUnavailable,
    Query,
    Route,
)

FakeClient = Callable[[Callable[[httpx.Request], httpx.Response]], EurostatClient]

QUERY = Query(
    reporters=("EU27_2020",),
    partners=("TR",),
    products=("7604",),
    flows=("1",),
    indicators=("VALUE_IN_EUROS",),
    start="2025-01",
    end="2025-01",
)
HEADER = (
    "DATAFLOW,LAST UPDATE,freq,reporter,partner,product,flow,indicators,TIME_PERIOD,OBS_VALUE\n"
)
ROW = (
    "ESTAT:DS-045409(1.0),16/12/26 11:00:00,M,EU27_2020,TR,7604,1,VALUE_IN_EUROS,2025-01,78149322\n"
)


def answers(*responses: httpx.Response) -> Callable[[httpx.Request], httpx.Response]:
    remaining = iter(responses)
    return lambda _request: next(remaining)


def test_429_then_200_succeeds(fake_client: FakeClient, sleeps: list[float]) -> None:
    client = fake_client(
        answers(
            httpx.Response(429, headers={"Retry-After": "7"}),
            httpx.Response(200, text=HEADER + ROW),
        )
    )
    assert client.fetch(QUERY)["value"].to_list() == [78149322]
    assert sleeps == [7]


def test_three_503s_raise_unavailable(fake_client: FakeClient, sleeps: list[float]) -> None:
    client = fake_client(answers(*[httpx.Response(503)] * 3))
    with pytest.raises(EurostatUnavailable, match="3 attempts"):
        client.fetch(QUERY)
    assert 2 <= sleeps[0] <= 3
    assert 4 <= sleeps[1] <= 6
    assert len(sleeps) == 2


def test_connection_errors_are_retried(fake_client: FakeClient) -> None:
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls < 3:
            raise httpx.ConnectError("no route", request=request)
        return httpx.Response(200, text=HEADER + ROW)

    assert fake_client(handler).fetch(QUERY).height == 1


def test_never_more_than_two_requests_at_once(fake_client: FakeClient) -> None:
    lock = threading.Lock()
    active = peak = calls = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal active, peak, calls
        with lock:
            active += 1
            calls += 1
            peak = max(peak, active)
        time.sleep(0.02)
        with lock:
            active -= 1
        return httpx.Response(200, text=HEADER)

    client = fake_client(handler)
    callers = [threading.Thread(target=client.fetch, args=(QUERY,)) for _ in range(8)]
    for caller in callers:
        caller.start()
    for caller in callers:
        caller.join()
    assert (calls, peak) == (8, 2)


def test_sends_the_configured_user_agent(fake_client: FakeClient) -> None:
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.headers["User-Agent"])
        return httpx.Response(200, text=HEADER)

    fake_client(handler).fetch(QUERY)
    assert seen == ["comext-aluminium-app/0.1"]


def test_changed_columns_are_reported(fake_client: FakeClient) -> None:
    text = HEADER.replace("OBS_VALUE", "OBS_VALUE,OBS_FLAG")
    with pytest.raises(EurostatSchemaError, match="OBS_FLAG"):
        fake_client(answers(httpx.Response(200, text=text))).fetch(QUERY)


def test_every_column_is_parsed(fake_client: FakeClient) -> None:
    frame = fake_client(answers(httpx.Response(200, text=HEADER + ROW))).fetch(QUERY)
    assert frame.row(0, named=True) == {
        "period": date(2025, 1, 1),
        "reporter": "EU27_2020",
        "partner": "TR",
        "product": "7604",
        "flow": "1",
        "indicator": "VALUE_IN_EUROS",
        "value": 78149322.0,
        "source_updated": datetime(2026, 12, 16, 11, 0),
    }


def test_missing_value_stays_empty(fake_client: FakeClient) -> None:
    text = HEADER + ROW.replace("78149322", "")
    frame = fake_client(answers(httpx.Response(200, text=text))).fetch(QUERY)
    assert frame["value"].to_list() == [None]


def test_backoff_has_jitter(fake_client: FakeClient, sleeps: list[float]) -> None:
    for _ in range(5):
        with pytest.raises(EurostatUnavailable):
            fake_client(answers(*[httpx.Response(503)] * 3)).fetch(QUERY)
    assert len(set(sleeps[::2])) > 1


JOB = "<a><queued><id>job-1</id><status>SUBMITTED</status></queued></a>"


def test_job_that_never_finishes_times_out(fake_client: FakeClient) -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text=JOB)

    with pytest.raises(EurostatUnavailable, match="not ready after 900"):
        fake_client(handler).fetch(QUERY)


def test_expired_job_is_reported(fake_client: FakeClient) -> None:
    expired = httpx.Response(200, text="<a><status>EXPIRED</status></a>")
    with pytest.raises(EurostatUnavailable, match="EXPIRED"):
        fake_client(answers(httpx.Response(200, text=JOB), expired)).fetch(QUERY)


def test_route_follows_eurostats_thresholds(fake_client: FakeClient) -> None:
    client = fake_client(answers())
    products = tuple(str(i) for i in range(100))
    query = replace(QUERY, partners=(), products=products)  # 27,800 cells a month
    assert client.route(replace(query, end="2025-12")) == Route.SYNC
    assert client.route(replace(query, end="2026-12")) == Route.ASYNC
    assert client.route(replace(query, end="2040-12")) == Route.CHUNKED


def test_oversized_query_is_chunked_and_reassembled(fake_client: FakeClient) -> None:
    paths = []

    def handler(request: httpx.Request) -> httpx.Response:
        paths.append(str(request.url))
        return httpx.Response(200, text=HEADER + ROW.replace("2025-01", f"2025-{len(paths):02d}"))

    query = replace(
        QUERY, partners=(), products=tuple(str(i) for i in range(3000)), end="2025-12"
    )  # 10 million cells: 2 chunks would hold 5.004 million each, so 4 are needed
    assert fake_client(handler).fetch(query).height == 4
    assert len(set(paths)) == 4


@pytest.mark.vcr
def test_recorded_sync_answer(client: EurostatClient) -> None:
    frame = client.fetch(replace(QUERY, end="2025-03"))
    assert client.route(QUERY) == Route.SYNC
    assert frame.sort("period")["value"].to_list() == [78149322, 64276811, 79211644]
    assert frame["period"].dt.to_string("%Y-%m").sort().to_list() == [
        "2025-01",
        "2025-02",
        "2025-03",
    ]


@pytest.mark.vcr
def test_recorded_rejection_explains_the_problem(client: EurostatClient) -> None:
    with pytest.raises(EurostatRequestError, match="PARTNER=EU27_2020_EXTRA"):
        client.fetch(replace(QUERY, partners=("EU27_2020_EXTRA",)))


@pytest.mark.vcr
def test_recorded_answer_without_data_is_empty(client: EurostatClient) -> None:
    frame = client.fetch(replace(QUERY, reporters=("MT",), products=("2606",), partners=("AQ",)))
    assert frame.height == 0
    assert "value" in frame.columns


@pytest.mark.vcr
def test_recorded_queued_job(client: EurostatClient) -> None:
    """Malta, all partners, HS4 headings of chapter 76 for four and a half years."""
    headings = tuple(f"76{i:02d}" for i in range(1, 17))
    query = replace(
        QUERY,
        reporters=("MT",),
        partners=(),
        products=headings,
        flows=("2",),
        indicators=("VALUE_IN_EUROS", "QUANTITY_IN_100KG"),
        start="2020-01",
        end="2024-12",
    )
    assert client.route(query) == Route.ASYNC
    frame = client.fetch(query)
    assert frame.height > 0
    assert set(frame["reporter"]) == {"MT"}
    assert set(frame["product"]) <= set(headings)


@pytest.mark.live
def test_live_smoke(client: EurostatClient) -> None:
    frame = client.fetch(QUERY)
    print(frame)
    assert frame.height > 0
