"""Check fixed-AUC route hypotheses in held-out urinary time series.

Protocol and estimator locked in 04332736. Use group eGFR and early
group plasma means. No training on the urinary endpoints.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import exposure_partition as p
from . import exposure_route_inputs as src
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
MODES = ("unchanged", "renal", *p.MODES)
CLOCK = tuple(sorted({*p.r.HOURS, 0.16, 0.66, 36.0, 48.0, 72.0, 96.0}))


def fit(row, mode, *, hour=0, order=3, n=5, center=p.CENTER):
    if mode not in MODES or hour not in (0, 4, 12):
        raise ValueError("Protocol rule")
    total = mode if mode in ("unchanged", "renal") else "power"
    net = p.design(
        1,
        mode if mode in p.MODES else "linked",
        CLOCK,
        row["egfr"],
        total,
        center=center,
        order=order,
        n=n,
    )
    obs = row["plasma"]
    blood = [float(obs[h]) for h in p.r.l.PANEL]
    window = (hour, row["urine"][hour], p.WIDTH[hour]) if hour else None
    through = row["through"]
    pred = p.predict(net, row["mg"], blood, window, through=through)
    late = np.asarray([t for t in obs if max(6, hour) < t <= 24])
    ix = p.r.position(late, net.net.clock)
    err = pred["plasma"][ix] - np.array([obs[t] for t in late])
    # For the error audit, also integrate out to infinity per path.
    # Source summaries never enter this calculation.
    a = net.infer(row["mg"], blood, window)
    eventual = 0.006 * ((a.prob * a.mean) @ (net.rate * net.net.area))
    values = {
        str(int(t)): float(pred["recovery"][CLOCK.index(t)])
        for t in (4, 12, 24, 72, 96)
        if t <= through
    }
    return {
        "percent": values[str(int(through))],
        "earlier": values,
        "eventual": float(eventual),
        "peak_error": np.mean(abs(err)) / max(obs.values()),
        "plasma_mae": np.mean(abs(err)),
        "count": len(late),
        "late_bias": np.mean(err),
        **{
            k: pred[k]
            for k in ("rate", "interval", "area", "fraction", "capped", "effective")
        },
    }


def evaluate(row, *, order=3, n=5):
    urine = row["urine"]
    modes = MODES if row["study"] in src.PRIMARY else p.MODES
    models = {m: fit(row, m, order=order, n=n) for m in modes}
    early = {}
    for h in (4, 12):
        if h not in urine or 24 not in urine:
            continue
        tag = str(h)
        joint = fit(row, "varied", hour=h, order=order, n=n)
        base = models["linked"]["earlier"]
        ratio = base["24"] * urine[h] / base[tag]
        checks = {}
        for k, v in {
            **{m: models[m]["earlier"] for m in p.MODES},
            "joint": joint["earlier"],
            "ratio": {tag: urine[h], "24": ratio},
        }.items():
            err = v["24"] - urine[24]
            checks[k] = {"total": err, "increment": err - (v[tag] - urine[h])}
        early[tag] = {"observed": urine[h], "joint": joint, "errors": checks}
    return {
        **{
            k: row[k]
            for k in (
                "egfr",
                "mg",
                "through",
                "plasma_n",
                "urine_n",
                "conversion",
                "decreases",
            )
        },
        "observed": urine[row["through"]],
        "models": models,
        "early": early,
    }


def compose(rows, methods, reference=None):
    if not rows:
        raise ValueError("Missing results")
    y = np.array([r["observed"] for r in rows] if reference is None else reference)
    if y.shape != (len(rows),) or not np.all(y > 0):
        raise ValueError("Need positive, matched endpoints")
    out = {}
    for rule in methods:
        parts = [r["models"][rule] for r in rows]
        pred = np.array([a["percent"] for a in parts])
        if not np.all(pred > 0):
            raise ArithmeticError("Recovery")
        low, high = np.asarray([a["interval"] for a in parts]).T
        out[rule] = {
            "mae": np.mean(abs(pred - y)),
            "bias": np.mean(pred - y),
            "factor": np.exp(np.mean(abs(np.log(pred / y)))),
            "width": np.mean(high - low),
            "inside": int(np.sum((low <= y) & (y <= high))),
            "peak_error": np.mean([a["peak_error"] for a in parts]),
            "plasma_mae": np.mean([a["plasma_mae"] for a in parts]),
            "plasma_count": sum(a["count"] for a in parts),
            "n": len(y),
            "max_capped": max(a["capped"] for a in parts),
        }
    return out


def increments(rows):
    out = {}
    for key in ("4", "12"):
        blocks = [v["early"][key]["errors"] for v in rows if key in v["early"]]
        if blocks:
            out[key] = {
                m: {
                    k: np.mean([abs(b[m][k]) for b in blocks])
                    for k in ("total", "increment")
                }
                for m in blocks[0]
            }
    return out


def run(folder, *, order=3, n=5):
    data = src.load(folder)
    per_trial = {}
    primary = {}
    secondary = {}
    early = {}
    for s, groups in data.items():
        per_trial[s] = {
            name: evaluate(row, order=order, n=n) for name, row in groups.items()
        }
        if s in src.PRIMARY:
            impaired = [v for k, v in per_trial[s].items() if k != "normal"]
            if len(impaired) < 2 or len({r["through"] for r in impaired}) != 1:
                raise ValueError("Comparison not evaluable")
            primary[s] = compose(impaired, MODES)
            if s == src.KIDNEY:
                secondary["FDA"] = compose(impaired, MODES, src.FDA[1:])
                secondary["registry"] = compose(impaired, MODES, src.GEOMETRIC[1:])
        else:
            secondary[s] = compose(list(per_trial[s].values()), p.MODES)
        early[s] = increments(per_trial[s].values())
    if set(primary) != set(src.PRIMARY):
        raise ValueError("Missing primary study")
    # Average within studies first, including the log error for factor.
    overall = {}
    for mode in MODES:
        metrics = [v[mode] for v in primary.values()]
        overall[mode] = {}
        for k in metrics[0]:
            values = [m[k] for m in metrics]
            if k in ("n", "inside", "plasma_count"):
                v = sum(values)
            elif k == "factor":
                v = np.exp(np.mean(np.log(values)))
            elif k == "max_capped":
                v = max(values)
            else:
                v = np.mean(values)
            overall[mode][k] = v
    return {
        "protocol": src.LOCK,
        "source": src.c.COMMIT,
        "order": order,
        "nodes": n,
        "success": bool(overall["varied"]["mae"] < overall["linked"]["mae"]),
        "overall": overall,
        "studies": primary,
        "other": secondary,
        "increments": early,
        "profiles": per_trial,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--nodes", type=int, choices=(3, 5, 7), default=5)
    parser.add_argument("--order", type=int, choices=(1, 3, 5), default=3)
    args = parser.parse_args()
    d = simplify(run(args.folder, order=args.order, n=args.nodes))
    args.out.write_text(json.dumps(d, indent=2, allow_nan=False) + "\n")
    print("Passed:", d["success"])
    for k, z in d["overall"].items():
        print(k, z)
