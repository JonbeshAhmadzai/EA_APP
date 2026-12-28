"""Parse Comext answers: SDMX-CSV data, faults, and asynchronous job messages."""

import xml.etree.ElementTree as ET

import polars as pl

from comext_pipeline.eurostat.errors import EurostatSchemaError

CSV_COLUMNS = [
    "DATAFLOW",
    "LAST UPDATE",
    "freq",
    "reporter",
    "partner",
    "product",
    "flow",
    "indicators",
    "TIME_PERIOD",
    "OBS_VALUE",
]

_COLUMNS: dict[str, pl.DataType] = {
    "period": pl.Date(),
    "reporter": pl.String(),
    "partner": pl.String(),
    "product": pl.String(),
    "flow": pl.String(),
    "indicator": pl.String(),
    "value": pl.Float64(),
    "source_updated": pl.Datetime("us"),
}
OBSERVATION_SCHEMA = pl.Schema(_COLUMNS)


def is_xml(body: bytes) -> bool:
    return body.lstrip().startswith(b"<")


def xml_values(body: bytes) -> dict[str, str]:
    """Text of each leaf element, by local name. Enough for faults and job messages."""
    try:
        root = ET.fromstring(body)  # noqa: S314 - from Eurostat over HTTPS
    except ET.ParseError as error:
        raise EurostatSchemaError(f"Unreadable answer: {body[:200]!r}") from error
    return {e.tag.rpartition("}")[2]: (e.text or "").strip() for e in root.iter() if len(e) == 0}


def parse_csv(body: bytes) -> pl.DataFrame:
    """Turn SDMX-CSV into the observation schema, or raise if the columns changed."""
    header = body.split(b"\n", 1)[0].decode("utf-8-sig").strip().split(",")
    if header != CSV_COLUMNS:
        raise EurostatSchemaError(f"Expected columns {CSV_COLUMNS}, got {header}")
    try:
        # Codes stay text: 2606 and 0-prefixed codes must not become numbers.
        raw = pl.read_csv(body, infer_schema=False)
        return raw.select(
            period=pl.col("TIME_PERIOD").str.to_date("%Y-%m"),
            reporter="reporter",
            partner="partner",
            product="product",
            flow="flow",
            indicator="indicators",
            value=pl.col("OBS_VALUE").cast(pl.Float64),
            source_updated=pl.col("LAST UPDATE").str.to_datetime("%d/%m/%y %H:%M:%S"),
        ).cast(OBSERVATION_SCHEMA)
    except pl.exceptions.PolarsError as error:
        raise EurostatSchemaError(f"Unexpected values in the data: {error}") from error
