"""Test the fixed generator in a later US survey. Keep only aggregate results."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from human_worldmodel.trials import generator as g

OUT = Path(__file__).with_suffix(".json")
GENERATOR = "c01e7297722b7dd02654b7156c5b0fe0e1134f9ba7ad804d45f195ed7ed43cdb"
SEED = 202108
REPS = 128
MIN_N = 30
AGES = {"20-44": (20, 44), "45-64": (45, 64), "65-79": (65, 79)}
LEVELS = ("sex", "age", "group")


def verify():
    if hashlib.sha256(g.FILE.read_bytes()).hexdigest() != GENERATOR:
        raise ValueError("Fitted parameters changed")
    return json.loads(g.FILE.read_bytes())


def normalize(w):
    return w / np.sum(w)


def weighted_center(x, w):
    mu = w @ x
    return (x - mu) / np.sqrt(w @ ((x - mu) ** 2))


def association(x, y, w):
    return float((weighted_center(x, w) * w) @ weighted_center(y, w))


def stats(x, w):
    i = np.argsort(x, kind="stable")
    knots = np.cumsum(w[i])
    return [
        float(w @ x),
        *(float(x[i[np.searchsorted(knots, p)]]) for p in (0.1, 0.5, 0.9)),
    ]


def strata(q):
    out = {
        "sex": {"F": q["female"], "M": ~q["female"]},
        "age": {
            name: (q["age"] >= lo) & (q["age"] <= hi) for name, (lo, hi) in AGES.items()
        },
        "group": {name: q["group"] == i for i, name in enumerate(g.GROUPS)},
    }
    return out


def estimate(profile, w):
    res = {}
    for level, bands in strata(profile).items():
        res[level] = {}
        for name, mask in bands.items():
            n = int(mask.sum())
            if n < MIN_N:
                continue
            weights = normalize(w[mask])
            res[level][name] = {
                "n": n,
                "effective": float(1.0 / (weights @ weights)),
                "share": float(w[mask].sum()),
            }
    return res


def evaluate(d, scales):
    from . import cohort_survey as survey

    if set(d.cycle.unique()) != {"L"}:
        raise ValueError("Only the final release can be evaluated")
    main = d.reset_index(drop=True)
    fasting = survey.fasting(main)
    w = survey.weights(main)
    v = survey.weights(fasting, True)
    measures = ["age", *g.TRAITS]
    actual = {k: main[k].to_numpy() for k in [*measures, "female", "group"]}
    n = len(main)
    if n < MIN_N or len(fasting) < MIN_N:
        raise ValueError("Insufficient validation size")
    idx = np.repeat(np.arange(n), REPS)
    z = g.normals(g.uniforms(SEED, n * REPS))[:, :6]
    demo = {k: actual[k][idx] for k in ("age", "female", "group")}
    series = {"observed": actual}
    for mode in g.MODES:
        series[mode] = {**demo, **g.condition(**demo, innovations=z, mode=mode)}
    result = {
        "n": n,
        "fasting": len(fasting),
        "effective": [survey.effective(w), survey.effective(v)],
        "composition": estimate(actual, w),
        "blocks": {},
    }
    unselected = g.generate(50000, seed=SEED + 1)
    synthetic = strata(unselected)
    for key, bands in result["composition"].items():
        for name, entry in bands.items():
            entry["generated_share"] = float(synthetic[key][name].mean())
    for scope, ids, probs, features in [
        ("exam", np.arange(n), w, g.TRAITS[:-1]),
        ("fast", fasting.index.to_numpy(), v, ("fpg",)),
    ]:
        block = {"groups": {}, "correlations": {}, "marginal": {}, "coverage": {}}
        demo_actual = {k: actual[k][ids] for k in demo}
        members = strata(demo_actual)
        desc = estimate(demo_actual, probs)
        for level, bands in desc.items():
            for name, details in bands.items():
                block["groups"][name] = {**details, "level": level, "means": {}}
        for mode, q in series.items():
            obs = mode == "observed"
            take = ids if obs else (ids[:, None] * REPS + np.arange(REPS)).ravel()
            weights = probs if obs else np.repeat(probs, REPS) / REPS
            cols = {key: q[key][take] for key in measures}
            for feature in features:
                vals = cols[feature]
                block["marginal"].setdefault(feature, {})[mode] = stats(vals, weights)
                for other in measures[: measures.index(feature)]:
                    label = other + "/" + feature
                    block["correlations"].setdefault(label, {})[mode] = association(
                        cols[other], vals, weights
                    )
                for name, report in block["groups"].items():
                    keep = members[report["level"]][name]
                    if not obs:
                        keep = np.repeat(keep, REPS)
                    report["means"].setdefault(feature, {})[mode] = float(
                        normalize(weights[keep]) @ vals[keep]
                    )
                if not obs:
                    # Conditional central 80 percent band across independent synthetic
                    # measurements at the same age, sex and group. No per-row output.
                    lo, hi = np.quantile(vals.reshape(-1, REPS), (0.1, 0.9), axis=1)
                    truth = actual[feature][ids]
                    block["coverage"].setdefault(feature, {})[mode] = [
                        float(probs @ ((lo <= truth) & (truth <= hi))),
                        float(probs @ (hi - lo)),
                    ]
        result["blocks"][scope] = block
    result["scores"] = scores(result["blocks"], scales)
    return result


def scores(blocks, scales):
    out = {}
    for key in g.MODES:
        err = {"correlation": [], "all": [], **{name: [] for name in LEVELS}}
        for block in blocks.values():
            for values in block["correlations"].values():
                err["correlation"].append(abs(values["observed"] - values[key]))
            for report in block["groups"].values():
                if report["n"] < MIN_N:
                    raise ValueError("Small cell")
                for trait, values in report["means"].items():
                    value = abs(values["observed"] - values[key]) / scales[trait]
                    err[report["level"]].append(value)
                    err["all"].append(value)
        out[key] = {k: float(np.mean(v)) if v else None for k, v in err.items()}
    return out


def compute(folder):
    from . import cohort_survey as survey
    from .exposure_train import simplify

    model = verify()
    scales = dict(zip(g.TRAITS, model["training"]["sd"], strict=True))
    return simplify(
        {
            "sha256": GENERATOR,
            "seed": SEED,
            "replicates": REPS,
            "scales": scales,
            **evaluate(survey.cycle_block(folder, "L"), scales),
        },
        7,
    )


def load():
    d = json.loads(OUT.read_bytes())
    verify()
    if d["sha256"] != GENERATOR:
        raise ValueError("Score record")
    for mode, stats0 in scores(d["blocks"], d["scales"]).items():
        for key, value in stats0.items():
            if value is not None and not np.isclose(
                value, d["scores"][mode][key], atol=2.0e-6
            ):
                raise ValueError("Aggregate replay")
    return d


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--sources", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    if args.write and args.sources is None:
        cli.error("Supply validation files")
    if args.sources:
        data = compute(args.sources)
        if args.write:
            OUT.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")
        if data != load():
            raise ValueError("Recomputed survey validation changed")
    data = load()
    print(data["n"], data["fasting"], data["effective"])
    for key, v in data["scores"].items():
        print(key, v)


if __name__ == "__main__":
    main()
