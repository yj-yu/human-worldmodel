"""Compare the frozen 30-minute transition with carry-forward on SUGAR."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import challenge_fit as f
    from . import humet_assignment_study as prior
else:
    import challenge_fit as f
    import humet_assignment_study as prior

FREEZE = "53abb117a8780cf242d7a2ae15d69388cf16c8d0"
HASH = "a2c2fd056b1d7bc96ca2647de6ad8ef4c60cdb20bc5ce667ebff07a6268ec5cb"
SEED = 122123
TRIALS = 10000
OUTPUT = Path(__file__).with_name("challenge_results.json")
formatter = prior.reference.formatter


def frozen():
    x = f.OUTPUT.read_bytes()
    if hashlib.sha256(x).hexdigest() != HASH:
        raise ValueError("Restore the frozen challenge models")
    record = json.loads(x)
    return record, f.models(record)


def compare(truth, predicted, carry):
    if (
        truth.ndim != 1
        or len(truth) < 5
        or predicted.shape != truth.shape
        or carry.shape != truth.shape
    ):
        raise ValueError("Mismatched forecast pairs")
    ae = np.abs(predicted - truth)
    baseline = np.abs(carry - truth)
    diff = ae - baseline
    rng = np.random.default_rng(SEED)
    means = diff[rng.integers(len(diff), size=(TRIALS, len(diff)))].mean(1)
    omit = (diff.sum() - diff) / (len(diff) - 1)
    return {
        "n": len(diff),
        "mae": ae.mean(),
        "last": baseline.mean(),
        "change": diff.mean(),
        "bias": (predicted - truth).mean(),
        "last_bias": (carry - truth).mean(),
        "interval": np.quantile(means, [0.025, 0.975]),
        "omit": [min(omit), max(omit)],
        "better": (diff < 0).sum(),
        "ties": (diff == 0).sum(),
        "worse": (diff > 0).sum(),
    }


def evaluate(truth, predicted, raw=None, band=None):
    if truth.shape != predicted.shape or not np.isfinite(predicted).all():
        raise ValueError("Forecast shape")
    diff = predicted - truth
    v = {"mae": np.abs(diff).mean(0), "bias": diff.mean(0)}
    if raw is not None:
        v["negative"] = (raw < 0).sum(0)
    if band is not None:
        bottom = np.maximum(0, predicted - band)
        top = predicted + band
        v["contained"] = ((bottom <= truth) & (truth <= top)).sum(0)
        v["width"] = (top - bottom).mean(0)
    return v


def after_hour(model, prefix, keep=(True, True)):
    if prefix.shape[1:] != (3, 2) or np.shape(keep) != (2,):
        raise ValueError("Need three draws through 60 minutes")
    issued = prefix.copy()
    if not all(keep):
        estimate = model.predict(issued[:, :2])[0][:, 0]
        issued[:, 2] = np.where(keep, issued[:, 2], estimate)
    return model.predict(issued)[0][:, -1]


def score_cutoffs(panel, models, bands):
    scores = {}
    for i in range(4):
        know = panel[:, : i + 1]
        after = panel[:, i + 1 :]
        results = {}
        for key in ("full", "levels", "glucose"):
            pred, raw = models[key].predict(know)
            selected = after[..., : pred.shape[2]]
            results[key] = evaluate(
                selected, pred, raw, np.array(bands[i]) if key == "full" else None
            )
        results["last"] = evaluate(
            after, np.broadcast_to(know[:, i : i + 1], after.shape)
        )
        scores[str(30 * i)] = results
    return scores


def controls(panel, models, mean):
    prefix = panel[:, :3].copy()
    prior_input = prefix[:, None, [0, 2], :]
    old = prior.challenge(prior.fixed()["trajectory"], prior_input.repeat(2, axis=1))
    forecasts = {
        "last": prefix[:, 2],
        "fasting": prefix[:, 0],
        "midpoint": (prefix[:, 0] + prefix[:, 2]) / 2,
        "development_mean": np.broadcast_to(mean, prefix[:, 0].shape),
        "humet": old.final("correct")[:, 0, :2],
    }
    for key, model in models.items():
        forecasts[key] = model.predict(prefix)[0][:, -1]
    for key, mask in [
        ("no_glucose", (False, True)),
        ("no_insulin", (True, False)),
        ("no_updates", (False, False)),
    ]:
        forecasts[key] = after_hour(models["full"], prefix, mask)
    truth = panel[:, 4]
    return {key: evaluate(truth[:, : v.shape[1]], v) for key, v in forecasts.items()}


def study(panel, lower):
    record, models = frozen()
    band = record["main"]["full"]["half_width"]
    main = models["full"]
    forecast = after_hour(main, panel[:, :3])
    carry = panel[:, 2, 0]
    truth = panel[:, 4, 0]
    primary = compare(truth, forecast[:, 0], carry)
    stratified = {}
    for label, mask in (("below60", lower), ("at_least60", ~lower)):
        stratified[label] = compare(truth[mask], forecast[mask, 0], carry[mask])
    sensitivity = {}
    for factor in (0.85, 1.15):
        v = panel * [1, factor]
        altered = after_hour(main, v[:, :3])
        sensitivity[str(factor)] = compare(truth, altered[:, 0], carry)
    subset = after_hour(models["consistent"], panel[:, :3])
    sensitivity["homa_checked"] = compare(truth, subset[:, 0], carry)
    grid = score_cutoffs(panel, models, band)
    controls_120 = controls(panel, models, record["mean_120"])
    if (
        abs(controls_120["full"]["mae"][0] - primary["mae"]) > 1e-10
        or abs(grid["60"]["full"]["mae"][1, 0] - primary["mae"]) > 1e-10
    ):
        raise ArithmeticError("Scores disagree")
    return formatter.clean(
        {
            "plan": f.d.PLAN,
            "fit": FREEZE,
            "external": f.d.TEST,
            "seed": SEED,
            "resamples": TRIALS,
            "times": f.d.TIMES,
            "columns": ["glucose", "insulin"],
            "primary": primary,
            "control_60_120": controls_120,
            "strata": stratified,
            "sensitivity": sensitivity,
            "observed_means": panel.mean(axis=0),
            "by_issue": grid,
        }
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    result = study(*f.d.external(args.folder))
    if args.check:
        if result != json.loads(OUTPUT.read_bytes()):
            raise SystemExit("Challenge results changed")
    else:
        OUTPUT.write_text(formatter.format_json(result) + "\n")
    print(json.dumps(result["primary"]))


if __name__ == "__main__":
    main()
