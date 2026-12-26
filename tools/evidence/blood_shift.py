"""Transfer a frozen glucose trajectory with disjoint early-only references."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from human_worldmodel.learning.blood_curve import PENALTY
from human_worldmodel.learning.blood_shift import EarlyGlucose, ReferenceRisk

if __package__:
    from . import blood_curve as study
    from . import challenge_sites as bath
else:
    import blood_curve as study
    import challenge_sites as bath

OUTPUT = Path(__file__).with_name("blood_shift_results.json")
PLAN = "8f9c6afa06c5fe43a66510d65f7b874ad6c9e46a"
K = 8


def fit(source):
    return EarlyGlucose.fit(source[:, :2, :2], source[:, 2:, 0])


def components(model, target):
    prefix = target[:, :2, :2]
    y = np.log(target[:, 2:, 0])
    estimates = model.predict_log(prefix)
    offsets = model.offsets(prefix)
    errors = {key: v - y for key, v in estimates.items()}
    increments = estimates["joint"] - estimates["own"]
    np.testing.assert_allclose(
        increments, offsets["conditional"], atol=1e-12, rtol=1e-11
    )
    risks = {k: ReferenceRisk.from_rows(errors["joint"], d) for k, d in offsets.items()}
    return errors, increments, risks


def contrast(model, target):
    errors, _, risks = components(model, target)
    corrected = risks["conditional"].mse(K)
    return (corrected - np.square(errors["own"]).mean(axis=0)).mean()


def deletion(values):
    a = np.asarray(values)
    return {
        "n": len(a),
        "min": a.min(),
        "max": a.max(),
        "variance": (len(a) - 1) * a.var(),
    }


def jackknife(source, target):
    """Delete each participant once from their sample, keeping k fixed."""
    model = fit(source)
    delta = contrast(model, target)
    a = deletion(
        [
            contrast(fit(np.delete(source, i, axis=0)), target)
            for i in range(len(source))
        ]
    )
    b = deletion(
        [contrast(model, np.delete(target, i, axis=0)) for i in range(len(target))]
    )
    se = np.sqrt(a["variance"] + b["variance"])
    return {
        "delta": delta,
        "source": a,
        "target": b,
        "se": se,
        "normal_95": [delta - 1.96 * se, delta + 1.96 * se],
    }


def score(model, target):
    errors, increments, risks = components(model, target)
    summary = {}
    for method, e in errors.items():
        summary[method] = {
            "bias": e.mean(axis=0),
            "centered": e.var(axis=0),
            "mse": (e**2).mean(axis=0),
            "mean": (e**2).mean(),
            "mae": np.abs(e).mean(),
        }
    for method, risk in risks.items():
        summary[method] = {
            "bias": risk.bias,
            "centered": risk.centered,
            "sampling": risk.sampling(K),
            "mse": risk.mse(K),
            "mean": risk.mse(K).mean(),
            "by_k": [risk.mse(k).mean() for k in range(1, len(target))],
        }
    joint = summary["joint"]
    own = summary["own"]
    return {
        "n": len(target),
        "methods": summary,
        "contrast": summary["conditional"]["mean"] - own["mean"],
        "increment": increments.mean(axis=0),
        "joint_minus_own": {
            "mean_bias_squared": joint["bias"] ** 2 - own["bias"] ** 2,
            "centered": joint["centered"] - own["centered"],
            "mse": joint["mse"] - own["mse"],
        },
    }


def load(folder, site):
    raw, _ = study.cohort(folder)
    norway, _ = study.data.development(folder)
    sugar = raw[:, 2:, :2]
    paired = bath.read(site)
    if (sugar.shape, norway.shape, paired.shape) != (
        (91, 5, 2),
        (57, 5, 2),
        (10, 2, 2, 5, 2),
    ):
        raise ValueError("Unexpected analytic sets")
    return {"sugar": sugar, "norway": norway}, paired


def run(folder, site):
    studies, paired = load(folder, site)
    paths = {}
    interactions = {}
    fits = {}
    for train, source in studies.items():
        test = "norway" if train == "sugar" else "sugar"
        model = fit(source)
        offsets = model.offsets(source[:, :2])
        for v in offsets.values():
            np.testing.assert_allclose(v.mean(axis=0), 0, atol=1e-12)
        fits[train] = {"n": len(source), "insulin_slope": model.slope}
        paths[train + "_to_" + test] = score(model, studies[test])
        for s, name in enumerate(bath.SITES):
            key = train + "_to_bath_" + name.lower()
            paths[key] = score(model, paired[:, 0, s])
            rest = score(model, paired[bath.COMPLETE, 0, s])
            exercise = score(model, paired[bath.COMPLETE, 1, s])
            interactions[key] = {
                "rest": rest,
                "exercise": exercise,
                "exercise_minus_rest": exercise["contrast"] - rest["contrast"],
            }
    uncertainty = jackknife(studies["sugar"], studies["norway"])
    return {
        "plan": PLAN,
        "k": K,
        "penalty": PENALTY,
        "sources": {
            "sugar": study.data.TEST,
            "norway": study.data.TRAIN,
            "bath": bath.SOURCE,
        },
        "times": [60, 90, 120],
        "fits": fits,
        "primary": uncertainty,
        "routes": paths,
        "paired": interactions,
    }


def report(folder, site):
    return (
        json.dumps(
            run(folder, site), indent=2, allow_nan=False, default=lambda v: v.tolist()
        )
        + "\n"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("bath", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    text = report(args.folder, args.bath)
    if args.check:
        if not study.compatible(
            json.loads(text), json.loads(OUTPUT.read_text(encoding="utf-8"))
        ):
            raise SystemExit("Unexpected shift analysis")
    else:
        OUTPUT.write_text(text, encoding="utf-8")
    print(json.loads(text)["primary"])


if __name__ == "__main__":
    main()
