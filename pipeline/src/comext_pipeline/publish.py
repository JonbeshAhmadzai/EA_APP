"""Publish facts as the shared base: Parquet files, and a manifest that lists them.

Files are named after their content and never changed. The manifest is replaced last, in one step,
so a publish that stops halfway leaves the previous base complete.
"""

import hashlib
import io
from collections.abc import Iterable, Sequence
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Literal

import httpx
import polars as pl
from pydantic import BaseModel, ConfigDict, ValidationError

from comext_pipeline.extract import BatchStore
from comext_pipeline.settings import Month, StorageSettings

SCHEMA_VERSION = 1
BASE = f"base/v{SCHEMA_VERSION}"
DIMENSIONS = ("products", "geo", "divisions")
SORT = ("reporter", "product_cn8", "partner", "period", "flow")
# Small enough that a query for one reporter skips most of a file.
ROW_GROUP = 50_000
MB = 1_000_000


class PublishError(Exception):
    """The base can't be published, or doesn't match its manifest."""


class BaseFile(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    path: str
    rows: int
    bytes: int
    sha256: str


class FactFile(BaseFile):
    hs2: str
    year: int


class Manifest(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    schema_version: int = SCHEMA_VERSION
    dataset: str
    data_from: Month
    data_as_of: Month
    built_at: datetime
    eurostat_extracted_at: datetime
    golden_check: Literal["pass", "not run"]
    facts: tuple[FactFile, ...]
    dimensions: dict[str, BaseFile]

    @property
    def files(self) -> tuple[BaseFile, ...]:
        return (*self.facts, *self.dimensions.values())

    @property
    def bytes(self) -> int:
        return sum(file.bytes for file in self.files)

    def summary(self) -> str:
        rows = sum(file.rows for file in self.facts)
        return (
            f"{self.data_from} to {self.data_as_of}: {rows} rows in {len(self.files)} files, "
            f"{self.bytes / MB:.1f} MB"
        )


def publish(
    storage: StorageSettings, store: BatchStore, reference: Path, batch_ids: Sequence[str]
) -> Manifest:
    """Add batches to the local base. Each month in a batch replaces that month in the base."""
    base = store.root / "site" / BASE
    old = _read_local(base)
    if old:
        verify(str(base))
    batches = sorted((store.load(b) for b in batch_ids), key=lambda batch: batch.created_at)
    facts = {(file.hs2, file.year): file for file in old.facts} if old else {}
    for batch in batches:
        path = store.facts_path(batch.batch_id)
        if not path.exists():
            raise PublishError(f"{batch.batch_id} has no checked facts. Run transform first")
        new = pl.scan_parquet(path)
        months = new.select(pl.col("period").unique()).collect()["period"].to_list()
        for hs2, year in _partitions(new):
            rows = new.filter(pl.col("hs2") == hs2, pl.col("period").dt.year() == year).collect()
            if (hs2, year) in facts:
                kept = pl.read_parquet(base / facts[hs2, year].path, hive_partitioning=False)
                rows = pl.concat([kept.filter(~pl.col("period").is_in(months)), rows])
            folder = f"fact_trade/hs2={hs2}/year={year}"
            written = _write(base, folder, "part", rows.sort(SORT), storage)
            facts[hs2, year] = FactFile(**written.model_dump(), hs2=hs2, year=year)
    ordered = tuple(facts[key] for key in sorted(facts))
    _verify_files(str(base), ordered)
    first, last = _require_all_months(base, ordered)
    extracted = max(batch.created_at for batch in batches)
    manifest = Manifest(
        dataset=batches[0].dataset,
        data_from=f"{first:%Y-%m}",
        data_as_of=f"{last:%Y-%m}",
        built_at=datetime.now(UTC),
        eurostat_extracted_at=max(extracted, old.eurostat_extracted_at) if old else extracted,
        golden_check="not run",
        facts=ordered,
        dimensions={
            name: _write(
                base, "dims", name, pl.read_parquet(reference / f"{name}.parquet"), storage
            )
            for name in DIMENSIONS
        },
    )
    _check_size(manifest, old, storage)
    _verify_files(str(base), manifest.dimensions.values())
    _switch(base, manifest)
    _remove_unused(base, manifest, old)
    return manifest


def verify(base: str) -> Manifest:
    """Read every file of a local or hosted base, and compare it with the manifest."""
    try:
        manifest = Manifest.model_validate_json(_read(base, "manifest.json"))
    except ValidationError as error:
        raise PublishError(f"The manifest in {base} is not valid: {error}") from error
    _verify_files(base, manifest.files)
    return manifest


def _verify_files(base: str, files: Iterable[BaseFile]) -> None:
    for file in files:
        content = _read(base, file.path)
        if hashlib.sha256(content).hexdigest() != file.sha256:
            raise PublishError(f"{file.path} doesn't match its checksum in the manifest")
        rows = pl.read_parquet(io.BytesIO(content)).height
        if rows != file.rows:
            raise PublishError(f"{file.path} has {rows} rows, the manifest says {file.rows}")


def _read(base: str, path: str) -> bytes:
    try:
        if base.startswith(("https://", "http://")):
            return httpx.get(f"{base.rstrip('/')}/{path}", timeout=60).raise_for_status().content
        return (Path(base) / path).read_bytes()
    except (OSError, httpx.HTTPError) as error:
        raise PublishError(f"Can't read {path} in {base}: {error}") from error


def _read_local(base: Path) -> Manifest | None:
    path = base / "manifest.json"
    return Manifest.model_validate_json(path.read_bytes()) if path.exists() else None


def _partitions(facts: pl.LazyFrame) -> list[tuple[str, int]]:
    keys = facts.select("hs2", year=pl.col("period").dt.year()).unique().collect()
    return sorted(keys.iter_rows())


def _write(
    base: Path, folder: str, name: str, table: pl.DataFrame, storage: StorageSettings
) -> BaseFile:
    """Write a table under a name made from its content, so other content never replaces it."""
    buffer = io.BytesIO()
    table.write_parquet(buffer, compression="zstd", row_group_size=ROW_GROUP)
    content = buffer.getvalue()
    if len(content) > storage.max_file_mb * MB:
        raise PublishError(f"{folder}/{name} would be {len(content) / MB:.0f} MB, over the limit")
    digest = hashlib.sha256(content).hexdigest()
    path = f"{folder}/{name}-{digest[:16]}.parquet"
    _write_atomic(base / path, content)
    return BaseFile(path=path, rows=table.height, bytes=len(content), sha256=digest)


def _write_atomic(path: Path, content: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".tmp")
    temporary.write_bytes(content)
    temporary.replace(path)


def _require_all_months(base: Path, facts: Sequence[FactFile]) -> tuple[date, date]:
    """First and last month. Raises if any product group lacks a month in between."""
    found = {
        hs2: set(
            pl.scan_parquet(
                [base / file.path for file in facts if file.hs2 == hs2], hive_partitioning=False
            )
            .select(pl.col("period").unique())
            .collect()["period"]
        )
        for hs2 in {file.hs2 for file in facts}
    }
    every = set().union(*found.values())
    first, last = min(every), max(every)
    expected = set(pl.date_range(first, last, "1mo", eager=True))
    for hs2, months in sorted(found.items()):
        if missing := sorted(expected - months):
            raise PublishError(f"hs2={hs2} has no data for {[f'{m:%Y-%m}' for m in missing]}")
    return first, last


def _check_size(manifest: Manifest, old: Manifest | None, storage: StorageSettings) -> None:
    """The site also keeps the previous files, so both count."""
    files = {file.path: file.bytes for file in manifest.files}
    if old:
        files |= {file.path: file.bytes for file in old.files}
    share = sum(files.values()) / (storage.limit_mb * MB)
    text = f"The base would use {share:.0%} of the {storage.limit_mb} MB limit"
    if share >= storage.block_share:
        raise PublishError(text)
    if share >= storage.warn_share:
        print(f"Warning: {text}")


def _switch(base: Path, manifest: Manifest) -> None:
    _write_atomic(base / "manifest.json", manifest.model_dump_json(indent=1).encode())


def _remove_unused(base: Path, manifest: Manifest, old: Manifest | None) -> None:
    """Keep the previous files, for pages that were opened before the switch."""
    keep = {"manifest.json", *(file.path for file in manifest.files)}
    if old:
        keep |= {file.path for file in old.files}
    for path in base.rglob("*"):
        if path.is_file() and path.relative_to(base).as_posix() not in keep:
            path.unlink()
