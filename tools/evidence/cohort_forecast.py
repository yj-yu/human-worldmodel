"""Lock paired predictions for previously specified study designs."""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from pathlib import Path

import numpy as np

from human_worldmodel.trials import generator as g
from human_worldmodel.trials import response as r

from . import cohort_baselines as b
from . import cohort_validation as survey
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
SEED = 124501
N = 100000
CONTROLS = ("figure", "reference", "survey")
SENSITIVITY = ("screen", "demographic", "measured", "typical", "pooled")
LABELS = ("matched", *CONTROLS, *SENSITIVITY)


def eligible(q, k):
    spec = b.STUDIES[k]
    keep = (q["egfr"] >= spec.min_gfr) & (q["fpg"] <= spec.max_fpg)
    for key in ("age", "bmi", "a1c"):
        lo, hi = getattr(spec, key)
        keep &= (q[key] >= lo) & (q[key] <= hi)
    if k in ("NCT02589639", "NCT03351478"):
        keep &= q["bmi"] > spec.bmi[0]
    return keep


def normalized(logw):
    raw = np.exp(logw - np.max(logw))
    return raw / raw.sum()


def match(q, keep, targets):
    """Minimum-relative-entropy tilt over candidate adults after screening."""
    if (
        not len(targets)
        or not np.any(keep)
        or not set(targets) <= {"age", "female", "a1c", "egfr", "duration"}
    ):
        raise ValueError("Invalid balancing design")
    x = np.column_stack([q[k][keep].astype(float) - v for k, v in targets.items()])
    sd = x.std(axis=0)
    if (
        not np.all(np.isfinite(x))
        or np.any(x.min(axis=0) >= 0)
        or np.any(x.max(axis=0) <= 0)
        or np.any(sd == 0)
    ):
        raise ValueError("Target outside support")
    x = x / sd
    coef = np.zeros(len(sd))
    for _ in range(40):
        w = normalized(x @ coef)
        delta = w @ x
        err = np.linalg.norm(delta)
        if err < 1.0e-11:
            break
        cov = ((x - delta).T * w) @ (x - delta)
        direction = np.linalg.solve(cov, delta)
        for shrink in range(24):
            trial = coef - direction * (0.5**shrink)
            if np.linalg.norm(normalized(x @ trial) @ x) < err:
                coef = trial
                break
        else:
            raise ValueError("Cannot match trial margins")
    else:
        raise ValueError("Unmatched study")
    weights = np.zeros(len(keep))
    weights[keep] = w
    return weights


def weights(q, k, targets):
    mask = eligible(q, k)
    if mask.sum() < 1000:
        raise ValueError("Inadequate eligibility support")
    return {
        "matched": match(q, mask, targets),
        "screen": mask / mask.sum(),
        "demographic": match(q, mask, {a: targets[a] for a in ("age", "female")}),
    }


def diagnostic(q, w, targets):
    means = {k: float(w @ q[k]) for k in ("age", "female", *g.TRAITS)}
    return {
        "eligible": int(np.sum(w > 0)),
        "effective": float(1 / (w @ w)),
        "max_weight": w.max(),
        "means": means,
        "max_gap": max(abs(means[k] - v) for k, v in targets.items()),
    }


def summarize(y, w):
    order = np.argsort(y)
    cum = np.cumsum(w[order])
    return {
        "mean": w @ y,
        "p10_p50_p90": y[order[np.searchsorted(cum, [0.1, 0.5, 0.9])]],
    }


def simulate(p, spec, mg):
    return r.response(p, mg, spec.weeks, stepped=spec.stepped)


def models(q, *, extra=False):
    states = {}
    for label in ("none", "metformin"):
        state = {"base": r.parameters(q, background=label)}
        if extra:
            state.update(
                measured=r.parameters(q, background=label, measured=True),
                typical=r.parameters(q, background=label, variable=False),
            )
        states[label] = state
    return states


def compare(q, states, data, k):
    spec = b.STUDIES[k]
    p = states["metformin" if spec.metformin else "none"]
    w = match(q, eligible(q, k), data["targets"])
    return {
        str(mg): float(w @ simulate(p["base"], spec, mg)["delta_a1c"])
        for mg in spec.arms
    }, diagnostic(q, w, data["targets"])


def sensitivity(data, seed, mode="joint", step_only=False):
    q = g.generate(N, seed=seed, mode=mode, mix="black" if step_only else None)
    states = models(q)
    return {
        k: compare(q, states, data[k], k)
        for k in ([b.STEP] if step_only else b.STUDIES)
    }


def forecast(data):
    b.check()
    survey.verify()
    if set(data) != set(b.STUDIES):
        raise ValueError("Change to registrations")
    for k, entry in data.items():
        if set(entry) != {"n", "targets"} or set(entry["targets"]) != {
            "age",
            "female",
            *b.ADDITIONAL.get(k, {}),
        }:
            raise ValueError("Unexpected input field")
    pooled = sensitivity(data, SEED, "pooled")
    step = sensitivity(data, SEED, step_only=True)
    repeat = sensitivity(data, SEED + 1)
    q = g.generate(N, seed=SEED)
    states = models(q, extra=True)
    studies = {}
    for k, spec in b.STUDIES.items():
        bg = "metformin" if spec.metformin else "none"
        p = states[bg]
        reference = r.parameters(r.profile(), background=bg)
        targets = data[k]["targets"]
        arms = {}
        wt = weights(q, k, targets)
        w = wt["matched"]
        for mg in spec.arms:
            y = simulate(p["base"], spec, mg)
            h = y["delta_a1c"]
            key = str(mg)
            values = {
                **{m: a @ h for m, a in wt.items()},
                "reference": simulate(reference, spec, mg)["delta_a1c"][0],
                "figure": -0.71,
                "survey": h.mean(),
                **{
                    m: w @ simulate(p[m], spec, mg)["delta_a1c"]
                    for m in ("measured", "typical")
                },
                "pooled": pooled[k][0][key],
            }
            if set(values) != set(LABELS):
                raise ValueError("Missing method")
            arms[key] = {
                "predicted": values,
                "replication": repeat[k][0][key],
                "sample": {
                    v: summarize(y[v], w) for v in ("delta_a1c", "delta_fpg", "auc")
                },
                "synthetic_a1c_below_four": w @ (y["a1c"] < 4.0),
            }
            if spec.stepped:
                arms[key]["group_sensitivity"] = step[k][0][key]
        studies[k] = {
            "protocol": asdict(spec),
            "balance": diagnostic(q, w, targets),
            "arms": arms,
            **({"sensitivity_balance": step[k][1]} if spec.stepped else {}),
        }
    frozen = simplify(
        {
            "plan": b.PLAN,
            "fit": b.FIT,
            "model": survey.GENERATOR,
            "sources": b.src.HASHES["trials"],
            "seed": SEED,
            "candidates": N,
            "baseline": data,
            "fixed": b.PRIMARY,
            "stepped": b.STEP,
            "methods": LABELS,
            "studies": studies,
        },
        8,
    )
    # Retain the exact ratio of female to total participants for replay.
    frozen["baseline"] = data
    return frozen


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    cli.add_argument("--sources", type=Path)
    args = cli.parse_args()
    if args.write and args.sources is None:
        cli.error("Provide pinned baseline files")
    inputs = (
        b.extract(args.sources)
        if args.sources
        else json.loads(OUT.read_bytes())["baseline"]
    )
    output = forecast(inputs)
    if args.write:
        OUT.write_text(
            json.dumps(output, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
        )
    if output != json.loads(OUT.read_bytes()):
        raise ValueError("Forecast changed")
    for k, s in output["studies"].items():
        print(
            k,
            s["balance"]["eligible"],
            round(s["balance"]["effective"]),
            *[round(a["predicted"]["matched"], 4) for a in s["arms"].values()],
        )


if __name__ == "__main__":
    main()
