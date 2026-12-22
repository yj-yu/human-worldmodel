"""Recreate the walking manuscript from six pinned, public group reports."""

from __future__ import annotations

import argparse
import json
import re
from hashlib import sha256
from html import escape
from pathlib import Path

if __package__:
    from . import meal_paper as art
    from . import rhythm_assets as archive
else:
    import meal_paper as art
    import rhythm_assets as archive

PAPER = Path(__file__).resolve().parents[2] / "docs/research/rhythm.html"
MOTION = "4a7b6062a0835609415441687dbc17e490b3e54e74aa0757630e647e0cc53813"
tr, txt, line, dot, diamond = art.tr, art.txt, art.line, art.dot, art.diamond
SIGNALS = {
    "b": "Breaths/min",
    "q": "Ventilation (L/min)",
    "v": "Volume (L)",
    "o": "O₂ (mL/kg/min)",
    "h": "Pulse (bpm)",
}
LABELS = {
    "arbitrary": "Synthetic",
    "current": "Current",
    "trailing": "Trailing",
    "fitted": "Learned",
    "rate": "New cadence",
    "fresh": "New cue + rate",
}
SENSORS = {
    "belt": "Chest belt",
    "gyro": "Angular velocity",
    "x": "Acceleration X",
    "y": "Acceleration Y",
    "z": "Acceleration Z",
    "norm": "Acceleration norm",
}

SOURCES = (
    (
        "Molina Arias L, Ciężarek P, Smoleń M, Broniec-Wójcik A, Zyznawska J. Treadmill Walking at Prescribed Strides per Breath: Kinematics, Respiration, and Gas Exchange. AGH University of Krakow. RODBUK v1, 2026. CC BY 4.0.",
        "10.58032/AGH/D5WLM0",
    ),
    (
        "O’Halloran J, Hamill J, McDermott WJ et al. Locomotor-respiratory coupling patterns and oxygen consumption during walking above and below preferred stride frequency. Eur J Appl Physiol. 2012. Abstract consulted.",
        "10.1007/s00421-011-2040-y",
    ),
    (
        "Hoffmann CP, Torregrosa G, Bardy BG. Sound stabilizes locomotor-respiratory coupling and reduces energy cost. PLoS One. 2012.",
        "10.1371/journal.pone.0045206",
    ),
    (
        "Harbour E, van Rheden V, Schwameder H, Finkenzeller T. Step-adaptive sound guidance enhances locomotor-respiratory coupling in novice female runners: A proof-of-concept study. Front Sports Act Living. 2023.",
        "10.3389/fspor.2023.1112663",
    ),
    (
        "Daley MA, Bramble DM, Carrier DR. Impact loading and locomotor-respiratory coordination significantly influence breathing dynamics in running humans. PLoS One. 2013.",
        "10.1371/journal.pone.0070752",
    ),
    (
        "McCamley J, Denton W, Lyden E, Yentes JM. Measuring Coupling of Rhythmical Time Series Using Cross Sample Entropy and Cross Recurrence Quantification Analysis. Comput Math Methods Med. 2017.",
        "10.1155/2017/7960467",
    ),
    (
        "Harbour E, Lasshofer M, Genitrini M, Schwameder H. Enhanced Breathing Pattern Detection during Running Using Wearable Sensors. Sensors. 2021.",
        "10.3390/s21165606",
    ),
    (
        "Heyde C, Leutheuser H, Eskofier B et al. Respiratory inductance plethysmography—a rationale for validity during exercise. Med Sci Sports Exerc. 2014. Abstract consulted.",
        "10.1249/mss.0000000000000130",
    ),
    (
        "Leutheuser H, Heyde C, Gollhofer A, Eskofier BM. Comparison of a priori calibration models for respiratory inductance plethysmography during running. Annu Int Conf IEEE Eng Med Biol Soc. 2014. Abstract consulted.",
        "10.1109/embc.2014.6945091",
    ),
)


def load():
    d = {
        k.removeprefix("rhythm").lstrip("_") or "mean": archive.report(k)
        for k in archive.PINS
    }
    motion = Path(__file__).with_name("rhythm_motion_results.json").read_bytes()
    if sha256(motion).hexdigest() != MOTION:
        raise ValueError("Verify movement results")
    d["motion"] = json.loads(motion)
    if (
        len({v["source"] for v in d.values()}) != 1
        or len({v["belt"] for v in d.values() if "belt" in v}) != 1
    ):
        raise ValueError("Source mismatch")
    m = d["motion"]["all"]
    a = d["drift"]["all"]
    if not (
        a["eligible"] == 420
        and m["increments"] == m["offset_increments"] == a["comparisons"] == 20160
        and m["offset_ms"]["current"]["0"]["agreement"]
        == a["blocks"]["0-24"]["direction"]["means"]["current"]
        and d["phase"]["base_eligible"]
        == d["clock"]["joint"]["all"]["2.0"]["forecasts"]
        == 4956
        and len(d["mean"]["joint_by_ratio"]) == 6
        and d["mean"]["audit"]["ascending"] == 12
    ):
        raise ValueError("Check denominators and ordering")
    return d


def refs():
    for i, (source, doi) in enumerate(SOURCES, 1):
        yield f'<li id="ref{i}">{escape(source)} <a href="https://doi.org/{doi}">{doi}</a></li>'


def s(x, dec=3):
    return f"{x:+.{dec}f}".replace("-", "−")


def ci(x, scale=1, dec=3):
    return "[" + ", ".join(s(z * scale, dec) for z in x["ci"]) + "]"


def mae(d):
    for k, label in SIGNALS.items():
        row = d["mean"]["joint"][k]["initial"]
        delta = row["changes"]["command-context"]
        yield tr(
            label,
            *(
                f"{row['models'][m]['mae']:.3f}"
                for m in ("target", "context", "command")
            ),
            s(delta["change"]),
            ci(delta),
        )


def transfer(d):
    for k, label in SIGNALS.items():
        y = d["transfer"]["four_minus_two_point_five"][k]
        yield tr(
            label,
            s(y["observed"]),
            s(y["models"]["command"]["mean"]),
            s(y["models"]["transfer"]["mean"]),
            *(f"{y['models'][m]['mae']:.3f}" for m in ("zero", "transfer")),
        )


def short(d):
    a = d["phase"]["joint"]["all"]
    for k, b in a["base"].items():
        c = d["clock"]["joint"]["all"][k]
        yield tr(
            f"{float(k):g} s",
            f"{b['mae']['damped']:.4f}",
            f"{b['mae']['driven']:.4f}",
            f"{a['earlier'][k]['mae']['personal']:.4f}",
            f"{c['mae']['equilibrium']:.4f}",
            f"{c['direction']['equilibrium']['agreement']:.2%}",
        )


def long(d):
    v = d["drift"]["all"]["blocks"]
    for k, name in LABELS.items():
        yield tr(
            name,
            *(f"{v[z]['direction']['means'][k]:.2%}" for z in ("0-4", "20-24", "0-24")),
            f"{v['0-24']['cue_error']['means'][k]:.4f}",
            f"{v['0-24']['mae']['means'][k]:.4f}",
        )


def motion(d):
    for k, name in SENSORS.items():
        v = d["motion"]["all"]["sensors"][k]
        yield tr(
            name,
            f"{v['agreement']:.2%}",
            f"{v['mae']:.4f}",
            f"{v['mae_zero']:.4f}",
            ci(v["belt_minus_sensor"], 100, 2) if k != "belt" else "—",
        )


def orders(d):
    for k, label in SIGNALS.items():
        row = d["mean"]["joint"][k]
        yield tr(
            label,
            *(
                f"{row['initial']['models'][m]['mae']:.3f}"
                for m in ("context", "order", "both")
            ),
            *(f"{row['feedback']['models'][m]['mae']:.3f}" for m in ("update", "hold")),
        )


def curve(points, style):
    yield (
        '<polyline fill="none" class="'
        + style
        + '" points="'
        + " ".join(f"{x:.2f},{y:.2f}" for x, y in points)
        + '"/>'
    )


def overview(d, small):
    r = d["drift"]["all"]["blocks"]["0-24"]["direction"]["means"]
    left, right, edge = (12, 287, 296) if small else (205, 553, 635)
    first, dy = (46, 49) if small else (25, 37)
    labels = (
        "Synthetic starting phase",
        "Cue at the start",
        "Cue and cadence every 2 s",
    )
    for j, (k, label) in enumerate(
        zip(("arbitrary", "current", "fresh"), labels, strict=True)
    ):
        y = first + j * dy
        pos = left + (right - left) * r[k]
        style = "slope" if j == 0 else "bar"
        color = "rust" if j == 0 else "teal"
        center = left + (right - left) * 0.5
        yield line(left, y, right, y, "tie")
        yield line(center, y - 9, center, y + 9, "mark")
        yield line(left, y, pos, y, style)
        yield dot(pos, y, color)
        ty = y - 16 if small else y + 4
        yield txt(5, ty, label, "head")
        yield txt(edge, ty, f"{r[k]:.2%}", "warm" if not j else "accent", "end")
    for x, v in ((left, "0"), (center, "50"), (right, "100%")):
        yield txt(x, first + 2 * dy + 23, v, "tick", "middle" if x < right else "end")


def windows(d, small):
    left, right = (13, 283) if small else (177, 612)
    first, dy = (41, 51) if small else (26, 37)

    def xx(s):
        return left + (right - left) * (s - 60) / 180

    labels = ("Earlier belt fit", "Long forecasts", "Gas exchange")
    for i, name in enumerate(labels):
        y = first + dy * i
        yield txt(4, y - 16 if small else y + 4, name, "head")
        yield line(left, y, right, y, "grid")
        intervals = (
            [(60, 115, "rust")]
            if i == 0
            else [(k, k + 24, "teal") for k in range(120, 240, 24)]
            if i == 1
            else [(60, 120, "rust"), (120, 240, "teal")]
        )
        for a, b, c in intervals:
            yield f'<rect x="{xx(a):.2f}" y="{y - 6}" width="{xx(b) - xx(a) - 1.7:.2f}" height="12" rx="2" class="{c}"/>'
    for k in (60, 120, 180, 240):
        yield txt(xx(k), first + 2 * dy + 24, str(k), "tick", "middle")


def rates(d, small):
    for index, (name, title, scale) in enumerate(
        (
            ("b", "Breaths per minute", (10, 20, 30, 40)),
            ("q", "Ventilation in L/min", (20, 25, 30, 35)),
        )
    ):
        left = 32 if small else 35 + 320 * index
        top = 43 + 209 * index if small else 45
        w, h = (245, 127) if small else (248, 152)
        bottom = top + h
        yield txt(left, top - 22, title, "head")

        def pos(v, bottom=bottom, h=h, scale=scale):
            return bottom - h * (v - scale[0]) / (scale[-1] - scale[0])

        for a in scale:
            yield line(left, pos(a), left + w, pos(a))
            yield txt(left - 9, pos(a) + 4, str(a), "tick", "end")
        for i in range(6):
            yield txt(left + w * i / 5, bottom + 21, str(i + 3), "tick", "middle")
        for j, method in enumerate(("observed", "command")):
            vals = [
                d["mean"]["joint_by_ratio"][str((i + 3) / 2)][name]["mean_sd"][method][
                    0
                ]
                for i in range(6)
            ]
            pts = [(left + w * i / 5, pos(v)) for i, v in enumerate(vals)]
            yield from curve(pts, "slope" if j else "bar")
            for x, y in pts:
                yield diamond(x, y, "rust") if j else dot(x, y, "teal")


def leads(d, small):
    a = d["phase"]["joint"]["all"]["base"]
    left = 38
    w = 238 if small else 558
    top = 22
    height = 149

    def pos(v):
        return top + height * (0.54 - v) / 0.08

    for tick in (0.46, 0.48, 0.5, 0.52, 0.54):
        yield line(left, pos(tick), left + w, pos(tick))
        yield txt(left - 6, pos(tick) + 4, f"{tick:.2f}", "tick", "end")
    values = [0.5, 1.0, 2.0, 4.0]

    def xx(v):
        return left + w * (v - 0.5) / 3.5

    for t in values:
        yield txt(xx(t), top + height + 22, f"{t:g} s", "tick", "middle")
    for k in ("damped", "driven", "personal"):
        arr = d["phase"]["joint"]["all"]["earlier"] if k == "personal" else a
        pairs = [(xx(v), pos(arr[str(v)]["mae"][k])) for v in values]
        yield from curve(
            pairs, {"damped": "slope", "driven": "bar", "personal": "dark"}[k]
        )
        for x, y in pairs:
            if k == "driven":
                yield dot(x, y, "teal", 3.5)
            elif k == "damped":
                yield diamond(x, y, "rust")
            else:
                yield dot(x, y, "cross", 3.9)


def drift(d, small):
    a = d["drift"]["all"]["blocks"]
    left = 31
    w = 245 if small else 564
    y = lambda z: 173 - 150 * (z - 0.74) / 0.07
    for tick in (74, 76, 78, 80):
        yield line(left, y(tick / 100), left + w, y(tick / 100))
        yield txt(left - 7, y(tick / 100) + 4, str(tick), "tick", "end")
    for i in range(6):
        yield txt(left + w * i / 5, 194, f"{4 * i}–{4 * i + 4}", "tick", "middle")
    for k in ("current", "fresh"):
        vals = [a[f"{i}-{i + 4}"]["direction"]["means"][k] for i in range(0, 24, 4)]
        pts = [(left + w * i / 5, y(v)) for i, v in enumerate(vals)]
        yield from curve(pts, "slope" if k == "current" else "bar")
        for x, z in pts:
            yield diamond(x, z, "rust") if k == "current" else dot(x, z, "teal")


def offsets(d, small):
    a = d["motion"]["all"]["offset_ms"]["current"]
    left = 36
    w = 238 if small else 562
    y = lambda z: 162 - 141 * (z - 0.7) / 0.1
    x = lambda t: left + w * (t + 250) / 500
    for tick in (70, 75, 80):
        yield line(left, y(tick / 100), left + w, y(tick / 100))
        yield txt(left - 8, y(tick / 100) + 4, str(tick), "tick", "end")
    yield line(x(0), 21, x(0), 162, "mark")
    for k in (-250, -100, 0, 100, 250):
        z = a[str(k)]["agreement"]
        label = "0" if not k else s(k, 0)
        yield txt(x(k), 182, label, "tick", "middle")
        yield line(x(k), 162, x(k), y(z), "bar" if k == 0 else "slope")
        yield dot(x(k), y(z), "teal" if k == 0 else "rust")
        yield txt(
            x(k), y(z) - 10, f"{z * 100:.1f}", "accent" if k == 0 else "warm", "middle"
        )


def plans(d):
    for key, tag in (
        ("mean", "Average response"),
        ("transfer", "Earlier command"),
        ("phase", "Belt history"),
        ("clock", "Cue without belt"),
        ("drift", "Long forecast"),
        ("motion", "Motion controls"),
    ):
        suffix = "" if key == "mean" else "_" + key
        pin = d[key]["protocol"]
        root = "https://github.com/yj-yu/human-worldmodel/blob"
        plan = f"{root}/{pin}/tools/evidence/RHYTHM{suffix.upper()}_PROTOCOL.md"
        out = f"{root}/5369867943a8e633e79cafae90f55ac1be099245/tools/evidence/rhythm{suffix}_results.json"
        yield f'<li><b>{tag}</b> &nbsp; <a href="{plan}">Plan {pin[:7]}</a> · <a href="{out}">Group report</a></li>'


def render(source):
    d = load()
    parts = {
        k.__name__: k(d) for k in (mae, transfer, short, long, motion, orders, plans)
    }
    parts["refs"] = refs()
    for small in (False, True):
        for fig in (overview, windows, rates, leads, drift, offsets):
            parts[("m_" if small else "") + fig.__name__] = fig(d, small)
    for tag in ("begin", "end"):
        if sorted(re.findall(r"<!-- " + tag + r" (\w+) -->", source)) != sorted(parts):
            raise ValueError("Review document markers")
    for k, v in parts.items():
        first, last = f"<!-- begin {k} -->", f"<!-- end {k} -->"
        head, body = source.split(first)
        _, tail = body.split(last)
        source = head + first + "\n" + "\n".join(v) + "\n" + last + tail
    return art.labels(source)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    before = PAPER.read_text()
    after = render(before)
    if args.check:
        if after != before:
            raise SystemExit("Rebuild the walking draft")
    else:
        PAPER.write_text(after)
