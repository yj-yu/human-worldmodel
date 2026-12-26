"""Preserve explicit node incidences in the public SPARC 43 trace order."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
from xml.etree import ElementTree as ET

if __package__:
    from . import build_islet as field
else:
    import build_islet as field

DEST = field.DEST.with_name("hwm_islet_graph_data.js")


def source(folder: Path):
    xml = (folder / "file102").resolve()
    _, size, digest = field.FILES[102]
    if xml.is_relative_to(field.ROOT):
        raise ValueError("Keep the unprocessed XML outside the checkout")
    data = xml.read_bytes()
    if len(data) != size or hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("Expected the original SPARC 43 v5 XML")
    return ET.fromstring(data)


def topology(tree):
    output = []
    gaps = []
    for group in tree.findall("vessel"):
        nodes = {
            int(n.attrib["id"]): point(n.find("point"))
            for n in group.findall("nodes/node")
        }
        references = group.findall("edgelists/edgelist")
        arcs = group.findall("edges/edge")
        mapping = {
            int(e.attrib["edge"]): (
                int(e.attrib["sourcenode"]),
                int(e.attrib["targetnode"]),
            )
            for e in references
        }
        if len(mapping) != len(references) or len(arcs) != len(references):
            raise ValueError("Ambiguous trace references")
        records = []
        # Use exactly the polylines' order, even when the XML table is permuted.
        for arc in arcs:
            index = int(arc.attrib["id"])
            s, t = mapping.pop(index)
            vertices = arc.findall("point")
            for node, endpoint in ((s, vertices[0]), (t, vertices[-1])):
                if node == -1:
                    continue
                if node < 0 or node not in nodes:
                    raise ValueError("Unknown node")
                d = math.dist(point(endpoint), nodes[node])
                if d > 0:
                    gaps.append(d)
            records.append([index, s, t])
        output.append(records)
    if (len(output), sum(map(len, output)), len(gaps)) != (19, 285, 9) or max(
        gaps
    ) > 1.118:
        raise ValueError("Unexpected branch or coordinate counts")
    return output


def point(node):
    return tuple(float(node.attrib[k]) for k in "xyz")


def render(folder: Path):
    record = {
        "doi": field.SOURCE,
        "credit": "Campbell-Thompson et al., SPARC 43 v5. CC BY 4.0. XML edge-node incidences by group. Source and target are annotation order.",
        "groups": topology(source(folder)),
    }
    return (
        "/* Compile with tools/atlas/islet_graph.py. */\n"
        "(globalThis.HWMStudio ||= {}).IsletGraphData = "
        + json.dumps(record, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--check", action="store_true")
    options = parser.parse_args()
    module = render(options.folder)
    if options.check:
        if DEST.read_text(encoding="utf-8") != module:
            raise SystemExit("Outdated trace graph")
    else:
        DEST.write_text(module, encoding="utf-8")
