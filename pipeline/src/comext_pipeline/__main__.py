"""Command-line entry point: ``python -m comext_pipeline``."""

import argparse

from comext_pipeline import __version__


def main() -> None:
    parser = argparse.ArgumentParser(prog="comext_pipeline")
    parser.add_argument("--version", action="version", version=__version__)
    parser.parse_args()


if __name__ == "__main__":
    main()
