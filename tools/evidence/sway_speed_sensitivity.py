"""How much of the speed gain comes from matching forecasts to people?

Post-hoc checks from SWAY_SPEED_SENSITIVITY.md. The fit remains unchanged.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import sway_speed as study
else:
    import sway_speed as study


REPORT = Path(__file__).with_name("sway_speed_sensitivity.json")


def centered(x):
    return x - x.mean(axis=-1, keepdims=True)


def assignment(f, y, permutations=199999):
    # Each row is independently permuted. Use a tolerance for the identity
    # or tied assignments which differ only by rounding of the sum.
    f, y = centered(f), centered(y)
    products = np.abs((f * y).sum())
    eps = np.linalg.norm(f) * np.linalg.norm(y) * 1e-12
    rng = np.random.default_rng(study.SEED)
    count = 0
    block = 5000
    for start in range(0, permutations, block):
        n = min(block, permutations - start)
        shuffled = rng.permuted(np.broadcast_to(y, (n, len(y))), axis=1)
        cross = np.abs((shuffled * f).sum(axis=1))
        count += int(np.sum(cross >= products - eps))
    return (count + 1) / (permutations + 1)


def holm_two(p, q):
    lo = min(p, q)
    return [min(1.0, max(2 * lo, z)) for z in (p, q)]


def paired_gain(f, y):
    return np.mean(centered(f) * (2 * centered(y) - centered(f)), axis=-1)


def decompose(c, f, y):
    if f.ndim != 1 or f.shape != y.shape or len(y) < 5:
        raise ValueError("Expected matched forecasts for at least five people")
    shift = (y.mean() - c) ** 2 - (y.mean() - f.mean()) ** 2
    variance = f.var()
    matched = 2 * np.mean(centered(f) * centered(y))
    total = np.mean((y - c) ** 2 - (y - f) ** 2)
    np.testing.assert_allclose(shift - variance + matched, total, atol=1e-12)
    draws = np.random.default_rng(study.SEED).integers(0, len(f), (20000, len(f)))
    limits = np.percentile(paired_gain(f[draws], y[draws]), [2.5, 97.5])

    def point(v):
        return round(float(v), 8)

    return {
        "people": len(y),
        "overall_gain": point(total),
        "mean_shift": point(shift),
        "spread_cost": point(-variance),
        "matching_gain": point(matched),
        "gain_after_mean": point(paired_gain(f, y)),
        "after_mean_interval": limits.round(8).tolist(),
        "correlation": point(np.corrcoef(f, y)[0, 1]),
        "two_sided_permutation_p": assignment(f, y),
    }


def doubles(trials):
    results = []
    for trial in sorted(trials):
        value, _ = study.minute_speed(trials[trial])
        if value is not None:
            results.append(value)
        if len(results) == 2:
            return results
    return None


def repeated(x1, x2, y, model):
    return {
        key: study.score(model, obs, y) for key, obs in (("first", x1), ("second", x2))
    }


def second_tu(folder, model):
    rows = []
    people = study.delft_records(folder)
    for p in sorted(people):
        records = people[p]
        x = doubles(records["V"])
        y, _ = study.pooled_speed(records["NV"].values())
        if x is not None and y is not None:
            rows.append([*x, y])
    if not rows:
        return {"people": 0}
    return repeated(*study.logarithm(rows).T, model)


def evaluate(folder, external):
    fit = study.train(folder)
    study.save(study.FIT, fit, True)
    original = json.loads(study.SCORES.read_text())
    models = fit["models"]
    x, y = study.read_pds(folder, False)
    trials, excluded = study.pds.trials(folder, study.pds.TEST)
    both = study.logarithm([doubles(dict(enumerate(t))) for t in trials])
    if excluded or not np.array_equal(x, both[:, 0]):
        raise ValueError("PDS inputs changed")
    u, v, _ = study.delft(external)
    checks = {}
    for k in (*study.TASKS, "Delft"):
        a, b = (u, v) if k == "Delft" else (x, y[k])
        coef = models["CR" if k == "Delft" else k]
        row = decompose(coef["y_mean"], study.predictions(coef, a)["regression"], b)
        previous = original["Delft"] if k == "Delft" else original["PDS"][k]
        if row["overall_gain"] != -previous["delta_mse_log"]["population"]["mean"]:
            raise ValueError("Mismatch with initial test")
        row["repeat"] = (
            second_tu(external, coef)
            if k == "Delft"
            else repeated(x, both[:, 1], b, coef)
        )
        checks[k] = row
    primary = ("CF", "Delft")
    p = holm_two(*(checks[k]["two_sided_permutation_p"] for k in primary))
    for k, value in zip(primary, p, strict=True):
        checks[k]["holm_p"] = value
    return checks


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pds", type=Path)
    parser.add_argument("delft", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    report = evaluate(args.pds, args.delft)
    study.save(REPORT, report, args.check)
    for k, row in report.items():
        print(k, {key: v for key, v in row.items() if key != "repeat"})
        for which, score in row["repeat"].items():
            print(
                which,
                score["people"],
                score["rms_log"],
                score["delta_mse_log"]["population"]["mean"],
            )
