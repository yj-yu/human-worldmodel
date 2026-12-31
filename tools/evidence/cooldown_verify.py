"""Independent raw-file join, augmented least squares and scalar replay.

Verify the frozen forecasts, ranges, interval scores and main bootstrap.
The separate fitting command checks all weights, including PyTorch training.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np
import pandas as pd

if __package__:
    from . import cooldown_model as m
    from . import cooldown_score as s
    from . import treadmill as t
else:
    import cooldown_model as m
    import cooldown_score as s
    import treadmill as t


def source(root, suffix):
    def read(k):
        file = root / (k + suffix + ".xpt")
        if hashlib.sha256(file.read_bytes()).hexdigest() != t.HASHES[k + suffix]:
            raise ValueError("Different survey release")
        frame = pd.read_sas(file, format="xport")
        if not frame["SEQN"].is_unique or frame["SEQN"].isna().any():
            raise ValueError("Expected unique exam codes")
        return frame

    # Separate from the production reader. Retain CVX order to compare every
    # prediction. This join uses no information about a later examination.
    raw = read("CVX").merge(read("BPX")[["SEQN", "BPXPLS"]], validate="1:1", on="SEQN")
    raw = raw.merge(
        read("DEMO")[["SEQN", "RIDAGEYR", "RIAGENDR"]], validate="1:1", on="SEQN"
    )
    selected = raw.query(
        "18 <= RIDAGEYR <= 49 and 40 <= BPXPLS <= 105 and 18 <= CVDVOMAX <= 85"
        " and CVDWTIM == 2 and CVDS1TIM == 3 and CVDS2TIM == 3"
        " and CVDR1TIM == 1 and CVDR2TIM == 1"
    )
    cols = list(m.CONTEXT) + list(m.KEY.values()) + ["RIAGENDR"]
    eligible = selected.loc[:, cols].dropna(
        subset=[k for k in cols if not k.endswith("SY")]
    )
    arr = {k: v.to_numpy(copy=True, dtype=float) for k, v in eligible.items()}
    for k in ["CVAWS1", "CVDS1S", "CVDS2S"]:
        arr[k] = np.rint(10 * arr[k]) * 0.1609344
    for k in ["CVAWG1", "CVDS1G", "CVDS2G"]:
        arr[k] = np.rint(10 * arr[k]) / 10
    for k, v in m.KEY.items():
        arr[k] = arr.pop(v)
    ok = (arr["P"] > 0) & (arr["Q"] > 0) & (arr["Z"] > 0)
    return arr, {k: v[ok] for k, v in arr.items()}


def check_close(a, b, atol=2e-10):
    # Do not include individual values in exceptions or logs.
    if np.shape(a) != np.shape(b) or not np.allclose(
        a, b, atol=atol, rtol=0, equal_nan=True
    ):
        raise ValueError("Disagreement in independent replay")


def linear(train, target, features):
    u = np.stack([train[k] for k in features], 1)
    n, p = u.shape
    # Solve in original units with a free final column. Penalizing the
    # standardized slopes amounts to scaling by each raw standard deviation.
    design = np.c_[u, np.ones(n)]
    penalty = np.diag(np.r_[np.std(u, axis=0), 0]) * math.sqrt(0.01 * n)
    rhs = np.r_[train[target], np.zeros(p + 1)]
    beta = np.linalg.lstsq(np.vstack([design, penalty]), rhs, rcond=None)[0]

    def infer(x):
        return beta[-1] + sum(
            v * x[k] for v, k in zip(beta[:-1], features, strict=True)
        )

    return infer


def neural(spec, x):
    def row(i):
        inp = [
            (x[k][i] - c) / d
            for k, c, d in zip(spec["inputs"], spec["mean"], spec["scale"], strict=True)
        ]
        out = []
        for layers in spec["net"]:
            values = inp
            for j, layer in enumerate(layers):
                values = [
                    bias + math.sumprod(w, values)
                    for w, bias in zip(layer["w"], layer["b"], strict=True)
                ]
                if j < 2:
                    values = list(map(math.tanh, values))
            out.append(values[0])
        return x["E"][i] + spec["intercept"] + spec["spread"] * math.fsum(out) / 3

    return np.fromiter((row(i) for i in range(len(x["E"]))), float)


def replay(root):
    lock = s.locked()
    saved = json.loads(m.RESULTS.read_text(encoding="utf-8"))
    rows = []
    for y, suffix in m.CYCLES.items():
        data = source(root, suffix)
        loaded = m.load(root, y)
        for actual, want in zip((loaded, m.subset(loaded)), data, strict=True):
            for k in want:
                check_close(actual[k], want[k])
        rows.append(data)
    errors = {}
    for k, (target, features) in (m.PULSE | m.CUFF).items():
        col = int(k in m.CUFF)
        a, b, c = [row[col] for row in rows]
        spec = lock["models"][k]
        expected = saved[("pulse", "cuff")[col]]["metrics"][k]
        if spec["inputs"] != list(features) or spec["target"] != target:
            raise ValueError("Forecast inputs changed")
        fn = linear(a, target, features) if "net" not in spec else None
        for table in (b, c):
            other = fn(table) if fn else neural(spec, table)
            check_close(other, m.predict(spec, table))
            err = other - table[target]
            if table is b:
                radius = sorted(map(abs, err))[math.ceil(0.9 * (len(err) + 1)) - 1]
                check_close(radius, spec["radius"])
            else:
                errors[k] = abs(err)
                check_close(expected["mae"], math.fsum(map(abs, err)) / len(err), 6e-7)
                check_close(expected["bias"], math.fsum(err) / len(err), 6e-7)
                check_close(
                    expected["rmse"], math.sqrt(math.sumprod(err, err) / len(err)), 6e-7
                )
                if sum(abs(err) <= radius) != expected["covered"]:
                    raise ValueError("Coverage count differs")
    a, _, c = [v[0] for v in rows]
    off = np.median(a["Y"] - a["F"])
    errors["offsetF"] = abs(c["F"] + off - c["Y"])
    # Allocate all rows at once, instead of the production batch loop.
    draws = np.random.default_rng(230410).choice(
        len(c["E"]), size=(10_000, len(c["E"]))
    )
    for baseline in ("initial", "offsetF"):
        actual = saved["pulse"]["pairs"]["update-" + baseline]
        diff = errors["update"] - errors[baseline]
        check_close(
            actual["interval"],
            np.percentile(diff[draws].mean(axis=1), [2.5, 97.5]),
            6e-7,
        )
        if actual["win"] != np.count_nonzero(diff < 0) or actual[
            "loss"
        ] != np.count_nonzero(diff > 0):
            raise ValueError("Paired sign count differs")
    print("Verified 3 joins, 15 model replays, coverage and both primary comparisons")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    replay(m.validate(p.parse_args().folder))
