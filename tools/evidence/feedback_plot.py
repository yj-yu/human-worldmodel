"""Rebuild the paired error figure directly from aggregate results."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).parent
OUTPUT = ROOT / "feedback.svg"


def comparisons():
    report = json.loads((ROOT / "feedback.json").read_text())
    joint = json.loads((ROOT / "feedback_transfer.json").read_text())
    for key, site in [
        ("plan", "brno"),
        ("plan", "duke"),
        ("blind", "brno"),
        ("blind", "duke"),
        ("blind", "glucdict_local"),
        ("blind", "glucdict_utc"),
    ]:
        section = joint[site] if key == "blind" else report[site][key]
        n = (joint[site] if key == "blind" else report[site])["evaluation"]
        info = section["scores"]["glucose_mg_dl"]["60"]["both_minus"]["glucose"]
        name = {
            "brno": "Brno",
            "duke": "Duke",
            "glucdict_local": "Glucdict · local",
            "glucdict_utc": "Glucdict · UTC",
        }[site]
        yield name, n, info


def signed(x):
    return f"{x:+.3f}".replace("-", "−")


def figure():
    ink = "#173548"
    green = "#02645b"
    rose = "#a73d23"
    dim = "#506578"
    txt = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 980 566" width="980" height="566" role="img" aria-labelledby="title summary">',
        '<title id="title">Effect of adding pulse on glucose forecast error at 60 minutes</title>',
        '<desc id="summary">Negative changes in Brno, positive in Duke. The Glucdict local-time interval crosses zero. The UTC analysis uses the same recordings.</desc>',
        '<rect width="980" height="566" rx="16" fill="#fafcfd"/>',
        '<g font-family="DejaVu Sans, Arial, sans-serif">',
    ]

    def label(x, y, s, c=ink, size=15, bold=False, anchor="start"):
        txt.append(
            f'<text x="{x}" y="{y}" fill="{c}" font-size="{size}" font-weight="{700 if bold else 400}" text-anchor="{anchor}">{s}</text>'
        )

    def line(x, y, r, z, c, weight=1):
        txt.append(
            f'<path d="M{x} {y} L{r} {z}" stroke="{c}" stroke-width="{weight}"/>'
        )

    label(28, 38, "Does pulse improve the next glucose forecast?", ink, 25, True)
    label(
        28,
        67,
        "Both sensors minus CGM alone  ·  updates until +30 min  ·  change in mean absolute error at +60 min",
        dim,
        16,
    )

    def scale(v):
        return round(395 + v * 585, 2)

    for v in range(-2, 6):
        x = scale(v / 10)
        line(x, 118, x, 452, ink if not v else "#dce4eb", 1.5 if not v else 1)
        label(
            x,
            475,
            str(v / 10).replace("-", "−") if v else "0",
            dim,
            14,
            anchor="middle",
        )
    label(28, 105, "Diary available", ink, 16, True)
    label(235, 105, "Starts", dim, 14, True, "end")
    label(381, 105, "Smaller error", green, 14, True, "end")
    label(413, 105, "Larger error", rose, 14, True)
    label(844, 105, "Δ mg/dL  [95% interval]", dim, 14, True, "middle")
    line(28, 223, 952, 223, "#dce4eb")
    label(28, 256, "No diaries", ink, 16, True)
    for y, (site, n, v) in zip(
        [146, 192, 292, 338, 384, 430], comparisons(), strict=True
    ):
        mean = v["change"]
        a, b = v["interval"]
        c = green if b < 0 else rose if a > 0 else dim
        label(28, y + 5, site)
        label(235, y + 5, f"{n['origins']:,}", dim, 15, False, "end")
        line(scale(a), y, scale(b), y, c, 3)
        for endpoint in [a, b]:
            x = scale(endpoint)
            line(x, y - 6, x, y + 6, c, 2)
        txt.append(
            f'<circle cx="{scale(mean)}" cy="{y}" r="6.5" fill="{c}" stroke="white" stroke-width="1.5"/>'
        )
        label(794, y + 5, signed(mean), c, 16, True, "end")
        label(808, y + 5, f"[{signed(a)}, {signed(b)}]", ink, 15)
    line(28, 491, 952, 491, "#dce4eb")
    label(
        28,
        518,
        "10,000 paired resamples of 12 Brno participants, 15 Duke participants or 13 Glucdict folders.",
        dim,
        15,
    )
    label(
        28,
        542,
        "Diary entries include future logs. Duke lacks a movement diary. The two clocks use the same Glucdict release.",
        dim,
        15,
    )
    return "\n".join([*txt, "</g></svg>", ""])


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    if cli.parse_args().check:
        if OUTPUT.read_text() != figure():
            raise SystemExit("Stale feedback plot")
    else:
        OUTPUT.write_text(figure())
