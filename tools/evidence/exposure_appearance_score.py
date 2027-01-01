"""Evaluate already frozen paired forecasts, including the later Sheng means."""

from __future__ import annotations

import argparse
import hashlib
import itertools
import json
from pathlib import Path

import numpy as np

from . import exposure_appearance as a
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
LOCK = "fafd70fef1f6738b10bd8d2454680803e4bf13f6"
DIGEST = "bc01094f3a2f08100c5624df82b2a9f047fd3b4485a7f7090dbfbf537d196e1e"
# First read after the lock. Sheng et al., Fig. 2a, 3 to 72 h.
LATE_BLUE = [628, 666, 693, 741, 814, 950, 1205, 1436, 1564, 1622]
# Check with the blue paired SD caps in *linear* space when both are clear.
# No SD-derived imputation of means.
CAPS = [
    (599, 663),
    (627, 714),
    (659, 734),
    (707, 780),
    (781, 854),
    None,
    (1167, 1251),
    (1393, 1491),
    (1512, 1633),
    (1575, 1683),
]
LABEL = {
    "rif": "rifampicin",
    "prob": "probenecid",
    "gem": "gemfibrozil",
    "vera": "verapamil",
    "sheng": "chiglitazar",
}
PRIMARY = "distribution"
WINDOWS = ("middle", "tail")
CLUSTERS = (("rif", "prob"), ("gem",), ("vera",))
COMMON = (*a.MODELS, "unit", "last")


def locked(src=a.OUT):
    raw = src.read_bytes()
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Forecast differs from the locked file")
    data = json.loads(raw)
    if data["plan"] != a.PLAN or data["source"]["sha256"] != a.p.SHA[a.PANEL]:
        raise ValueError("Forecast source")
    return data


def readout(key, hours, groups):
    if key == "sheng":
        if not np.array_equal(hours, a.p.CLOCK[1]):
            raise ValueError("Figure 2a clock")
        arms = np.array([a.p.Y[1], a.EARLY_BLUE + LATE_BLUE])
        for y, cap in zip(LATE_BLUE, CAPS, strict=True):
            if cap:
                center = 1709.0 - 513.9 * np.log10(np.mean(a.pixels(cap)))
                if abs(y - center) > 1:
                    raise ValueError("Check marker and SD")
        if np.min(a.pixels(arms + 6)) < 1:
            raise ValueError("Check LLOQ")
        return a.pixels(arms)
    arms = []
    for k in (key + "0", key):
        row = groups[k]["early"] | groups[k]["later"]
        arms.append([row[h] for h in hours])
    return np.asarray(arms)


def stats(pred, obs):
    y = np.asarray(pred)
    if (
        y.shape != obs.shape
        or not y.size
        or not np.isfinite([y, obs]).all()
        or np.min([y, obs]) <= 0
    ):
        raise ValueError("Invalid paired observation")
    diff = np.log(y / obs)
    return {
        "factor": np.exp(abs(diff).mean()),
        "mae": np.mean(abs(y - obs)),
        "bias": diff.mean(),
    }


def windows(h):
    return {"middle": (h > 2) & (h <= 12), "tail": h > 12}


def evaluate(h, obs, models):
    masks = windows(h)
    if sum(h <= 2) < 3 or sum(masks["middle"]) < 3 or sum(masks["tail"]) < 2:
        raise ValueError("Too few matched draws")
    return {
        name: {
            w: stats(np.asarray(m["ratio"])[idx], obs[idx]) for w, idx in masks.items()
        }
        for name, m in models.items()
    }


def aggregate(cases):
    """Give each study the same weight within each window."""
    result = {}
    for name in COMMON:
        result[name] = {}
        for w in WINDOWS:

            def combine(field, name=name, w=w):
                means = []
                for cluster in CLUSTERS:
                    row = np.array(
                        [cases[k]["scores"][name][w][field] for k in cluster]
                    )
                    means.append(np.mean(np.log(row) if field == "factor" else row))
                return np.exp(np.mean(means)) if field == "factor" else np.mean(means)

            result[name][w] = {k: combine(k) for k in ("factor", "mae", "bias")}
    return result


def wins(scores):
    return {
        w: {
            k: scores[PRIMARY][w]["factor"] < scores[k][w]["factor"]
            for k in COMMON
            if k != PRIMARY
        }
        for w in WINDOWS
    }


def passed(scores):
    w = wins(scores)
    return bool(all(r[k] for r in w.values() for k in ("reference", "entry")))


def endpoint(key):
    if key == "sheng":
        f = json.loads(OUT.with_name("exposure_forward.json").read_text())["reported"][
            "13171293"
        ]
        return {
            "trial": "NCT05681273",
            "peak": f["peak_ratio"],
            "auc": f["auc_ratio"],
            "n": f["n"],
        }
    table = json.loads(OUT.with_name("exposure_transfer.json").read_text())["ddi"][
        "rows"
    ]
    [row] = [r for r in table if r["agent"] == LABEL[key]]
    return {
        "trial": row["trial"],
        "peak": None if row["unit_caveat"] else row["peak"],
        "auc": row["auc"],
        "n": a.c.x.groups()[key]["n"],
    }


def absolute_errors(h, arms, f):
    """Post hoc. Quantify each arm separately and cancellation in the ratio."""
    x = np.log(f["control"]["plasma"] / arms[0])
    result = {}
    for name, v in f["models"].items():
        if "plasma" not in v:
            continue
        y = np.log(v["plasma"] / arms[1])
        np.testing.assert_allclose(
            y - x, np.log(v["ratio"] / (arms[1] / arms[0])), rtol=0, atol=2e-6
        )
        result[name] = {
            w: {
                "alone": np.exp(np.mean(abs(x[idx]))),
                "with": np.exp(np.mean(abs(y[idx]))),
                "better_than_both": int(
                    np.sum((abs(y - x) < np.minimum(abs(y), abs(x))) & idx)
                ),
            }
            for w, idx in windows(h).items()
        }
    return result


def run():
    frozen = locked()
    groups = a.c.x.groups()
    cases = {}
    for key, f in frozen["cases"].items():
        h = np.asarray(f["hour"])
        arms = readout(key, h, groups)
        obs = arms[1] / arms[0]
        np.testing.assert_allclose(obs[h <= 2], f["early"], rtol=0, atol=1e-7)
        scores = evaluate(h, obs, f["models"])
        cases[key] = {
            "endpoint": endpoint(key),
            "observed": obs,
            "scores": scores,
            "absolute": absolute_errors(h, arms, f),
            "pass": passed(scores),
        }
    development = aggregate(cases)
    f = frozen["cases"]["sheng"]
    h = np.asarray(f["hour"])
    arms = readout("sheng", h, groups)
    sensitivity = []
    for ua, ub, va, vb in itertools.product((-6, 0, 6), repeat=4):
        models = frozen["shifted"][str(ub - ua)] if ub != ua else f["models"]
        obs = (arms[1] / arms[0]) * 10 ** (np.where(h <= 2, ua - ub, va - vb) / 513.9)
        np.testing.assert_allclose(
            obs[h <= 2][-1], models["last"]["ratio"][0], atol=1e-7
        )
        s = evaluate(h, obs, models)
        sensitivity.append(
            {
                "shift": [ua, ub, va, vb],
                "pass": passed(s),
                "factor": {k: [s[k][w]["factor"] for w in WINDOWS] for k in COMMON},
            }
        )
    development_pass = passed(development)
    challenge_pass = cases["sheng"]["pass"]
    return simplify(
        {
            "lock": LOCK,
            "sha256": DIGEST,
            "cases": cases,
            "development": development,
            "development_pass": development_pass,
            "challenge_pass": challenge_pass,
            "pass": development_pass and challenge_pass,
            "reading_passes": sum(r["pass"] for r in sensitivity),
            "shifts": sensitivity,
        },
        7,
    )


def verify_pdf(file):
    """Check the recorded reads on the pinned image. No source images are saved."""
    if hashlib.sha256(file.read_bytes()).hexdigest() != a.p.SHA[a.PANEL]:
        raise ValueError("Unexpected Figure 2 source")
    import pymupdf as pdf

    with pdf.open(file) as doc:
        p = pdf.Pixmap(doc, 74)
        if (p.width, p.height, p.n) != (6024, 4142, 3):
            raise ValueError("Unexpected figure")
        chart = np.frombuffer(p.samples, dtype=np.uint8).reshape(p.height, p.width, p.n)
    for t, yr, yb in zip(a.p.CLOCK[1], a.p.Y[1], a.EARLY_BLUE + LATE_BLUE, strict=True):
        x = round(410.5 + 32.13 * t)

        def support(y, x=x):
            r, g, b = (
                chart[y - 17 : y + 18, x - 15 : x + 16]
                .astype(np.int16)
                .transpose(2, 0, 1)
            )
            return (r - g > 110) & (r - b > 110), (b - r > 65) & (b - g > 23)

        red, _ = support(yr)
        _, blue = support(yb)
        # Filled red circle at center, blue square corners or horizontal edge.
        if (
            red[14:21, 12:19].sum() < 38
            or max(r.sum() for r in (blue[:5], blue[-5:])) < 15
        ):
            raise ValueError(f"Mean symbol at {t} h")
    return 2 * len(a.p.CLOCK[1])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--verify-pdf", type=Path)
    args = parser.parse_args()
    if args.verify_pdf:
        print("Markers checked", verify_pdf(args.verify_pdf))
    d = run()
    if args.write:
        OUT.write_text(
            json.dumps(d, ensure_ascii=False, allow_nan=False, indent=2) + "\n"
        )
    else:
        a.same(d, json.loads(OUT.read_text()))
    for name, s in (
        ("three studies", d["development"]),
        *((k, v["scores"]) for k, v in d["cases"].items()),
    ):
        print(name)
        for model, row in s.items():
            print(model, *(round(row[w]["factor"], 4) for w in WINDOWS))
    print(
        "Passes",
        d["development_pass"],
        d["challenge_pass"],
        d["reading_passes"],
        "of 81",
    )


if __name__ == "__main__":
    main()
