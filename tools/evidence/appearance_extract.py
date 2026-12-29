"""Read published group means only, without predictions. See APPEARANCE_POINTS.md."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

OUT = Path(__file__).with_name("appearance_points.json")
PDF = {
    "10": "3e07b5fbac1bb948b8d7280c9301524919574bbef60622d69057bc56a54ca332",
    "26": "f28ba7a0c2583f95ed85e1c4c3d7edd07f312054ad1b60f466b814e8224949c5",
}
JPEG = "3fd2306716c53d5f4def3e58113707e3f0520f1d9333ac36a59af3291fb3709f"
N_GRID = [0, 10, 20, 30, 40, 50, 60, 80, 100, 120]
E_GRID = [0, 15, 30, 45, 60, 75, 90, 120]

# Pixel centres in the *embedded* 1592 x 1034 JPEG, top two panels only.
# Tuples are (x, y_min, y_max) inclusive, before scoring. The zero for the
# oral source is a design convention. Solid and teal dots occlude some rings.
A5 = {
    "normal": [
        (209, 473.5, 473.5),
        (227, 307, 314),
        (245, 240, 249),
        (264, 263, 270),
        (282, 294, 297),
        (301, 306, 309),
        (319, 303, 307),
        (356, 308, 312),
        (393, 313, 316),
        (430, 328, 345),
    ],
    "obesity": [
        (952.5, 474, 474),
        (971, 285, 332),
        (990, 196, 199),
        (1008, 184, 190),
        (1027, 223, 229),
        (1046, 248, 252),
        (1064, 272, 275),
        (1101, 308, 313),
        (1138, 319, 337),
        (1176, 359, 362),
    ],
}


def verify(path, digest):
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Check source edition and hash for {path}")


def svg_paths(pdf, page, tmp):
    """Bounding boxes of direct paths in Poppler 25.03.0 output, in PDF points."""
    svg = tmp / "graph.svg"
    subprocess.run(["pdftocairo", "-f", page, "-l", page, "-svg", str(pdf), str(svg)], check=True)
    boxes = []
    for p in ET.parse(svg).getroot().findall("./{*}path"):
        matrix = p.get("transform", "matrix(1,0,0,1,0,0)")
        a, b, c, d, e, f = map(float, matrix[7:-1].split(","))
        pairs = iter(map(float, re.findall(r"-?[0-9]+(?:[.][0-9]+)?(?:e[+-]?[0-9]+)?", p.get("d"))))
        x, y = zip(*((a * u + c * v + e, b * u + d * v + f) for u, v in zip(pairs, pairs)))
        boxes.append((min(x), max(x), min(y), max(y), len(x), p.get("fill")))
    return boxes


def markers(paths, indices, kind):
    rows = []
    for i in indices:
        left, right, top, bottom, n, fill = paths[i]
        if not (2.7 < right - left < 4.3 and 2.7 < bottom - top < 4.3):
            raise ValueError(f"Unexpected marker size at {i}")
        if kind == "water":
            ok = n > 16 and fill == "none"
        elif kind == "high":
            ok = n == 13 and fill.startswith("rgb(13.")
        else:
            ok = n == 4 and fill == "rgb(100%, 100%, 100%)"
        if not ok:
            raise ValueError(f"Unexpected {kind} marker at {i}")
        y = round((top + bottom) / 2, 4)
        rows.append((round((left + right) / 2, 4), y, y))
    return rows


def trace(times, x0, x120, y0, y1, v0, v1, unit, rows, figure, origin):
    def scale(y):
        return round(v0 + (y - y0) * (v1 - v0) / (y1 - y0), 6)

    data = []
    for i, (t, (x, lo, hi)) in enumerate(zip(times, rows, strict=True)):
        if abs(x - (x0 + (x120 - x0) * t / 120)) > 1.8 or lo > hi:
            raise ValueError(f"Check coordinates at {figure} minute {t}")
        val = 0.0 if i == 0 and unit != "mmol/L" else scale((lo + hi) / 2)
        data.append([t, x, lo, hi, round(val, 6), scale(hi), scale(lo)])
    return dict(
        figure=figure, origin=origin, unit=unit, x0_120=[x0, x120], y_axis=[[y0, v0], [y1, v1]], points=data
    )


def extract(folder, tmp):
    for stem, digest in PDF.items():
        verify(folder / f"{stem}.pdf", digest)
    nichol = folder / "10.pdf"
    subprocess.run(["pdfimages", "-j", "-f", "16", "-l", "16", str(nichol), str(tmp / "a5")], check=True)
    verify(tmp / "a5-000.jpg", JPEG)
    n = svg_paths(nichol, "7", tmp)
    e = svg_paths(folder / "26.pdf", "11", tmp)

    curves = {}
    for name, start, axis, top, zero in [("normal", 310, 282, 84, 473.5), ("obesity", 31, 2, 81, 474)]:
        rings = markers(n, range(start, start + len(N_GRID)), "water")
        _, _, y1, y0, *_ = n[axis]
        curves[name] = dict(
            study="nichol",
            n=dict.fromkeys(("glucose", "rate"), 10 if name == "normal" else 11),
            glucose=trace(
                N_GRID,
                rings[0][0],
                rings[-1][0],
                round(y0, 4),
                round(y1, 4),
                3,
                11,
                "mmol/L",
                rings,
                "2",
                f"path {start}+i",
            ),
            rate=trace(
                N_GRID,
                A5[name][0][0],
                A5[name][-1][0],
                zero,
                top,
                0,
                4000,
                "µmol/min",
                A5[name],
                "A5",
                "JPEG pixels",
            ),
        )

    for name, gi, ri in [("low", 102, 669), ("high", 72, 639)]:
        curves[name] = dict(study="eelderink", n=dict(glucose=45, rate=43))
        for k, start, axis, y0, y1, v0, v1, unit, fig in [
            ("glucose", gi, 10, 2, 9, 4, 11, "mmol/L", "3A"),
            ("rate", ri, 499, 491, 498, 0, 7, "mg/kg/min", "4B"),
        ]:
            points = markers(e, range(start, start + 2 * len(E_GRID), 2), name)
            x0, x480, *_ = e[axis]
            curves[name][k] = trace(
                E_GRID,
                round(x0, 4),
                round(x0 + (x480 - x0) / 4, 4),
                round(e[y0][2], 4),
                round(e[y1][2], 4),
                v0,
                v1,
                unit,
                points,
                fig,
                f"path {start}+2i",
            )
    return dict(
        license="CC BY 4.0 · plotted group means digitised, not individual observations",
        source=dict(
            nichol=["Nichol et al., Nutrients 12, 29 (2020)", "10.3390/nu12010029", PDF["10"], JPEG],
            eelderink=["Eelderink et al., Am J Clin Nutr 109 (2019)", "10.1093/ajcn/nqz017", PDF["26"]],
        ),
        columns=["minute", "x", "y_top", "y_bottom", "value", "low", "high"],
        curves=curves,
    )


def dump(data):
    # One marker per line for review.
    text = json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2)
    return re.sub(r"\[\s+([\d.,\s-]+)\]", lambda m: "[" + " ".join(m[1].split()) + "]", text) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as path:
        text = dump(extract(args.folder, Path(path)))
    if args.check:
        if text != OUT.read_text(encoding="utf-8"):
            raise SystemExit("Digitisation changed. Check PDF hashes and Poppler version")
    else:
        OUT.write_text(text, encoding="utf-8")
    print(hashlib.sha256(text.encode()).hexdigest(), OUT.name)


if __name__ == "__main__":
    main()
