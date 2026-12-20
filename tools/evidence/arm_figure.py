"""Draw fitted marker paths and the prespecified held-out comparison."""

from __future__ import annotations

import argparse
import json
from html import escape

if __package__:
    from . import arm_motion as arm
else:
    import arm_motion as arm

FILE = arm.HERE / "arm_forecast.svg"
INK = "#1c364b"
GRAY = "#577187"
MINT = "#08776c"
AMBER = "#bc5521"
BLUE = "#3e6fc0"


def figure():
    data = json.loads(
        arm.ASSET.read_text(encoding="utf-8").split(".ReachWeights = ")[1].strip()[:-1]
    )
    report = json.loads(arm.REPORT.read_text(encoding="utf-8"))
    parts = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1160" height="526" viewBox="0 0 1160 526" role="img" aria-labelledby="title desc">',
        '<title id="title">U-Limb movement forecasts at half a second</title>',
        '<desc id="desc">The fitted paths show the largest separation near the mouth. The action model improved the most for a mimed bite. Models were re-fitted without each test participant.</desc>',
        '<rect width="1160" height="526" fill="#f8fbfd" rx="16"/>',
        '<g font-family="system-ui, sans-serif">',
    ]
    add = parts.append

    def text(x, y, label, size=15, color=INK, bold=400, anchor="start"):
        add(
            f'<text x="{x}" y="{y}" font-size="{size}" fill="{color}" font-weight="{bold}" text-anchor="{anchor}">{escape(label)}</text>'
        )

    def line(x, y, X, Y, color="#d8e5ec", width=1):
        add(
            f'<path d="M{x} {y} L{X} {Y}" fill="none" stroke="{color}" stroke-width="{width}"/>'
        )

    def dot(x, y, color, r=5):
        add(
            f'<circle cx="{x}" cy="{y}" r="{r}" fill="{color}" stroke="#f8fbfd" stroke-width="1.5"/>'
        )

    text(32, 42, "A   Learned wrist paths", 23, INK, 650)
    text(32, 69, "Side view · relative to the initial shoulder marker", 15, GRAY)
    line(531, 28, 531, 492)
    text(568, 42, "B   Wrist error at +0.50 s", 23, INK, 650)
    text(568, 69, "Leave one person out · mean 3D distance in mm", 15, GRAY)
    text(29, 124, "Up (mm)", 14, GRAY)
    X = lambda z: 74 + 0.73 * z
    Y = lambda y: 219 - 0.73 * y
    for z in range(0, 501, 100):
        line(X(z), Y(-300), X(z), Y(110))
        text(X(z), 463, str(z), 14, GRAY, anchor="middle")
    for u in range(-300, 101, 100):
        line(X(0), Y(u), X(520), Y(u))
        text(62, Y(u) + 5, str(u), 14, GRAY, anchor="end")
    text(271, 494, "Forward (mm)", 15, GRAY, anchor="middle")
    for j, (name, color) in enumerate(
        zip(arm.TASKS.values(), [MINT, BLUE, AMBER], strict=True)
    ):
        xy = arm.trajectory(data["models"][name])
        points = [(round(X(z), 2), round(Y(y), 2)) for _, y, z in xy[:, :3]]
        for chunk, attr in [
            (points[:51], ""),
            (points[50:], ' stroke-dasharray="4 4"'),
        ]:
            path = "M" + "L".join(f"{x} {y}" for x, y in chunk)
            add(
                f'<path d="{path}" fill="none" stroke="{color}" stroke-width="3" stroke-linejoin="round"{attr}/>'
            )
        dot(*points[0], color)
        dot(*points[xy[:, 1].argmax()], color)
        x = 132 + j * 116
        line(x, 109, x + 25, 109, color, 3)
        text(x + 32, 114, name.capitalize())
    text(86, 183, "Shoulder", 13, GRAY)
    dot(X(0), Y(0), GRAY)
    text(85, 315, "Dashed after", 13, GRAY)
    text(85, 334, "half the cycle", 13, GRAY)
    x = lambda mm: 755 + 6.3 * (mm - 80)
    for u in [80, 90, 100, 110, 120]:
        line(x(u), 149, x(u), 377)
        text(x(u), 402, str(u), 14, GRAY, anchor="middle")
    for k, label, color in [(585, "Pooled", GRAY), (706, "Action", MINT)]:
        dot(k, 110, color, 6)
        text(k + 14, 115, label)
    text(1116, 115, "Difference", 14, GRAY, anchor="end")
    for i, name in enumerate([*arm.TASKS.values(), "all"]):
        result = report["combined"] if name == "all" else report["by_task"][name]
        r = result["error_mm"]["500"]
        y = 171 + 60 * i
        text(
            571,
            y + 5,
            name.capitalize() + " (n = " + str(result["people"]) + ")",
            16,
            INK,
            650 if i == 3 else 450,
        )
        line(x(r["action"]), y, x(r["pooled"]), y, "#9fb4c2", 3)
        dot(x(r["pooled"]), y, GRAY, 6)
        dot(x(r["action"]), y, MINT, 6)
        text(
            1116,
            y + 6,
            f"{r['action'] - r['pooled']:+.1f}".replace("-", "−"),
            17,
            MINT,
            630,
            "end",
        )
    primary = report["combined"]["action_minus_pooled_500ms"]
    low, high = primary["interval_mm"]
    gap = (
        f"{primary['mean_mm']:.1f} mm   (95% interval {low:.1f} to {high:.1f})".replace(
            "-", "−"
        )
    )
    text(573, 451, "Action minus pooled    " + gap, 17, INK, 610)
    text(573, 484, "20 people · 160 trials · person-level resampling", 15, GRAY)
    return "\n".join(parts + ["</g>", "</svg>", ""])


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    if cli.parse_args().check:
        if FILE.read_text(encoding="utf-8") != figure():
            raise SystemExit("Regenerate arm_forecast.svg")
    else:
        FILE.write_text(figure(), encoding="utf-8")
