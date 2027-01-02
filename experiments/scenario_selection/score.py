"""Score a previously sealed SUPPORT2 forecast bank and write only group summaries."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

import pairs
import support

ROOT = Path(__file__).resolve().parent
TRIALS = 4000
SEED = 91872


def boot(v, seed=SEED, repeats=TRIALS):
    x = np.column_stack(list(v.values()))
    if not np.isfinite(x).all():
        raise ValueError("Nonfinite score")
    rng = np.random.default_rng(seed)
    n = len(x)
    data = []
    for start in range(0, repeats, 100):
        idx = rng.integers(n, size=(min(100, repeats - start), n))
        w = np.array([np.bincount(i, minlength=n) for i in idx])
        data.append(w @ x / n)
    ci = np.quantile(np.vstack(data), [0.025, 0.975], axis=0)
    return {
        name: {
            "mean": float(x[:, i].mean()),
            "low": float(ci[0, i]),
            "high": float(ci[1, i]),
        }
        for i, name in enumerate(v)
    }


def sens(stats, truth, full):
    delta = lambda y: (stats["mean"] - y) ** 2 + stats["variance"] - (full - y) ** 2
    a, b, c = delta(0), delta(1), delta(truth)
    lower = np.where(np.isnan(truth), np.minimum(a, b), c)
    upper = np.where(np.isnan(truth), np.maximum(a, b), c)
    return [float(lower.mean()), float(upper.mean())]


def policy(spread, info, p):
    v = {}
    for k, score in (("spread", spread), ("uncertainty", p * (1 - p)), ("risk", p)):
        w = pairs.selection(score, 0.25)
        v[k] = w * info
    v["random"] = 0.25 * info
    for key in ["uncertainty", "random", "risk"]:
        v["spread_minus_" + key] = v["spread"] - v[key]
    return v


def disease_distortion(x, index, stats):
    d = x["dzgroup"]
    rates = {}
    all_levels = np.unique(d)
    for tag in ("uniform", "nearest_weight", "appearance_weight"):
        w = stats[tag]
        values = np.array(
            [(w * (d[index] == k)).sum(axis=1).mean() for k in all_levels]
        )
        assert abs(values.sum() - 1) < 1e-11
        rates[tag] = values
    return {
        k: float(0.5 * abs(rates[k] - rates["uniform"]).sum())
        for k in ("nearest_weight", "appearance_weight")
    }


def evaluate(x, scores, table, labels):
    forecasts, mask, index = table
    possible = mask.any(axis=1)
    ok = possible & np.isfinite(labels)
    y = labels[ok]
    result = {
        "n": int(ok.sum()),
        "events": int(y.sum()),
        "censored": int((possible & ~ok).sum()),
        "methods": {},
    }
    c = scores["constant"][ok]
    d = scores["demo"][ok]
    for key, bank in forecasts.items():
        stats = pairs.exact(bank[ok], mask[ok])
        f = scores[key][ok]
        loss = pairs.losses(stats, y)
        loss.update(constant=(c - y) ** 2, demo=(d - y) ** 2, observed=(f - y) ** 2)
        gain = loss["integrated"] - loss["observed"]
        spread = stats["variance"]
        if np.max(abs(loss["single"] - loss["observed"] - spread - gain)) > 1e-13:
            raise ArithmeticError("Loss identity failed")
        checks = 0.0
        rng = np.random.default_rng(128)
        for count in np.unique(mask[ok].sum(axis=1)):
            p = bank[ok][mask[ok].sum(axis=1) == count, :count]
            i, j, w = pairs.two_points(p, rng)
            v = p[np.arange(len(p)), i] * w + p[np.arange(len(p)), j] * (1 - w)
            checks = max(checks, float(np.max(abs(v - p.mean(axis=1)))))
            if checks > 1e-11:
                raise ArithmeticError("Weight reconstruction failed")
        values = {
            "primary": loss["single"] - loss["observed"],
            "V": spread,
            "G": gain,
            "V_minus_G": spread - gain,
            "vs_constant": loss["single"] - loss["constant"],
            "vs_demo": loss["single"] - loss["demo"],
            "integrated_vs_demo": loss["integrated"] - loss["demo"],
            "recorded_vs_demo": loss["observed"] - loss["demo"],
            "mirror_cost": stats["mirror_var"],
            "nearest_vs_mean": loss["nearest"] - loss["integrated"],
            "ignore_vs_mean": loss["ignore_weights"] - loss["integrated"],
        }
        values.update({"quota_" + k: v for k, v in policy(spread, gain, d).items()})
        risk = {
            "constant": c,
            "demo": d,
            "single": stats["mean"],
            "observed": f,
            "nearest": stats["nearest"],
            "ignore_weights": stats["ignored"],
        }
        allstats = pairs.exact(bank[possible], mask[possible])
        result["methods"][key] = {
            "mean_risk": {name: float(v.mean()) for name, v in risk.items()},
            "brier": {name: float(v.mean()) for name, v in loss.items()},
            "paired": boot(values),
            "max_numerical_error": checks,
            "primary_bounds": sens(allstats, labels[possible], scores[key][possible]),
            "diagnosis_tv": disease_distortion(x, index[ok], stats),
            "mean_effective_count": float(
                np.mean(1 / (stats["nearest_weight"] ** 2).sum(axis=1))
            ),
        }
    return result


def main(path):
    lock, x, scores, rows, y = support.recover(path)
    result = {
        "study": "UCI 880, SUPPORT2",
        "design": lock["plan"],
        "models": support.fingerprint(support.FILE),
        "split": lock["flow"],
        "n_resamples": TRIALS,
        "seed": SEED,
        "analyses": {k: evaluate(x, scores, v, y) for k, v in rows.items()},
    }
    support.freeze(ROOT / "report" / "support.json", result)
    for key, row in result["analyses"].items():
        print(key, row["n"], row["events"], row["censored"])
        for model, a in row["methods"].items():
            print(
                model,
                "brier",
                *[
                    round(a["brier"][v], 6)
                    for v in ("constant", "demo", "single", "integrated", "observed")
                ],
            )
            print("primary", a["paired"]["primary"])


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("csv", type=Path)
    main(p.parse_args().csv)
