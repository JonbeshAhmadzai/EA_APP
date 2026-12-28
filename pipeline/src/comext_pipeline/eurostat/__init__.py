"""Client for the Eurostat Comext dissemination API. See docs/DATA_CONTRACT.md."""

from comext_pipeline.eurostat.client import EurostatClient, Route
from comext_pipeline.eurostat.errors import (
    EurostatCancelled,
    EurostatError,
    EurostatRequestError,
    EurostatSchemaError,
    EurostatUnavailable,
)
from comext_pipeline.eurostat.query import Query

__all__ = [
    "EurostatCancelled",
    "EurostatClient",
    "EurostatError",
    "EurostatRequestError",
    "EurostatSchemaError",
    "EurostatUnavailable",
    "Query",
    "Route",
]
