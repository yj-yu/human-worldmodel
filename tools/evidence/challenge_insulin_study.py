"""Post hoc log-insulin exchange on a previously evaluated glucose-load sample."""

from __future__ import annotations

import argparse
import hashlib
import itertools
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import challenge_insulin_fit as d
    from . import challenge_study as s
else:
    import challenge_insulin_fit as d
    import challenge_study as s

FREEZE = "bd77a1996fdb7ea1601c138c08d8f450fb6b51c7"
DIGEST = "b6fca83aef8f060daa58c375ef4f9343aa98cf9e085e6375b9d2d2a40e9ddc2a"
OUTPUT = Path(__file__).with_name("challenge_insulin_results.json")
AXES = d.AXES


def direct_fits():
    data = d.OUTPUT.read_bytes()
    if hashlib.sha256(data).hexdigest() != DIGEST:
        raise ValueError("Restore the frozen direct fits")
    return json.loads(data)["models"]


def affine(model):
    """Compose two steps, ignoring the floors, in the normalized variables."""
    if model.key != "full":
        raise ValueError("Use the two-channel, full transition")
    w = model.weights
    base, dev, slope = w[4:6], w[6:8], w[8:10]
    left, right = np.eye(2) + base - dev, dev + slope
    return w[3] + w[2] @ right, np.stack(
        [left + left @ right, -slope @ right, right @ right - slope]
    )


def check_affine(model, observed):
    shift, coeff = affine(model)
    z = d.f.m.encode(observed)
    true_pred, raw = model.predict(observed)
    floor = (raw < 0).any(axis=(1, 2))
    fitted = shift + np.einsum("ntk,tkj->nj", z, coeff)
    diff = np.abs(d.f.m.encode(true_pred[:, -1]) - fitted)
    delta = diff[~floor].max()
    if delta > 1e-10:
        raise ArithmeticError("Frozen affine reduction failed")
    slope = 40 * coeff[:, 1, 0]
    return {
        "intercept": shift,
        "weights": coeff,
        "floor_people": floor.sum(),
        "max_normalized_error": float(delta),
        "per_z": slope,
        "per_axis": d.INVERSE @ slope,
    }


def make_panel(known, keep):
    if known.shape[1:] != (3, 2) or keep not in range(8):
        raise ValueError("Three paired measurements and a three-bit mask required")
    n = len(known)
    coords = d.components(d.f.m.encode(known)[:, :, 1])
    retain = (keep & (1 << np.arange(3))) != 0
    mixed = np.where(retain, coords[:, None, :], coords[None, :, :])
    raw = 11 * np.exp(mixed @ d.INVERSE) - 1
    grid = np.broadcast_to(known[:, None, :, :], (n, n, 3, 2)).astype(float, copy=True)
    grid[:, :, :, 1] = np.maximum(0, raw)
    return grid, raw


def mean_and_deletions(values):
    """Compute joint drops of all pairs involving each person. No self-pairs."""
    n = len(values)
    if values.shape != (n, n) or n < 3 or not np.isfinite(values).all():
        raise ValueError("Use a complete square matrix with at least three people")
    other = values.copy()
    np.fill_diagonal(other, 0)
    total = other.sum()
    deleted = (total - other.sum(1) - other.sum(0)) / ((n - 1) * (n - 2))
    return total / (n * (n - 1)), deleted


def summarize(values):
    from scipy.stats import t

    estimate, deleted = mean_and_deletions(values)
    se = np.sqrt((len(values) - 1) * np.mean((deleted - deleted.mean()) ** 2))
    width = t.ppf(0.975, len(values) - 1) * se
    return {
        "gain": estimate,
        "se": se,
        "interval": [estimate - width, estimate + width],
        "omit": [deleted.min(), deleted.max()],
    }


def allocation(costs):
    """Each donor supplies all components that are still missing."""
    out = np.zeros((3, *costs[0].shape))
    for order in itertools.permutations(range(3)):
        known = 0
        for index in order:
            updated = known | (1 << index)
            out[index] += (costs[known] - costs[updated]) / 6
            known = updated
    np.testing.assert_allclose(
        np.sum(out, axis=0), costs[0] - costs[7], atol=1e-9, rtol=1e-12
    )
    return out


def reconstruct(model, known, target):
    n = len(known)
    self_preds = model.predict(known)[0][:, -1, 0]
    costs = []
    subsets = []
    different = ~np.eye(n, dtype=bool)
    for mask in range(8):
        grid, raw = make_panel(known, mask)
        predicted, unclipped = model.predict(grid.reshape(n * n, 3, 2))
        forecast = predicted[:, -1, 0].reshape(n, n)
        np.testing.assert_allclose(np.diag(forecast), self_preds, rtol=0, atol=1e-9)
        if mask == 7:
            np.testing.assert_allclose(
                forecast,
                np.broadcast_to(self_preds[:, None], forecast.shape),
                rtol=0,
                atol=1e-9,
            )
        costs.append(np.abs(forecast - target[:, None]))
        below = raw[different] < 0
        subsets.append(
            {
                "keep": [x for j, x in enumerate(AXES) if mask & (1 << j)],
                "mae": mean_and_deletions(costs[-1])[0],
                "negative_inputs": below.sum(),
                "clipped_pairs": below.any(axis=1).sum(),
                "clipped_forecasts": (unclipped.reshape(n, n, 2, 2)[different] < 0)
                .any(axis=(1, 2))
                .sum(),
            }
        )
    gains = {k: summarize(c) for k, c in zip(AXES, allocation(costs), strict=True)}
    return {
        "pairs": n * (n - 1),
        "subsets": subsets,
        "allocations": gains,
        "total": summarize(costs[0] - costs[7]),
    }


def study(panel):
    fits = direct_fits()
    _, models = s.frozen()
    model = models["full"]
    known = panel[:, :3].copy()
    y = panel[:, 4, 0]
    pred = {k: fit.predict(known)[0][:, -1, 0] for k, fit in models.items()}
    pred["midpoint"] = known[:, [0, 2], 0].mean(1)
    compared = {
        k: s.compare(y, pred["full"], pred[k])
        for k in ("midpoint", "glucose", "levels", "direct")
    }
    simple = {k: d.predict(k, v, known) for k, v in fits.items()}
    direct = {k: s.compare(y, p, simple["none"]) for k, p in simple.items()}
    affine_check = check_affine(model, known)
    # Preserve the order of magnitude of the floating-point check in summaries.
    affine_check["max_normalized_error"] = format(
        affine_check["max_normalized_error"], ".1e"
    )
    return s.formatter.clean(
        {
            "plan": d.PLAN,
            "freeze": FREEZE,
            "recurrent_freeze": s.FREEZE,
            "external": d.f.d.TEST,
            "n": len(y),
            "seed": s.SEED,
            "resamples": s.TRIALS,
            "affine": affine_check,
            "exchange": reconstruct(model, known, y),
            "direct": direct,
            "secondary": compared,
        }
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    record = study(d.f.d.external(args.folder)[0])
    if args.check:
        if record != json.loads(OUTPUT.read_text()):
            raise SystemExit("Exploratory insulin results changed")
    else:
        OUTPUT.write_text(s.formatter.format_json(record) + "\n")
    x = record["exchange"]
    print(json.dumps([x["total"], x["allocations"]]))
    for k, v in record["direct"].items():
        print(k, v["mae"], v["change"], v["interval"], v["better"])


if __name__ == "__main__":
    main()
