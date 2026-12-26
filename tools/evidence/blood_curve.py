"""Replay oral test prefixes. Read public records locally and report aggregates."""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np

from human_worldmodel.learning.blood_curve import (
    MARKERS,
    METHODS,
    ORIGINS,
    PENALTY,
    RAW_TIMES,
    TIMES,
    UNITS,
    BloodCurve,
    LogFit,
    with_baseline,
)

if __package__:
    from . import challenge_data as data
else:
    import challenge_data as data

OUTPUT = Path(__file__).with_name("blood_curve_results.json")
PLAN = "e5b6ce62ae4785771ceb9535b98b0c25b87348ab"
SEED = 261227
REPEATS = 5000


def cohort(folder):
    names = [
        f"{marker}.{t}".replace("-", ".")
        for t in RAW_TIMES
        for marker in ("og", "oi", "GLP.1")
    ]
    sheet = data.materialize(
        data.external_bytes(folder), 2, ["patient", "gfr_comb", *names], "NA"
    )
    if (
        sheet.shape != (99, 23)
        or not np.isfinite(sheet[:, 0]).all()
        or len(np.unique(sheet[:, 0])) != len(sheet)
    ):
        raise ValueError("Expected 99 distinct SUGAR participants")
    eligible = np.all(np.isfinite(sheet[:, 2:]) & (sheet[:, 2:] > 0), axis=1)
    split = sheet[eligible, 1]
    if ((split < 60).sum(), (split >= 60).sum()) != (55, 36):
        raise ValueError("Unexpected number of complete records")
    return sheet[eligible, 2:].reshape(-1, len(RAW_TIMES), len(MARKERS)), split


def predict(train, prefix, origin):
    return BloodCurve.fit(train, origin).predict_log(prefix)


def heldout(panel, origin):
    end = TIMES.index(origin) + 1
    rows = [
        predict(np.delete(panel, i, axis=0), panel[i : i + 1, :end], origin)
        for i in range(len(panel))
    ]
    return {k: np.concatenate([r[k] for r in rows]) for k in METHODS}


def paired(a, b):
    diff = a - b
    return {
        "delta": diff.mean(),
        "better": int((diff < -1e-12).sum()),
        "worse": int((diff > 1e-12).sum()),
        "ties": int((np.abs(diff) <= 1e-12).sum()),
    }


def score(actual, forecast):
    """Rows are people. The second dimension indexes future draws only."""
    y = np.log(actual)
    out = {}
    loss = {}
    for key, x in forecast.items():
        if x.shape != y.shape or not np.isfinite(x).all():
            raise ValueError("Forecast table does not match targets")
        residual = y - x
        abs_log = np.abs(residual)
        loss[key] = abs_log.mean(axis=(1, 2))
        out[key] = {
            "mean": loss[key].mean(),
            "log_mae": abs_log.mean(axis=0),
            "level_mae": np.abs(np.exp(x) - actual).mean(axis=0),
            "bias_log": (-residual).mean(axis=0),
            "residual_deciles": np.quantile(residual, [0.10, 0.90], axis=0),
        }
        if x.shape[1] > 1:
            # Differences start strictly after the prediction origin.
            dx = np.diff(x, axis=1)
            dy = np.diff(y, axis=1)
            out[key]["step_log_mae"] = np.abs(dx - dy).mean(axis=0)
            out[key]["step_mean"] = np.abs(dx - dy).mean()
            out[key]["step_sign_match"] = (np.sign(dx) == np.sign(dy)).mean(axis=0)
    return {
        "n": len(y),
        "methods": out,
        "joint_minus_own": paired(loss["joint"], loss["own"]),
    }


def trajectory(panel, origin):
    end = TIMES.index(origin) + 1
    pred = heldout(panel, origin)
    actual = panel[:, end:]
    metrics = score(actual, pred)
    metrics["times"] = TIMES[end:]
    return metrics, {
        k: np.abs(pred[k] - np.log(actual)).mean(axis=(1, 2)) for k in ("joint", "own")
    }


def subgroup(panel, filtration):
    low = filtration < 60
    return {
        name: score(panel[~train, 2:], predict(panel[train], panel[~train, :2], 30))
        for name, train in (("below_to_at_least", low), ("at_least_to_below", ~low))
    }


def transfer(train, prefix):
    """Freeze SUGAR minute-0 models. Only glucose levels and ratios of insulin."""

    def features(prefix):
        g = np.log(prefix[:, :, 0])
        ratio = np.log(prefix[:, 1, 1]) - np.log(prefix[:, 0, 1])
        return {"own": g, "joint": np.column_stack([g, ratio])}

    x = features(train[:, :2])
    y = np.log(train[:, 2:, 0])
    fits = {k: LogFit.fit(a, y) for k, a in x.items()}
    if prefix.ndim != 3 or prefix.shape[1] != 2 or prefix.shape[2] < 2:
        raise ValueError("Transfer takes only the fasting and 30 minute measurements")
    early = features(prefix)
    estimates = {k: fit.apply(early[k])[:, :, None] for k, fit in fits.items()}
    shape = (len(prefix), y.shape[1], 1)
    estimates["median"] = np.broadcast_to(np.median(y, axis=0)[None, :, None], shape)
    estimates["carry"] = np.broadcast_to(early["own"][:, -1, None, None], shape)
    return estimates


def external(train, norway):
    return score(norway[:, 2:, :1], transfer(train, norway[:, :2]))


def matched_internal(panel):
    """Post-hoc: run the very same transfer rule in the source by participant."""
    predictions = [
        transfer(np.delete(panel, i, axis=0), panel[i : i + 1, :2])
        for i in range(len(panel))
    ]
    return score(
        panel[:, 2:, :1],
        {k: np.concatenate([p[k] for p in predictions]) for k in predictions[0]},
    )


def grouped_losses(panel, multiplicity):
    """Batched 30 min refits. Columns are joint and own average absolute log error."""
    n = len(panel)
    count = np.asarray(multiplicity)
    if (
        count.ndim != 2
        or count.shape[1] != n
        or not np.issubdtype(count.dtype, np.integer)
        or np.any(count < 0)
        or np.any(np.count_nonzero(count, axis=1) < 3)
    ):
        raise ValueError(
            "Use integer counts from at least three distinct people per sample"
        )
    x = np.log(panel[:, :2]).reshape(n, 6)
    y = np.log(panel[:, 2:]).reshape(n, 9)
    sums = np.zeros((len(count), 2))
    for i in range(n):
        scored = np.flatnonzero(count[:, i])
        if not len(scored):
            continue
        train = np.arange(n) != i
        w = count[scored][:, train].astype(float)
        w /= w.sum(axis=1, keepdims=True)
        center = w @ x[train]
        bias = w @ y[train]
        centered = x[train] - center[:, None]
        var = np.sum(w[:, :, None] * centered**2, axis=1)
        inv = np.divide(1, np.sqrt(var), out=np.zeros_like(var), where=var > 1e-24)
        z = centered * inv[:, None]
        wz = (z * w[:, :, None]).swapaxes(1, 2)
        gram = wz @ z + PENALTY * np.eye(6)
        rhs = wz @ (y[train] - bias[:, None])
        test = ((x[i] - center) * inv)[:, None, :]
        joint = bias + (test @ np.linalg.solve(gram, rhs))[:, 0]
        own = bias.copy()
        for j in range(3):
            s = slice(j, None, 3)
            coef = np.linalg.solve(gram[:, s, s], rhs[:, s, s])
            own[:, s] += (test[:, :, s] @ coef)[:, 0]
        for k, estimate in enumerate([joint, own]):
            sums[scored, k] += count[scored, i] * np.abs(estimate - y[i]).mean(axis=1)
    return sums / count.sum(axis=1, keepdims=True)


def expanded_losses(panel, count):
    """Literal duplicated rows, still holding out every copy of the scored ID."""
    raw = []
    for i in np.flatnonzero(count):
        keep = count.copy()
        keep[i] = 0
        train = np.repeat(panel, keep, axis=0)
        pred = predict(train, panel[i : i + 1, :2], 30)
        raw.append(
            [np.abs(np.log(panel[i, 2:]) - pred[k][0]).mean() for k in ("joint", "own")]
        )
    return np.average(raw, weights=count[count > 0], axis=0)


def sensitivity(levels, observed, *, repeats=REPEATS):
    n = len(levels["mean"])
    rng = np.random.Generator(np.random.PCG64(SEED))
    counts = rng.multinomial(n, np.full(n, 1 / n), size=repeats)
    if np.any(np.count_nonzero(counts, axis=1) < 3):
        raise ValueError("Fewer than two training people after exclusion")
    losses = {}
    for kind, panel in levels.items():
        expected = [observed[kind][k].mean() for k in ("joint", "own")]
        actual = grouped_losses(panel, np.ones((1, n), dtype=int))[0]
        np.testing.assert_allclose(actual, expected, rtol=0, atol=1e-12)
        refits = np.concatenate(
            [grouped_losses(panel, block) for block in np.array_split(counts, 10)]
        )
        np.testing.assert_allclose(
            refits[0], expanded_losses(panel, counts[0]), rtol=0, atol=1e-12
        )
        losses[kind] = refits
    mean = observed["mean"]
    diffs = {"joint_minus_own": paired(mean["joint"], mean["own"])}
    boot = {"joint_minus_own": losses["mean"][:, 0] - losses["mean"][:, 1]}
    for k, method in enumerate(("joint", "own")):
        name = method + "_mean_minus_zero"
        diffs[name] = paired(mean[method], observed["zero"][method])
        boot[name] = losses["mean"][:, k] - losses["zero"][:, k]
    for name, difference in boot.items():
        diffs[name]["percentile_95"] = np.quantile(difference, [0.025, 0.975])
    return {"seed": SEED, "refits": repeats, "contrasts": diffs}


def run(folder):
    panel, filtration = cohort(folder)
    series = {k: with_baseline(panel, baseline=k) for k in ("mean", "zero")}
    scores = {}
    early = {}
    for kind, levels in series.items():
        scores[kind] = {}
        for origin in ORIGINS:
            report, loss = trajectory(levels, origin)
            scores[kind][str(origin)] = report
            if origin == 30:
                early[kind] = loss
    fit = sensitivity(series, early)
    norway, _ = data.development(folder)
    return {
        "plan": PLAN,
        "sources": {"sugar": data.TEST, "norway": data.TRAIN},
        "cohort": {"unique": 99, "included": len(panel), "excluded": 99 - len(panel)},
        "markers": MARKERS,
        "units": UNITS,
        "draws": RAW_TIMES,
        "penalty": PENALTY,
        "held_out": scores,
        "sensitivity": fit,
        "filtration": subgroup(series["mean"], filtration),
        "external_glucose": external(series["zero"], norway),
        "posthoc_source_glucose": matched_internal(series["zero"]),
    }


def report(folder):
    return (
        json.dumps(
            run(folder),
            ensure_ascii=False,
            indent=2,
            allow_nan=False,
            default=lambda v: v.tolist(),
        )
        + "\n"
    )


def compatible(actual, expected):
    """Tolerate roundoff across BLAS builds, preserving counts, keys and labels."""
    if type(actual) is not type(expected):
        return False
    if isinstance(actual, dict):
        return actual.keys() == expected.keys() and all(
            compatible(actual[k], expected[k]) for k in actual
        )
    if isinstance(actual, list):
        return len(actual) == len(expected) and all(
            compatible(x, y) for x, y in zip(actual, expected, strict=True)
        )
    if isinstance(actual, float):
        return math.isfinite(actual) and math.isclose(
            actual, expected, rel_tol=1e-10, abs_tol=1e-12
        )
    return actual == expected


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    content = report(args.folder)
    if args.check:
        if not compatible(
            json.loads(content), json.loads(OUTPUT.read_text(encoding="utf-8"))
        ):
            raise SystemExit("Curve results have changed")
    else:
        OUTPUT.write_text(content, encoding="utf-8")
    print(json.loads(content)["sensitivity"])


if __name__ == "__main__":
    main()
