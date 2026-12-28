"""Reproduce the two prespecified meal prediction experiments from local CSVs.

See MEAL_PACE_PROTOCOL.md for the pre-scoring amendment to the younger group.
All errors are out of sample. The only outputs are aggregate estimates.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_pace_data as source
else:
    import meal_pace_data as source

HERE = Path(__file__).resolve().parent
RESULT = HERE / "meal_pace_results.json"
PLAN = "c4cd87fa0a4e5e93e7926ebe875a4250cd390651"
INITIAL = "e3eb521fd626e00e20f61a8449030ed8f3498d41"
REPS = 2000
PAIRS = {
    "ingredient": [1, 0, 3, 2],
    "preparation": [2, 3, 0, 1],
    "remaining": [3, 2, 1, 0],
}
FEATURES = {"B": [0, 1, 2, 3], "D": [0, 1, 2, 3, 4], "G": [0, 1, 2, 3, 5], "DG": [0, 1, 2, 3, 4, 5]}
PENALTY = 0.1


def weights(n, reps, seed):
    """One PCG64 stream, n draws per row. Include the original sample as row zero."""
    rng = np.random.Generator(np.random.PCG64(seed)) if isinstance(seed, int) else seed
    w = np.ones((reps + 1, n))
    for i, draw in enumerate(rng.integers(0, n, (reps, n)), 1):
        w[i] = np.bincount(draw, minlength=n)
    return w


def components(loss, first, second, base):
    """Three paired contrasts over identical participants, including failed refits."""
    shared = np.isfinite(np.stack(list(loss.values()))).all(axis=0)
    if not shared[0] or not shared[1:].any():
        raise ValueError("No valid point estimate or resamples")

    def compare(a, b):
        delta = loss[a] - loss[b]
        boot = delta[1:][shared[1:]]
        lo2, lo, hi, hi2 = np.quantile(boot, [0.0125, 0.025, 0.975, 0.9875])
        return dict(estimate=delta[0], ci95=[lo, hi], ci97_5=[lo2, hi2])

    return dict(
        failed=int((~shared[1:]).sum()),
        contrasts={
            f"{a}_minus_{b}": compare(a, b) for a, b in [(first, second), (first, base), (second, base)]
        },
    )


def summarize(error, names):
    """Signed error is prediction minus observed. Each row is one person."""
    return dict(
        mae=np.abs(error).mean(),
        bias=error.mean(),
        targets={
            str(name): dict(mae=np.abs(col).mean(), bias=col.mean())
            for name, col in zip(names, error.T, strict=True)
        },
    )


def food_fits(x, w):
    """Each column is a target log rate. Its reference is one other column."""
    w = w / w.sum(axis=1, keepdims=True)
    means = w @ x
    d = x[None, :, :] - means[:, None, :]
    functions = {"mean": (means, np.zeros_like(means), np.arange(x.shape[1]))}
    for label, ref in PAIRS.items():
        z = d[:, :, ref]
        variance = np.sum(w[:, :, None] * z * z, axis=1)
        cov = np.sum(w[:, :, None] * z * d, axis=1)
        slope = np.divide(cov, variance, out=np.zeros_like(cov), where=variance > 1e-14)
        functions[label] = (means - slope * means[:, ref], slope, ref)
        functions[label + "_offset"] = (means - means[:, ref], np.ones_like(slope), ref)
    return functions


def food_errors(training, test, w, within=False):
    for key, (offset, slope, ref) in food_fits(training, w).items():
        if within:
            pred = offset + slope * test[:, ref]
        else:
            pred = offset[:, None, :] + slope[:, None, :] * test[None, :, ref]
        yield key, pred - test


def food_description(training, test, within=False):
    n = len(training)
    w = 1 - np.eye(n) if within else np.ones((1, n))
    out = {}
    for key, error in food_errors(training, test, w, within):
        err = error if within else error[0]
        out[key] = {
            "log": summarize(err, source.FOODS),
            "g_per_min": summarize(np.exp(test + err) - np.exp(test), source.FOODS),
        }
    return out


def transfer(a, b, reps=REPS):
    if min(len(a), len(b)) < 10:
        raise ValueError("Feasibility only")
    older, young = np.log(a), np.log(b)
    # A single stream, training draws first, then independent test draws.
    seed = np.random.Generator(np.random.PCG64(4501))
    wa = weights(len(a), reps, seed)
    wb = weights(len(b), reps, seed)
    loss = {}
    for label, error in food_errors(older, young, wa):
        loss[label] = (np.abs(error).mean(axis=2) * wb).sum(axis=1) / wb.sum(axis=1)
    return dict(
        seed=4501,
        **components(loss, "preparation", "ingredient", "mean"),
        OA_to_YA=food_description(older, young),
        YA_to_OA=food_description(young, older),
        within_OA=food_description(older, older, True),
        within_YA=food_description(young, young, True),
    )


def folds(x, y, w):
    """All training means and covariances. Column i gets zero weight in fold i.

    Work with sufficient statistics so the resampling budget does not require
    a Python loop over 176,000 training sets. Empty folds are counted as failures.
    """
    n, p = x.shape
    a = w[:, None, :] * (1.0 - np.eye(n))
    count = a.sum(-1, keepdims=True)
    a /= np.maximum(count, 1)
    xy = np.column_stack([x, y])
    average = a @ xy
    mx = average[:, :, :p]
    raw = (x[:, :, None] * xy[:, None, :]).reshape(n, -1)
    cov = (a @ raw).reshape(*mx.shape, xy.shape[1]) - mx[:, :, :, None] * average[:, :, None, :]
    var = np.diagonal(cov[:, :, :, :p], axis1=-2, axis2=-1)
    scale = np.sqrt(np.maximum(var, 0))
    usable = var > 1e-12 * np.maximum(1, mx * mx)
    inv = np.divide(1.0, scale, out=np.zeros_like(mx), where=usable)
    xx = cov[:, :, :, :p] * inv[:, :, :, None] * inv[:, :, None, :]
    yx = cov[:, :, :, p:] * inv[:, :, :, None]
    z = (x[None, :, :] - mx) * inv
    intercept = np.where(count > 0, average[:, :, p:], np.nan)
    return xx, yx, z, intercept


def predict(stats, indices):
    """Direct multi-output ridge. Standardize inside each training fold only."""
    xx, yx, z, mean = stats
    k = np.asarray(indices)
    lhs = xx[:, :, k[:, None], k[None, :]] + PENALTY * np.eye(len(k))
    # Solve for the held-out input once and apply to every output.
    direction = np.linalg.solve(lhs, z[:, :, k, None])
    return mean + (direction.swapaxes(-1, -2) @ yx[:, :, k, :]).squeeze(-2)


def count_check(x, y, c, include_999):
    good = np.all(np.isfinite(c) & (c > 0), axis=1)
    if not include_999:
        good &= c[:, 1] != 999
    n = int(good.sum())
    if n < 10:
        return dict(n=n, feasibility_only=True)
    matrix = np.column_stack([x[good], np.log(c[good])])
    stats = folds(matrix, y[good], np.ones((1, n)))
    out = {"n": n}
    for key, ids in [("DG", FEATURES["DG"]), ("DG_counts", list(range(8)))]:
        out[key] = summarize(predict(stats, ids)[0] - y[good], source.HORIZONS)
    out["counts_minus_DG"] = out["DG_counts"]["mae"] - out["DG"]["mae"]
    return out


def glucose(x, y, c, reps=REPS, batch=32):
    if len(x) < 10:
        raise ValueError("Feasibility only")
    w = weights(len(x), reps, 4502)
    loss = {key: np.zeros(len(w)) for key in FEATURES}
    scores = {}
    for start in range(0, len(w), batch):
        chunk = w[start : start + batch]
        stats = folds(x, y, chunk)
        for key, columns in FEATURES.items():
            err = predict(stats, columns) - y
            mae = np.abs(err).mean(axis=2)
            loss[key][start : start + batch] = (mae * chunk).sum(axis=1) / chunk.sum(axis=1)
            if start == 0:
                scores[key] = summarize(err[0], source.HORIZONS)
    for name, i in [("carry_fasting", 3), ("carry_30", 5)]:
        scores[name] = summarize(x[:, i, None] - y, source.HORIZONS)
    return dict(
        seed=4502,
        **components(loss, "G", "D", "B"),
        scores=scores,
        with_counts=count_check(x, y, c, True),
        without_999=count_check(x, y, c, False),
    )


def rounded(data):
    if isinstance(data, dict):
        return {k: rounded(v) for k, v in data.items()}
    if isinstance(data, list):
        return [rounded(v) for v in data]
    if isinstance(data, (float, np.floating)):
        return round(float(data), 8) or 0.0
    return data


def analyse(folder):
    a, b, screen = source.foods(folder)
    x, y, c, audit = source.breakfast(folder)
    return rounded(
        dict(
            initial_plan=INITIAL,
            plan=PLAN,
            dataset="10.17864/1947.001546",
            sha256=source.HASHES,
            bootstrap=REPS,
            penalty=PENALTY,
            food=dict(audit=screen, **transfer(a, b)),
            breakfast=dict(audit=audit, **glucose(x, y, c)),
        )
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--input", type=Path, required=True, help="Directory with the three original CSV files"
    )
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    report = analyse(args.input)
    output = json.dumps(report, allow_nan=False, indent=2) + "\n"
    if args.check:
        if output != RESULT.read_text(encoding="utf-8"):
            raise SystemExit("Aggregate outputs differ")
        print("Reproduced", RESULT.name)
    else:
        RESULT.write_text(output, encoding="utf-8")
    for k in ("food", "breakfast"):
        print(k, report[k]["contrasts"], "failed repetitions", report[k]["failed"])


if __name__ == "__main__":
    main()
