"""Phase 0 smoke test: the package installs and its entry point runs."""

import subprocess
import sys
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_cli_reports_the_project_version() -> None:
    declared = tomllib.loads((ROOT / "pyproject.toml").read_text())["project"]["version"]
    result = subprocess.run(
        [sys.executable, "-m", "comext_pipeline", "--version"],
        capture_output=True,
        text=True,
        check=True,
    )
    assert result.stdout.strip() == declared
