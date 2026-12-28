"""Build the Phase 7 sample pack: reports A (extrusions), D (7606) and E (Türkiye, extrusions).

Usage: sample_pack.py [BASE] [FOLDER]
BASE is a folder or web address, by default the live base. Every number comes from sql/views.
The app draws its own tables and charts later. These show content and order, not the final design.
"""

import re
import sys
import textwrap
from dataclasses import dataclass, field
from datetime import date
from io import BytesIO
from pathlib import Path
from typing import Any

import matplotlib as mpl
from matplotlib import pyplot as plt
from matplotlib.axes import Axes
from matplotlib.ticker import FuncFormatter, PercentFormatter
from openpyxl import Workbook
from openpyxl.drawing.image import Image
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.properties import PageSetupProperties

from comext_pipeline.analysis import ROOT, Report, connect, labels, load_views, query, run
from comext_pipeline.publish import verify
from comext_pipeline.reference import load_divisions
from comext_pipeline.settings import load_settings

LIVE = "https://jonbeshahmadzai.github.io/EA_APP/base/v1"
PACK = ROOT / "docs" / "handover" / "phase-7"
INK, MUTED, GRID, OTHER = "#191919", "#666666", "#dddddd", "#c4c4c4"
COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2"]
STAR = "★"
Row = dict[str, Any]

mpl.rcParams.update({"font.family": "DejaVu Sans", "text.color": INK, "axes.edgecolor": GRID})


@dataclass
class Block:
    sheet: str
    title: str
    rows: list[Row]
    # Groups of columns. Report E has two, shown as separate tables next to each other.
    tables: list[list[str]]


@dataclass
class Pack:
    file: str
    report: Report
    subtitle: str
    parameters: dict[str, object]
    notes: list[str]
    first_column: str
    blocks: list[Block]
    data: list[tuple[Any, ...]] = field(default_factory=list)


def is_share(column: str) -> bool:
    return column.startswith(("pct_", "share_"))


def shown(value: float | None, column: str) -> str:
    if value is None:
        return "" if column.startswith("pct_") else "–"
    return f"{value:.1%}" if is_share(column) else f"{value:,.0f}"


def row_name(row: Row) -> str:
    return f"{row['name']} {STAR}" if row.get("watched") else row["name"]


def draw_table(axes: Axes, block: Block, headers: dict[str, str], first: str) -> None:
    axes.axis("off")
    widths = [[1.15 if is_share(c) else 1.0 for c in table] for table in block.tables]
    total = 2.6 + sum(map(sum, widths)) + 0.4 * (len(widths) - 1)
    height = len(block.rows) + 1.6
    axes.set_xlim(0, total)
    axes.set_ylim(height, 0)
    axes.text(0.05, 1.1, first, weight="bold", fontsize=9, va="bottom")
    for number, row in enumerate(block.rows):
        weight = "bold" if row["kind"] == "total" else "normal"
        axes.text(0.05, number + 2.1, row_name(row), fontsize=9, va="center", weight=weight)
    right = 2.6
    for table, sizes in zip(block.tables, widths, strict=True):
        left = right
        for column, size in zip(table, sizes, strict=True):
            right += size
            label = "\n".join(textwrap.wrap(headers[column], 13))
            axes.text(right, 1.1, label, weight="bold", fontsize=8.5, ha="right", va="bottom")
            for number, row in enumerate(block.rows):
                weight = "bold" if row["kind"] == "total" else "normal"
                text = shown(row[column], column)
                y = number + 2.1
                axes.text(right, y, text, fontsize=9, ha="right", va="center", weight=weight)
        start = 0 if table is block.tables[0] else left + 0.1
        axes.plot([start, right], [1.4, 1.4], color=INK, linewidth=1)
        line = len(block.rows) + 0.6
        axes.plot([start, right], [line, line], color=GRID, linewidth=1)
        right += 0.4


def draw_chart(axes: Axes, pack: Pack, block: Block, headers: dict[str, str]) -> None:
    unit = "tonnes"
    top = [row for row in block.rows if row["kind"] in ("partner", "reporter")]
    kind = pack.report.chart.type
    series = pack.report.chart.series
    for side in ("top", "right"):
        axes.spines[side].set_visible(False)
    axes.tick_params(colors=MUTED, labelsize=8.5, length=0)
    axes.set_axisbelow(True)
    if kind == "stacked_shares":
        # More colours can't be told apart, and slivers can't be seen, so the others share one.
        def largest(row: Row) -> float:
            return max(row[column] or 0 for column in series)

        partners = [row for row in block.rows if row["kind"] in ("partner", "watch")]
        chosen = sorted(partners, key=largest, reverse=True)[: len(COLORS)]
        named = [row for row in partners if row in chosen and largest(row) >= 0.01]
        for position, column in enumerate(reversed(series)):
            left = 0.0
            for row, color in zip(named, COLORS, strict=False):
                share = row[column] or 0
                axes.barh(position, share, left=left, height=0.5, color=color, edgecolor="white")
                if share >= 0.06:
                    ink = "white" if color in ("#257de0", "#008a17", "#6a4ce2") else INK
                    axes.text(left + share / 2, position, f"{share:.1%}", ha="center",
                        va="center", fontsize=8, color=ink)  # fmt: skip
                left += share
            axes.barh(position, 1 - left, left=left, height=0.5, color=OTHER, edgecolor="white")
        handles = [plt.Rectangle((0, 0), 1, 1, color=c) for c in [*COLORS[: len(named)], OTHER]]
        names = [*(row["name"] for row in named), "All others"]
        axes.legend(handles, names, ncols=4, frameon=False, fontsize=8, loc="upper center",
            bbox_to_anchor=(0.45, -0.12))  # fmt: skip
        axes.set_yticks(range(len(series)), [headers[c][6:-2] for c in reversed(series)])
        axes.set_xlim(0, 1)
        axes.xaxis.set_major_formatter(PercentFormatter(1))
        axes.set_title("Share of the block total", loc="left", fontsize=9, color=MUTED)
        return
    amounts = FuncFormatter(lambda value, _: f"{value:,.0f}")
    if kind == "horizontal_bars":
        values = [row[series[0]] or 0 for row in top]
        axes.barh(range(len(top)), values, height=0.6, color=COLORS[0])
        for number, value in enumerate(values):
            axes.text(value, number, f" {value:,.0f}", va="center", fontsize=8.5)
        axes.set_yticks(range(len(top)), [row["name"] for row in top])
        axes.invert_yaxis()
        axes.set_xlim(0, max(values, default=0) * 1.08 or 1)
        axes.xaxis.set_major_formatter(amounts)
        axes.grid(axis="x", color=GRID, linewidth=0.8)
        axes.set_title(f"{headers[series[0]]}, {unit}", loc="left", fontsize=9, color=MUTED)
        return
    for number, column in enumerate(series):
        places = [position + (number - 1) * 0.27 for position in range(len(top))]
        axes.bar(places, [row[column] or 0 for row in top], width=0.24, color=COLORS[number],
            label=headers[column])  # fmt: skip
    names = ["\n".join(textwrap.wrap(row["name"], 12)) for row in top]
    axes.set_xticks(range(len(top)), names)
    axes.yaxis.set_major_formatter(amounts)
    axes.grid(axis="y", color=GRID, linewidth=0.8)
    axes.set_title(unit, loc="left", fontsize=9, color=MUTED)
    axes.legend(ncols=3, frameon=False, fontsize=8.5, loc="upper right")


def footer(pack: Pack) -> str:
    return "\n".join(line for note in pack.notes for line in textwrap.wrap(note, 150))


def write_png(path: Path, pack: Pack, block: Block, headers: dict[str, str]) -> None:
    rows = 0.27 * (len(block.rows) + 1.6)
    heights = [rows, 1.6 if pack.report.chart.type == "stacked_shares" else 3.2]
    foot = 0.17 * (footer(pack).count("\n") + 1)
    title = textwrap.wrap(block.title, 100)
    top = 0.25 * len(title)
    height = sum(heights) + foot + top + 2.05
    figure = plt.figure(figsize=(10.5, height), facecolor="white")
    figure.text(0.03, 1 - 0.15 / height, "\n".join(title), fontsize=12, weight="bold", va="top")
    figure.text(0.03, 1 - (top + 0.3) / height, pack.subtitle, fontsize=9, color=MUTED, va="center")
    table = figure.add_axes((0.03, 1 - (top + 0.45 + rows) / height, 0.94, rows / height))
    draw_table(table, block, headers, pack.first_column)
    chart = figure.add_axes((0.14, (foot + 0.85) / height, 0.83, heights[1] / height))
    draw_chart(chart, pack, block, headers)
    figure.text(0.03, 0.08 / height, footer(pack), fontsize=7.5, color=MUTED, va="bottom")
    figure.savefig(path, dpi=100, pil_kwargs={"optimize": True})
    plt.close(figure)


def write_excel(path: Path, pack: Pack, headers: dict[str, str], sources: list[Row]) -> None:
    book = Workbook()
    book.remove(book.active)  # type: ignore[arg-type]
    header = {
        "font": Font(name="Calibri", bold=True, color="FFFFFF"),
        "fill": PatternFill("solid", "1B64BE"),
    }
    for block in pack.blocks:
        sheet = book.create_sheet(block.sheet)
        sheet["A1"], sheet["A2"] = block.title, pack.subtitle
        sheet["A1"].font = Font(name="Calibri", bold=True, size=14)
        columns: list[str | None] = [None]
        for table in block.tables:
            columns += [*table, None]
        columns.pop()
        sheet.append([])
        sheet.append([pack.first_column, *(headers[c] if c else None for c in columns[1:])])
        for row in block.rows:
            sheet.append([row_name(row), *(row[c] if c else None for c in columns[1:])])
        for number, column in enumerate(columns, 1):
            letter = get_column_letter(number)
            gap = number > 1 and column is None
            sheet.column_dimensions[letter].width = 30 if number == 1 else 4 if gap else 15
            for cell in sheet[letter][3:]:
                if cell.row == 4 and not gap:
                    cell.font, cell.fill = header["font"], header["fill"]
                    side = "left" if number == 1 else "right"
                    cell.alignment = Alignment(horizontal=side, wrap_text=True, vertical="center")
                elif column:
                    cell.number_format = "0.0%" if is_share(column) else "#,##0"
                if cell.row == 4 + len(block.rows):
                    cell.font = Font(name="Calibri", bold=True)
        sheet.freeze_panes = "B5"
        sheet.page_setup.orientation = "landscape"
        sheet.page_setup.fitToHeight = 0
        sheet.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
        figure, axes = plt.subplots(figsize=(9.5, 4), layout="constrained")
        draw_chart(axes, pack, block, headers)
        picture = BytesIO()
        figure.savefig(picture, dpi=150)
        plt.close(figure)
        image = Image(picture)
        image.width, image.height = 912, 384
        last = 6 + len(block.rows)
        sheet.add_image(image, f"A{last}")
        for number, note in enumerate(pack.notes):
            sheet.cell(last + 21 + number, 1, note).font = Font(
                name="Calibri", size=9, color="666666"
            )
    data = book.create_sheet("data")
    for line in [DATA_COLUMNS, *pack.data]:
        data.append(line)
    data.freeze_panes = "A2"
    metadata = book.create_sheet("metadata")
    for item in sources:
        metadata.append([item["name"], str(item["value"])])
    metadata.column_dimensions["A"].width = 24
    metadata.column_dimensions["B"].width = 110
    book.save(path)


DATA_COLUMNS = (
    "period", "reporter", "partner", "product_cn8", "hs4", "division", "flow", "value_eur",
    "qty_tonnes", "flags",
)  # fmt: skip


def title_of(description: str) -> str:
    """The current text, without earlier versions: "Now(2022-2500);Before(...)"."""
    return re.split(r"\(\d{4}-\d{4}\)", description)[0].strip()


def main() -> None:
    base = sys.argv[1] if len(sys.argv) > 1 else LIVE
    folder = Path(sys.argv[2]) if len(sys.argv) > 2 else PACK
    folder.mkdir(parents=True, exist_ok=True)
    views, settings = load_views(), load_settings()
    manifest = verify(base)
    latest = date.fromisoformat(f"{manifest.data_as_of}-01")
    headers = labels(latest)
    connection = connect(base)
    first_day = date(latest.year - 3, 1, 1)
    divisions = {division.id: division for division in load_divisions()}
    extrusions = ",".join(divisions["extrusions"].codes)
    defaults = views.defaults
    flow = settings.scope.flows[defaults.flow]
    shared = {"latest": latest, "flow": flow, "measure": defaults.measure, "top_n": defaults.top_n}
    of_eu = {**shared, "reporter": defaults.reporter, "partners": defaults.partners}
    period = f"{latest:%B %Y}"
    source = (
        f"Source: Eurostat Comext DS-045409. Data as of {period}, extracted on "
        f"{manifest.eurostat_extracted_at:%Y-%m-%d}. Flow: imports. Measure: tonnes."
    )
    rest = (
        "Rest of world includes high seas, stores and provisions, and partners that Eurostat "
        "doesn't name. They are never ranked."
    )
    signs = (
        "– (in Excel an empty cell): no trade recorded. A change is blank when a figure is missing "
        "or the earlier one is 0."
    )
    mirror = (
        "The United Kingdom, Switzerland, Norway, Iceland, Liechtenstein and Türkiye don't report "
        "to Comext. Their figures are what EU countries declare."
    )
    hidden = (
        "Confidential trade: products that countries don't disclose are in codes ending in XX, "
        "undisclosed partners in the rest."
    )
    subtitle = f"EU27 imports from outside the EU, tonnes, data to {period}"

    reports = views.reports
    a = Pack(
        file=f"Summary_Extrusions_EU27_Imports_{manifest.data_as_of}",
        report=reports["A"],
        subtitle=subtitle,
        parameters={**of_eu, "codes": extrusions},
        notes=[source, rest, hidden, mirror, signs],
        first_column="Partner",
        blocks=[],
    )
    a.blocks.append(
        Block(
            "Extrusions",
            "Extrusions (7604 + 7608)",
            run(connection, a.report.sql, **a.parameters),
            [list(a.report.columns)],
        )
    )
    d = Pack(
        file=f"CN8_7606_EU27_Imports_{manifest.data_as_of}",
        report=reports["D"],
        subtitle=subtitle,
        parameters={**of_eu, "hs4": "7606", "watch": ",".join(views.watch_list)},
        notes=[
            source,
            f"{STAR} Watch list: always shown, also outside the top 10.",
            rest,
            hidden,
            mirror,
            signs,
        ],
        first_column="Partner",
        blocks=[],
    )
    rows = run(connection, d.report.sql, **d.parameters)
    names = dict(connection.execute("SELECT code, description FROM products").fetchall())
    for code in dict.fromkeys(row["block"] for row in rows):
        text = title_of(names[code]) if code in names else "codes not elsewhere specified"
        block = [row for row in rows if row["block"] == code]
        d.blocks.append(Block(code, f"{code}: {text}", block, [list(d.report.columns)]))
    e = Pack(
        file=f"Destinations_Extrusions_TR_EU27_Imports_{manifest.data_as_of}",
        report=reports["E"],
        subtitle=f"EU imports from Türkiye by member state, tonnes, data to {period}",
        parameters={**shared, "partner": "TR", "codes": extrusions},
        notes=[
            source,
            "Türkiye doesn't report to Comext. These are the imports that EU countries declare.",
            "Confidential trade: products that countries don't disclose are in codes ending in XX, "
            "which count here.",
            signs,
        ],
        first_column="Member state",
        blocks=[],
    )
    e.blocks.append(
        Block(
            "Extrusions from TR",
            "Extrusions (7604 + 7608) from Türkiye: top 10 EU destinations",
            run(connection, e.report.sql, **e.parameters),
            [[c for c in e.report.columns if c[0] == "y" and "ytd" not in c],
             [c for c in e.report.columns if "ytd" in c]],
        )
    )  # fmt: skip
    area = "partner IN (SELECT code FROM geo WHERE trade_area = 'extra_eu')"
    wanted = {
        a.file: f"reporter = 'EU27_2020' AND hs4 IN ('7604', '7608') AND {area}",
        d.file: f"reporter = 'EU27_2020' AND hs4 = '7606' AND year >= {latest.year - 1} AND {area}",
        e.file: "reporter <> 'EU27_2020' AND hs4 IN ('7604', '7608') AND partner = 'TR'",
    }
    for pack in (a, d, e):
        pack.data = connection.execute(
            f"SELECT {', '.join(DATA_COLUMNS)} FROM facts "  # noqa: S608
            f"WHERE flow = ? AND period BETWEEN ? AND ? AND {wanted[pack.file]} ORDER BY ALL",
            [flow, first_day, latest],
        ).fetchall()
        sources = [
            {"name": "Report", "value": pack.report.title},
            {"name": "Data as of", "value": manifest.data_as_of},
            {"name": "Extracted", "value": f"{manifest.eurostat_extracted_at:%Y-%m-%d %H:%M} UTC"},
            {"name": "Shared base", "value": LIVE},
            {"name": "Eurostat", "value": f"{settings.eurostat.base_url} {manifest.dataset}"},
            {"name": "Flags", "value": "hidden_product: code ends in XX. hidden_partner: QX to QZ"},
            *({"name": f"${key}", "value": value} for key, value in pack.parameters.items()),
            {"name": "SQL", "value": f"sql/views/{pack.report.sql}.sql"},
            {"name": "", "value": query(pack.report.sql)},
        ]
        write_excel(folder / f"{pack.file}.xlsx", pack, headers, sources)
        for block in pack.blocks:
            name = pack.file
            if len(pack.blocks) > 1:
                name = name.replace("7606", block.sheet.replace(" ", ""))
            write_png(folder / f"{name}.png", pack, block, headers)
        print(f"{pack.file}: {len(pack.blocks)} blocks, {len(pack.data)} data rows")


if __name__ == "__main__":
    main()
