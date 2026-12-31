"""Independent evaluation with XML, augmented least squares and rank-one updates.

Includes exploratory checks of all hidden draws together and of timing.
Only aggregate summaries are released. See LOAD_UPDATE.md.
"""

from __future__ import annotations

import argparse
import json
import math
from itertools import combinations
from pathlib import Path

import numpy as np

from . import load_forecast_verify as original
from . import sparse_collection_verify as engine

HERE = Path(__file__).resolve().parent
SUMMARY = HERE / "load_update_diagnostics.json"


def expect(a, b):
    if not np.isfinite(a).all() or not np.allclose(a, b, atol=1e-7, rtol=0):
        raise ValueError("Disagreement between implementations")


def profiles(folder):
    model = json.loads((HERE / "load_forecast_fit.json").read_text())["models"][
        "body_net"
    ]
    groups = {}
    for key, rows in original.workbooks(folder):
        panel = np.asarray(rows)
        prior = [original.replay(model, r)[1] for r in panel]
        groups[key] = np.column_stack([panel[:, 0], prior]), panel[:, 3:]
    return groups


def solve(x, y):
    n = len(x)
    a = x.mean(0)
    b = np.std(x, axis=0)
    b[b == 0] = 1
    design = np.column_stack([np.ones(n), (x - a) / b])
    penalty = np.diag([0] + [math.sqrt(n / 10)] * len(a))
    outcome = np.vstack([y, np.zeros((len(a) + 1, y.shape[1]))])
    coeff = np.linalg.lstsq(np.vstack([design, penalty]), outcome, rcond=None)[0]
    e = y - design @ coeff
    cov = np.array(
        [
            [
                np.mean(p * q) * (1 if i == j else 0.9) + 0.01 * (i == j)
                for j, p in enumerate(e.T)
            ]
            for i, q in enumerate(e.T)
        ]
    )
    return a, b, coeff, cov


def roll(fit, x, known):
    a, b, coeff, cov = fit
    loc = np.column_stack([np.ones(len(x)), (x - a) / b]) @ coeff
    for j, draw in reversed(list(known.items())):
        v = cov[j, :] / cov[j, j]
        loc += np.outer(draw - loc[:, j], v)
        loc[:, j] = draw
        cov = cov - np.outer(cov[:, j], v)
    return np.maximum(0, loc), np.sqrt(np.maximum(0, cov.diagonal()))


def masks():
    for n in range(4):
        for o in combinations(range(3), n):
            yield (
                "+".join(str((t + 1) * 30) for t in o) or "base",
                o,
                [i for i in range(4) if i not in o],
            )


def check_fit(model, x, y):
    f = solve(x, y)
    for key, value in zip(
        ("mean", "sd", "base", "beta", "covariance"),
        (*f[:2], f[2][0], f[2][1:], f[3]),
        strict=True,
    ):
        expect(value, model["joint"][key])
    train = [solve(np.delete(x, i, 0), np.delete(y, i, 0)) for i in range(len(x))]
    for key, o, h in masks():
        errors = []
        for i, fold in enumerate(train):
            loc, sd = roll(fold, x[[i]], {j: y[i, j] for j in o})
            errors.append(abs(loc[0, h] - y[i, h]) / sd[h])
        expected = [sorted(v)[(4 * len(v) - 1) // 5] for v in zip(*errors, strict=True)]
        expect(expected, model["factors"][key])
    return f


def timing(loss):
    # Exploratory, fixed-source paired bootstrap. Site and time comparisons
    # share people. Each statistic resamples rows as a single unit.
    v = {}
    for a, b in (("90", "60"), ("30+60+90", "90"), ("30+60+90", "60")):
        d = loss[a] - loss[b]
        estimates = (
            np.random.default_rng(7560120).choice(d, size=(10000, len(d))).mean(1)
        )
        v[a + " vs " + b] = {
            "difference": d.mean(),
            "ci": np.percentile(estimates, [2.5, 97.5]).tolist(),
            "smaller": int((d < 0).sum()),
        }
    return v


def compare(src, dst, model, mode, report):
    dims = 1 if mode == "G" else 2
    x, y = src
    tx, truth = dst
    fit = check_fit(model, x[:, :dims], y)
    paths = {"actual": truth}
    summary = {}
    for key, o, h in masks():
        p, sd = roll(fit, tx[:, :dims], {j: truth[:, j] for j in o})
        paths[key] = p
        residual = p[:, h] - truth[:, h]
        d = np.abs(residual)
        radius = np.asarray(model["factors"][key]) * sd[h]
        inside = d <= radius
        lo = np.maximum(0, p[:, -1] - radius[-1])
        hi = p[:, -1] + radius[-1]
        width = hi - lo
        loss = width + 10 * np.maximum(0, d[:, -1] - radius[-1])
        m = report["masks"][key][mode]
        expect(
            [
                d[:, -1].mean(),
                residual[:, -1].mean(),
                np.sqrt(np.mean(d[:, -1] ** 2)),
                inside[:, -1].mean(),
                width.mean(),
                loss.mean(),
            ],
            [m[k] for k in ("mae", "bias", "rmse", "coverage", "width", "score")],
        )
        summary[key] = {
            "hidden": [(j + 1) * 30 for j in h],
            "mae": d.mean(0).tolist(),
            "coverage": inside.mean(0).tolist(),
            "simultaneous": np.all(inside, axis=1).mean(),
        }
    cases = [
        ([0, 30, 60, 90, 120], [f, *row], {})
        for p in paths.values()
        for f, row in zip(tx[:, 0].tolist(), p.tolist(), strict=True)
    ]
    ms = dict(zip(paths, engine.browser(cases).reshape(len(paths), -1), strict=True))
    ref = ms.pop("actual")
    endpoint = {}
    mg = {}
    ln = {}
    for k, m in ms.items():
        mg[k] = abs(m - ref)
        ln[k] = abs(np.log1p(m) - np.log1p(ref))
        endpoint[k] = abs(paths[k][:, -1] - truth[:, -1])
        v = report["masks"][k][mode]
        expect([mg[k].mean(), ln[k].mean()], [v["massMAE"], v["logMAE"]])
    if dims == 2:
        for k, reg in (
            ("survey", tx[:, 1]),
            ("midpoint", 0.5 * (tx[:, 0] + truth[:, 1])),
            ("before", paths["base"][:, -1]),
        ):
            d = endpoint["60"] - abs(reg - truth[:, -1])
            cmp = report["pairs"]["GP-" + k]
            expect(d.mean(), cmp["delta"])
            expect(int((d < 0).sum()), cmp["better"])
            boot = (
                np.random.default_rng(7560120).choice(d, size=(10000, len(d))).mean(1)
            )
            expect(np.percentile(boot, [2.5, 97.5]), cmp["ci"])
    return {
        "times": summary,
        "endpoint": timing(endpoint),
        "mg": timing(mg),
        "log": timing(ln),
    }


def inspect(folder):
    groups = profiles(folder)
    artifact = json.loads((HERE / "load_update_fit.json").read_text())
    report = json.loads((HERE / "load_update_results.json").read_text())
    out = {}
    for source, destination in (("norway", "sugar"), ("sugar", "norway")):
        out[destination] = {}
        for mode in ("G", "GP"):
            fit = artifact["sources"][source][mode]
            out[destination][mode] = compare(
                groups[source], groups[destination], fit, mode, report[destination]
            )
        print(
            destination,
            "8 observation sets, 2 methods, fits, intervals and browser masses agree",
        )
    return out


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--check", action="store_true")
    a = parser.parse_args()
    result = inspect(a.folder)
    if a.check:
        from .load_forecast import validate

        validate(json.loads(SUMMARY.read_text()), result)
    else:
        SUMMARY.write_text(
            json.dumps(result, indent=2, sort_keys=True, allow_nan=False) + "\n"
        )
