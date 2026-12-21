"""External visit errors for frozen plasma models from another laboratory."""

from __future__ import annotations

import argparse
import json
from itertools import product
from pathlib import Path

import numpy as np

if __package__:
    from . import humet_study as formatter
    from . import humet_transfer as h
else:
    import humet_study as formatter
    import humet_transfer as h

PLAN = "67d185525f56ef70836193ca851b3c577ad949ad"
OUTPUT = Path(__file__).with_name("humet_transfer_results.json")
SEED = 12210608
N = 10_000


def score(prediction, target):
    diff = prediction - target
    return {"mean": prediction.mean(0), "bias": diff.mean(0), "mae": abs(diff).mean(0)}


def signed(a, names, contrast):
    one, two = contrast.split("-")
    return a[:, names.index(one)] - a[:, names.index(two)]


def paired(before, after, observed):
    diff = abs(after[:, 0] - observed[:, 0]) - abs(before[:, 0] - observed[:, 0])
    rng = np.random.default_rng(SEED)
    draws = diff[rng.integers(len(diff), size=(N, len(diff)))].mean(1)
    dropped = (diff.sum() - diff) / (len(diff) - 1)
    return {
        **h.u.study.stat.paired(diff),
        "fixed_95": np.percentile(draws, [2.5, 97.5]),
        "omit_one": [dropped.min(), dropped.max()],
    }


def report(data, model, names, contrasts, *, masks=False, ablation=False):
    # Evaluation target is sliced away before inference.
    c = data.shape[-1]
    partial = data[:, :, :2]
    truth = data[:, :, 2]
    use = {"preserve": 0, "replace": 1} if ablation else h.controls(model, c)
    if masks:
        use.update({"".join(map(str, row)): row for row in product([0, 1], repeat=c)})
    forecasts = {key: h.forecast(model, partial, k) for key, k in use.items()}
    issued = forecasts["preserve"]
    output = {k: v.at_120[..., :c] for k, v in forecasts.items()}
    output.update(initial=data[:, :, 0], last=data[:, :, 1])
    rows = {}
    for key in contrasts:
        target = signed(truth, names, key)
        changes = {k: signed(y, names, key) for k, y in output.items()}
        changes["zero"] = np.zeros_like(target)
        rows[key] = {
            "truth": target.mean(0),
            "methods": {k: score(y, target) for k, y in changes.items()},
            "replace_minus_preserve": paired(
                changes["preserve"], changes["replace"], target
            ),
            "update": decompose(model, names, key, issued, forecasts["replace"]),
        }
    return {
        "n": len(data),
        "channels": c,
        "at_60": {
            **score(issued.at_60[..., :c], data[:, :, 1]),
            "negative": (issued.first_raw < 0).sum(0),
        },
        "at_120": {k: score(v, truth) for k, v in output.items()},
        "raw_negative": {k: (v.final_raw < 0).sum(0) for k, v in forecasts.items()},
        "contrasts": rows,
    }


def decompose(model, names, contrast, initial, updated):
    """Compute contributions in physical units and check them before averaging."""
    c = initial.observed.shape[-1]
    matrix = model.weights[1:4] * h.m.SCALE[None, :] / h.m.SCALE[:, None]
    innovation = signed(updated.value - initial.value, names, contrast)
    effect = innovation[:, :, None] * matrix[None]
    top = updated.at_120 - updated.final_raw
    bottom = initial.at_120 - initial.final_raw
    clip = signed(top - bottom, names, contrast)
    actual = signed(updated.at_120 - initial.at_120, names, contrast)
    np.testing.assert_allclose(effect.sum(1) + clip, actual, rtol=0, atol=1e-9)
    if c == 3:
        measured = signed(updated.observed, names, contrast)
        np.testing.assert_allclose(
            measured @ matrix,
            signed(updated.final_raw, names, contrast),
            rtol=0,
            atol=1e-9,
        )
    return {
        "innovation": innovation.mean(0)[:c],
        "from_each": effect.mean(0)[:c, :c],
        "floor": clip.mean(0)[:c],
        "change": actual.mean(0)[:c],
    }


def group_summary(raw, models, names, contrasts):
    data = h.convert(raw)
    case = "trajectory"
    run = {
        key: report(
            data,
            model,
            names,
            contrasts,
            masks=key != "no_history",
            ablation=key == "no_history",
        )
        for key, model in models.items()
    }
    run["legacy"] = report(
        h.convert(raw, 6.945), models[case], names, contrasts, ablation=True
    )
    if data.shape[-1] == 3:
        run["no_lactate"] = report(
            data[..., :2], models[case], names, contrasts, ablation=True
        )
    return {"arms": names, "observed": data.mean(0), "models": run}


def study(a, exercise, water):
    models = h.train(a)
    ref = h.m.data.EPISODES["glucose"]
    archive = group_summary(exercise, models, h.ARMS, h.CONTRASTS)
    independent = group_summary(water, models, ("H", "R"), ("R-H",))
    principal = archive["models"]["trajectory"]["contrasts"]["BE-BR"]
    return formatter.clean(
        {
            "plan": PLAN,
            "source": h.m.data.RELEASE,
            "seed": SEED,
            "draws": N,
            "training": {
                "n": len(a),
                "mean_drink": a[:, np.array(ref.points[:3]) - 1].mean(0),
                "gains": {
                    k: [m.lunch_gain, m.drink_gain]
                    for k, m in models.items()
                    if k != "no_history"
                },
                "state_rows": {
                    k: m.weights[1:4] * h.m.SCALE[None, :] / h.m.SCALE[:, None]
                    for k, m in models.items()
                },
            },
            "primary": principal["replace_minus_preserve"],
            "exercise": archive,
            "water": independent,
        }
    )


def main():
    cmd = argparse.ArgumentParser(description=__doc__)
    cmd.add_argument("humet", type=Path)
    cmd.add_argument("exercise", type=Path)
    cmd.add_argument("water", type=Path)
    cmd.add_argument("--check", action="store_true")
    args = cmd.parse_args()
    answer = study(
        h.m.data.load(args.humet), h.exercise(args.exercise), h.water(args.water)
    )
    if args.check:
        if answer != json.loads(OUTPUT.read_bytes()):
            raise SystemExit("External comparison changed")
    else:
        OUTPUT.write_text(formatter.format_json(answer) + "\n")
    print(json.dumps(answer["primary"]))


if __name__ == "__main__":
    main()
