# SPDX-License-Identifier: MIT
"""Secondary comparisons against withheld fields, without individual output."""

import argparse
from pathlib import Path

import numpy as np
from tools.evidence import cohort_stroke_fit as fit
from tools.evidence import cohort_stroke_metrics as ist_metrics

import cohort_stroke_completion as cc
import exposure
import reassignment
import representation
import score
import support

FILE = Path(__file__).parent / "report" / "heldout.json"


def audit(p, values, observed, names, groups, sites=None, *, diagnosis=False):
    """Choose examples before using the observed findings."""
    q, rows = representation.frequencies(
        p, values, content=values[:, :, groups["primary"]]
    )
    if values.shape[2] != len(names) or values.shape[::2] != observed.shape:
        raise ValueError("Mismatched records or attributes")
    pooled = {"observed": dict(zip(names, observed.mean(axis=0), strict=True))}
    for method, prob in q.items():
        pooled[method] = dict(zip(names, prob.mean(axis=0), strict=True))
    gaps = {}
    avg = {k: np.array(list(v.values())) for k, v in pooled.items()}
    for group, cols in groups.items():
        for meth, prob in q.items():
            metrics = representation.compare(
                prob[:, cols],
                q["bank"][:, cols],
                observed[:, cols],
                categorical=diagnosis,
            )
            tag = f"{group}.{meth}"
            for key, val in metrics.items():
                rows[f"{tag}.{key}"] = val
            # Descriptive distances of pooled frequencies. Intervals below are
            # only for averages of per-record quantities, not for pooled norms.
            for ref in ("bank", "observed"):
                delta = abs(avg[meth][cols] - avg[ref][cols])
                gaps[f"{tag}.vs_{ref}"] = (
                    0.5 * delta.sum() if diagnosis else delta.mean()
                )
    for group in groups:
        for metric in ("score", "mismatch"):
            a = f"{group}.sorted.{metric}"
            b = f"{group}.anchor.{metric}"
            rows[f"{group}.sorted_minus_anchor.{metric}"] = rows[a] - rows[b]
    cols = groups["primary"]
    permuted = reassignment.analyze(
        {key: values[:, cols] for key, values in q.items()},
        observed[:, cols],
        groups=sites,
        categorical=diagnosis,
        seed=score.SEED if sites is None else ist_metrics.SEED,
        repeats=score.TRIALS if sites is None else ist_metrics.B,
    )
    summary = {
        "reassignment": permuted,
        "n": len(p),
        "k": p.shape[1],
        "targets": {g: [names[i] for i in cols] for g, cols in groups.items()},
        "pooled": pooled,
        "distances": gaps,
        "measures": score.boot(rows) if sites is None else cc.intervals(rows, sites),
    }
    check = reassignment.from_report(summary, categorical=diagnosis)
    for name, d in check.items():
        for k, v in d.items():
            if abs(v - permuted[name][k]["mean"]) > 2e-12:
                raise ArithmeticError("Pooled and row-based computations disagree")
    return summary, q


def stroke(study, seed):
    p, sites, candidates, actual = exposure.stroke_inputs(study, seed)
    names = list(candidates)
    single = [
        i
        for i, name in enumerate(names)
        if "+" not in name and name not in ("age75", "female")
    ]
    joint = [i for i, name in enumerate(names) if "+" in name]
    if (len(single), len(joint)) != (14, 16):
        raise ValueError("Unexpected stroke indicator set")
    groups = {
        "primary": single,
        "joint": joint,
        "impaired": [names.index("impaired")],
        "motor": [names.index("arm+leg")],
    }
    recorded = np.column_stack([actual[k] for k in names])
    summary, q = audit(
        p,
        np.stack(list(candidates.values()), axis=2),
        recorded,
        names,
        groups,
        sites,
    )
    return summary, q, recorded, groups, sites


def paired_stroke(study):
    """Marginalize the random bank by a cross product on two independent seeds."""
    one, q1, y, groups, sites = stroke(study, cc.SEED)
    two, q2, y2, groups2, sites2 = stroke(study, 4753802)
    if (
        groups != groups2
        or not np.array_equal(sites, sites2)
        or not np.array_equal(y, y2)
        or one["targets"] != two["targets"]
    ):
        raise ValueError("Misaligned replicate")
    rows = {}
    for g, cols in groups.items():
        for method in q1:
            product, noise = representation.independent_banks(
                q1[method][:, cols], q2[method][:, cols], y[:, cols]
            )
            rows[f"{g}.{method}.product"] = product
            rows[f"{g}.{method}.noise"] = noise
        for method in q1:
            rows[f"{g}.{method}.change"] = (
                rows[f"{g}.{method}.product"] - rows[f"{g}.bank.product"]
            )
    return one, two, cc.intervals(rows, sites)


def compute(study, csv):
    lock, x, _, banks = support.prepare(csv)
    if support.pretty(lock) != support.FILE.read_text():
        raise ValueError("Forecast lock mismatch")
    risks, mask, index = banks["age_sex"]
    categories = x["dzgroup"]
    labels, counts = np.unique(categories[~x["test"]], return_counts=True)
    common = int(counts.argmax())
    if (counts == counts[common]).sum() != 1:
        raise ValueError("The most frequent training category must be unique")
    if len(labels) != 8 or not mask.all() or np.any(x["test"][index]):
        raise ValueError("Unexpected donor bank")
    bits = categories[index, None] == labels
    truth = categories[x["test"], None] == labels
    results = {
        key: audit(
            p, bits, truth, labels.tolist(), {"primary": list(range(8))}, diagnosis=True
        )[0]
        for key, p in risks.items()
    }
    first, second, cross = paired_stroke(study)
    return fit.simplify(
        {
            "stroke": first,
            "stroke_secondary": second,
            "independent_banks": cross,
            "support": results,
            "support_constant": {
                "diagnosis": str(labels[common]),
                "training_fraction": counts[common] / counts.sum(),
                "agreement": truth[:, common].mean(),
                "available_in_bank": bits[:, :, common].any(axis=1).mean(),
            },
        },
        11,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("study", type=Path)
    parser.add_argument("csv", type=Path)
    args = parser.parse_args()
    support.freeze(FILE, compute(args.study, args.csv))
