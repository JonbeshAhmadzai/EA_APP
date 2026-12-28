"""Typed access to config/settings.yaml."""

from pathlib import Path
from typing import Annotated

import yaml
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

DEFAULT_PATH = Path(__file__).resolve().parents[3] / "config" / "settings.yaml"

Month = Annotated[str, StringConstraints(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class EurostatSettings(_Model):
    base_url: str
    dataset: str
    user_agent: str
    max_concurrent_requests: int = Field(ge=1, le=2)
    max_attempts: int = Field(ge=1)
    backoff_seconds: float = Field(ge=0)
    timeout_seconds: float = Field(gt=0)
    partner_count: int = Field(gt=0)
    sync_max_cells: int = Field(gt=0)
    async_max_cells: int = Field(gt=0)
    async_poll_seconds: float = Field(ge=0)
    async_timeout_seconds: float = Field(gt=0)


class ScopeSettings(_Model):
    start: Month
    reporters: tuple[str, ...]
    partner_aggregates: dict[str, str]
    aggregate_partners: tuple[str, ...]
    product_prefixes: tuple[str, ...]
    flows: dict[str, str]


class StorageSettings(_Model):
    limit_mb: int = Field(gt=0)
    max_file_mb: int = Field(gt=0)
    warn_share: float = Field(gt=0, lt=1)
    block_share: float = Field(gt=0, lt=1)


class RefreshSettings(_Model):
    months: int = Field(ge=1)
    attempts: int = Field(ge=1)
    pause_seconds: float = Field(ge=0)


class Settings(_Model):
    eurostat: EurostatSettings
    scope: ScopeSettings
    refresh: RefreshSettings
    storage: StorageSettings


def load_settings(path: Path = DEFAULT_PATH) -> Settings:
    return Settings.model_validate(yaml.safe_load(path.read_text(encoding="utf-8")))
