"""Resolution check for late plasma in five fed studies, from FDA plots.

Only study curves. No clinical or personal recommendations. See
EXPOSURE_MONITOR_FDA_PLAN.md for the frozen comparison.
"""

from __future__ import annotations

import argparse
import json
import re
from itertools import product
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np

from . import exposure_formulation_inputs as f
from . import exposure_monitor as m

OUT = Path(__file__).with_suffix(".json")
PLAN = "1b11596a988d8f14c539bf0640a21321ab1dbbe2"
PRIMARY = ("xr25", "xr10")
TRANSFER = ("lina", "three25T", "three10T")
# Zero-based pixel centres in the original, unresized FDA objects.
POINTS = {
    "xr25": ((680.75, 639.625), (905.875, 652.125), (1292.0, 658.0)),
    "xr10": ((815.25, 953.75), (987.875, 963.0)),
    "lina": ((638.0, 1034.0), (778.0, 1038.0), (1018.0, 1040.0)),
    "three25T": ((578.75, 538.875), (773.25, 551.0), (1105.625, 557.0)),
    "three10T": ((582.625, 514.625), (778.875, 526.75)),
}
HISTORY = (1, 2, 6, 12, 24)
OUTCOMES = (34, 48)
SCALE = "scale_both"
REFERENCE = (m.BASE, SCALE)


def check_registry(k, data):
    arm = f.ARMS[k]
    header = data["protocolSection"]["identificationModule"]
    info = header["orgStudyIdInfo"]["id"]
    if header["nctId"] != arm.registry or re.sub(r"-0*", ".", info) != arm.trial:
        raise ValueError("Registry or protocol number")
    outcomes = data["resultsSection"]["outcomeMeasuresModule"]["outcomeMeasures"]
    area = outcomes[0]
    text = area["title"].lower()
    if "empagliflozin" not in text or "auc0-tz" not in text:
        raise ValueError("Empagliflozin area endpoint")
    # Registry times may be 34h, 34:00h or 34:00.
    clock = re.findall(r"(?<![\d:.])(12|24|34|48|72)(?::00)?h?\b", area["timeFrame"])
    if clock != ["12", "24", "34", "48", "72"]:
        raise ValueError("Different registered schedule")


def registries():
    for k in POINTS:
        n = f.ARMS[k].registry
        req = Request(
            "https://clinicaltrials.gov/api/v2/studies/" + n,
            headers={"User-Agent": "human-worldmodel/1.0 group outcome verification"},
        )
        with urlopen(req, timeout=60) as r:
            if not r.url.startswith("https://"):
                raise ValueError("Registry URL")
            check_registry(k, json.loads(r.read(2000000)))
        print(n, "verified", flush=True)


def verify(folder):
    f.verify(folder)
    for k, points in POINTS.items():
        arm = f.ARMS[k]
        nda, page, width, height, x0, sx, y0, _ = f.FIGURES[arm.obj]
        filename, _, digest = f.resource(nda)
        im = f.ed.figure(folder / filename, digest, page, arm.obj, width, height)
        if k == "lina":
            # The early two-dozen-hour fit to x drifts beyond 24 h.
            # Ticks visible across the full axis are on x = 298 + 10 h.
            if any(
                im[1037:1042, 298 + 10 * h].mean() > 195
                for h in (2, 12, 22, 30, 44, 56, 63)
            ):
                raise ValueError("Check the full-width clock")
            x0, sx = 298.0, 10.0
        for h, (x, y) in zip((*OUTCOMES, 72)[: len(points)], points, strict=True):
            if abs((x - x0) / sx - h) > 0.12 or y >= y0 or not f.visible(im, arm, x, y):
                raise ValueError((k, h, "Registration"))
        if len(points) == 2 and f.visible(im, arm, x0 + 72 * sx, y0 - 2):
            raise ValueError("Review possible additional 72 h marker")


def pixel(k):
    return f.ed.c.m.NM / f.FIGURES[f.ARMS[k].obj][-1]


def inputs(k, zero=0.0):
    arm = f.ARMS[k]
    if k not in POINTS or not -1 <= zero <= 1:
        raise ValueError("Unplanned series or displacement")
    unit = pixel(k)
    y0 = f.FIGURES[arm.obj][-2]
    early = {h: arm.read()[h] + unit * zero for h in HISTORY}
    later = {
        h: (y0 + zero - y) * unit
        for h, (_, y) in zip((*OUTCOMES, 72)[: len(POINTS[k])], POINTS[k], strict=True)
    }
    if min(early.values()) <= 0 or min(later.values()) < 0:
        raise ValueError("Below zero")
    return {
        "study": arm.trial,
        "registry": arm.registry,
        "early": early,
        "later": later,
        "mg": arm.mg,
        "per_pixel": unit,
    }


def verdict(pooled, trials):
    rules = {
        r: all(pooled[m.MAIN][q] < pooled[r][q] for q in ("mae", "malr"))
        for r in REFERENCE
    }
    rules["each"] = all(
        trials[k][m.MAIN]["mae"] < trials[k][m.BASE]["mae"] for k in PRIMARY
    )
    return {"passed": all(rules.values()), "rules": rules}


def compare(bank, zero=0.0):
    values = {k: inputs(k, zero) for k in POINTS}
    rows = {
        k: m.reduce_group(v, m.forecast(bank, v["mg"], v["early"]))
        for k, v in values.items()
    }

    def combine(keys, all_times=False):
        subset = {k: values[k] for k in keys}
        return m.score(
            subset, rows, m.REPORT, lambda h, y, z: all_times or h in OUTCOMES
        )

    trials = {k: combine([k]) for k in values}
    primary = combine(PRIMARY)
    late = {k: v for k, v in values.items() if 72 in v["later"]}
    return {
        "primary": primary,
        "transfer": combine(TRANSFER),
        "overall": combine(values),
        "trials": trials,
        "verdict": verdict(primary, trials),
        "including72": combine(values, True),
        "hour72": m.score(late, rows, m.CHECK, lambda h, y, z: h == 72),
        "groups": {k: {**v, **rows[k]} for k, v in values.items()},
    }


def offsets(net, k, delta):
    """Per-scenario MAE and MALR deltas vs early and rescaled forecasts."""
    if delta not in (1, 2):
        raise ValueError("Expected one or two pixels")
    v = inputs(k)
    a, b = pixel(k), net.central()
    scales = (-delta, 0, delta)
    y = np.array([v["early"][t] for t in HISTORY])
    late = np.array([v["later"][t] for t in OUTCOMES])
    observed = late - a * np.array(list(product(scales, repeat=2)))
    if (observed <= 0).any():
        raise ValueError("A late stress value is not quantifiable")
    result = []
    ix = np.searchsorted(net.clock, OUTCOMES)
    for shift in product(scales, repeat=5):
        draws = (y - np.array(shift) * a).tolist()
        wide, _ = m.observe(net, v["mg"], HISTORY, draws)
        base, _ = m.observe(b, v["mg"], m.PREFIX, draws[:3])
        scale = draws[-1] / base[m.CLOCK.index(24)]
        ref = np.array([base[ix], scale * base[ix], wide[ix]])
        # rows = late readings, methods = two comparators and primary
        mae = abs(ref[None, :, :] - observed[:, None, :]).mean(axis=2)
        malr = abs(np.log(ref[None, :, :] / observed[:, None, :])).mean(axis=2)
        result.append(
            np.column_stack([x[:, 2] - x[:, j] for j in (0, 1) for x in (mae, malr)])
        )
    return np.vstack(result)


def ranges(d):
    return {
        "min": d.min(axis=0),
        "max": d.max(axis=0),
        "n": len(d),
        "wins": np.count_nonzero(d < 0, axis=0).tolist(),
        "all": int(np.all(d < 0, axis=1).sum()),
    }


def paired(left, right):
    """Cross all combinations, keeping the same draws for all methods."""
    mins = (left.min(axis=0) + right.min(axis=0)) * 0.5
    maxes = (left.max(axis=0) + right.max(axis=0)) * 0.5
    wins = np.zeros(4, int)
    joint = 0
    for start in range(0, len(left), 64):
        block = left[start : start + 64]
        better = block[:, None, :] + right[None, :, :] < 0
        wins += better.sum(axis=(0, 1))
        # The protocol also requires improvement over the early forecast
        # in absolute error in each primary trial.
        joint += int(
            (
                np.all(better, axis=2)
                & (block[:, 0, None] < 0)
                & (right[None, :, 0] < 0)
            ).sum()
        )
    return {
        "min": mins,
        "max": maxes,
        "n": len(left) * len(right),
        "wins": wins.tolist(),
        "all": joint,
    }


def stress(net, delta):
    scenarios = {k: offsets(net, k, delta) for k in POINTS}
    return {
        "primary": paired(*(scenarios[k] for k in PRIMARY)),
        "trials": {k: ranges(d) for k, d in scenarios.items()},
    }


def run():
    net = m.bank("fed", 100.0, 3)
    standard = compare(net)
    print(standard["verdict"], flush=True)
    axes = {}
    for shift in (-1, 1):
        rows = compare(net, shift)
        axes[str(shift)] = {
            k: rows[k] for k in ("primary", "verdict", "overall", "hour72")
        }
    stresses = {}
    for delta in (1, 2):
        stresses[str(delta)] = stress(net, delta)
        print(delta, stresses[str(delta)]["primary"], flush=True)
    refined = compare(m.bank("fed", 100.0, 5))
    return {
        "plan": PLAN,
        "central": standard,
        "refined": refined,
        "axes": axes,
        "stress": stresses,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--registries", action="store_true")
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()
    if args.fetch:
        f.fetch(args.folder)
    if args.registries:
        registries()
    verify(args.folder)
    result = run()
    args.out.write_text(
        json.dumps(m.a.w.simplify(result, n=12), indent=2, allow_nan=False) + "\n"
    )
