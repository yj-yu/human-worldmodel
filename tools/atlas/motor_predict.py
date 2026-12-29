"""Run a browser-exported HWM motor filter offline. Requires only Python 3.10+.

Example
    python motor_predict.py motor-msc-model.json --cues "RHand 12x, Rest 5s, LFoot 8x"

These are simulated population BOLD contrasts. No personal inference.
"""

from __future__ import annotations

import argparse
import csv
from decimal import Decimal
import json
import math
from pathlib import Path
import re
import sys

LABELS = ["Rest", "LHand", "RHand", "LFoot", "RFoot", "Tongue"]
MODELS = ("learned", "fixed", "current", "pooled", "frozen")
POOLED = (0, 1, 1, 2, 2, 3)


def parse(text):
    result = []
    elapsed = 0
    for item in text.split(","):
        hit = re.fullmatch(r"\s*(\w+)\s+(\d+(?:\.\d)?)\s*([xs])\s*", item)
        if not hit or hit[1] not in LABELS:
            raise ValueError("Expected a label and seconds or repetitions, e.g. LHand 12x")
        code = LABELS.index(hit[1])
        value = Decimal(hit[2])
        if hit[3] == "x":
            if not code or value != int(value) or value < 1:
                raise ValueError("Repetitions require a positive integer and a movement")
            n = 22 + int(value) * 11
        else:
            n = int(value * 10)
        result.append(dict(start=elapsed, duration=n, code=code))
        elapsed += n
    return result


def validate(model, blocks):
    if model.get("format") != "HWM MSC motor filters 1" or model.get("labels") != LABELS:
        raise ValueError("Unsupported model file")
    if model["time"]["step"] != 22 or model["time"]["frames"] != 104 or model["window"] != 12:
        raise ValueError("Unexpected clock")
    stop = 0
    for r in blocks:
        start, n, code = r["start"], r["duration"], r["code"]
        if (
            not all(type(x) is int for x in [start, n, code])
            or code not in range(6)
            or n < 1
            or start < stop
        ):
            raise ValueError("Invalid cue interval")
        stop = start + n
        if stop > 2288 or (code and n <= 22):
            raise ValueError("Movement must exceed 2.2 s. Total duration is limited to 228.8 s.")


def solve(a, b, penalty):
    """Positive definite ridge system, leaving the intercept unpenalised."""
    if not math.isfinite(penalty) or penalty <= 0:
        raise ValueError("Use a positive finite penalty")
    n, width = len(a), len(b[0])
    lower = [[0.0] * n for _ in range(n)]
    x = [list(row) for row in b]
    for i in range(n):
        for j in range(i + 1):
            v = a[i][j] - sum(lower[i][k] * lower[j][k] for k in range(j))
            if i == j and i:
                v += penalty
            lower[i][j] = math.sqrt(v) if i == j else v / lower[j][j]
        for p in range(width):
            x[i][p] = (x[i][p] - sum(lower[i][k] * x[k][p] for k in range(i))) / lower[i][i]
    for i in reversed(range(n)):
        for p in range(width):
            x[i][p] = (x[i][p] - sum(lower[k][i] * x[k][p] for k in range(i + 1, n))) / lower[i][i]
    return x


def refit(model, penalty):
    """Reconstruct two linear models from the published sufficient statistics."""
    data = model["sufficientStatistics"]
    raw = data["gramLowerTriangleByRow"]
    cross = data["cross"]
    if len(raw) != 1891 or len(cross) != 61 or any(len(r) != 4 for r in cross):
        raise ValueError("Incomplete pooled matrices")
    gram = [[raw[max(i, j) * (max(i, j) + 1) // 2 + min(i, j)] for j in range(61)] for i in range(61)]
    signed = [[(0, 1)]] + [[(5 * j + 1, 1), (5 * j + 2, -1)] for j in range(12)]
    q = [[sum(di * dj * gram[i][j] for i, di in u for j, dj in v) for v in signed] for u in signed]
    y = [[sum(di * (cross[i][0] - cross[i][1]) for i, di in u)] for u in signed]
    return solve(gram, cross, penalty), [x[0] for x in solve(q, y, penalty)]


def predict(model, blocks, method="learned", penalty=None):
    validate(model, blocks)
    if method not in MODELS:
        raise ValueError("Unsupported model")
    if penalty is None:
        beta, symmetric = model["learned"], model["symmetric"]["weights"]
    else:
        if method != "learned":
            raise ValueError("Refitting requires the learned model")
        beta, symmetric = refit(model, penalty)

    def cue(t):
        return next((r["code"] for r in blocks if r["start"] <= t < r["start"] + r["duration"]), 0)

    ignored = [(r["start"], r["start"] + r["duration"] + 350) for r in blocks if r["code"] == 5]
    counts = dict(model["sufficientStatistics"]["counts"])
    for i in range(104):
        t = i * 22
        codes = [cue(t - j * 22) for j in range(12)]
        key = sum(c * 6**j for j, c in enumerate(codes))
        hand = symmetric[0] + sum(symmetric[j + 1] * ((c == 1) - (c == 2)) for j, c in enumerate(codes))
        if method == "frozen" and any(a <= t < b for a, b in ignored):
            yield i, t / 10, LABELS[codes[0]], counts.get(key, 0), None, hand
            continue
        b = (
            beta
            if method == "learned"
            else model["current"]
            if method == "current"
            else model[method]["weights"]
        )
        y = list(b[0])
        k = model["fixed"]["kernel"]
        length = {"current": 1, "fixed": len(k), "learned": 12, "pooled": 12, "frozen": 10}[method]
        for j in range(length):
            code = cue(t - j * (25 if method == "frozen" else 22))
            if not code:
                continue
            gain = k[j] if method == "fixed" else 1.0
            idx = (
                5 * j + code
                if method == "learned"
                else 3 * j + POOLED[code]
                if method in ("frozen", "pooled")
                else code
            )
            for m in range(4):
                y[m] += b[idx][m] * gain
        yield (
            i,
            t / 10,
            LABELS[codes[0]],
            counts.get(key, 0),
            [*y, (y[0] + y[1] - y[2] - y[3]) / 2, y[0] - y[1], y[2] - y[3]],
            hand,
        )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("model", type=Path)
    p.add_argument("--cues", help="Comma-separated labels with seconds (s) or repetitions (x)")
    p.add_argument("--method", choices=MODELS, help="Defaults to the browser selection")
    p.add_argument("--penalty", type=float, help="Refit both learned filters using the local matrices")
    args = p.parse_args()
    model = json.loads(args.model.read_text(encoding="utf8"))
    blocks = parse(args.cues) if args.cues is not None else model["blocks"]
    writer = csv.writer(sys.stdout, lineterminator="\n")
    rows = list(predict(model, blocks, args.method or model["selected"], args.penalty))
    writer.writerow(
        ["frame", "start_s", "cue", "matching_histories", *model["output"], "symmetric_hand_pp"]
    )
    for i, t, c, n, y, h in rows:
        writer.writerow([i, t, c, n, *([f"{x:.8f}" for x in y] if y is not None else [""] * 7), f"{h:.8f}"])


if __name__ == "__main__":
    main()
