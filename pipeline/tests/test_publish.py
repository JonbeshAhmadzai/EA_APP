"""Publishing the shared base: layout, repeatability, interruptions, damage and size limits."""

import re
import threading
from collections.abc import Iterator
from datetime import UTC, date, datetime
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import duckdb
import polars as pl
import pytest

from comext_pipeline import publish as module
from comext_pipeline.extract import Batch, BatchStore, Status
from comext_pipeline.publish import BASE, Manifest, PublishError, publish, verify
from comext_pipeline.settings import Settings, StorageSettings
from comext_pipeline.transform import FACT_SCHEMA

CODES = ("76042100", "87081010", "28182000", "26060000")


class Site:
    def __init__(self, root: Path, storage: StorageSettings) -> None:
        self.store = BatchStore(root)
        self.storage = storage
        self.base = root / "site" / BASE
        self.reference = root / "reference"
        self.reference.mkdir()
        for name in ("products", "geo", "divisions"):
            pl.DataFrame({"code": [name]}).write_parquet(self.reference / f"{name}.parquet")

    def batch(
        self, batch_id: str, months: list[date], value: int = 5, codes: tuple[str, ...] = CODES
    ) -> None:
        """Store a batch with checked facts: one row per month, code and reporter."""
        self.store.save(
            Batch(
                batch_id=batch_id,
                dataset="DS-045409",
                created_at=datetime(2026, 12, int(batch_id[-1]), tzinfo=UTC),
                status=Status.COMPLETE,
                chunks=[],
            )
        )
        rows = [
            {
                "period": month,
                "reporter": reporter,
                "partner": "TR",
                "product_cn8": code,
                "hs6": code[:6],
                "hs4": code[:4],
                "hs2": code[:2],
                "division": "d",
                "flow": "1",
                "value_eur": value,
                "qty_tonnes": 1.5,
                "supp_qty": None,
                "flags": None,
            }
            for month in months
            for reporter in ("FR", "DE")
            for code in codes
        ]
        path = self.store.facts_path(batch_id)
        path.parent.mkdir(exist_ok=True)
        pl.DataFrame(rows, schema=FACT_SCHEMA).write_parquet(path)

    def publish(self, *batch_ids: str) -> Manifest:
        return publish(self.storage, self.store, self.reference, batch_ids)

    def values(self) -> dict[str, int]:
        """What a reader sees: the total per month, through the manifest."""
        manifest = verify(str(self.base))
        files = [str(self.base / file.path) for file in manifest.facts]
        rows = duckdb.execute(
            "SELECT strftime(period, '%Y-%m'), sum(value_eur)::BIGINT FROM read_parquet(?) "
            "GROUP BY 1 ORDER BY 1",
            [files],
        ).fetchall()
        return dict(rows)


@pytest.fixture
def site(tmp_path: Path, settings: Settings) -> Site:
    return Site(tmp_path, settings.storage)


NOVEMBER, DECEMBER, JANUARY = date(2024, 11, 1), date(2024, 12, 1), date(2025, 1, 1)


def test_layout_and_manifest(site: Site) -> None:
    site.batch("b1", [DECEMBER, JANUARY])
    manifest = site.publish("b1")
    assert manifest == verify(str(site.base))
    assert (manifest.data_from, manifest.data_as_of) == ("2024-12", "2025-01")
    assert manifest.golden_check == "not run"
    assert {(file.hs2, file.year) for file in manifest.facts} == {
        (hs2, year) for hs2 in ("26", "28", "76", "87") for year in (2024, 2025)
    }
    for file in manifest.facts:
        assert file.path.startswith(f"fact_trade/hs2={file.hs2}/year={file.year}/part-")
    assert set(manifest.dimensions) == {"products", "geo", "divisions"}
    table = pl.read_parquet(site.base / manifest.facts[0].path, hive_partitioning=False)
    assert table.schema == FACT_SCHEMA
    assert table["reporter"].to_list() == ["DE", "FR"], "sorted by reporter first"


def test_publishing_twice_gives_identical_files(site: Site) -> None:
    site.batch("b1", [NOVEMBER, DECEMBER])
    first = site.publish("b1")
    second = site.publish("b1")
    assert second.files == first.files


def test_a_new_batch_replaces_only_its_own_months(site: Site) -> None:
    site.batch("b1", [NOVEMBER, DECEMBER])
    before = site.publish("b1")
    site.batch("b2", [DECEMBER, JANUARY], value=7)
    after = site.publish("b2")
    assert site.values() == {"2024-11": 40, "2024-12": 56, "2025-01": 56}
    assert after.eurostat_extracted_at > before.eurostat_extracted_at


def test_the_newest_batch_wins_whatever_the_order(site: Site) -> None:
    site.batch("b1", [DECEMBER])
    site.batch("b2", [DECEMBER], value=7)
    site.publish("b2", "b1")
    assert site.values() == {"2024-12": 56}


def test_previous_files_are_kept_once(site: Site) -> None:
    manifests = []
    for day in (1, 2, 3):
        site.batch(f"b{day}", [DECEMBER], value=day)
        manifests.append(site.publish(f"b{day}"))
    present = {p.relative_to(site.base).as_posix() for p in site.base.rglob("*.parquet")}
    assert {file.path for file in manifests[1].files} <= present
    assert not {file.path for file in manifests[0].facts} & present


def count_writes(site: Site, monkeypatch: pytest.MonkeyPatch, stop_at: int | None) -> list[str]:
    """Publish b2, stopping in the middle of the given write. Returns the files written."""
    written: list[str] = []
    real = module._write_atomic

    def write(path: Path, content: bytes) -> None:
        if len(written) + 1 == stop_at:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.with_name(path.name + ".tmp").write_bytes(content[: len(content) // 2])
            raise KeyboardInterrupt
        real(path, content)
        written.append(path.name)

    with monkeypatch.context() as patch:
        patch.setattr(module, "_write_atomic", write)
        if stop_at is None:
            site.publish("b2")
        else:
            with pytest.raises(KeyboardInterrupt):
                site.publish("b2")
    return written


# Eight fact files, three dimensions, then the manifest.
@pytest.mark.parametrize("stop_at", range(1, 13))
def test_interrupted_publish_leaves_the_previous_base(
    site: Site, monkeypatch: pytest.MonkeyPatch, stop_at: int
) -> None:
    site.batch("b1", [DECEMBER, JANUARY])
    before = site.publish("b1")
    site.batch("b2", [DECEMBER, JANUARY], value=7)

    count_writes(site, monkeypatch, stop_at)
    assert verify(str(site.base)) == before
    assert site.values() == {"2024-12": 40, "2025-01": 40}

    written = count_writes(site, monkeypatch, None)
    assert (len(written), written[-1]) == (12, "manifest.json"), "the manifest comes last"
    assert site.values() == {"2024-12": 56, "2025-01": 56}
    assert not list(site.base.rglob("*.tmp"))


def test_new_files_are_checked_before_the_switch(
    site: Site, monkeypatch: pytest.MonkeyPatch
) -> None:
    site.batch("b1", [DECEMBER])
    before = site.publish("b1")
    site.batch("b2", [DECEMBER], value=7)
    real = module._write_atomic

    def lose_a_byte(path: Path, content: bytes) -> None:
        real(path, content if path.name == "manifest.json" else content[:-1])

    monkeypatch.setattr(module, "_write_atomic", lose_a_byte)
    with pytest.raises(PublishError, match="checksum"):
        site.publish("b2")
    assert verify(str(site.base)) == before


@pytest.mark.parametrize("damage", ["changed", "missing"])
def test_damage_is_detected(site: Site, damage: str) -> None:
    site.batch("b1", [DECEMBER])
    file = site.base / site.publish("b1").facts[2].path
    if damage == "missing":
        file.unlink()
    else:
        content = bytearray(file.read_bytes())
        content[len(content) // 2] ^= 1
        file.write_bytes(content)
    with pytest.raises(PublishError, match=re.escape(file.name)):
        verify(str(site.base))
    with pytest.raises(PublishError, match=re.escape(file.name)):
        site.publish("b1")


def test_a_missing_month_is_refused(site: Site) -> None:
    site.batch("b1", [NOVEMBER, JANUARY])
    with pytest.raises(PublishError, match=r"has no data for .*2024-12"):
        site.publish("b1")
    site.batch("b2", [NOVEMBER, DECEMBER])
    site.batch("b3", [DECEMBER, JANUARY], codes=("76042100",))
    with pytest.raises(PublishError, match=r"hs2=26 has no data for .*2025-01"):
        site.publish("b2", "b3")


def test_unchecked_batches_are_refused(site: Site) -> None:
    site.batch("b1", [DECEMBER])
    site.store.facts_path("b1").unlink()
    with pytest.raises(PublishError, match="no checked facts"):
        site.publish("b1")


def test_size_limits(site: Site, capsys: pytest.CaptureFixture[str]) -> None:
    site.batch("b1", [DECEMBER])
    size = site.publish("b1").bytes / module.MB
    assert "Warning" not in capsys.readouterr().out

    def limit(share: float) -> StorageSettings:
        # Whole megabytes are too coarse for a test base, so move the shares instead.
        used = size / site.storage.limit_mb
        return site.storage.model_copy(
            update={"warn_share": used * 0.9, "block_share": used * share}
        )

    normal, site.storage = site.storage, limit(1.1)
    site.publish("b1")
    assert "Warning" in capsys.readouterr().out
    site.storage = limit(1.0)
    with pytest.raises(PublishError, match="of the 1000 MB limit"):
        site.publish("b1")
    site.storage = normal.model_copy(update={"max_file_mb": 0})
    with pytest.raises(PublishError, match="over the limit"):
        site.publish("b1")


def test_a_query_reads_only_the_partitions_it_needs(site: Site) -> None:
    site.batch("b1", [DECEMBER, JANUARY])
    manifest = site.publish("b1")
    files = [str(site.base / file.path) for file in manifest.facts]
    plan = duckdb.execute(
        "EXPLAIN ANALYZE SELECT sum(value_eur) FROM read_parquet(?, hive_partitioning = true, "
        "hive_types = {'hs2': VARCHAR, 'year': INTEGER}) WHERE hs2 = '76' AND year = 2025",
        [files],
    ).fetchall()[0][1]
    assert len(files) == 8
    assert re.search(r"Total Files Read: 1\b", plan), plan


@pytest.fixture
def address(site: Site) -> Iterator[str]:
    """The site on a local web server."""
    handler = partial(SimpleHTTPRequestHandler, directory=str(site.base))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        yield f"http://127.0.0.1:{server.server_port}"
        server.shutdown()


def test_a_hosted_base_can_be_verified(site: Site, address: str) -> None:
    site.batch("b1", [DECEMBER])
    manifest = site.publish("b1")
    assert verify(address) == manifest
    (site.base / manifest.facts[0].path).unlink()
    with pytest.raises(PublishError, match="Can't read fact_trade"):
        verify(address)
