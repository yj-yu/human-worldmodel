"""Estimate second collection volumes on later NHANES examination samples.

The question, exact features, split and decision are in SECOND_COLLECTION_PROTOCOL.md.
Use a directory outside the repository and store only aggregate results here.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import second_collection_data as data
else:
    import second_collection_data as data

REPORT = Path(__file__).with_name("second_collection_results.json")
PENALTY = 0.01
COLUMNS = {"wait": 2, "volume": 4, "history": 5}


def features(rows):
    w = rows["wait"] / 60
    v = rows["first"]
    return np.column_stack((w, np.log(w), np.log1p(v), v / 100, np.log(rows["elapsed"] / 60)))


def fit(rows):
    x = features(rows)
    y = rows["second"]
    mean, scale = x.mean(axis=0), x.std(axis=0)
    kept = np.ptp(x, axis=0) > 0
    z = np.divide(x - mean, scale, out=np.zeros_like(x), where=kept)
    models = {}
    for name, n in COLUMNS.items():
        a = z[:, :n]
        coef = np.linalg.solve(a.T @ a + len(a) * PENALTY * np.eye(n), a.T @ (y - y.mean()))
        # Return coefficients in raw feature units for both browser and CLI.
        raw = np.divide(coef, scale[:n], out=np.zeros(n), where=kept[:n])
        models[name] = [float(y.mean() - mean[:n] @ raw), *raw.tolist()]
    models["median_rate"] = float(np.median(y / rows["wait"]))
    return models


def predict(models, rows):
    x = features(rows)
    curves = {}
    for name, n in COLUMNS.items():
        intercept, *coefficients = models[name]
        curves[name] = np.maximum(0, intercept + x[:, :n] @ coefficients)
    rate = rows["first"] / rows["elapsed"]
    w = rows["wait"]
    curves.update(
        baseline=0.8 * w,
        carry=rate * w,
        bounded=np.clip(rate, 0.2, 3) * w,
        median=models["median_rate"] * w,
    )
    return curves


def radius(y, guess):
    # Integer arithmetic for ceil(0.8 * (n + 1)), rank starts at one.
    k = (4 * (len(y) + 1) + 4) // 5
    if k > len(y):
        raise ValueError("Insufficient calibration set")
    return float(np.sort(abs(guess - y))[k - 1])


def evaluate(y, guess, interval=None):
    error = guess - y
    result = {
        "mae": float(abs(error).mean()),
        "rmse": float(np.sqrt((error**2).mean())),
        "median_ae": float(np.median(abs(error))),
        "bias": float(error.mean()),
    }
    if interval is not None:
        lower = np.maximum(0, guess - interval)
        upper = guess + interval
        result.update(
            coverage=float(((lower <= y) & (y <= upper)).mean()),
            width=float((upper - lower).mean()),
        )
    return result


def resample(rows, units, loss, n=5000):
    """Rescale complete PSU totals, including clusters with no eligible pair."""
    stats = {k: np.zeros(2) for k in units}
    for row, delta in zip(rows, loss, strict=True):
        stats[row["stratum"], row["unit"]] += (delta, 1)
    rng = np.random.Generator(np.random.PCG64(831947))
    ratios = np.zeros((n, 2))
    groups = {}
    for (h, j), v in sorted(stats.items()):
        groups.setdefault(h, []).append(v)
    for psus in groups.values():
        m = len(psus)
        if m == 1:
            ratios += psus[0]
        else:
            draw = rng.integers(m, size=(n, m - 1))
            ratios += np.asarray(psus)[draw].sum(axis=1) * (m / (m - 1))
    if np.any(ratios[:, 1] == 0):
        raise ValueError("Empty PSU draw")
    return np.percentile(ratios[:, 0] / ratios[:, 1], [2.5, 97.5], method="linear").tolist()


def score(rows, guesses, units=None, radii=None):
    y = rows["second"]
    loss = abs(guesses["history"] - y) - abs(guesses["volume"] - y)
    result = {
        "n": len(rows),
        "target_median": float(np.median(y)),
        "target_mean": float(np.mean(y)),
        "delta": float(loss.mean()),
        "wins": int(np.sum(loss < 0)),
        "ties": int(np.sum(loss == 0)),
        "fraction_improved": float(np.mean(loss < 0)),
        "scores": {k: evaluate(y, v, radii[k] if radii is not None else None) for k, v in guesses.items()},
    }
    if units is not None:
        w = rows["wait"]
        checks = {
            "positive_second": y > 0,
            "both_15": (w >= 15) & (rows["elapsed"] >= 15),
            "below_60": w < 60,
            "60_to_119": (w >= 60) & (w < 120),
            "120_plus": w >= 120,
        }
        result["checks"] = {
            k: {"n": int(mask.sum()), "delta": float(loss[mask].mean())}
            if mask.sum() >= data.MINIMUM
            else "sparse"
            for k, mask in checks.items()
        }
        result["weighted_delta"] = float(np.average(loss, weights=rows["weight"]))
        result["stability"] = resample(rows, units, loss)
        result.update(strata=len(set(h for h, _ in units)), units=len(units))
    return result


def criterion(check, test):
    return check["delta"] < 0 and test["delta"] <= -2 and test["stability"][1] < 0


def study(samples):
    train = np.concatenate([samples[k][0] for k in "FGH"])
    calibration, test = samples["I"][0], samples["P"][0]
    if min(map(len, [train, calibration, test])) < data.MINIMUM:
        raise ValueError("Too few pairs")
    models = fit(train)
    predicted = predict(models, calibration)
    radii = {k: radius(calibration["second"], v) for k, v in predicted.items()}
    check = score(calibration, predicted)
    external = score(test, predict(models, test), samples["P"][1], radii)
    return {
        "cohorts": {k: s[2] for k, s in samples.items()},
        "train_n": len(train),
        "models": models,
        "radii": radii,
        "calibration": check,
        "test": external,
        "promising": criterion(check, external),
    }


def lad(x, y):
    """Solve least absolute deviations, checking both feasibility and gap."""
    from scipy.optimize import linprog

    design = np.column_stack((np.ones(len(x)), x))
    dual = linprog(-y, A_eq=design.T, b_eq=np.zeros(design.shape[1]), bounds=(-1, 1), method="highs-ds")
    if not dual.success:
        raise ValueError("Unsolved median regression")
    coefficients = -dual.eqlin.marginals
    gap = abs(np.abs(y - design @ coefficients).mean() + dual.fun / len(y))
    if (
        np.max(abs(design.T @ dual.x)) > 1e-6
        or np.max(abs(dual.x)) > 1 + 1e-8
        or not np.isfinite(gap)
        or gap > 1e-6
    ):
        raise ValueError("Median regression primal and dual disagree")
    return coefficients.tolist()


def compare_median(samples):
    """Exploratory, after inspecting primary results. Keep its output separate."""
    train = np.concatenate([samples[k][0] for k in "FGH"])
    calibration, test = samples["I"][0], samples["P"][0]
    x = features(train)
    models = {k: lad(x[:, :n], train["second"]) for k, n in COLUMNS.items()}
    result = {"models": models}
    for tag, rows in (("calibration", calibration), ("test", test)):
        x = features(rows)
        result[tag] = {
            k: evaluate(rows["second"], np.maximum(0, beta[0] + x[:, : len(beta) - 1] @ beta[1:]))
            for k, beta in models.items()
        }
    return result


def normalized(obj):
    if isinstance(obj, dict):
        return {k: normalized(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [normalized(v) for v in obj]
    if isinstance(obj, float):
        return round(obj, 9)
    return obj


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--fetch", action="store_true", help="download missing NCHS files")
    parser.add_argument("--median", action="store_true", help="separate post hoc median regression")
    result = parser.add_mutually_exclusive_group()
    result.add_argument("--write", action="store_true")
    result.add_argument("--check", action="store_true")
    args = parser.parse_args()
    samples = {k: data.read(args.directory, k, fetch=args.fetch) for k in data.PERIODS}
    report = compare_median(samples) if args.median else study(samples)
    dest = REPORT.with_name("second_collection_median.json") if args.median else REPORT
    text = json.dumps(normalized(report), sort_keys=True, allow_nan=False, indent=2) + "\n"
    if args.write:
        dest.write_text(text)
    elif args.check:
        if dest.read_text() != text:
            raise SystemExit("Second-collection report differs")
        print("Reproduced second-collection report")
    else:
        print(text, end="")


if __name__ == "__main__":
    main()
