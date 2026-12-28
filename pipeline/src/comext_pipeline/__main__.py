"""Command-line entry point: ``python -m comext_pipeline``."""

import argparse
from pathlib import Path

from comext_pipeline import __version__
from comext_pipeline.eurostat import EurostatClient
from comext_pipeline.reference import fetch_reference, write_reference
from comext_pipeline.settings import load_settings


def refresh_reference(folder: Path) -> None:
    settings = load_settings()
    with EurostatClient(settings.eurostat) as client:
        tables = fetch_reference(client, settings)
    write_reference(tables, folder)
    for name, table in tables.items():
        print(f"{folder / name}.parquet: {table.height} rows")


def main() -> None:
    parser = argparse.ArgumentParser(prog="comext_pipeline")
    parser.add_argument("--version", action="version", version=__version__)
    commands = parser.add_subparsers(dest="command", required=True)
    reference = commands.add_parser("reference", help="refresh products, geography and divisions")
    reference.add_argument("--out", type=Path, default=Path("data/reference"))
    arguments = parser.parse_args()
    refresh_reference(arguments.out)


if __name__ == "__main__":
    main()
