"""Download a batch from Comext in chunks, keeping finished chunks so a batch can be resumed.

A batch folder holds ``batch.json`` (what was asked, and the state of every chunk) and one Parquet
file per finished chunk. When all chunks are complete they become one raw file.
"""

import threading
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from enum import StrEnum
from pathlib import Path

import polars as pl
from pydantic import BaseModel, ConfigDict

from comext_pipeline.eurostat import (
    EurostatClient,
    EurostatError,
    EurostatUnavailable,
    Query,
    Route,
)
from comext_pipeline.eurostat.parse import OBSERVATION_SCHEMA

# If this many chunks fail, Eurostat is probably down: stop asking, and let the batch be resumed.
MAX_FAILED_CHUNKS = 3


class Status(StrEnum):
    PENDING = "pending"
    FAILED = "failed"
    PARTIAL = "partial"
    COMPLETE = "complete"


class ExtractError(Exception):
    """A batch is inconsistent."""


class Chunk(BaseModel):
    model_config = ConfigDict(validate_assignment=True)

    query: Query
    route: Route
    status: Status = Status.PENDING
    rows: int | None = None
    error: str | None = None


class Batch(BaseModel):
    model_config = ConfigDict(validate_assignment=True)

    batch_id: str
    dataset: str
    created_at: datetime
    status: Status = Status.PENDING
    chunks: list[Chunk]

    @property
    def rows(self) -> int:
        return sum(chunk.rows or 0 for chunk in self.chunks)


class BatchStore:
    """Batches in progress and raw files, below one folder."""

    def __init__(self, root: Path) -> None:
        self.root = root

    def folder(self, batch_id: str) -> Path:
        return self.root / "batches" / batch_id

    def chunk_path(self, batch_id: str, index: int) -> Path:
        return self.folder(batch_id) / f"chunk-{index:04d}.parquet"

    def raw_path(self, batch: Batch) -> Path:
        created = batch.created_at
        return (
            self.root
            / "raw"
            / batch.dataset.lower()
            / f"{created:%Y}"
            / f"{created:%m}"
            / f"{batch.batch_id}.parquet"
        )

    def save(self, batch: Batch) -> None:
        path = self.folder(batch.batch_id) / "batch.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".tmp")
        temporary.write_text(batch.model_dump_json(indent=1), encoding="utf-8")
        temporary.replace(path)

    def load(self, batch_id: str) -> Batch:
        path = self.folder(batch_id) / "batch.json"
        if not path.exists():
            raise ExtractError(f"There is no batch {batch_id} in {self.root}")
        return Batch.model_validate_json(path.read_text(encoding="utf-8"))

    def save_chunk(self, batch_id: str, index: int, frame: pl.DataFrame) -> None:
        path = self.chunk_path(batch_id, index)
        temporary = path.with_suffix(".tmp")
        frame.write_parquet(temporary)
        temporary.replace(path)


class _Breaker:
    """Tells the download threads to stop asking. Counts failures as they happen."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._failures = 0
        self.is_open = False

    def record(self, error: BaseException) -> None:
        with self._lock:
            self._failures += 1
            # Only an outage is worth another try. A rejected request won't fix itself.
            if self._failures >= MAX_FAILED_CHUNKS or not isinstance(error, EurostatUnavailable):
                self.is_open = True


def create_batch(
    client: EurostatClient,
    store: BatchStore,
    queries: Iterable[Query],
    batch_id: str,
    now: datetime,
) -> Batch:
    """Plan a batch without downloading anything."""
    if store.folder(batch_id).exists():
        raise ExtractError(f"Batch {batch_id} already exists: resume it, or use another id")
    chunks = [
        Chunk(query=part, route=client.route(part))
        for query in queries
        for part in client.plan(query)
    ]
    batch = Batch(batch_id=batch_id, dataset=client.dataset, created_at=now, chunks=chunks)
    store.save(batch)
    return batch


def run_batch(client: EurostatClient, store: BatchStore, batch_id: str) -> Batch:
    """Download every chunk that isn't complete. Safe to call again after a failure."""
    batch = store.load(batch_id)
    if batch.status == Status.COMPLETE:
        return batch
    breaker = _Breaker()

    def download(index: int) -> int | None:
        if breaker.is_open:
            return None
        try:
            frame = client.fetch_chunk(batch.chunks[index].query)
        except BaseException as error:
            breaker.record(error)
            raise
        store.save_chunk(batch_id, index, frame)
        return frame.height

    todo = [i for i, chunk in enumerate(batch.chunks) if chunk.status != Status.COMPLETE]
    with ThreadPoolExecutor(client.max_concurrent_requests) as pool:
        tasks = {pool.submit(download, index): index for index in todo}
        for task in as_completed(tasks):
            chunk = batch.chunks[tasks[task]]
            try:
                rows = task.result()
            except EurostatError as error:
                chunk.status, chunk.error = Status.FAILED, f"{type(error).__name__}: {error}"
            else:
                if rows is not None:
                    chunk.status, chunk.rows, chunk.error = Status.COMPLETE, rows, None
            batch.status = Status.PARTIAL
            store.save(batch)

    if all(chunk.status == Status.COMPLETE for chunk in batch.chunks):
        _write_raw(store, batch)
        batch.status = Status.COMPLETE
        store.save(batch)
        for index in range(len(batch.chunks)):
            store.chunk_path(batch_id, index).unlink(missing_ok=True)
    return batch


def _write_raw(store: BatchStore, batch: Batch) -> None:
    """Join the chunks into the raw file, and check that no row was lost or repeated."""
    target = store.raw_path(batch)
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(".tmp")
    parts = [store.chunk_path(batch.batch_id, i) for i in range(len(batch.chunks))]
    pl.scan_parquet(parts, schema=OBSERVATION_SCHEMA).sink_parquet(temporary)
    key = ["period", "reporter", "partner", "product", "flow", "indicator"]
    raw = pl.scan_parquet(temporary)
    rows, unique = raw.select(pl.len(), pl.struct(key).n_unique().alias("unique")).collect().row(0)
    if rows != batch.rows or unique != rows:
        raise ExtractError(
            f"Raw file of {batch.batch_id}: {rows} rows, {unique} unique, expected {batch.rows}"
        )
    temporary.replace(target)
