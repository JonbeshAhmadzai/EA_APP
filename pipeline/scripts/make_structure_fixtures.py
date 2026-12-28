"""Trim Eurostat's real structure files to the codes in scope, for offline tests.

Usage: make_structure_fixtures.py CONSTRAINT.xml CXT_NC.xml CXT_FREE_ISO.xml OUTPUT_FOLDER
Downloads: see docs/DATA_CONTRACT.md, section 1.
"""

import sys
import xml.etree.ElementTree as ET
from pathlib import Path

from comext_pipeline.settings import load_settings


def main() -> None:
    constraint, products, geo, output = map(Path, sys.argv[1:])
    scope = load_settings().scope
    starts = (*scope.product_prefixes, "28", "87")

    def keep(code: str | None) -> bool:
        code = code or ""
        if code[:2] in {"28", "87", "26"}:  # Parents (28, 2818...) and codes in scope only.
            return any(p.startswith(code) or code.startswith(p) for p in scope.product_prefixes)
        return code.startswith(starts)

    for source, name in ((constraint, "constraint"), (products, "products"), (geo, "geo")):
        tree = ET.parse(source)  # noqa: S314 - downloaded from Eurostat
        for parent in tree.iter():
            tag = parent.tag.rpartition("}")[2]
            for child in list(parent):
                child_tag = child.tag.rpartition("}")[2]
                other_language = child_tag == "Name" and "en" not in child.attrib.values()
                other_product = (
                    name == "products" and child_tag == "Code" and not keep(child.get("id"))
                ) or (tag == "KeyValue" and parent.get("id") == "product" and not keep(child.text))
                if other_language or other_product:
                    parent.remove(child)
        tree.write(output / f"{name}.xml", encoding="utf-8", xml_declaration=True)


if __name__ == "__main__":
    main()
