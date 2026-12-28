"""Publish facts as the shared base: Parquet files, and a manifest that lists them.

Files are named after their content and never changed. The manifest is replaced last, in one step,
so a publish that stops halfway leaves the previous base complete.
"""

import hashlib
import io
from collections import Counter
from collections.abc import Iterable, Sequence
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Literal

import httpx
import polars as pl
from pydantic import BaseModel, ConfigDict, ValidationError

from comext_pipeline.extract import BatchStore
from comext_pipeline.golden import GoldenValue, check_golden_facts
from comext_pipeline.settings import Month, ScopeSettings, Settings, StorageSettings
from comext_pipeline.transform import KEYS, MEASURES

BASE = "base/v1"
# How many publications the manifest remembers. A complete backfill is one for each year.
HISTORY = 36
DIMENSIONS = ("products", "geo", "divisions")
HS2 = {"26", "28", "76", "87"}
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


class Revision(BaseModel):
    """How many rows of a month differ from the version before."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    month: Month
    added: int
    removed: int
    changed: int


class Refresh(BaseModel):
    """One publication: the months that were downloaded, and what Eurostat had corrected in them."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    at: datetime
    first: Month
    last: Month
    data_as_of: Month
    revised: tuple[Revision, ...] = ()


class Manifest(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    schema_version: Literal[1] = 1
    dataset: Literal["DS-045409"]
    data_from: Month
    data_as_of: Month
    built_at: datetime
    eurostat_extracted_at: datetime
    # When each month was extracted, so that older figures can't replace newer ones.
    months_extracted_at: dict[Month, datetime]
    golden_check: Literal["pass", "not run"]
    facts: tuple[FactFile, ...]
    dimensions: dict[str, BaseFile]
    # The newest is last.
    history: tuple[Refresh, ...] = ()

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
    settings: Settings,
    store: BatchStore,
    reference: Path,
    batch_ids: Sequence[str],
    golden: Sequence[GoldenValue],
) -> Manifest:
    """Add batches to the local base. Each month in a batch replaces that month in the base."""
    storage = settings.storage
    base = store.root / "site" / BASE
    old = verify(str(base)) if (base / "manifest.json").exists() else None
    batches = sorted((store.load(b) for b in batch_ids), key=lambda batch: batch.created_at)
    facts = {(file.hs2, file.year): file for file in old.facts} if old else {}
    extracted: dict[Month, datetime] = {}
    before = dict(facts)
    for batch in batches:
        path = store.facts_path(batch.batch_id)
        if not path.exists():
            raise PublishError(f"{batch.batch_id} has no checked facts. Run transform first")
        new = pl.scan_parquet(path)
        months = new.select(pl.col("period").unique()).collect()["period"].to_list()
        extracted |= {f"{month:%Y-%m}": batch.created_at for month in months}
        for hs2, year in _partitions(new):
            rows = new.filter(pl.col("hs2") == hs2, pl.col("period").dt.year() == year).collect()
            if (hs2, year) in facts:
                kept = pl.read_parquet(base / facts[hs2, year].path, hive_partitioning=False)
                rows = pl.concat([kept.filter(~pl.col("period").is_in(months)), rows])
            folder = f"fact_trade/hs2={hs2}/year={year}"
            written = _write(base, folder, "part", rows.sort(SORT), storage)
            facts[hs2, year] = FactFile(**written.model_dump(), hs2=hs2, year=year)
    first, last = min(extracted), max(extracted)
    if old:
        _require_not_older(extracted, old.months_extracted_at)
        extracted = old.months_extracted_at | extracted
    now = datetime.now(UTC)
    refresh = Refresh(
        at=now,
        first=first,
        last=last,
        data_as_of=max(extracted),
        revised=_revisions(base, before, facts, set(old.months_extracted_at) if old else set()),
    )
    manifest = Manifest(
        dataset="DS-045409",
        data_from=min(extracted),
        data_as_of=max(extracted),
        built_at=now,
        eurostat_extracted_at=max(extracted.values()),
        months_extracted_at=dict(sorted(extracted.items())),
        golden_check="pass" if golden else "not run",
        facts=tuple(facts[key] for key in sorted(facts)),
        dimensions={
            name: _write(base, "dims", name, table, storage)
            for name, table in _dimensions(base, reference, facts.values()).items()
        },
        history=(*_history(old), refresh)[-HISTORY:],
    )
    _check_size(manifest, old, storage)
    _verify_files(str(base), manifest)
    _require_golden(base, manifest, settings.scope, golden)
    _switch(base, manifest)
    _remove_unused(base, manifest)
    return manifest


def _history(old: Manifest | None) -> tuple[Refresh, ...]:
    if old is None or old.history:
        return old.history if old else ()
    # Published before there was a history.
    return (
        Refresh(
            at=old.built_at, first=old.data_from, last=old.data_as_of, data_as_of=old.data_as_of
        ),
    )


def _dimensions(base: Path, reference: Path, facts: Iterable[FactFile]) -> dict[str, pl.DataFrame]:
    tables = {name: pl.read_parquet(reference / f"{name}.parquet") for name in DIMENSIONS}
    parts = [_read_table(str(base), file).select("partner", "period").unique() for file in facts]
    return tables | {"geo": add_months_as_partner(tables["geo"], pl.concat(parts))}


def add_months_as_partner(geo: pl.DataFrame, facts: pl.DataFrame) -> pl.DataFrame:
    """Add the first and last month with trade. Both stay empty for countries without any."""
    months = facts.group_by(code="partner").agg(
        first_month=pl.col("period").min(), last_month=pl.col("period").max()
    )
    return geo.join(months, on="code", how="left").sort("code")


def _revisions(
    base: Path,
    old: dict[tuple[str, int], FactFile],
    new: dict[tuple[str, int], FactFile],
    months: set[Month],
) -> tuple[Revision, ...]:
    """Compare each replaced file with the one before, for the months that both have."""
    counts: dict[str, Counter[str]] = {}
    columns = [*KEYS, *MEASURES]
    for key, file in new.items():
        if key not in old or old[key].path == file.path:
            continue
        before, after = (
            _read_table(str(base), one)
            .select(columns)
            .filter(pl.col("period").dt.to_string("%Y-%m").is_in(list(months)))
            for one in (old[key], file)
        )
        both = before.with_columns(was=True).join(
            after.with_columns(present=True), on=KEYS, how="full", coalesce=True
        )
        kinds = both.select(
            pl.col("period").dt.to_string("%Y-%m"),
            kind=pl.when(pl.col("was").is_null())
            .then(pl.lit("added"))
            .when(pl.col("present").is_null())
            .then(pl.lit("removed"))
            .when(pl.any_horizontal(pl.col(m).ne_missing(pl.col(f"{m}_right")) for m in MEASURES))
            .then(pl.lit("changed")),
        ).drop_nulls()
        for month, kind in kinds.iter_rows():
            counts.setdefault(month, Counter())[kind] += 1
    return tuple(
        Revision(month=month, added=n["added"], removed=n["removed"], changed=n["changed"])
        for month, n in sorted(counts.items())
    )


def verify(base: str) -> Manifest:
    """Read every file of a local or hosted base, and compare it with the manifest."""
    try:
        manifest = Manifest.model_validate_json(_read(base, "manifest.json"))
    except ValidationError as error:
        raise PublishError(f"The manifest in {base} is not valid: {error}") from error
    _verify_files(base, manifest)
    return manifest


def _verify_files(base: str, manifest: Manifest) -> None:
    """Raise unless the files are complete, undamaged and as the manifest describes them."""
    if set(manifest.dimensions) != set(DIMENSIONS):
        raise PublishError(f"The manifest lists the dimensions {sorted(manifest.dimensions)}")
    for name, dimension in manifest.dimensions.items():
        if not dimension.path.startswith(f"dims/{name}-"):
            raise PublishError(f"The manifest says that {name} is in {dimension.path}")
    dimensions = {name: _read_table(base, file) for name, file in manifest.dimensions.items()}
    months: dict[str, set[date]] = {}
    divisions = []
    for file in manifest.facts:
        rows = _read_table(base, file)
        found = _partitions(rows.lazy())
        if found != [(file.hs2, file.year)]:
            raise PublishError(f"{file.path} contains {found}, not what the manifest says")
        periods = set(rows["period"])
        if repeated := periods & months.setdefault(file.hs2, set()):
            raise PublishError(f"{file.path} repeats {_names(repeated)}")
        months[file.hs2] |= periods
        divisions.append(rows.select("product_cn8", "division").unique())
    _require_all_months(months, manifest)
    _require_same_divisions(pl.concat(divisions).unique(), dimensions["products"])


def _read_table(base: str, file: BaseFile) -> pl.DataFrame:
    content = _read(base, file.path)
    if hashlib.sha256(content).hexdigest() != file.sha256:
        raise PublishError(f"{file.path} doesn't match its checksum in the manifest")
    table = pl.read_parquet(io.BytesIO(content))
    if (table.height, len(content)) != (file.rows, file.bytes):
        raise PublishError(
            f"{file.path} has {table.height} rows and {len(content)} bytes, "
            f"the manifest says {file.rows} and {file.bytes}"
        )
    return table


def _require_all_months(months: dict[str, set[date]], manifest: Manifest) -> None:
    """Every product group must have every month the manifest promises, and no others."""
    first, last = (
        datetime.strptime(month, "%Y-%m").date()
        for month in (manifest.data_from, manifest.data_as_of)
    )
    expected = set(pl.date_range(first, last, "1mo", eager=True))
    if set(months) != HS2:
        raise PublishError(f"The manifest lists facts for hs2 {sorted(months)}, not {sorted(HS2)}")
    for hs2, found in sorted(months.items()):
        if missing := expected - found:
            raise PublishError(f"hs2={hs2} has no data for {_names(missing)}")
        if extra := found - expected:
            raise PublishError(f"hs2={hs2} has {_names(extra)}, outside the manifest's months")
    if set(manifest.months_extracted_at) != set(_names(expected)):
        raise PublishError("months_extracted_at doesn't list the same months as the facts")


def _require_same_divisions(used: pl.DataFrame, products: pl.DataFrame) -> None:
    """The division is in the facts and in the product table. Both must agree."""
    wrong = used.join(
        products.select("division", product_cn8="code"),
        on=["product_cn8", "division"],
        how="anti",
    )
    if not wrong.is_empty():
        codes = wrong["product_cn8"].unique().sort().head(5).to_list()
        raise PublishError(
            f"Facts and products have different divisions, for example for {codes}. "
            "Run transform for every batch, then publish all of them in one command"
        )


def _require_not_older(new: dict[Month, datetime], old: dict[Month, datetime]) -> None:
    if older := sorted(month for month in new if month in old and new[month] < old[month]):
        raise PublishError(f"The base has newer figures for {older}. Publish the newer batch too")


def _require_golden(
    base: Path, manifest: Manifest, scope: ScopeSettings, golden: Sequence[GoldenValue]
) -> None:
    """Compare the new files with figures that were taken from another source."""
    geo = pl.read_parquet(base / manifest.dimensions["geo"].path)
    paths = {(file.hs2, file.year): base / file.path for file in manifest.facts}
    wrong = []
    for value in golden:
        path = paths.get((value.product[:2], int(value.period[:4])))
        if path is None:
            raise PublishError(f"The base has no {value.period}, needed for a golden value")
        facts = pl.read_parquet(path, hive_partitioning=False)
        try:
            result = check_golden_facts(facts, geo, scope, value)
        except ValueError as error:
            raise PublishError(f"A golden value can't be checked: {error}") from error
        if not result.matches:
            wrong.append(
                f"  {value.product} {value.reporter} {value.partner} {value.flow} {value.period} "
                f"{value.indicator}: golden {value.value}, base {result.actual}"
            )
    if wrong:
        raise PublishError("\n".join([f"{len(wrong)} golden values don't match:", *wrong]))


def _names(months: Iterable[date]) -> list[str]:
    return [f"{month:%Y-%m}" for month in sorted(months)]


def _read(base: str, path: str) -> bytes:
    try:
        if base.startswith(("https://", "http://")):
            return httpx.get(f"{base.rstrip('/')}/{path}", timeout=60).raise_for_status().content
        return (Path(base) / path).read_bytes()
    except (OSError, httpx.HTTPError) as error:
        raise PublishError(f"Can't read {path} in {base}: {error}") from error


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


def _check_size(manifest: Manifest, old: Manifest | None, storage: StorageSettings) -> None:
    """The deployed site also keeps the previous files, so both count."""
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


def _remove_unused(base: Path, manifest: Manifest) -> None:
    """The deploy script keeps the files that the live site still uses."""
    keep = {"manifest.json", *(file.path for file in manifest.files)}
    for path in base.rglob("*"):
        if path.is_file() and path.relative_to(base).as_posix() not in keep:
            path.unlink()
