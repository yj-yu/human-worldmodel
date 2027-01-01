"""Score masked kidney scenarios in separate earlier and later surveys.
All derivatives are group summaries. No identifiable results leave memory.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

from human_worldmodel.trials import generator as g
from human_worldmodel.trials import renal as model

from . import cohort_quantiles as q
from . import cohort_sources as source
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
PLAN = OUT.with_name("EXPOSURE_COHORT_RENAL_PLAN.md")
COEF = "d7110ee970c532ab20cf4b43883f0797ba3c1549cf5c4cd4aabbb065794a652c"
PERIODS = ("later", "earlier")
PRIMARY = ("mae", "mql")
MODELS = ("constant", *model.SPECS)
PAIRED = (
    ("full", "profile"),
    ("full", "demographic"),
    ("bun", "demographic"),
    ("full", "bun"),
)


def verify():
    if (
        sha256(model.FILE.read_bytes()).hexdigest() != COEF
        or sha256(PLAN.read_bytes()).hexdigest() != model.model()["plan"]
        or q.PROBS != model.PROBS
    ):
        raise ValueError("Renal plan or coefficients changed")


def predict(frame):
    """Select the allowlist before any access to measurements or weights."""
    fields = {k: np.asarray(frame[k]) for k in model.FEATURES}
    return {
        "constant": np.broadcast_to(model.model()["constant"], (len(fields["age"]), 3)),
        **{k: model.raw(fields, k) for k in model.SPECS},
    }


def strata(frame, later):
    labels = {
        "20-44": frame.age < 45,
        "45-64": frame.age.between(45, 64),
        "65-79": frame.age >= 65,
        "F": frame.female,
        "M": ~frame.female,
        "below_60": frame.egfr < 60,
        "at_least_60": frame.egfr >= 60,
    }
    if later:
        labels.update({k: frame.group == j for j, k in enumerate(g.GROUPS)})
    return labels


def point_scores(frame):
    forecasts = predict(frame)
    y = frame.egfr.to_numpy()
    if np.any(y <= 0):
        raise ValueError("Invalid target")
    losses = {k: q.losses(y, v, model.BOUNDS) for k, v in forecasts.items()}
    w = frame.main.to_numpy(float)
    return y, losses, w, q.metrics(y, losses, w, model.BOUNDS)


def block(frame, units, missing, *, later):
    y, losses, w, overall = point_scores(frame)
    differences = {
        a + "-" + b: {
            metric: q.design_difference(
                frame, units, w, losses[a][metric] - losses[b][metric]
            )
            for metric in PRIMARY
        }
        for a, b in PAIRED
    }
    groups = {}
    for label, mask in strata(frame, later).items():
        take = np.asarray(mask, bool)
        if take.sum() < 30:
            continue
        selected = {
            m: {k: v[take] for k, v in scores.items()} for m, scores in losses.items()
        }
        summary = q.metrics(y[take], selected, w[take], model.BOUNDS)
        if summary["effective"] < 20:
            continue
        # No tail counts or individual records in subgroups.
        groups[label] = {
            "n": summary["n"],
            "effective": summary["effective"],
            "scores": {
                m: {
                    k: v[k]
                    for k in (
                        *PRIMARY,
                        "bias",
                        "rmse",
                        "coverage",
                        "width",
                        "interval_score",
                    )
                }
                for m, v in summary["scores"].items()
            },
        }
    return {
        "missing_bun": int(missing),
        "weighted": overall,
        "comparisons": differences,
        "groups": groups,
    }


def qualifies(results):
    """Require both primary losses and the absolute coverage rule per era."""
    for era in PERIODS:
        s = results[era]["weighted"]["scores"]
        if not 0.70 <= s["full"]["coverage"] <= 0.90:
            return False
        for baseline in ("demographic", "profile"):
            if not all(s["full"][k] < s[baseline][k] for k in PRIMARY):
                return False
    return True


def evaluate(later, earlier):
    from .cohort_renal_survey import period

    verify()
    results = {}
    for key, folder, cycles in (
        ("later", later, ("L",)),
        ("earlier", earlier, source.EARLIER),
    ):
        frame, units, missing = period(folder, cycles)
        results[key] = block(frame, units, missing, later=key == "later")
        raw, _, absent = period(folder, cycles, harmonize=False)
        if not frame.index.equals(raw.index) or missing != absent:
            raise ValueError("Bridging changed the comparison set")
        results[key]["unbridged"] = point_scores(raw)[-1]
    return simplify(
        {"model": COEF, "qualifies": qualifies(results), "evaluations": results}, 7
    )


def read():
    verify()
    data = json.loads(OUT.read_bytes())
    if (
        data["model"] != COEF
        or set(data["evaluations"]) != set(PERIODS)
        or qualifies(data["evaluations"]) != data["qualifies"]
    ):
        raise ValueError("Stale renal evaluation")
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--later", type=Path, required=True)
    parser.add_argument("--earlier", type=Path, required=True)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    result = evaluate(args.later, args.earlier)
    if args.write:
        OUT.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    if result != read():
        raise ValueError("Renal scores changed")
    print("Qualified for synthetic scenarios", result["qualifies"])
    for era, report in result["evaluations"].items():
        print(era, report["weighted"]["n"])
        for m, v in report["weighted"]["scores"].items():
            print(m, *(v[k] for k in (*PRIMARY, "bias", "coverage", "width")))


if __name__ == "__main__":
    main()
