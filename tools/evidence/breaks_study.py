"""Held-speed, held-person crossover replay. See BREAKS_PROTOCOL.md.

Write group summaries only. Keep participant visits outside the checkout.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import breaks_data as data
    from . import breaks_model as model
else:
    import breaks_data as data
    import breaks_model as model

PROTOCOL = "7769548d4e93524698f1f6c5149cff3414a9a3e9"
OUTPUT = Path(__file__).with_name("breaks_results.json")
CONTRASTS = {"M-L": (2, 1), "L-C": (1, 0), "M-C": (2, 0)}
SEED = 31907
DRAW = 10000


def counts(n, samples=DRAW):
    idx = np.random.default_rng(SEED).integers(0, n, (samples, n))
    hist = np.zeros((samples, n))
    np.add.at(hist, (np.arange(samples)[:, None], idx), 1)
    return hist


def contrast(arr, pair="M-L"):
    a, b = CONTRASTS[pair]
    return arr[..., a, :] - arr[..., b, :]


def mae(target, guess):
    return np.abs((target - guess)[..., :2]).mean(axis=-1)


def refitted(targets, design, w):
    """Bootstrap the whole Light-minus-Control fit, retaining subject folds."""
    if w.ndim != 2 or w.shape[1] != len(targets) or (w.sum(1) != len(targets)).any():
        raise ValueError("Expected one row of multiplicities per resample")
    truth = contrast(targets)
    zero = mae(truth, 0)
    out = []
    for start in range(0, len(w), 256):
        chunk = w[start : start + 256]
        coeff = model.fit(design, targets, (1,), model.omit_one(chunk))
        estimate = contrast(model.predict(design, coeff))
        out.extend(((mae(truth, estimate) - zero) * chunk).mean(axis=1))
    return np.array(out)


def limits(values):
    return np.quantile(values, [0.025, 0.975])


def summary(errors, zeros, w):
    diff = errors - zeros
    n = len(diff)
    omission = (diff.sum() - diff) / (n - 1)
    return {
        "mae": errors.mean(),
        "minus_zero": diff.mean(),
        "held_out_interval": limits(w @ diff / n),
        "improved_tied_worse": [(diff < 0).sum(), (diff == 0).sum(), (diff > 0).sum()],
        "omit_one_range": [omission.min(), omission.max()],
    }


def primary(heart, w):
    targets, paths, _, _ = model.forecast(heart, False, "closing")
    truth = contrast(targets)
    null = mae(truth, 0)
    design = model.basis("closing")
    diffs = refitted(targets, design, w)
    pred = contrast(paths["light"])
    result = summary(mae(truth, pred), null, w)
    result.update(
        {
            "observed": truth[:, :2].mean(0),
            "predicted": pred[:, :2].mean(0),
            "zero_mae": null.mean(),
            "refitted_interval": limits(diffs),
            "refitted_median": np.median(diffs),
            "draws": len(w),
            "seed": SEED,
        }
    )
    return result


def tables(values, change, timing, fixed=None, network=None):
    targets, paths, levels, coefficients = model.forecast(values, change, timing)
    if fixed is not None:
        paths["fixed"] = np.broadcast_to(np.asarray(fixed)[None], targets.shape)
        if not change:
            levels["fixed"] = paths["fixed"]
    if network is not None and timing == "closing":
        paths["gru"] = np.broadcast_to(
            np.asarray(network)[None], targets[:, :, :2].shape
        )
        if not change:
            levels["gru"] = paths["gru"]
    w = counts(len(values))
    diagnostics = {}
    for name in CONTRASTS:
        observed = contrast(targets, name)
        zero = mae(observed, 0)
        estimates = {}
        for key, path in paths.items():
            pred = contrast(path, name)
            err = observed[:, : pred.shape[-1]] - pred
            estimates[key] = {
                "mean": pred.mean(0),
                "mae": np.abs(err).mean(0),
                "first_two": summary(mae(err, 0), zero, w),
            }
        diagnostics[name] = {"observed": observed.mean(0), "estimates": estimates}
    arm_mae = {}
    for key, path in levels.items():
        truth = values[:, :, 1 : 1 + path.shape[-1]]
        arm_mae[key] = np.abs(truth - path).mean(0)
    dist = refitted(targets, model.basis(timing), w)
    diagnostics["M-L"]["estimates"]["light"]["first_two"].update(
        {"refitted_interval": limits(dist), "refitted_median": np.median(dist)}
    )
    return {
        "estimates": diagnostics,
        "level_mae": arm_mae,
        "coefficients": coefficients,
    }


def baseline_diagnostic(values, timing):
    """After inspecting scores, separate changes in labels and fitted weights."""
    raw, raw_paths, *_ = model.forecast(values, False, timing)
    delta, delta_paths, *_ = model.forecast(values, True, timing)
    observed = {"raw": contrast(raw), "change": contrast(delta)}
    guesses = {
        "raw": contrast(raw_paths["light"]),
        "change": contrast(delta_paths["light"]),
    }
    bias = values[:, 1, 0] - values[:, 0, 0]
    return {
        "pre_break_light_minus_control": bias.mean(),
        "pre_break_moderate_minus_light": float(
            (values[:, 2, 0] - values[:, 1, 0]).mean()
        ),
        "observed_difference_from_baselines": (
            observed["raw"] - observed["change"]
        ).mean(0),
        "forecast_difference_from_baselines": (guesses["raw"] - guesses["change"]).mean(
            0
        ),
        "first_two_mae": {
            target: {name: mae(truth, guess).mean() for name, guess in guesses.items()}
            for target, truth in observed.items()
        },
    }


def check_exclusion(values):
    """Exercise both exclusion axes without relying on a score."""
    worst = 0.0
    for timing in model.SAMPLING:
        for change in (True, False):
            _, paths, levels, coeffs = model.forecast(values, change, timing)
            # All moderate targets, including baselines, are perturbed.
            perturbed = values.copy()
            perturbed[:, 2] += np.arange(4) + 200
            _, alt, _, other = model.forecast(perturbed, change, timing)
            if not np.array_equal(paths["light"], alt["light"]) or not np.array_equal(
                coeffs["light"], other["light"]
            ):
                raise ValueError("A moderate visit entered the light fit")
            for i in range(len(values)):
                perturbed = values.copy()
                perturbed[i, :, 1:] += np.arange(9).reshape(3, 3) + 53
                _, alt, new, _ = model.forecast(perturbed, change, timing)
                for key in paths:
                    worst = max(
                        worst,
                        np.abs(paths[key][i] - alt[key][i]).max(),
                        np.abs(levels[key][i] - new[key][i]).max(),
                    )
    if worst > 1e-10:
        raise ValueError("Held-out outcomes changed their prediction")
    return worst


def clean(obj):
    if isinstance(obj, dict):
        return {key: clean(value) for key, value in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [clean(v) for v in obj]
    if isinstance(obj, np.ndarray):
        return clean(obj.tolist())
    if isinstance(obj, (float, np.floating)):
        return round(float(obj), 8)
    if isinstance(obj, np.integer):
        return int(obj)
    return obj


def run(file):
    signals, align = data.load(file)
    references = json.loads(
        subprocess.check_output(
            ["node", str(Path(__file__).with_name("breaks_reference.cjs"))], timeout=25
        )
    )
    report = {
        "plan": PROTOCOL,
        "source": data.DOI,
        "sha256": data.SHA256,
        "arm_order": data.ARM,
        "n": data.COUNT,
        "minutes": model.TIMES,
        "pressure": align,
        "references": references,
        "primary": primary(signals["hr"], counts(data.COUNT)),
        "exclusion_max_abs": check_exclusion(signals["hr"]),
        "means": {key: values.mean(0) for key, values in signals.items()},
        "post_hoc_baseline": {
            key: baseline_diagnostic(v, "closing" if key == "hr" else "point")
            for key, v in signals.items()
        },
        "channels": {},
    }
    for key, values in signals.items():
        group = {}
        for sample in model.SAMPLING if key == "hr" else ["point"]:
            fixed = references["fixed"].get(key)
            if key == "hr":
                fixed = fixed[sample]
            group[sample] = {
                label: tables(
                    values,
                    change,
                    sample,
                    fixed,
                    references["gru"] if key == "hr" else None,
                )
                for label, change in [("raw", False), ("change", True)]
            }
        report["channels"][key] = group
    return clean(report)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("input", type=Path)
    op = p.add_mutually_exclusive_group()
    op.add_argument("--check", action="store_true")
    op.add_argument("--write", action="store_true")
    a = p.parse_args()
    result = run(a.input)
    raw = json.dumps(result, indent=2, allow_nan=False) + "\n"
    print(json.dumps(result["primary"], indent=2))
    if a.write:
        OUTPUT.write_text(raw)
    if a.check and OUTPUT.read_text() != raw:
        raise ValueError("Published aggregates changed")


if __name__ == "__main__":
    main()
