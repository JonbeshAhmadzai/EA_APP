"""Code lists and the constraint: which codes exist, and which ones the dataset accepts."""

import xml.etree.ElementTree as ET

from comext_pipeline.eurostat.errors import EurostatSchemaError

_XML_LANG = "{http://www.w3.org/XML/1998/namespace}lang"


def _local_name(element: ET.Element) -> str:
    return element.tag.rpartition("}")[2]


def _parse(body: bytes) -> ET.Element:
    try:
        return ET.fromstring(body)  # noqa: S314 - from Eurostat over HTTPS
    except ET.ParseError as error:
        raise EurostatSchemaError(f"Unreadable structure: {body[:200]!r}") from error


def parse_codelist(body: bytes) -> dict[str, str]:
    """English name of every code."""
    names = {
        code.attrib["id"]: child.text or ""
        for code in _parse(body).iter()
        if _local_name(code) == "Code"
        for child in code
        if _local_name(child) == "Name" and child.get(_XML_LANG) == "en"
    }
    if not names:
        raise EurostatSchemaError("The code list has no English names")
    return names


def parse_constraint(body: bytes) -> dict[str, tuple[str, ...]]:
    """The codes the dataset accepts, by dimension."""
    allowed = {
        key.attrib["id"]: tuple(v.text or "" for v in key if _local_name(v) == "Value")
        for key in _parse(body).iter()
        if _local_name(key) == "KeyValue"
    }
    missing = {"reporter", "partner", "product"} - allowed.keys()
    if missing:
        raise EurostatSchemaError(f"The constraint lacks {sorted(missing)}")
    return allowed
