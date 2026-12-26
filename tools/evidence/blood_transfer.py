"""Reproduce disjoint 75 g OGTT recalibration tests on three public studies."""

from __future__ import annotations

import argparse
import json
from itertools import combinations
from pathlib import Path

import numpy as np

from human_worldmodel.learning.blood_response import (
    MARKERS,
    METHODS,
    PENALTY,
    Response,
    changes,
)
from human_worldmodel.learning.blood_transfer import ErrorMoments, recalibrate

if __package__:
    from . import blood_response as previous
    from . import challenge_sites as bath
else:
    import blood_response as previous
    import challenge_sites as bath

PLAN = "a1d402f51b9c1fa2968aaacb755bf0efc0ac4f32"
OUTPUT = Path(__file__).with_name("blood_transfer_results.json")
K = 8
FRACTIONS = {"frozen": 0.0, "half": 0.5, "local": 1.0}


def report(loss):
    """Equal-weight joint score followed by individual glucose and insulin scores."""
    return np.stack([np.mean(loss), *loss])


def expected(moments):
    return {
        scenario: {
            key: report(value.expected_loss(K, a)) for key, value in moments.items()
        }
        for scenario, a in FRACTIONS.items()
    }


def contrasts(scores):
    base = scores["local"]["context"]
    return {
        f"{group}_{method}": base - scores[group][method]
        for group, names in [
            ("local", ("common", "carry", "own")),
            ("frozen", ("context", "carry")),
        ]
        for method in names
    }


def sensitivity(errors):
    differences = []
    for i in range(len(errors["context"])):
        reduced = {
            k: ErrorMoments.from_errors(np.delete(v, i, axis=0))
            for k, v in errors.items()
        }
        differences.append(contrasts(expected(reduced)))
    ranges = {}
    for key in differences[0]:
        values = np.stack([diff[key] for diff in differences])
        ranges[key] = np.stack([values.min(axis=0), values.max(axis=0)])
    return ranges


def all_others(source, panel):
    """Real predictions with n−1 references and no access to the scored endpoint."""
    rows = []
    for i in range(len(panel)):
        refs = np.delete(panel, i, axis=0)
        obs = panel[i, :2]
        row = recalibrate(source, refs, obs)
        x = np.log(obs[1]) - np.log(obs[0])
        row["refit"] = Response.fit(refs).predict_log(x)["context"]
        rows.append(row)
    return {k: np.stack([r[k] for r in rows]) for k in rows[0]}


def absolute(source, panel, frozen_errors, moments):
    _, y = changes(panel)
    predictions = all_others(source, panel)
    adjusted = {k: p - y for k, p in predictions.items()}
    for k, v in moments.items():
        np.testing.assert_allclose(
            np.mean(adjusted[k] ** 2, axis=0),
            v.expected_loss(len(panel) - 1),
            rtol=1e-12,
            atol=1e-12,
        )

    def losses(errors):
        values = np.abs(errors)
        return np.column_stack([values.mean(axis=1), values])

    def paired(errors):
        diff = losses(adjusted["context"]) - losses(errors)
        return {
            "change": diff.mean(axis=0),
            "better": np.sum(diff < -1e-12, axis=0).tolist(),
            "ties": np.sum(np.abs(diff) <= 1e-12, axis=0).tolist(),
        }

    return {
        "frozen": {k: losses(d).mean(axis=0) for k, d in frozen_errors.items()},
        "local": {k: losses(d).mean(axis=0) for k, d in adjusted.items()},
        "vs": {
            **{f"local_{k}": paired(v) for k, v in adjusted.items() if k != "context"},
            **{f"frozen_{k}": paired(frozen_errors[k]) for k in ("context", "carry")},
        },
    }


def enumerate_loss(errors, k, a):
    """Independent check on small panels. Each reference set and person exactly once."""
    # For each set, the mean error used for the shift is computed from references alone.
    total, count = np.zeros(errors.shape[1]), 0
    for batch in combinations(range(len(errors)), k):
        others = np.delete(errors, batch, axis=0)
        d = others - a * errors[list(batch)].mean(axis=0)
        total += (d * d).sum(axis=0)
        count += len(others)
    return total / count


def route(train, panel, *, verify_all=False):
    fit = Response.fit(train)
    x, y = changes(panel)
    errors = {k: p - y for k, p in fit.predict_log(x).items()}
    moments = {k: ErrorMoments.from_errors(d) for k, d in errors.items()}
    if verify_all:
        if len(panel) > 10:
            raise ValueError("Enumeration is only for the small rest panels")
        for k in range(1, len(panel)):
            for a in FRACTIONS.values():
                for key, d in errors.items():
                    np.testing.assert_allclose(
                        moments[key].expected_loss(k, a),
                        enumerate_loss(d, k, a),
                        rtol=1e-12,
                        atol=1e-12,
                    )
    scores = expected(moments)
    return {
        "source_n": len(train),
        "target_n": len(panel),
        "errors": {
            k: {"bias": v.bias, "variance": v.variance} for k, v in moments.items()
        },
        "mse": scores,
        "change": contrasts(scores),
        "omit_one_range": sensitivity(errors),
        "mae": absolute(fit, panel, errors, moments),
    }


def run(folder, site):
    sugar = previous.cohort(folder)[0][:, :, :2]
    norwegian = previous.source.development(folder)[0][
        :, [previous.source.TIMES.index(t) for t in previous.TIMES]
    ]
    rest = bath.read(site)[:, bath.VISITS.index("Rest")]
    if (len(sugar), len(norwegian), len(rest)) != (93, 57, 10):
        raise ValueError("Participant sets changed")
    routes = {
        "sugar_to_isaksen": route(sugar, norwegian),
        "isaksen_to_sugar": route(norwegian, sugar),
    }
    for name, train in [("sugar", sugar), ("isaksen", norwegian)]:
        for i, letter in enumerate(bath.SITES):
            sample = rest[:, i][:, [bath.TIMES.index(t) for t in previous.TIMES]]
            routes[f"{name}_to_bath_{letter.lower()}"] = route(
                train, sample, verify_all=True
            )
    original = json.loads(previous.OUTPUT.read_bytes())["transfer"]
    for key in METHODS:
        expected_scores = [original["joint"]["mae"][key]] + [
            original["markers"][k]["mae"][key] for k in MARKERS[:2]
        ]
        np.testing.assert_allclose(
            routes["sugar_to_isaksen"]["mae"]["frozen"][key],
            expected_scores,
            rtol=0,
            atol=1e-10,
        )
    return previous.rounded(
        {
            "plan": PLAN,
            "sources": {**previous.PANELS, "bath": bath.SOURCE},
            "markers": MARKERS[:2],
            "score_order": ["joint", *MARKERS[:2]],
            "times": previous.TIMES,
            "k": K,
            "fractions": FRACTIONS,
            "penalty": PENALTY,
            "routes": routes,
        }
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="SUGAR and Norwegian study files")
    parser.add_argument("bath", type=Path, help="Bath paired-site files")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = run(args.folder, args.bath)
    payload = json.dumps(result, indent=2, allow_nan=False) + "\n"
    if args.write:
        OUTPUT.write_text(payload, encoding="utf-8")
    if args.check and result != json.loads(OUTPUT.read_bytes()):
        raise SystemExit("Transfer results differ")
    for name, row in result["routes"].items():
        d = row["change"]["local_common"]
        print(name, "joint, glucose, insulin ΔMSE vs local mean", d)


if __name__ == "__main__":
    main()
