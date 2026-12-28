import threading
import time
from collections import Counter
from collections.abc import Callable
from dataclasses import replace
from datetime import UTC, date, datetime
from pathlib import Path
from threading import Event

import httpx
import polars as pl
import pytest

from comext_pipeline.__main__ import full_scope_queries, report
from comext_pipeline.eurostat import EurostatCancelled, EurostatClient, Query, Route
from comext_pipeline.eurostat.parse import OBSERVATION_SCHEMA
from comext_pipeline.extract import (
    Batch,
    BatchStore,
    ExtractError,
    Status,
    _exclusive,
    _write_raw,
    create_batch,
    run_batch,
)
from comext_pipeline.settings import Settings

FakeClient = Callable[[Callable[[httpx.Request], httpx.Response]], EurostatClient]

NOW = datetime(2026, 12, 28, tzinfo=UTC)
QUEUED_JOB = Path(__file__).parent / "cassettes/test_client/test_recorded_queued_job.yaml"
HEADER = (
    "DATAFLOW,LAST UPDATE,freq,reporter,partner,product,flow,indicators,TIME_PERIOD,OBS_VALUE\n"
)
SMALL = Query(
    reporters=("EU27_2020",),
    partners=("TR",),
    products=("7604", "7606", "7607", "7608"),
    flows=("1",),
    indicators=("VALUE_IN_EUROS",),
    start="2025-01",
    end="2025-03",
)
# 834,000 cells per reporter and month, so each reporter needs two chunks of three months.
LARGE = Query(
    reporters=("AT", "BE", "BG", "CY", "CZ", "DE"),
    products=tuple(f"{i:04d}" for i in range(3000)),
    flows=("1",),
    indicators=("VALUE_IN_EUROS",),
    start="2025-01",
    end="2025-06",
)


@pytest.fixture
def store(tmp_path: Path) -> BatchStore:
    return BatchStore(tmp_path)


def raw(store: BatchStore, batch_id: str) -> pl.DataFrame:
    return pl.read_parquet(store.raw_path(store.load(batch_id)))


class FakeEurostat:
    """Answers each chunk with one row per reporter, and fails for the reporters in ``down``."""

    def __init__(self) -> None:
        self.down: set[str] = set()
        self.calls: Counter[str] = Counter()

    def __call__(self, request: httpx.Request) -> httpx.Response:
        reporters = request.url.path.split("/")[-1].split(".")[1]
        self.calls[reporters] += 1
        if reporters in self.down:
            return httpx.Response(503)
        month = request.url.params["startPeriod"]
        rows = [
            f"X,16/12/26 11:00:00,M,{r},TR,7604,1,VALUE_IN_EUROS,{month},5\n"
            for r in reporters.split("+")
        ]
        return httpx.Response(200, text=HEADER + "".join(rows))


@pytest.mark.vcr
def test_sync_route(client: EurostatClient, store: BatchStore) -> None:
    batch = create_batch(client, store, [SMALL], "b", NOW)
    assert [c.route for c in batch.chunks] == [Route.SYNC]
    assert run_batch(client, store, "b").status == Status.COMPLETE
    assert raw(store, "b").height == batch_rows(store, "b") == 12


@pytest.mark.vcr(str(QUEUED_JOB))
def test_async_route(client: EurostatClient, store: BatchStore, sleeps: list[float]) -> None:
    query = Query(
        reporters=("MT",),
        products=tuple(f"76{i:02d}" for i in range(1, 17)),
        flows=("2",),
        indicators=("VALUE_IN_EUROS", "QUANTITY_IN_100KG"),
        start="2020-01",
        end="2024-12",
    )
    batch = create_batch(client, store, [query], "b", NOW)
    assert [c.route for c in batch.chunks] == [Route.ASYNC]
    assert run_batch(client, store, "b").status == Status.COMPLETE
    assert sleeps, "a queued job should be polled"
    assert raw(store, "b").height == batch_rows(store, "b") > 0


@pytest.mark.vcr
def test_chunked_route(settings: Settings, store: BatchStore) -> None:
    """Limits are lowered so that a small real request has to be split in two."""
    small = settings.eurostat.model_copy(update={"sync_max_cells": 6, "async_max_cells": 6})
    with EurostatClient(small) as client:
        assert client.route(SMALL) == Route.CHUNKED
        batch = create_batch(client, store, [SMALL], "b", NOW)
        assert [c.route for c in batch.chunks] == [Route.SYNC] * 3
        run_batch(client, store, "b")
    frame = raw(store, "b")
    assert frame.height == batch_rows(store, "b") == 12
    known = frame.filter(pl.col("product") == "7604").sort("period")
    assert known["value"].to_list() == [78149322, 64276811, 79211644]


def batch_rows(store: BatchStore, batch_id: str) -> int:
    return store.load(batch_id).rows


def test_partial_batch_resumes_without_refetching(
    fake_client: FakeClient, store: BatchStore
) -> None:
    eurostat = FakeEurostat()
    client = fake_client(eurostat)
    batch = create_batch(client, store, [LARGE], "b", NOW)
    per_reporter = Counter(c.query.reporters[0] for c in batch.chunks)
    assert set(per_reporter.values()) == {2}  # Six reporters, two chunks each.

    eurostat.down = {"DE"}
    partial = run_batch(client, store, "b")
    assert partial.status == Status.PARTIAL
    assert {c.query.reporters[0] for c in partial.chunks if c.status == Status.FAILED} == {"DE"}
    assert "503" in str(partial.chunks[-1].error)
    assert not store.raw_path(partial).exists()
    first_run = eurostat.calls.copy()
    assert first_run == {r: 6 if r == "DE" else 2 for r in LARGE.reporters}  # 3 tries x 2 chunks

    eurostat.down = set()
    resumed = run_batch(fake_client(eurostat), store, "b")
    assert resumed.status == Status.COMPLETE
    assert eurostat.calls - first_run == {"DE": 2}


def test_stops_asking_when_eurostat_is_down(fake_client: FakeClient, store: BatchStore) -> None:
    eurostat = FakeEurostat()
    eurostat.down = set(LARGE.reporters)
    client = fake_client(eurostat)
    create_batch(client, store, [LARGE], "b", NOW)
    batch = run_batch(client, store, "b")
    statuses = Counter(c.status for c in batch.chunks)
    assert batch.status == Status.PARTIAL
    # One more chunk may already be running when the third one fails.
    assert 3 <= statuses[Status.FAILED] <= 4
    assert statuses[Status.PENDING] >= 8


def test_rejected_request_stops_the_batch(fake_client: FakeClient, store: BatchStore) -> None:
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(400, text="<a><faultstring>INVALID</faultstring></a>")

    client = fake_client(handler)
    create_batch(client, store, [LARGE], "b", NOW)
    batch = run_batch(client, store, "b")
    assert batch.status == Status.PARTIAL
    # The second download thread may already be asking when the first is rejected.
    assert len(calls) <= 2
    assert any("INVALID" in (c.error or "") for c in batch.chunks)


def test_raw_file_location_and_content(fake_client: FakeClient, store: BatchStore) -> None:
    client = fake_client(FakeEurostat())
    query = replace(LARGE, start="2025-01", end="2025-01")
    create_batch(client, store, [query], "b", NOW)
    batch = run_batch(client, store, "b")
    assert store.raw_path(batch) == store.root / "raw/ds-045409/2026/12/b.parquet"
    frame = raw(store, "b")
    assert frame.height == batch.rows == 6
    assert set(frame["reporter"]) == set(LARGE.reporters)
    assert set(frame["period"]) == {date(2025, 1, 1)}
    assert not list(store.folder("b").glob("*.parquet")), "chunks are removed when complete"


def test_repeated_rows_are_refused(fake_client: FakeClient, store: BatchStore) -> None:
    client = fake_client(FakeEurostat())
    create_batch(client, store, [LARGE, LARGE], "b", NOW)
    with pytest.raises(ExtractError, match="unique"):
        run_batch(client, store, "b")
    assert store.load("b").status == Status.PARTIAL
    assert not store.raw_path(store.load("b")).exists()


def test_complete_batch_is_not_downloaded_again(fake_client: FakeClient, store: BatchStore) -> None:
    eurostat = FakeEurostat()
    client = fake_client(eurostat)
    create_batch(client, store, [replace(LARGE, end="2025-01")], "b", NOW)
    run_batch(client, store, "b")
    before = eurostat.calls.copy()
    run_batch(client, store, "b")
    assert eurostat.calls == before


def test_batch_ids_are_checked(fake_client: FakeClient, store: BatchStore) -> None:
    client = fake_client(FakeEurostat())
    create_batch(client, store, [SMALL], "b", NOW)
    with pytest.raises(ExtractError, match="already exists"):
        create_batch(client, store, [SMALL], "b", NOW)
    with pytest.raises(ExtractError, match="no batch"):
        run_batch(client, store, "missing")


class Interrupting(BatchStore):
    """Raises an error from one of its methods, at the given call."""

    def __init__(self, root: Path, method: str, at: int, error: BaseException) -> None:
        super().__init__(root)
        self.method, self.at, self.error, self.count = method, at, error, 0

    def _step(self, method: str) -> None:
        if method == self.method:
            self.count += 1
            if self.count == self.at:
                raise self.error

    def save(self, batch: Batch) -> None:
        super().save(batch)
        self._step("save")

    def save_chunk(self, batch_id: str, index: int, frame: pl.DataFrame) -> None:
        self._step("save_chunk")
        super().save_chunk(batch_id, index, frame)


@pytest.mark.parametrize(
    ("method", "error"),
    [("save", KeyboardInterrupt()), ("save_chunk", OSError(28, "No space left on device"))],
)
def test_interruption_stops_requests_and_keeps_finished_chunks(
    fake_client: FakeClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, method: str,
    error: BaseException,
) -> None:  # fmt: skip
    eurostat = FakeEurostat()
    store = BatchStore(tmp_path)
    cancelled = Event()

    def answer(request: httpx.Request) -> httpx.Response:
        """Waits, or a fast computer would have every answer before the interruption."""
        response = eurostat(request)
        if eurostat.calls.total() > 6:
            cancelled.wait(timeout=10)
        return response

    client = fake_client(answer)
    cancel = client.cancel

    def cancel_and_go_on() -> None:
        cancel()
        cancelled.set()

    monkeypatch.setattr(client, "cancel", cancel_and_go_on)
    planned = len(create_batch(client, store, [LARGE], "b", NOW).chunks)

    with pytest.raises(type(error)):
        run_batch(client, Interrupting(tmp_path, method, 3, error), "b")

    made = eurostat.calls.total()
    with pytest.raises(EurostatCancelled):
        client.fetch_chunk(SMALL)
    batch = store.load("b")
    complete = [c for c in batch.chunks if c.status == Status.COMPLETE]
    assert made < planned
    assert batch.status == Status.PARTIAL
    assert len(complete) == len(list(store.folder("b").glob("chunk-*.parquet")))
    assert len(complete) >= 2

    assert run_batch(fake_client(eurostat), store, "b").status == Status.COMPLETE
    assert eurostat.calls.total() - made == planned - len(complete)


def test_cancel_ends_a_long_wait(settings: Settings) -> None:
    """Uses the real wait: a queued job would otherwise be polled for 15 minutes."""
    job = "<a><queued><id>1</id><status>SUBMITTED</status></queued></a>"
    transport = httpx.MockTransport(lambda _request: httpx.Response(200, text=job))
    slow = settings.eurostat.model_copy(update={"async_poll_seconds": 60})
    client = EurostatClient(slow, transport=transport)
    threading.Timer(0.2, client.cancel).start()
    started = time.monotonic()
    with pytest.raises(EurostatCancelled):
        client.fetch_chunk(SMALL)
    assert time.monotonic() - started < 10


@pytest.mark.parametrize("damage", ["missing", "empty", "short", "corrupt"])
def test_damaged_chunks_are_downloaded_again(
    fake_client: FakeClient, store: BatchStore, damage: str
) -> None:
    eurostat = FakeEurostat()
    client = fake_client(eurostat)
    create_batch(client, store, [LARGE], "b", NOW)
    eurostat.down = {"DE"}
    run_batch(client, store, "b")
    before = eurostat.calls.copy()

    chunk = store.chunk_path("b", 0)
    if damage == "missing":
        chunk.unlink()
    elif damage == "empty":
        chunk.write_bytes(b"")
    elif damage == "corrupt":
        content = chunk.read_bytes()
        chunk.write_bytes(content[:4] + bytes(60) + content[64:])
    else:
        pl.read_parquet(chunk).clear().write_parquet(chunk)

    eurostat.down = set()
    assert run_batch(client, store, "b").status == Status.COMPLETE
    assert eurostat.calls - before == {"AT": 1, "DE": 2}


def test_a_batch_cannot_run_twice_at_once(fake_client: FakeClient, store: BatchStore) -> None:
    client = fake_client(FakeEurostat())
    create_batch(client, store, [SMALL], "b", NOW)
    with _exclusive(store.folder("b")), pytest.raises(ExtractError, match="already being"):
        run_batch(client, store, "b")


def test_raw_file_with_missing_rows_is_refused(fake_client: FakeClient, store: BatchStore) -> None:
    batch = create_batch(fake_client(FakeEurostat()), store, [SMALL], "b", NOW)
    store.save_chunk("b", 0, OBSERVATION_SCHEMA.to_frame())
    batch.chunks[0].rows = 1
    with pytest.raises(ExtractError, match="0 rows, 0 unique, expected 1"):
        _write_raw(store, batch)
    assert not store.raw_path(batch).exists()


def test_failed_save_leaves_the_previous_state(
    fake_client: FakeClient, store: BatchStore, monkeypatch: pytest.MonkeyPatch
) -> None:
    batch = create_batch(fake_client(FakeEurostat()), store, [SMALL], "b", NOW)
    batch.status = Status.PARTIAL

    def fail(self: Path, target: Path) -> Path:
        raise OSError("disk full")

    monkeypatch.setattr(Path, "replace", fail)
    with pytest.raises(OSError, match="disk full"):
        store.save(batch)
    assert store.load("b").status == Status.PENDING


def test_chunks_are_kept_until_completion_is_recorded(
    fake_client: FakeClient, tmp_path: Path
) -> None:
    class FailsToComplete(BatchStore):
        def save(self, batch: Batch) -> None:
            if batch.status == Status.COMPLETE:
                raise OSError("disk full")
            super().save(batch)

    eurostat = FakeEurostat()
    client = fake_client(eurostat)
    store = BatchStore(tmp_path)
    create_batch(client, store, [replace(LARGE, end="2025-01")], "b", NOW)
    with pytest.raises(OSError, match="disk full"):
        run_batch(client, FailsToComplete(tmp_path), "b")
    before = eurostat.calls.copy()
    assert run_batch(client, store, "b").status == Status.COMPLETE
    assert eurostat.calls == before


def test_command_line_covers_the_full_scope(settings: Settings, tmp_path: Path) -> None:
    pl.DataFrame({"code": ["76", "7604"]}).write_parquet(tmp_path / "products.parquet")
    queries = full_scope_queries(settings, tmp_path, "2025-01", "2025-12")
    assert [(q.reporters, q.flows) for q in queries] == [
        ((reporter,), (flow,)) for reporter in settings.scope.reporters for flow in ("1", "2")
    ]
    assert {q.partners for q in queries} == {()}
    assert {q.products for q in queries} == {("76", "7604")}
    assert {q.indicators for q in queries} == {
        ("VALUE_IN_EUROS", "QUANTITY_IN_100KG", "SUPPLEMENTARY_QUANTITY")
    }


def test_command_line_exit_code_shows_unfinished_batches(
    fake_client: FakeClient, store: BatchStore
) -> None:
    eurostat = FakeEurostat()
    client = fake_client(eurostat)
    create_batch(client, store, [LARGE], "b", NOW)
    eurostat.down = {"DE"}
    assert report(store, run_batch(client, store, "b")) == 1
    eurostat.down = set()
    assert report(store, run_batch(client, store, "b")) == 0


@pytest.mark.live
def test_live_chunked_extraction(
    client: EurostatClient, store: BatchStore, settings: Settings
) -> None:
    """Heading 7604 at CN8 level, 12 months, EU27 and every member state, all partners."""
    products = pl.read_parquet("data/reference/products.parquet")
    codes = products.filter(level="CN8", division="extrusions")["code"].to_list()
    query = Query(
        reporters=settings.scope.reporters,
        products=tuple(c for c in codes if c.startswith("7604")),
        flows=("1", "2"),
        indicators=("VALUE_IN_EUROS", "QUANTITY_IN_100KG", "SUPPLEMENTARY_QUANTITY"),
        start="2024-01",
        end="2024-12",
    )
    assert client.route(query) == Route.CHUNKED
    create_batch(client, store, [query], "live", NOW)
    started = time.monotonic()
    batch = run_batch(client, store, "live")
    seconds = time.monotonic() - started
    print(f"{seconds:.0f} seconds")
    assert seconds < settings.eurostat.async_timeout_seconds
    print(batch.status, len(batch.chunks), "chunks", batch.rows, "rows")
    assert batch.status == Status.COMPLETE
    assert raw(store, "live").height == batch.rows
