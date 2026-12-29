"""Recalculate an exported HWM forced-expiration curve offline. Python 3.10+.

    python -I -S expiration_predict.py hwm-expiration-model.json > curve.csv
    python -I -S expiration_predict.py hwm-expiration-model.json --profile 4 --method joint --penalty .01

Use synthetic inputs only. The fixed window begins 0.4 s into the instrument
record. Predictions concern additional expired volume, not clinical spirometry.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
from pathlib import Path
import sys

METHODS = (
    "joint",
    "two",
    "profile",
    "last",
    "volume",
    "prior",
    "memory",
    "blend",
    "replay",
    "history",
    "summary",
)
HEADER = (
    "seconds",
    "segment",
    "expired_L",
    "previous_L",
    "difference_L",
    "increment_L",
    "previous_increment_L",
    "mean_flow_L_s",
    "additional_L",
)
WIDTH = {
    "summary": 14,
    "history": 77,
    "volume": 1,
    "last": 1,
    "two": 2,
    "profile": 10,
    "prior": 6,
    "joint": 26,
}
PENALTIES = (0.00001, 0.0001, 0.001, 0.01, 0.1, 1.0)


def vector(x, n):
    if (
        not isinstance(x, list)
        or len(x) != n
        or any(type(v) not in (int, float) or not math.isfinite(v) for v in x)
    ):
        raise ValueError(f"Expected {n} finite numbers")
    return x


def validate(sample):
    a = vector(sample["x"], 10)
    b = vector(sample["priorX"], 10)
    y = vector(sample["priorY"], 50)
    if (
        any(not -0.15 <= x <= 2.4 for x in a + b)
        or any(not -0.4 <= x <= 8 for x in y)
        or any(not 0.1 <= sum(x) <= 9 for x in [a, b])
    ):
        raise ValueError("Outside interactive volume bounds")


def train(m, n, penalty):
    if type(penalty) not in (int, float) or penalty not in PENALTIES:
        raise ValueError("Unsupported regularization")
    gram = iter(vector(m["gram"], n * (n + 1) // 2))
    if len(m["cross"]) != n:
        raise ValueError("Dimension mismatch")
    solution = [vector(v, 50).copy() for v in m["cross"]]
    # Cholesky solve on the centered standardized Gram matrix.
    lower = [[0.0] * (j + 1) for j in range(n)]
    for i in range(n):
        for j in range(i + 1):
            v = next(gram) + (penalty if i == j else 0.0)
            for k in range(j):
                v -= lower[i][k] * lower[j][k]
            lower[i][j] = math.sqrt(v) if i == j else v / lower[j][j]
        for j in range(i):
            for k in range(50):
                solution[i][k] -= lower[i][j] * solution[j][k]
        solution[i] = [x / lower[i][i] for x in solution[i]]
    for i in range(n - 1, -1, -1):
        for j in range(i + 1, n):
            for k in range(50):
                solution[i][k] -= lower[j][i] * solution[j][k]
        solution[i] = [x / lower[i][i] for x in solution[i]]
    return solution


def features(kind, x, x0, y0):
    if kind in ("history", "summary"):
        cols = [sum(x), max(x), x[8], x[9]] + (x[:7] if kind == "history" else [])
        return cols + [a * b for i, a in enumerate(cols) for b in cols[i:]]
    delta = [a - b for a, b in zip(x, x0, strict=True)]
    marks = [y0[i] for i in (0, 2, 4, 9, 19, 49)]
    return {
        "volume": [sum(delta)],
        "last": [delta[-1]],
        "two": [sum(delta), delta[-1]],
        "profile": delta,
        "prior": marks,
        "joint": x0 + marks + delta,
    }[kind]


def constrain(values):
    out = []
    top = 0.0
    for x in values:
        top = max(x, top)
        out.append(top)
    return out


def predict(data, sample, method, config):
    if data["schema"] != "hwm.expiration.1" or method not in METHODS:
        raise ValueError("Unknown model")
    validate(sample)
    x, x0, y0 = sample["x"], sample["priorX"], sample["priorY"]
    alpha = config.get("alpha", data["alpha"])
    blend = config.get("blend", data["blend"])
    if not (0 <= alpha <= 1 and 0 <= blend <= 1):
        raise ValueError("Invalid mixing fraction")
    if method == "replay":
        return constrain(y0)
    kind = "history" if method in ("memory", "blend") else method
    m = data["training"][kind]
    n = WIDTH[kind]
    beta = train(m, n, config.get("penalty", {}).get(kind, m["penalty"]))

    def estimate(v):
        y = vector(m["bias"], 50).copy()
        a = features(kind, v, x0, y0)
        for value, mu, sd, row in zip(a, vector(m["mean"], n), vector(m["scale"], n), beta, strict=True):
            z = (value - mu) / sd
            for i in range(50):
                y[i] += z * row[i]
        return y

    cur = estimate(x)
    if method in ("summary", "history"):
        return constrain(cur)
    if method == "blend":
        return [(1 - blend) * v + blend * o for v, o in zip(constrain(cur), constrain(y0), strict=True)]
    if method == "memory":
        return constrain(
            v + alpha * (o - h) for v, o, h in zip(constrain(cur), y0, constrain(estimate(x0)), strict=True)
        )
    return constrain(v + o for v, o in zip(cur, y0, strict=True))


def cumulative(values):
    out = [0.0]
    for v in values:
        out.append(out[-1] + v)
    return out


def rows(sample, y):
    a, b = cumulative(sample["x"]), cumulative(sample["priorX"])
    a += [a[10] + v for v in y]
    b += [b[10] + v for v in sample["priorY"]]
    yield HEADER
    for i in range(61):
        da, db = (a[i] - a[i - 1], b[i] - b[i - 1]) if i else (None, None)
        v = [a[i], b[i], a[i] - b[i], da, db, da * 10 if i else None, a[i] - a[10] if i >= 10 else None]
        yield (
            f"{i / 10:.1f}",
            "input" if i <= 10 else "forecast",
            *["" if x is None else f"{x:.8f}" for x in v],
        )


def parse_ml(text, n):
    return vector([float(v) / 1000 for v in text.split(",")], n)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("file", type=Path)
    cli.add_argument("--method", choices=METHODS)
    cli.add_argument(
        "--profile", type=int, choices=range(1, 8), help="Replace example inputs with a development group"
    )
    cli.add_argument("--current-ml", help="Ten comma-separated 100 ms increments, mL")
    cli.add_argument("--previous-ml", help="Sixty comma-separated 100 ms increments, mL")
    cli.add_argument("--penalty", type=float, choices=PENALTIES)
    cli.add_argument("--mix", type=float, help="Previous weight for memory or blend (0 to 1)")
    args = cli.parse_args()
    try:
        if args.file.stat().st_size > 1200000:
            raise ValueError("File too large")
        data = json.loads(args.file.read_text(encoding="utf8"))
        demo = data.get("demo", {})
        sample = dict(
            data["profiles"][args.profile - 1] if args.profile else demo.get("inputs", data["profiles"][3])
        )
        if args.current_ml:
            sample["x"] = parse_ml(args.current_ml, 10)
        if args.previous_ml:
            prev = parse_ml(args.previous_ml, 60)
            sample.update(priorX=prev[:10], priorY=cumulative(prev[10:])[1:])
        method = args.method or demo.get("method", "joint")
        cfg = dict(demo.get("config", {}))
        if args.penalty is not None:
            if method == "replay":
                raise ValueError("Replay has no learned parameters")
            key = "history" if method in ("memory", "blend") else method
            cfg["penalty"] = {key: args.penalty}
        if args.mix is not None:
            if method not in ("memory", "blend"):
                raise ValueError("Choose memory or blend with --mix")
            cfg["alpha" if method == "memory" else "blend"] = args.mix
        y = predict(data, sample, method, cfg)
        csv.writer(sys.stdout, lineterminator="\n").writerows(rows(sample, y))
    except (OSError, ValueError, KeyError, TypeError, ArithmeticError, IndexError, AttributeError) as err:
        cli.error(str(err))


if __name__ == "__main__":
    main()
