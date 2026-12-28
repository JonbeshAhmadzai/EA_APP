"""HTTP client for Comext: polite, retrying, and able to handle requests of any size."""

import contextlib
import random
import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from enum import StrEnum
from types import TracebackType
from typing import Self

import httpx
import polars as pl

from comext_pipeline.eurostat.errors import (
    EurostatCancelled,
    EurostatRequestError,
    EurostatSchemaError,
    EurostatUnavailable,
)
from comext_pipeline.eurostat.parse import OBSERVATION_SCHEMA, is_xml, parse_csv, xml_values
from comext_pipeline.eurostat.query import Query
from comext_pipeline.settings import EurostatSettings

RETRY_STATUS = frozenset({429, 500, 502, 503, 504})
MAX_RETRY_AFTER_SECONDS = 120.0


class Route(StrEnum):
    SYNC = "sync"
    ASYNC = "async"
    CHUNKED = "chunked"


class EurostatClient:
    """Thread-safe. At most ``max_concurrent_requests`` HTTP requests run at any moment."""

    def __init__(
        self,
        settings: EurostatSettings,
        *,
        transport: httpx.BaseTransport | None = None,
        sleep: Callable[[float], object] | None = None,
    ) -> None:
        self._settings = settings
        self._cancelled = threading.Event()
        # Waiting on the event, not the clock, lets cancel() end a long wait at once.
        self._wait = sleep or self._cancelled.wait
        self._slots = threading.BoundedSemaphore(settings.max_concurrent_requests)
        self._http = httpx.Client(
            headers={"User-Agent": settings.user_agent},
            timeout=settings.timeout_seconds,
            transport=transport,
        )

    def __enter__(self) -> Self:
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        self._http.close()

    def cancel(self) -> None:
        """Stop for good: waiting calls raise ``EurostatCancelled``, and no new request starts."""
        self._cancelled.set()

    def _sleep(self, seconds: float) -> None:
        self._wait(seconds)
        self._raise_if_cancelled()

    def _raise_if_cancelled(self) -> None:
        if self._cancelled.is_set():
            raise EurostatCancelled("The client was stopped")

    @property
    def dataset(self) -> str:
        return self._settings.dataset

    @property
    def max_concurrent_requests(self) -> int:
        return self._settings.max_concurrent_requests

    def plan(self, query: Query) -> list[Query]:
        """Split a query into chunks that Eurostat accepts."""
        return list(query.split(self._settings.async_max_cells, self._settings.partner_count))

    def route(self, query: Query) -> Route:
        """The route we expect. Eurostat decides, and may answer an async request from its cache."""
        cells = query.cells(self._settings.partner_count)
        if cells <= self._settings.sync_max_cells:
            return Route.SYNC
        return Route.ASYNC if cells <= self._settings.async_max_cells else Route.CHUNKED

    def fetch(self, query: Query) -> pl.DataFrame:
        """Fetch a query of any size, split into chunks when it is over Eurostat's limit."""
        with ThreadPoolExecutor(self._settings.max_concurrent_requests) as pool:
            frames = list(pool.map(self.fetch_chunk, self.plan(query)))
        return pl.concat([OBSERVATION_SCHEMA.to_frame(), *frames])

    def fetch_chunk(self, query: Query) -> pl.DataFrame:
        """Fetch one query that is within Eurostat's limit."""
        body = self.get(query.path(self._settings.dataset))
        if is_xml(body):
            body = self._wait_for_job(body)
        return parse_csv(body)

    def get(self, path: str) -> bytes:
        """GET a path below the base URL. Retries temporary failures."""
        problem = ""
        retry_after: str | None = None
        for attempt in range(self._settings.max_attempts):
            if attempt:
                self._sleep(self._delay(attempt, retry_after))
            retry_after = None
            try:
                with self._slots:
                    self._raise_if_cancelled()
                    response = self._http.get(self._settings.base_url + path)
            except httpx.TransportError as error:
                problem = repr(error)
                continue
            if response.is_success:
                return response.content
            if response.status_code not in RETRY_STATUS:
                raise EurostatRequestError(_describe(response))
            problem = f"HTTP {response.status_code}"
            retry_after = response.headers.get("Retry-After")
        raise EurostatUnavailable(
            f"No answer after {self._settings.max_attempts} attempts ({problem}): {path[:200]}"
        )

    def _delay(self, attempt: int, retry_after: str | None) -> float:
        backoff = self._settings.backoff_seconds * 2.0 ** (attempt - 1)
        delay = backoff * random.uniform(1, 1.5)  # noqa: S311 - jitter, not security
        if retry_after and retry_after.isdigit():
            delay = max(delay, min(float(retry_after), MAX_RETRY_AFTER_SECONDS))
        return delay

    def _wait_for_job(self, body: bytes) -> bytes:
        """Follow an asynchronous job until its data is ready, then download it."""
        job = xml_values(body).get("id")
        if not job:
            raise EurostatSchemaError(f"Expected data or a job number, got {body[:200]!r}")
        waited = 0.0
        while waited < self._settings.async_timeout_seconds:
            values = xml_values(self.get(f"/1.0/async/status/{job}"))
            status = values.get("status")
            if status == "AVAILABLE":
                return self.get(f"/1.0/async/data/{job}")
            if status not in {"SUBMITTED", "PROCESSING"}:
                raise EurostatUnavailable(f"Job {job} ended with status {status}")
            self._sleep(self._settings.async_poll_seconds)
            waited += self._settings.async_poll_seconds
        raise EurostatUnavailable(f"Job {job} was not ready after {waited:.0f} seconds")


def _describe(response: httpx.Response) -> str:
    detail = response.text[:300]
    if is_xml(response.content):
        with contextlib.suppress(EurostatSchemaError):  # An HTML error page: keep the raw text.
            detail = xml_values(response.content).get("faultstring", detail)
    return f"HTTP {response.status_code}: {detail}"
