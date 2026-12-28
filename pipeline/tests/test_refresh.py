"""The monthly refresh, from Eurostat's answers to the published base, with an invented Eurostat."""

import itertools
import json
import sys
from collections import Counter
from collections.abc import Callable
from contextlib import nullcontext
from datetime import date, datetime, tzinfo
from pathlib import Path

import httpx
import polars as pl
import pytest

from comext_pipeline import __main__ as cli
from comext_pipeline.eurostat import EurostatClient, EurostatUnavailable
from comext_pipeline.extract import BatchStore, ExtractError
from comext_pipeline.golden import GoldenValue
from comext_pipeline.publish import BASE, Manifest, PublishError, _write, verify
from comext_pipeline.refresh import (
    RefreshError,
    batches,
    first_month,
    latest_complete_month,
    shift,
)
from comext_pipeline.settings import Settings

FIXTURES = Path(__file__).parent / "fixtures"
HEADER = (
    "DATAFLOW,LAST UPDATE,freq,reporter,partner,product,flow,indicators,TIME_PERIOD,OBS_VALUE\n"
)
STRUCTURE = {"contentconstraint": "constraint", "CXT_NC": "products", "CXT_FREE_ISO": "geo"}
CODES = ("76042910", "87081010", "28182000", "26060000")
UNUSED = "76061110"
AREAS = {"TR": "EXT_EU27_2020", "FR": "INT_EU27_2020"}


class World:
    """Germany trades one product of each group with Turkey and France. The EU27 is the same."""

    def __init__(self, first: str, last: str) -> None:
        self.first, self.last = first, last
        # Changes of the value in euros, by month, partner and code.
        self.corrected: dict[tuple[str, str, str], int | None] = {}
        self.failures = 0
        # Failures of the first requests, before any download.
        self.early_failures = 0
        self.asked: list[tuple[str, str]] = []

    def value(self, month: str, partner: str, code: str) -> int | None:
        return self.corrected.get((month, partner, code), None if code == UNUSED else 1000)

    def amounts(self, first: str, last: str) -> Counter[tuple[str, str, str, str]]:
        """What is published, by month, partner, product and indicator."""
        found: Counter[tuple[str, str, str, str]] = Counter()
        month = self.first
        while month <= shift(self.last, 1):
            for (partner, area), code in itertools.product(AREAS.items(), (*CODES, UNUSED)):
                value = self.value(month, partner, code)
                # As in reality, trade inside the EU is published a month later.
                late = month > self.last and partner == "FR"
                if value is None or late or not first <= month <= last:
                    continue
                for shown in (partner, area):
                    for length in (2, 4, 6, 8):
                        found[month, shown, code[:length], "VALUE_IN_EUROS"] += value
                        found[month, shown, code[:length], "QUANTITY_IN_100KG"] += 50
                    if code.startswith(("76", "8708")):
                        found[month, shown, code, "SUPPLEMENTARY_QUANTITY"] += 7
            month = shift(month, 1)
        return found

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if self.early_failures:
            self.early_failures -= 1
            return httpx.Response(503)
        for part, name in STRUCTURE.items():
            if part in request.url.path:
                return httpx.Response(200, content=(FIXTURES / f"{name}.xml").read_bytes())
        key = [part.split("+") for part in request.url.path.split("/")[-1].split(".")]
        _, reporters, partners, products, flows, indicators = key
        first, last = request.url.params["startPeriod"], request.url.params["endPeriod"]
        if "DE" in reporters:
            self.asked.append((first, last))
            if self.failures:
                self.failures -= 1
                return httpx.Response(503)
        rows = [
            f"X,16/12/26 11:00:00,M,{reporter},{partner},{product},{flow},{indicator},{month},{n}\n"
            for (month, partner, product, indicator), n in self.amounts(first, last).items()
            if product in products and indicator in indicators
            if partners == [""] or partner in partners
            for reporter in ("DE", "EU27_2020")
            if reporter in reporters
            for flow in flows
        ]
        return httpx.Response(200, text=HEADER + "".join(rows))


class Runner:
    def __init__(self, root: Path, settings: Settings, client: EurostatClient) -> None:
        refresh = settings.refresh.model_copy(update={"months": 3})
        self.settings = settings.model_copy(update={"refresh": refresh})
        self.store = BatchStore(root)
        self.base = root / "site" / BASE
        self.client = client
        self.pauses: list[float] = []
        self.golden: list[GoldenValue] = []

    def __call__(self, start: str | None = None, end: str | None = None) -> Manifest:
        return cli.refresh(
            self.client, self.settings, self.store, start, self.golden, end, self.pauses.append
        )

    def euros(self, month: str) -> int:
        manifest = verify(str(self.base))
        facts = pl.concat(
            pl.read_parquet(self.base / file.path, hive_partitioning=False)
            for file in manifest.facts
        )
        period = pl.col("period") == date.fromisoformat(f"{month}-01")
        return int(facts.filter(period, reporter="DE")["value_eur"].sum())


@pytest.fixture
def world() -> World:
    return World("2025-11", "2026-02")


@pytest.fixture
def run(
    tmp_path: Path,
    settings: Settings,
    world: World,
    fake_client: Callable[[Callable[[httpx.Request], httpx.Response]], EurostatClient],
) -> Runner:
    return Runner(tmp_path, settings, fake_client(world))


# Four codes, two partners and two flows.
TOTAL = 16_000


def test_a_refresh_adds_the_new_month_and_corrects_earlier_ones(run: Runner, world: World) -> None:
    first = run("2025-11")
    assert (first.data_from, first.data_as_of) == ("2025-11", "2026-02"), "2026-03 is incomplete"
    assert [r.revised for r in first.history] == [()], "nothing to compare with"

    world.last = "2026-03"
    world.asked.clear()
    # A value changes, and trade moves to another code. December is older than the refresh looks.
    world.corrected = {
        ("2026-01", "TR", "76042910"): 1500,
        ("2026-02", "FR", "76042910"): None,
        ("2026-02", "FR", UNUSED): 1000,
        ("2025-12", "TR", "76042910"): 9999,
    }
    second = run()
    assert set(world.asked) == {("2026-01", "2026-03")}
    assert (second.data_from, second.data_as_of) == ("2025-11", "2026-03")
    assert run.euros("2025-12") == TOTAL
    assert run.euros("2026-01") == TOTAL + 2 * 500
    assert run.euros("2026-02") == TOTAL
    assert run.euros("2026-03") == TOTAL
    last = second.history[-1]
    assert (last.first, last.last, last.data_as_of) == ("2026-01", "2026-03", "2026-03")
    assert last.at == second.built_at
    # Both flows, for Germany and the EU27.
    assert [r.model_dump() for r in last.revised] == [
        {"month": "2026-01", "added": 0, "removed": 0, "changed": 4},
        {"month": "2026-02", "added": 4, "removed": 4, "changed": 0},
    ]
    assert second.history[0] == first.history[0]

    third = run()
    assert third.history[-1].revised == ()
    assert third.files == second.files


def test_an_altered_figure_in_the_base_is_corrected_and_logged(run: Runner) -> None:
    manifest = run("2025-11")
    # Somebody changes a published figure, with a manifest that fits.
    file = next(f for f in manifest.facts if (f.hs2, f.year) == ("76", 2026))
    rows = pl.read_parquet(run.base / file.path, hive_partitioning=False)
    altered = rows.with_columns(
        value_eur=pl.when(pl.int_range(pl.len()) == 0).then(5).otherwise(pl.col("value_eur"))
    )
    month = f"{rows['period'][0]:%Y-%m}"
    written = _write(run.base, "fact_trade/hs2=76/year=2026", "part", altered, run.settings.storage)
    changed = [
        f.model_copy(update=written.model_dump()) if f == file else f for f in manifest.facts
    ]
    text = manifest.model_copy(update={"facts": tuple(changed)}).model_dump_json()
    (run.base / "manifest.json").write_text(text)
    assert run.euros(month) != TOTAL

    fixed = run()
    assert run.euros(month) == TOTAL
    assert [r.model_dump() for r in fixed.history[-1].revised] == [
        {"month": month, "added": 0, "removed": 0, "changed": 1}
    ]
    assert fixed.facts == manifest.facts


def test_a_failed_check_leaves_the_base_alone(run: Runner, world: World) -> None:
    before = run("2025-11")
    world.last = "2026-03"
    run.golden = [
        GoldenValue(
            product="7604",
            reporter="DE",
            partner="TR",
            flow="import",
            period="2025-11",
            indicator="value_eur",
            value=2000,
            source_note="test",
        )
    ]
    with pytest.raises(PublishError, match="1 golden values don't match"):
        run()
    assert verify(str(run.base)) == before


def test_a_download_is_tried_again_after_a_pause(run: Runner, world: World) -> None:
    attempts = run.settings.eurostat.max_attempts
    world.failures = attempts
    run("2025-11")
    assert run.pauses == [300]
    before = verify(str(run.base))
    world.failures = 10**6
    with pytest.raises(ExtractError, match="still not complete"):
        run()
    assert run.pauses == [300] * 3
    assert verify(str(run.base)) == before


def test_the_first_requests_are_tried_again_too(run: Runner, world: World) -> None:
    world.early_failures = run.settings.eurostat.max_attempts
    run("2025-11")
    assert run.pauses == [300]
    world.early_failures = 10**6
    with pytest.raises(EurostatUnavailable):
        run()
    assert run.pauses == [300] * 3


def test_history_starts_with_a_base_that_had_none(run: Runner) -> None:
    before = run("2025-11")
    path = run.base / "manifest.json"
    content = json.loads(path.read_text())
    del content["history"]
    path.write_text(json.dumps(content))
    first, last = run().history
    assert (first.at, first.first, first.last) == (before.built_at, "2025-11", "2026-02")
    assert (last.first, last.last) == ("2025-12", "2026-02")


def test_two_refreshes_in_the_same_second(run: Runner, monkeypatch: pytest.MonkeyPatch) -> None:
    ticks = itertools.count(1)

    class Clock(datetime):
        @classmethod
        def now(cls, tz: tzinfo | None = None) -> "Clock":
            return cls(2026, 12, 20, 5, 17, 0, next(ticks), tzinfo=tz)

    monkeypatch.setattr(cli, "datetime", Clock)
    run("2025-11")
    assert run().files == run().files


def test_a_backfill_goes_year_by_year(run: Runner, world: World) -> None:
    before = run("2025-11")
    world.corrected[("2025-11", "TR", "76042910")] = 1500
    world.asked.clear()
    after = run("2025-11", "2025-12")
    assert set(world.asked) == {("2025-11", "2025-12")}
    assert after.data_as_of == "2026-02"
    assert [r.month for r in after.history[-1].revised] == ["2025-11"]
    assert run.euros("2025-11") == TOTAL + 2 * 500
    # The end of this year is not published yet, and next year hasn't begun.
    assert run("2026-01", "2026-12").history[-1].last == "2026-02"
    unchanged = verify(str(run.base))
    assert run("2027-01", "2027-12") == unchanged
    assert before.data_from == unchanged.data_from


def test_history_has_a_limit(run: Runner) -> None:
    manifest = run("2025-11")
    path = run.base / "manifest.json"
    path.write_text(
        manifest.model_copy(update={"history": manifest.history * 36}).model_dump_json()
    )
    history = run().history
    assert len(history) == 36
    assert history[-1].first == "2025-12"


def test_geography_says_when_a_partner_had_trade(run: Runner) -> None:
    manifest = run("2025-11")
    geo = pl.read_parquet(run.base / manifest.dimensions["geo"].path)
    months = {r["code"]: (r["first_month"], r["last_month"]) for r in geo.iter_rows(named=True)}
    assert months["TR"] == (date(2025, 11, 1), date(2026, 2, 1))
    assert months["NO"] == (None, None)


def test_the_newest_month_needs_every_part(run: Runner, world: World, settings: Settings) -> None:
    def newest() -> str:
        return latest_complete_month(run.client, settings.scope, "2025-11", date(2026, 12, 20))

    assert newest() == "2026-02"
    world.corrected[("2026-02", "FR", "26060000")] = None
    assert newest() == "2026-01"
    world.last = "2025-10"
    with pytest.raises(RefreshError, match="no complete month since 2025-11"):
        newest()


def test_months_to_download(settings: Settings) -> None:
    scope = settings.scope
    assert first_month(scope, "2026-09", "2026-10", 13) == "2025-10"
    assert first_month(scope, "2026-09", "2026-09", 13) == "2025-09"
    assert first_month(scope, "2024-01", "2026-09", 13) == "2024-02", "no gap after a long pause"
    assert first_month(scope, "2018-03", "2018-03", 13) == "2018-01"
    with pytest.raises(RefreshError, match="--start"):
        first_month(scope, None, "2026-09", 13)
    with pytest.raises(RefreshError, match="ends in 2026-09, but Eurostat's figures in 2026-08"):
        first_month(scope, "2026-09", "2026-08", 13)
    assert list(batches("2025-10", "2026-10", 13)) == [("2025-10", "2026-10")]
    assert list(batches("2025-09", "2026-10", 13)) == [
        ("2025-09", "2025-12"),
        ("2026-01", "2026-10"),
    ]
    assert list(batches("2024-02", "2026-01", 13)) == [
        ("2024-02", "2024-12"),
        ("2025-01", "2025-12"),
        ("2026-01", "2026-01"),
    ]


def test_command(
    run: Runner,
    world: World,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setattr(cli, "load_golden", lambda: run.golden)
    monkeypatch.setattr(cli, "load_settings", lambda: run.settings)
    monkeypatch.setattr(cli, "EurostatClient", lambda _settings: nullcontext(run.client))

    def command(*arguments: str) -> str:
        monkeypatch.setattr(
            sys, "argv", ["x", "--data", str(run.store.root), "refresh", *arguments]
        )
        cli.main()
        return capsys.readouterr().out

    with pytest.raises(SystemExit, match="There is no base yet"):
        command()
    assert "2025-11 to 2026-02" in command("--start", "2025-11")
    world.corrected[("2026-01", "TR", "76042910")] = 1500
    assert "  2026-01: 4 rows changed, 0 added, 0 removed" in command()
    nothing = command("--start", "2027-01", "--end", "2027-12")
    assert "nothing to download" in nothing
    assert "rows changed" not in nothing
