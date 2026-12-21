"""Value of an earlier visit when the *same* oral targets are scored twice.

Post hoc follow-up. All bootstrap views share the same training participants.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import prior as p
    from . import prior_score as scores
else:
    import prior as p
    import prior_score as scores

HERE = Path(__file__).resolve().parent
PROTOCOL = "d077e51488467d5f63f13f877c3da40c03a3f928"
SEED = 122124
DRAWS = 5000
HISTORY = {
    "oral": (0, 1),
    "fasting": tuple(range(4)),
    "prior": tuple(range(8)),
    "iv_insulin": (0, 1, 2, 3, 5, 7),
}
DISCLOSE = {"none": (), "glucose": (8,), "insulin": (9,), "both": (8, 9)}
TARGETS = (10, 12, 14)
MEMORY = ("prior", "iv_insulin")


def model(z, counts):
    if counts.shape[-1] != len(z) or z.shape != (len(z), 16):
        raise ValueError("Visit layout")
    mean, cov = p.moments(z, counts[..., None, :] * (1 - np.eye(len(z))))
    return mean, p.regularize(cov)


def predict(z, fit, history, seen):
    """Only index actually observed levels on the held-out row."""
    mean, cov = fit
    keys = HISTORY[history] + DISCLOSE[seen]
    columns = np.array(keys + TARGETS)
    mu, _ = p.condition(
        mean[..., columns], cov[..., columns[:, None], columns], z[:, keys]
    )
    # Restore the oral fasting glucose, never the first post-load level.
    return mu + z[:, :1]


def comparisons(z, truth, counts):
    """Person scores. Keep time on the last axis where needed."""
    fit = model(z, counts)
    by_view = {}
    strategies = {}
    for seen in DISCLOSE:
        preds = {k: predict(z, fit, k, seen) for k in HISTORY}
        errors = {k: np.abs(v - truth) for k, v in preds.items()}
        obs = {}
        for k, v in errors.items():
            obs[k] = v.mean(-1)
        for k in MEMORY:
            change = errors[k] - errors["fasting"]
            obs[k + "_delta"] = change.mean(-1)
            obs[k + "_per_draw"] = change
            obs[k + "_shift"] = np.abs(preds[k] - preds["fasting"]).mean(-1)
            obs[k + "_vs_oral"] = (errors[k] - errors["oral"]).mean(-1)
            if seen != "none":
                obs[k + "_T"] = obs[k + "_delta"] - by_view["none"][k + "_delta"]
                obs[k + "_T_draw"] = change - by_view["none"][k + "_per_draw"]
        by_view[seen] = obs

    before, after = by_view["none"], by_view["both"]
    strategies["always"] = (before["prior"] + after["prior"]) / 2
    strategies["never"] = (before["fasting"] + after["fasting"]) / 2
    strategies["early"] = (before["prior"] + after["fasting"]) / 2
    for key in ["always", "never"]:
        strategies["early_minus_" + key] = strategies["early"] - strategies[key]
    return by_view | {"strategy": strategies}


def summarize(table, counts):
    weights = counts / counts.sum(-1, keepdims=True)

    def average(values):
        if values.ndim == weights.ndim:
            return (values * weights).sum(-1)
        if values.ndim == weights.ndim + 1:
            return (values * weights[..., None]).sum(-2)
        raise ValueError("Shape mismatch")

    return {
        seen: {k: average(v) for k, v in view.items()} for seen, view in table.items()
    }


def bootstrap(z, truth, draws):
    n = len(z)
    ids = np.random.default_rng(SEED).integers(0, n, (draws, n))
    counts = np.zeros((draws, n), dtype=int)
    np.add.at(counts, (np.arange(draws)[:, None], ids), 1)
    chunks = []
    for start in range(0, draws, 32):
        w = counts[start : start + 32]
        chunks.append(summarize(comparisons(z, truth, w), w))
    return {
        seen: {k: np.concatenate([batch[seen][k] for batch in chunks]) for k in view}
        for seen, view in chunks[0].items()
    }


def diagnostic(visits):
    z = visits.features()
    truth = p.transform(visits.oral[:, 1:])
    prior, fasting = [p.forward(z, k, 0)[0] for k in ("prior", "fasting")]
    for curve in (prior, fasting):
        # Predictions may fall outside the input plausibility range.
        curve[..., 1] = np.log1p(curve[..., 1])
    keys = [(0, 0), (0, 1), (1, 0), (2, 0), (3, 0)]
    out = {}
    for t, channel in keys:
        a = prior[:, t, channel] - fasting[:, t, channel]
        b = truth[:, t, channel] - fasting[:, t, channel]
        out[("log_i" if channel else "g") + str(p.ORAL[1 + t])] = {
            "agreement": int((a * b > 0).sum()),
            "nonzero": int((a * b != 0).sum()),
            "pearson": np.corrcoef(a, b)[0, 1].item(),
        }
    return out


def report(visits, draws=DRAWS):
    if len(visits) < 30:
        raise ValueError("Feasibility only")
    z = visits.features()
    truth = visits.oral[:, 2:, 0]
    table = comparisons(z, truth, np.ones(len(z)))
    boot = bootstrap(z, truth, draws)

    def entry(values, samples):
        if samples.shape[0] != draws or not np.isfinite(samples).all():
            raise ValueError("Invalid refit")
        return {
            "mean": values.mean(0).tolist(),
            "negative": (values < 0).sum(0).tolist(),
            "positive": (values > 0).sum(0).tolist(),
            "refit95": np.percentile(samples, [2.5, 97.5], axis=0).tolist(),
        }

    return {
        "protocol": PROTOCOL,
        "base": p.PROTOCOL,
        "n": len(z),
        "seed": SEED,
        "refits": draws,
        "glucose_targets": [60, 90, 120],
        "views": {
            seen: {k: entry(v, boot[seen][k]) for k, v in view.items()}
            for seen, view in table.items()
        },
        "alignment": diagnostic(visits),
    }


def validate(first, second):
    """Cross-check repeated assessments, including the per-draw means."""
    if first["n"] != second["n"] or second["base"] != first["protocol"]:
        raise ValueError("Pairing changed")
    for time, key in [("0", "none"), ("30", "both")]:
        view = second["views"][key]
        at = first["by_cut"][time]
        lookup = {}
        for tag in HISTORY:
            lookup[tag] = np.array(at["errors"][tag]["per_draw"])[-3:, 0]
            np.testing.assert_allclose(
                view[tag]["mean"], lookup[tag].mean(), atol=2e-8, rtol=0
            )
        for tag in MEMORY:
            np.testing.assert_allclose(
                view[tag + "_per_draw"]["mean"],
                lookup[tag] - lookup["fasting"],
                atol=2e-8,
                rtol=0,
            )
    np.testing.assert_allclose(
        second["views"]["both"]["prior_shift"]["mean"],
        first["by_cut"]["30"]["prior_minus"]["fasting"]["displacement"][0],
        atol=2e-8,
        rtol=0,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    output = HERE / "prior_update_results.json"
    result = scores.rounded(report(p.load(args.root)))
    validate(json.loads((HERE / "prior_results.json").read_text()), result)
    if args.check:
        if result != json.loads(output.read_text()):
            raise ValueError("Update analysis changed")
    else:
        output.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    print(result["views"]["both"]["prior_T"])


if __name__ == "__main__":
    main()
