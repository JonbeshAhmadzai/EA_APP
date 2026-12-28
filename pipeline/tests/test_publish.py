"""Publishing the shared base: layout, repeatability, interruptions, damage and size limits."""

import json
import re
import shutil
import subprocess
import sys
import threading
from collections.abc import Callable, Iterator
from datetime import UTC, date, datetime
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import duckdb
import polars as pl
import pytest

from comext_pipeline import __main__ as cli
from comext_pipeline import publish as module
from comext_pipeline.extract import Batch, BatchStore, Status
from comext_pipeline.golden import GoldenValue
from comext_pipeline.publish import BASE, Manifest, PublishError, publish, verify
from comext_pipeline.settings import Settings, StorageSettings
from comext_pipeline.transform import FACT_SCHEMA

CODES = ("76042100", "87081010", "28182000", "26060000")


class Site:
    def __init__(self, root: Path, settings: Settings) -> None:
        self.store = BatchStore(root)
        self.settings = settings
        self.storage = settings.storage
        self.golden: list[GoldenValue] = []
        self.base = root / "site" / BASE
        self.reference = root / "reference"
        self.reference.mkdir()
        for name in ("products", "geo", "divisions"):
            pl.DataFrame({"code": [name]}).write_parquet(self.reference / f"{name}.parquet")
        self.divide("d")

    def divide(self, division: str) -> None:
        """Put every product in this division."""
        table = pl.DataFrame({"code": CODES, "division": [division] * len(CODES)})
        table.write_parquet(self.reference / "products.parquet")

    def change_manifest(self, change: Callable[[dict[str, Any]], object]) -> None:
        path = self.base / "manifest.json"
        manifest = json.loads(path.read_text())
        change(manifest)
        path.write_text(json.dumps(manifest))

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
        settings = self.settings.model_copy(update={"storage": self.storage})
        return publish(settings, self.store, self.reference, batch_ids, self.golden)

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
    return Site(tmp_path, settings)


NOVEMBER, DECEMBER, JANUARY = date(2024, 11, 1), date(2024, 12, 1), date(2025, 1, 1)


def test_layout_and_manifest(site: Site) -> None:
    site.batch("b1", [DECEMBER, JANUARY])
    started = datetime.now(UTC)
    manifest = site.publish("b1")
    assert manifest == verify(str(site.base))
    assert started <= manifest.built_at <= datetime.now(UTC)
    extracted = datetime(2026, 12, 1, tzinfo=UTC)
    assert manifest.eurostat_extracted_at == extracted
    assert manifest.months_extracted_at == {"2024-12": extracted, "2025-01": extracted}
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
    assert {month: at.day for month, at in after.months_extracted_at.items()} == {
        "2024-11": 1,
        "2024-12": 2,
        "2025-01": 2,
    }


def test_the_newest_batch_wins_whatever_the_order(site: Site) -> None:
    # The names sort the other way round: only the date counts.
    site.batch("z1", [DECEMBER])
    site.batch("a2", [DECEMBER], value=7)
    site.publish("a2", "z1")
    assert site.values() == {"2024-12": 56}


def test_an_older_batch_never_replaces_newer_months(site: Site) -> None:
    site.batch("b1", [NOVEMBER, DECEMBER])
    site.batch("b2", [DECEMBER], value=7)
    site.publish("b1", "b2")
    with pytest.raises(PublishError, match=r"newer figures for \['2024-12'\]"):
        site.publish("b1")
    assert site.values() == {"2024-11": 40, "2024-12": 56}
    site.publish("b1", "b2")
    assert site.values() == {"2024-11": 40, "2024-12": 56}


def test_divisions_must_agree_with_the_products(site: Site) -> None:
    site.batch("b1", [DECEMBER])
    before = site.publish("b1")
    site.divide("other")
    with pytest.raises(PublishError, match="different divisions"):
        site.publish("b1")
    assert verify(str(site.base)) == before


def test_golden_values_are_checked_before_the_switch(site: Site) -> None:
    site.batch("b1", [DECEMBER])
    before = site.publish("b1")
    right = GoldenValue(
        product="7604",
        reporter="DE",
        partner="TR",
        flow="import",
        period="2024-12",
        indicator="value_eur",
        value=5,
        source_note="test",
    )
    site.golden = [right, right.model_copy(update={"value": 6})]
    with pytest.raises(PublishError, match=r"1 golden values .*\n  7604 DE TR .*golden 6.*base 5"):
        site.publish("b1")
    assert verify(str(site.base)) == before
    site.golden = [right.model_copy(update={"period": "2020-01"})]
    with pytest.raises(PublishError, match="has no 2020-01"):
        site.publish("b1")
    site.golden = [right.model_copy(update={"product": "87"})]
    with pytest.raises(PublishError, match="87 is not fully in scope"):
        site.publish("b1")
    site.golden = [right]
    assert site.publish("b1").golden_check == "pass"


def test_unused_files_are_removed_after_the_switch(
    site: Site, monkeypatch: pytest.MonkeyPatch
) -> None:
    site.batch("b1", [DECEMBER])
    before = site.publish("b1")
    site.batch("b2", [DECEMBER], value=7)

    def stop(base: Path, manifest: Manifest) -> None:
        raise KeyboardInterrupt

    with monkeypatch.context() as patch:
        patch.setattr(module, "_switch", stop)
        with pytest.raises(KeyboardInterrupt):
            site.publish("b2")
    assert verify(str(site.base)) == before
    after = site.publish("b2")
    present = {p.relative_to(site.base).as_posix() for p in site.base.rglob("*") if p.is_file()}
    assert present == {"manifest.json", *(file.path for file in after.files)}


def test_a_failed_write_never_shows_under_the_real_name(
    site: Site, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = site.base / "manifest.json"
    module._write_atomic(path, b"old")
    real = Path.write_bytes

    def half(self: Path, content: bytes) -> int:
        real(self, content[:2])
        raise OSError("disk full")

    monkeypatch.setattr(Path, "write_bytes", half)
    with pytest.raises(OSError, match="disk full"):
        module._write_atomic(path, b"new")
    assert path.read_bytes() == b"old"


def test_files_are_compressed_in_small_row_groups(site: Site) -> None:
    table = pl.DataFrame({"a": range(module.ROW_GROUP + 1)})
    file = module._write(site.base, "x", "part", table, site.storage)
    groups = duckdb.execute(
        "SELECT row_group_id, compression FROM parquet_metadata(?) ORDER BY 1",
        [str(site.base / file.path)],
    ).fetchall()
    assert groups == [(0, "ZSTD"), (1, "ZSTD")]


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


@pytest.mark.parametrize("folder", ["fact_trade", "dims"])
def test_new_files_are_checked_before_the_switch(
    site: Site, monkeypatch: pytest.MonkeyPatch, folder: str
) -> None:
    site.batch("b1", [DECEMBER])
    before = site.publish("b1")
    site.batch("b2", [DECEMBER], value=7)
    pl.DataFrame({"code": ["new"]}).write_parquet(site.reference / "geo.parquet")
    real = module._write_atomic

    def lose_a_byte(path: Path, content: bytes) -> None:
        real(path, content[:-1] if folder in path.parts and not path.exists() else content)

    monkeypatch.setattr(module, "_write_atomic", lose_a_byte)
    with pytest.raises(PublishError, match=f"{folder}.* checksum"):
        site.publish("b2")
    assert verify(str(site.base)) == before


# Eight fact files and three dimensions.
@pytest.mark.parametrize("index", range(11))
@pytest.mark.parametrize("damage", ["changed", "missing"])
def test_damage_is_detected(site: Site, damage: str, index: int) -> None:
    site.batch("b1", [DECEMBER, JANUARY])
    file = site.base / site.publish("b1").files[index].path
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


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda m: m.update(schema_version=9), "not valid"),
        (lambda m: m.update(data_as_of="2025-02"), "has no data for"),
        (lambda m: m.update(data_as_of="2024-12"), "outside the manifest's months"),
        (lambda m: m.update(facts=[]), "facts for hs2"),
        (lambda m: m.update(facts=[f for f in m["facts"] if f["hs2"] != "76"]), "facts for hs2"),
        (lambda m: m.update(dataset="other"), "not valid"),
        (
            lambda m: m["dimensions"].update(geo=m["dimensions"]["divisions"]),
            "geo is in dims/divisions",
        ),
        (lambda m: m.update(dimensions={}), "dimensions"),
        (lambda m: m["dimensions"].pop("geo"), "dimensions"),
        (lambda m: m["facts"].pop(), "has no data for"),
        (lambda m: m["facts"].append(m["facts"][0]), "repeats"),
        (lambda m: m["facts"][0].update(year=2020), "not what the manifest says"),
        (lambda m: m["facts"][0].update(hs2="99"), "not what the manifest says"),
        (lambda m: m["facts"][0].update(rows=1), "rows"),
        (lambda m: m["facts"][0].update(bytes=1), "bytes"),
        (lambda m: m["months_extracted_at"].popitem(), "months_extracted_at"),
    ],
)
def test_a_wrong_manifest_is_detected(
    site: Site, change: Callable[[dict[str, Any]], object], message: str
) -> None:
    site.batch("b1", [DECEMBER, JANUARY])
    site.publish("b1")
    site.change_manifest(change)
    with pytest.raises(PublishError, match=message):
        verify(str(site.base))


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
    site.storage = limit(0.99)
    with pytest.raises(PublishError, match="of the 1000 MB limit"):
        site.publish("b1")
    site.storage = normal.model_copy(update={"max_file_mb": 0})
    with pytest.raises(PublishError, match="over the limit"):
        site.publish("b1")


def test_the_size_includes_files_that_stay_online(site: Site) -> None:
    site.batch("b1", [DECEMBER])
    first = site.publish("b1")
    site.batch("b2", [DECEMBER], value=7)
    # Room for one version, but not for the four fact files of two versions.
    room = first.bytes * 1.1 / module.MB / site.storage.limit_mb
    site.storage = site.storage.model_copy(update={"block_share": room})
    with pytest.raises(PublishError, match="of the 1000 MB limit"):
        site.publish("b2")
    assert verify(str(site.base)) == first


def test_the_real_limits(settings: Settings) -> None:
    script = Path(__file__).parents[1] / "scripts" / "deploy_pages.sh"
    assert "${PAGES_LIMIT_MB:-900}" in script.read_text()
    assert {prefix[:2] for prefix in settings.scope.product_prefixes} == module.HS2
    storage = settings.storage
    assert (storage.limit_mb, storage.max_file_mb) == (1000, 100)
    assert (storage.warn_share, storage.block_share) == (0.7, 0.9)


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


def test_commands(
    site: Site, address: str, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(cli, "load_golden", lambda: site.golden)

    def run(*arguments: str) -> None:
        monkeypatch.setattr(sys, "argv", ["x", "--data", str(site.store.root), *arguments])
        cli.main()

    site.batch("b1", [DECEMBER])
    run("publish", "b1")
    assert site.values() == {"2024-12": 40}
    for base in ([], [address]):
        capsys.readouterr()
        run("verify", *base)
        assert "2024-12 to 2024-12: 8 rows in 7 files" in capsys.readouterr().out
    with pytest.raises(SystemExit, match="no batch unknown"):
        run("publish", "unknown")
    with pytest.raises(SystemExit, match="Can't read manifest"):
        run("verify", f"{address}/nowhere")
    (site.base / "manifest.json").write_text("{")
    for command in (["publish", "b1"], ["verify"]):
        with pytest.raises(SystemExit, match="not valid"):
            run(*command)


class Remote:
    """A local git repository in the place of GitHub."""

    def __init__(self, root: Path, site: Site) -> None:
        self.folder = root / "remote.git"
        self.site = site
        self.command = shutil.which("git") or "git"
        work = root / "first"
        work.mkdir()
        (work / "other.txt").write_text("keep me")
        self.git("init", "-q", "--bare", str(self.folder))
        self.git("init", "-q", "-b", "gh-pages", str(work))
        self.git("-C", str(work), "add", "-A")
        self.git("-C", str(work), "commit", "-q", "-m", "first")
        self.git("-C", str(work), "push", "-q", str(self.folder), "gh-pages")

    def git(self, *arguments: str) -> str:
        return subprocess.run(
            [self.command, *arguments], check=True, capture_output=True, text=True
        ).stdout.strip()

    def deploy(self) -> subprocess.CompletedProcess[str]:
        script = Path(__file__).parents[1] / "scripts" / "deploy_pages.sh"
        return subprocess.run(
            [str(script), str(self.site.base.parents[1]), str(self.folder)],
            cwd=script.parent,
            capture_output=True,
            text=True,
            check=False,
        )

    def files(self) -> set[str]:
        listed = self.git("-C", str(self.folder), "ls-tree", "-r", "--name-only", "gh-pages")
        return set(listed.splitlines())


@pytest.fixture
def remote(tmp_path: Path, site: Site, monkeypatch: pytest.MonkeyPatch) -> Remote:
    for role in ("AUTHOR", "COMMITTER"):
        monkeypatch.setenv(f"GIT_{role}_NAME", "test")
        monkeypatch.setenv(f"GIT_{role}_EMAIL", "test@example.org")
    return Remote(tmp_path, site)


def online(*manifests: Manifest) -> set[str]:
    paths = {f"{BASE}/{file.path}" for manifest in manifests for file in manifest.files}
    return {"other.txt", f"{BASE}/manifest.json", *paths}


def test_deploy_keeps_what_the_live_site_uses(site: Site, remote: Remote) -> None:
    site.batch("b1", [DECEMBER])
    live = site.publish("b1")
    (site.base / "stray.parquet").write_text("not in the manifest")
    assert remote.deploy().returncode == 0
    assert remote.files() == online(live)

    # Two publishes before the next deploy: the live files must survive both.
    for day in (2, 3):
        site.batch(f"b{day}", [DECEMBER], value=day)
        newest = site.publish(f"b{day}")
    assert remote.deploy().returncode == 0
    assert remote.files() == online(live, newest)
    shown = remote.git("-C", str(remote.folder), "show", f"gh-pages:{BASE}/manifest.json")
    assert Manifest.model_validate_json(shown) == newest
    assert remote.git("-C", str(remote.folder), "rev-list", "--count", "gh-pages") == "1"

    assert remote.deploy().returncode == 0
    assert remote.files() == online(newest)


def test_deploy_refuses_a_damaged_base(site: Site, remote: Remote) -> None:
    site.batch("b1", [DECEMBER])
    (site.base / site.publish("b1").facts[0].path).write_text("damaged")
    before = remote.files()
    result = remote.deploy()
    assert result.returncode != 0
    assert "checksum" in result.stderr
    assert remote.files() == before == {"other.txt"}


@pytest.mark.parametrize("damage", ["manifest", "file"])
def test_deploy_repairs_a_damaged_live_base(site: Site, remote: Remote, damage: str) -> None:
    site.batch("b1", [DECEMBER])
    manifest = site.publish("b1")
    broken = remote.site.store.root / "first" / BASE
    broken.mkdir(parents=True)
    listing = "{"
    if damage == "file":
        # One of the listed files is there, the others are missing.
        geo = manifest.dimensions["geo"].model_copy(update={"path": "dims/geo-old.parquet"})
        dimensions = {"geo": geo, **{k: v for k, v in manifest.dimensions.items() if k != "geo"}}
        listing = manifest.model_copy(
            update={"dimensions": dimensions, "facts": manifest.facts[::-1]}
        ).model_dump_json()
        (broken / "dims").mkdir()
        (broken / "dims/geo-old.parquet").write_text("old")
    (broken / "manifest.json").write_text(listing)
    work = str(broken.parents[1])
    remote.git("-C", work, "add", "-A")
    remote.git("-C", work, "commit", "-q", "-m", "broken")
    remote.git("-C", work, "push", "-q", str(remote.folder), "gh-pages")
    result = remote.deploy()
    assert result.returncode == 0, result.stderr
    assert "live base is damaged" in result.stderr
    assert remote.files() == online(manifest)


def test_deploy_never_replaces_newer_figures(
    site: Site, remote: Remote, monkeypatch: pytest.MonkeyPatch
) -> None:
    site.batch("b1", [NOVEMBER, DECEMBER])
    site.publish("b1")
    old = site.base.parents[2] / "old"
    shutil.copytree(site.base, old)
    site.batch("b2", [DECEMBER, JANUARY], value=7)
    live = site.publish("b2")
    assert remote.deploy().returncode == 0

    # Somebody publishes from a computer that has neither the new month nor the corrections.
    shutil.rmtree(site.base)
    shutil.copytree(old, site.base)
    result = remote.deploy()
    assert result.returncode != 0
    assert "newer figures for 2 months, such as 2024-12" in result.stderr
    shown = remote.git("-C", str(remote.folder), "show", f"gh-pages:{BASE}/manifest.json")
    assert Manifest.model_validate_json(shown) == live
    # Also when a file of the live base is damaged, and only with exactly this option.
    work = remote.site.store.root / "first"
    remote.git(
        "-C", str(work), "pull", "-q", "--rebase", "-X", "theirs", str(remote.folder), "gh-pages"
    )
    (work / BASE / live.facts[0].path).unlink()
    remote.git("-C", str(work), "commit", "-qam", "damaged")
    remote.git("-C", str(work), "push", "-qf", str(remote.folder), "gh-pages")
    monkeypatch.setenv("ALLOW_OLDER", "0")
    assert "newer figures for 2 months" in remote.deploy().stderr
    monkeypatch.setenv("ALLOW_OLDER", "1")
    assert remote.deploy().returncode == 0


def test_deploy_refuses_a_site_over_the_limit(
    site: Site, remote: Remote, monkeypatch: pytest.MonkeyPatch
) -> None:
    site.batch("b1", [DECEMBER])
    site.publish("b1")
    monkeypatch.setenv("PAGES_LIMIT_MB", "1")
    result = remote.deploy()
    assert result.returncode != 0
    assert "over the limit of 1 MB" in result.stderr
    assert remote.files() == {"other.txt"}


def test_deploy_never_overwrites_a_change_made_meanwhile(
    site: Site, remote: Remote, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    site.batch("b1", [DECEMBER])
    site.publish("b1")
    # Someone else moves the branch between our commit and our push.
    tree = remote.git("-C", str(remote.folder), "rev-parse", "gh-pages^{tree}")
    other = remote.git("-C", str(remote.folder), "commit-tree", tree, "-m", "someone else")
    hook = tmp_path / "hooks" / "post-commit"
    hook.parent.mkdir()
    hook.write_text(
        f"#!/bin/sh\ngit --git-dir='{remote.folder}' update-ref refs/heads/gh-pages {other}\n"
    )
    hook.chmod(0o755)
    monkeypatch.setenv("GIT_CONFIG_COUNT", "1")
    monkeypatch.setenv("GIT_CONFIG_KEY_0", "core.hooksPath")
    monkeypatch.setenv("GIT_CONFIG_VALUE_0", str(hook.parent))
    result = remote.deploy()
    assert result.returncode != 0
    assert "stale info" in result.stderr
    assert remote.git("-C", str(remote.folder), "rev-parse", "gh-pages") == other
