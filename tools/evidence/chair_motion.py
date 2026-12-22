"""Export COMFI medians, a causal linear predictor and the comparison plot."""

from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

if __package__:
    from .chair_transfer import (
        CHANNELS,
        DIRECTIONS,
        RATE,
        fit,
        load,
        rounded,
        shapes,
        template,
        windows,
    )
else:
    from chair_transfer import (
        CHANNELS,
        DIRECTIONS,
        RATE,
        fit,
        load,
        rounded,
        shapes,
        template,
        windows,
    )

HERE = Path(__file__).resolve().parent
ASSET = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_chair_motion.js"


def build(folder):
    records = load(folder, "comfi")
    hz = RATE["comfi"]
    counts = Counter()
    pairs = [shapes(x, hz, counts) for x in records]
    if not all(pairs):
        raise ValueError("Incomplete pairs")
    curves, _, times = template(pairs)
    bias, weights = fit([windows(x, hz) for x in records])
    result = {
        "people": len(records),
        "forecast": rounded({"bias": bias, "weights": weights.tolist()}, 10),
    }
    for i, k in enumerate(DIRECTIONS):
        result[k] = {
            "count": counts[k],
            "seconds": round(float(times[i]), 6),
            **dict(zip(CHANNELS, rounded(curves[i].T.tolist(), 4), strict=True)),
        }
    return result


def script(data):
    return (
        "// Adapted from Chalabi et al., COMFI, Zenodo 18163808, CC BY 4.0. See tools/evidence/CHAIR.md.\n"
        "(globalThis.HWMStudio ||= {}).ChairMotion = "
        + json.dumps(data, allow_nan=False, separators=(",", ":"))
        + ";\n"
    )


def plot(data, metrics):
    teal, ink, red, quiet = "#007569", "#122c40", "#ba4a2e", "#536b7b"
    parts = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1060 456" width="1060" height="456" role="img">',
        "<title>Chair transfers and quarter-second prediction</title>",
        "<desc>Recorded descent takes the trunk further forward at mid-transfer. Extending current velocity is unreliable during motion. Holding still is useful near rest.</desc>",
        '<rect width="1060" height="456" rx="16" fill="#f7faf9"/>',
        f'<g font-family="Arial, sans-serif" font-size="15" fill="{ink}">',
    ]

    def label(x, y, s, size=15, ink=ink, anchor="start", bold=400):
        parts.append(
            f'<text x="{x}" y="{y}" fill="{ink}" font-size="{size}" font-weight="{bold}" text-anchor="{anchor}">{s}</text>'
        )

    def path(d, c, w=1, dash=""):
        extra = f' stroke-dasharray="{dash}"' if dash else ""
        parts.append(
            f'<path fill="none" d="{d}" stroke="{c}" stroke-width="{w}"{extra}/>'
        )

    for x, tag, title, detail in [
        (
            36,
            "A    /    COMFI",
            "Forward trunk inclination",
            "Relative to upright, degrees",
        ),
        (
            552,
            "B    /    LG-MIAR",
            "Hip height forecast error",
            "250 ms ahead, mean absolute error in mm",
        ),
    ]:
        label(x, 38, tag, 14, teal, bold=700)
        label(x, 71, title, 23, bold=700)
        label(x, 97, detail, 16, quiet)
    path("M516 28V425", "#cddadb")
    for i in range(5):
        y = 356 - 48 * i
        label(60, y + 5, str(10 * i), 15, quiet, "end")
        path(f"M73 {y}H476", "#dce4e4")
    for k, color, dash, x, text in [
        ("rise", teal, "", 74, "Rise"),
        ("lower", red, "8 5", 204, "Lower, reversed"),
    ]:
        y = data[k]["lean"]
        curve = y if k == "rise" else y[::-1]
        d = "M" + " L".join(
            f"{73 + 4.03 * i:.2f} {356 - 4.8 * v:.2f}" for i, v in enumerate(curve)
        )
        path(d, color, 3.3, dash)
        path(f"M{x} 129h29", color, 3.3, dash)
        label(x + 39, 134, text, 16)
    for i, t in enumerate(["0", "25", "50", "75", "100"]):
        label(73 + 100.75 * i, 382, t + "%", 14, quiet, "middle")
    label(274, 421, "Seated  →  upright, aligned time", 16, ink, "middle")
    for x, color, text in [(554, teal, "Moving"), (714, "#8a9da9", "Slower")]:
        path(f"M{x} 129h26", color, 9)
        label(x + 34, 134, text, 16)
    for i, (k, name) in enumerate(
        [
            ("full", "Full model"),
            ("height", "Height only"),
            ("velocity", "Velocity"),
            ("hold", "Hold"),
        ]
    ):
        y = 181 + 51 * i
        label(552, y + 6, name, 16)
        for dy, group, color in [(-8, "moving", teal), (10, "other", "#8a9da9")]:
            v = metrics[group]["mae_mm"][k]
            w = 3.76 * v
            path(f"M672 {y + dy}h{w:.2f}", color, 11)
            label(round(682 + w, 2), y + dy + 5, f"{v:.1f}", 14)
    label(552, 394, "Moving means over 0.10 m/s in the last 100 ms.", 15, quiet)
    label(552, 420, "External test, 12 people given equal weight.", 15, quiet)
    parts.append("</g></svg>")
    return "\n".join(parts) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    motion = build(args.directory)
    metrics = json.loads((HERE / "chair_controls.json").read_text())["miar"]
    for path, content in [
        (ASSET, script(motion)),
        (HERE / "chair.svg", plot(motion, metrics)),
    ]:
        if args.check:
            if path.read_text(encoding="utf-8") != content:
                raise SystemExit(f"Stale {path.name}")
        else:
            path.write_text(content, encoding="utf-8")
        print(path.name, len(content))


if __name__ == "__main__":
    main()
