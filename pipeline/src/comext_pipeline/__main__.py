"""Command-line entry point: ``python -m comext_pipeline``."""

import argparse
import re
import sys
import time
from collections import Counter
from collections.abc import Callable, Sequence
from datetime import UTC, date, datetime
from pathlib import Path

import polars as pl

from comext_pipeline import __version__
from comext_pipeline.eurostat import EurostatClient, EurostatError, EurostatUnavailable, Query
from comext_pipeline.extract import (
    Batch,
    BatchStore,
    ExtractError,
    Status,
    create_batch,
    run_batch,
)
from comext_pipeline.golden import GoldenValue, load_golden
from comext_pipeline.publish import BASE, Manifest, PublishError, publish, verify
from comext_pipeline.quality import (
    FACT_TABLE,
    RAW_TABLE,
    QualityError,
    check_members,
    check_partners,
    check_products,
    require_complete,
    require_match,
    validate,
)
from comext_pipeline.reference import ReferenceDataError, fetch_reference, write_reference
from comext_pipeline.refresh import RefreshError, batches, first_month, latest_complete_month
from comext_pipeline.settings import Settings, load_settings
from comext_pipeline.transform import TransformError, to_facts
from comext_pipeline.units import INDICATORS

DATA = Path("data")
FAILURES = (ExtractError, QualityError, TransformError, PublishError)


def month(value: str) -> str:
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", value):
        raise argparse.ArgumentTypeError(f"{value!r} is not a month like 2025-01")
    return value


def refresh_reference(settings: Settings, folder: Path) -> None:
    with EurostatClient(settings.eurostat) as client:
        tables = fetch_reference(client, settings)
    write_reference(tables, folder)
    for name, table in tables.items():
        print(f"{folder / name}.parquet: {table.height} rows")


def full_scope_queries(settings: Settings, reference: Path, start: str, end: str) -> list[Query]:
    """Everything in scope: all partners and indicators, HS2 to CN8.

    One query per reporter and flow, so that each request covers as many months as the cell limit
    allows. Eurostat's waiting time depends little on the number of months (docs/VALIDATION.md).
    """
    products = pl.read_parquet(reference / "products.parquet")
    return [
        Query(
            reporters=(reporter,),
            products=tuple(products["code"]),
            flows=(flow,),
            indicators=tuple(i.comext_code for i in INDICATORS.values()),
            start=start,
            end=end,
        )
        for reporter in settings.scope.reporters
        for flow in settings.scope.flows.values()
    ]


def build_facts(settings: Settings, store: BatchStore, reference: Path, batch_id: str) -> Path:
    """Transform a complete batch, and write its facts only if every check passes.

    Works through one month at a time, because a year of raw data doesn't fit in memory twice.
    """
    batch = store.load(batch_id)
    if batch.status != Status.COMPLETE:
        raise TransformError(f"Batch {batch_id} is {batch.status}. Finish it with: resume")
    raw = pl.scan_parquet(store.raw_path(batch))
    products = pl.read_parquet(reference / "products.parquet")
    geo = pl.read_parquet(reference / "geo.parquet")
    first = date.fromisoformat(min(chunk.query.start for chunk in batch.chunks) + "-01")
    last = date.fromisoformat(max(chunk.query.end for chunk in batch.chunks) + "-01")
    months = pl.date_range(first, last, "1mo", eager=True).to_list()
    if outside := raw.filter(~pl.col("period").is_in(months)).select(pl.len()).collect().item():
        raise TransformError(f"{outside} raw rows are outside {first:%Y-%m} to {last:%Y-%m}")
    totals: Counter[str] = Counter()
    parts = []
    for period in months:
        facts, matched = check_month(
            settings, raw.filter(pl.col("period") == period).collect(), products, geo, period
        )
        parts.append(facts)
        totals.update(matched)
    for name, count in totals.items():
        print(f"{name}: {count} totals match")
    facts = pl.concat(parts)
    path = store.facts_path(batch_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    facts.write_parquet(temporary)
    temporary.replace(path)
    print(f"{path}: {facts.height} rows")
    return path


def check_month(
    settings: Settings, raw: pl.DataFrame, products: pl.DataFrame, geo: pl.DataFrame, period: date
) -> tuple[pl.DataFrame, dict[str, int]]:
    """The checked facts of one month, and how many totals matched in each check."""
    validate(RAW_TABLE, raw, "raw")
    facts = to_facts(raw, products, geo)
    validate(FACT_TABLE, facts, "fact")
    require_complete(facts, geo, [period], settings.scope.product_prefixes)
    checks = [
        check_products(raw, facts, products),
        check_partners(raw, facts, geo, settings.scope.partner_aggregates),
        check_members(facts),
    ]
    require_match(checks)
    return facts, {check["check"][0]: check.height for check in checks}


def refresh(
    client: EurostatClient,
    settings: Settings,
    store: BatchStore,
    start: str | None,
    golden: Sequence[GoldenValue],
    end: str | None = None,
    sleep: Callable[[float], None] = time.sleep,
) -> Manifest:
    """Download the newest months again, check them and add them to the local base."""
    base = store.root / "site" / BASE
    old = verify(str(base)) if (base / "manifest.json").exists() else None
    reference = store.root / "reference"
    since = old.data_as_of if old else settings.scope.start

    def prepare() -> str:
        write_reference(fetch_reference(client, settings), reference)
        return latest_complete_month(client, settings.scope, since, datetime.now(UTC).date())

    newest = patiently(prepare, settings, sleep)
    months = settings.refresh.months
    first = start or first_month(settings.scope, old.data_as_of if old else None, newest, months)
    last = min(end or newest, newest)
    print(f"Newest complete month: {newest}. Downloading {first} to {last}", flush=True)
    if old and first > last:
        print("There is nothing to download yet")
        return old
    batch_ids = []
    for begin, end in batches(first, last, months):
        now = datetime.now(UTC)
        batch_id = f"{begin}_{end}_{now:%Y%m%dT%H%M%S%f}"
        queries = full_scope_queries(settings, reference, begin, end)
        create_batch(client, store, queries, batch_id, now)
        download(client, store, batch_id, settings, sleep)
        build_facts(settings, store, reference, batch_id)
        batch_ids.append(batch_id)
    return publish(settings, store, reference, batch_ids, golden)


def patiently[Result](
    ask: Callable[[], Result], settings: Settings, sleep: Callable[[float], None]
) -> Result:
    """Ask again after a pause when Eurostat is down."""
    for _ in range(settings.refresh.attempts - 1):
        try:
            return ask()
        except EurostatUnavailable as error:
            print(f"{error}. Trying again in {settings.refresh.pause_seconds:.0f} s", flush=True)
            sleep(settings.refresh.pause_seconds)
    return ask()


def download(
    client: EurostatClient,
    store: BatchStore,
    batch_id: str,
    settings: Settings,
    sleep: Callable[[float], None],
) -> None:
    """Try a batch again after a pause, because nobody watches a scheduled refresh."""
    for attempt in range(settings.refresh.attempts):
        if attempt:
            sleep(settings.refresh.pause_seconds)
        batch = run_batch(client, store, batch_id)
        report(store, batch)
        if batch.status == Status.COMPLETE:
            return
    raise ExtractError(f"Batch {batch_id} is still not complete")


def report(store: BatchStore, batch: Batch) -> int:
    """Print the outcome, and return the exit code."""
    done = sum(chunk.status == Status.COMPLETE for chunk in batch.chunks)
    print(f"Batch {batch.batch_id}: {batch.status}, {done}/{len(batch.chunks)} chunks")
    if batch.status == Status.COMPLETE:
        print(f"{store.raw_path(batch)}: {batch.rows} rows")
        return 0
    for error in sorted({chunk.error for chunk in batch.chunks if chunk.error}):
        print(f"  {error}")
    print(f"Continue with: python -m comext_pipeline resume {batch.batch_id}")
    return 1


def main() -> None:
    parser = argparse.ArgumentParser(prog="comext_pipeline")
    parser.add_argument("--version", action="version", version=__version__)
    parser.add_argument("--data", type=Path, default=DATA, help="working folder")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("reference", help="refresh products, geography and divisions")
    extract = commands.add_parser("extract", help="download the full scope for some months")
    extract.add_argument("start", type=month)
    extract.add_argument("end", type=month)
    resume = commands.add_parser("resume", help="continue an unfinished batch")
    resume.add_argument("batch_id")
    transform = commands.add_parser("transform", help="turn a complete batch into checked facts")
    transform.add_argument("batch_id")
    add = commands.add_parser("publish", help="add checked facts to the shared base")
    add.add_argument("batch_ids", nargs="+")
    check = commands.add_parser("verify", help="check a base against its manifest")
    check.add_argument("base", nargs="?", help="folder or web address, by default the local base")
    again = commands.add_parser(
        "refresh", help="download the newest months again, and publish them"
    )
    again.add_argument("--start", type=month, help="first month, by default 13 months back")
    again.add_argument("--end", type=month, help="last month, by default the newest complete one")
    arguments = parser.parse_args()

    settings = load_settings()
    store = BatchStore(arguments.data)
    reference = arguments.data / "reference"
    if arguments.command == "reference":
        refresh_reference(settings, reference)
        return
    if arguments.command == "refresh":
        started = datetime.now(UTC)
        try:
            with EurostatClient(settings.eurostat) as client:
                manifest = refresh(
                    client, settings, store, arguments.start, load_golden(), arguments.end
                )
        except (*FAILURES, RefreshError, ReferenceDataError, EurostatError) as error:
            sys.exit(str(error))
        print(manifest.summary())
        # Without anything to download, this is still the manifest of the refresh before.
        for change in manifest.history[-1].revised if manifest.built_at >= started else ():
            print(
                f"  {change.month}: {change.changed} rows changed, "
                f"{change.added} added, {change.removed} removed"
            )
        return
    if arguments.command in ("transform", "publish", "verify"):
        try:
            if arguments.command == "transform":
                build_facts(settings, store, reference, arguments.batch_id)
            elif arguments.command == "publish":
                manifest = publish(settings, store, reference, arguments.batch_ids, load_golden())
                print(manifest.summary())
            else:
                print(verify(arguments.base or str(store.root / "site" / BASE)).summary())
        except FAILURES as error:
            sys.exit(str(error))
        return
    with EurostatClient(settings.eurostat) as client:
        if arguments.command == "extract":
            now = datetime.now(UTC)
            batch_id = f"{arguments.start}_{arguments.end}_{now:%Y%m%dT%H%M%S}"
            queries = full_scope_queries(settings, reference, arguments.start, arguments.end)
            create_batch(client, store, queries, batch_id, now)
        else:
            batch_id = arguments.batch_id
        batch = run_batch(client, store, batch_id)
    sys.exit(report(store, batch))


if __name__ == "__main__":
    main()
