"""Condition group glucose paths on one extra observation. See EXPOSURE_UPDATE_PLAN."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
from statistics import mean

from . import exposure_return_score as dev
from .exposure_train import simplify

PLAN = "d00f18331bf9f08d372d961c8f37e5ea6f896757"
OUT = Path(__file__).with_name("exposure_update_fit.json")
TIMES = (0, 120, 150, 180, 240)
TARGET = TIMES[3:]
KEY = "offset"
REF = ("straight", "restart", "hold")
MMOL = dev.fit.MMOL

# Figure origin, downward points/pixels per mmol/L or mg/dL, conversion
# to mg/dL, margin after conversion. Separate TCF7L2 panel axes.
AXES = {
    "muscle": (161.0013, (161.0013 - 71.9779) / 14, MMOL, 2.0),
    "moxi": (1173.0, (622.0 - 71.0) / 4, MMOL, 3 * MMOL * 4 / 551.0),
    "symptoms": (815.0, 3.30, 1.0, 3 / 3.30),
    "cc": (181.534, (181.534 - 75.146) / 12, MMOL, 2.0),
    "tt_tc": (180.933, (180.933 - 74.546) / 12, MMOL, 2.0),
    "kir": (432.441, (432.441 - 321.976) / 12, MMOL, 2.0),
}
# The two close markers at moxifloxacin time zero use the red circle's
# visible lower arc and grey triangle. Read the actual zero-minute pair,
# not either of the two earlier fasting points.
EARLY = {
    "muscle": {
        "control": [124.8724, 119.754, 129.6203],
        "carrier": [125.9105, 91.5626, 105.4355],
    },
    "moxi": {"placebo": [496.5, 445.5, 536.5], "active": [507.0, 413.5, 530.0]},
    "symptoms": {"all": [556.0, 438.5, 465.0]},
    "tcf": {
        "cc": [134.622, 113.4645, 126.7475],
        "tt_tc": [132.5785, 106.011, 124.1635],
    },
    "kir": {"ee": [383.8985, 365.81, 377.727], "kk": [384.0875, 369.578, 381.0255]},
}
PDF = {
    "muscle": (
        "11659169",
        "288830eb5e5ae965af1295ff4d6da4f451995af6b1062d612f0b70650150c1a5",
    ),
    "moxi": (
        "10087839",
        "f3d592d90ff8a88cf4f781e3cde55a269ed5ef0edf7534287927d1dab5cc2f0b",
    ),
    "symptoms": (
        "11971238",
        "c430d040ed56d5b802e88fc91779ddb786b679a00f5a62f1b4425b26c03f612f",
    ),
    "tcf": (
        "2809956",
        "d1e9f072e9703c5d37e7a481fd3e78ec23d815b6d632ab839ba13d09fced308f",
    ),
    "kir": (
        "2712777",
        "656f50d376910b4c2f587f353238f4ec5e8bd8793262bfe5a54c8017aab52655",
    ),
}


def axis(study, arm):
    return AXES[arm if study == "tcf" else study]


def convert(study, arm, centers):
    origin, scale, unit, _ = axis(study, arm)
    return [(origin - y) * unit / scale for y in centers]


def development():
    previous = dev.evaluate()
    data = {"liu": dev.fit.ext.dev.OBS, "chen": dev.fit.ext.evaluate()["observed"]}
    for study, curves in dev.fit.Y.items():
        data[study] = {k: previous["observed"][k] for k in curves}
    keep = [dev.TIMES.index(t) for t in TIMES]
    return {
        name: {k: [y[i] for i in keep] for k, y in curves.items()}
        for name, curves in data.items()
    }


def line(early, t):
    return early[1] + (early[0] - early[1]) * (t - 120) / 120


def learn(data):
    """Independent gains, each shrunk toward the unscaled offset.

    Minimize study-balanced MSE + 20^2 (g - 1)^2 analytically.
    """
    if not data or any(not rows for rows in data.values()):
        raise ValueError("Expected at least one training publication")
    num = [400.0, 400.0]
    den = 400.0
    for curves in data.values():
        w = 1 / (len(curves) * len(data))
        for y in curves.values():
            if len(y) != 5 or not all(map(math.isfinite, y)):
                raise ValueError("Expected the complete development grid")
            r = y[2] - line(y, 150)
            den += w * r * r
            for j, t in enumerate(TARGET):
                num[j] += w * r * (y[j + 3] - line(y, t))
    return [x / den for x in num]


def forecast(early, gain):
    if len(early) != 3 or not all(math.isfinite(x) and x > 0 for x in early):
        raise ValueError("Expected positive levels at 0, 120 and 150 only")
    if len(gain) != 2 or not all(map(math.isfinite, gain)):
        raise ValueError("Expected frozen gains at 180 and 240")
    first, start, last = early
    r = last - line(early, 150)
    fraction = max(0.0, min(1.0, (start - first) / 100))
    weights = {
        KEY: [1.0, 1.0],
        "straight": [0.0, 0.0],
        "half": [0.5, 0.5],
        "extra": [1.25, 1.25],
        "ridge": gain,
        "scaled": [fraction, fraction],
    }
    updated = {
        k: [line(early, t) + v * r for t, v in zip(TARGET, z, strict=True)]
        for k, z in weights.items()
    }
    return {
        **updated,
        "restart": [last + (first - last) * (t - 150) / 90 for t in TARGET],
        "hold": [last, last],
        "slope": [last + (last - start) * (t - 150) / 30 for t in TARGET],
    }


def score_development(data):
    tests = {}
    for study, curves in data.items():
        gains = learn({k: z for k, z in data.items() if k != study})
        groups = {}
        for key, y in curves.items():
            methods = forecast(y[:3], gains)
            groups[key] = {k: dev.residuals(v, y[3:]) for k, v in methods.items()}
        tests[study] = {
            "gain": gains,
            "errors": groups,
            "mae": {
                m: mean(abs(v) for row in groups.values() for v in row[m])
                for m in next(iter(groups.values()))
            },
        }
    return {
        "folds": tests,
        "mae": {
            m: mean(row["mae"][m] for row in tests.values())
            for m in next(iter(tests.values()))["mae"]
        },
    }


def evaluate():
    train = development()
    gain = learn(train)
    groups = {}
    for study, curves in EARLY.items():
        for k, centers in curves.items():
            x = convert(study, k, centers)
            groups[k] = {
                "study": study,
                "centers": centers,
                "margin": axis(study, k)[3],
                "early": x,
                "residual": x[2] - line(x, 150),
                "pred": forecast(x, gain),
            }
    return {
        "plan": PLAN,
        "times": TIMES,
        "source": PDF,
        "axes": AXES,
        "gain": gain,
        "development": score_development(train),
        "groups": groups,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--source-dir", type=Path)
    args = parser.parse_args()
    if args.source_dir:
        for pmc, sha in PDF.values():
            path = args.source_dir / f"PMC{pmc}.1" / f"PMC{pmc}.1.pdf"
            if hashlib.sha256(path.read_bytes()).hexdigest() != sha:
                raise ValueError(f"Check source revision {pmc}")
    z = simplify(evaluate(), n=12)
    args.out.write_text(json.dumps(z, indent=2, allow_nan=False) + "\n")
    print(z["gain"], z["development"]["mae"])
    for k, g in z["groups"].items():
        print(k, simplify(g["early"] + g["pred"][KEY], 2))
