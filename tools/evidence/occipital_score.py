"""Score frozen predictions for the two visits, without refitting to test outcomes.

Run with python -m tools.evidence.occipital_score [--check].
The ordinal and printed-time readings are both retained. See OCCIPITAL.md.
"""

from __future__ import annotations

import argparse
import json
import numpy as np
from . import occipital as m

TARGETS = m.HERE / "occipital_targets.json"
RESULTS = m.HERE / "occipital_results.json"
PREDICTIONS = "bd8f93e2f08d860b9dd6aeb92d42cc0b1898f15d97bc2d63783cfaad2952a31d"
SEED = 461827
REPEATS = 1000
ALIGNMENTS = ("ordinal", "ticks", "first", "split")
VISITS = m.GROUPS[3:]


def visit_curves(target, week, jitter=None):
    y = np.array(target[week])
    assert target["brainMin"] == [5, *m.ENDS.tolist()] and y.shape == (13,)
    if jitter is not None:
        y = y + jitter(len(y))
    brain = m.values(y, target["brainAxis"])
    # The methods describe 10 min acquisitions, but 13 post-baseline
    # markers are printed over 120 min. Retain all 13 in the source.
    first = brain[..., 1:].copy()
    first[..., 0] = brain[..., 0]
    split = brain[..., 1:].copy()
    split[..., 0] = brain[..., :2].mean(axis=-1)
    return {"ordinal": brain[..., :12], "ticks": brain[..., 1:], "first": first, "split": split}


def errors(curve, y):
    r = np.asarray(curve) - np.asarray(y)
    assert r.shape == (12,) and np.isfinite(r).all()
    return dict(mae=np.abs(r).mean(), bias=r.mean(), early=np.abs(r[:6]).mean(), late=np.abs(r[6:]).mean())


def score(curves, key, reference):
    return {name: errors(v[key], reference) for name, v in curves.items()}


def compare(rows):
    # One sample of eight individuals, measured on two visits. No pooling
    # with the other publication or treating time points as subjects.
    summary = {}
    for model in m.GRID:
        summary[model] = {
            stat: np.mean([rows[w][model][stat] for w in VISITS])
            for stat in ("mae", "bias", "early", "late")
        }
    return {"visits": rows, "mean": summary, "contrast": summary["lag"]["mae"] - summary["instant"]["mae"]}


def sensitivity(raw, target):
    rng = np.random.default_rng(SEED)

    def jitter(n):
        return rng.uniform(-2, 2, (REPEATS, n))

    training = m.training(raw, jitter)
    test = {k: (m.inputs(raw, k, jitter=jitter), visit_curves(target, k, jitter)) for k in VISITS}
    out = {}
    for clock in m.CLOCKS:
        pars = {model: m.fit(*training, model, clock) for model in ("instant", "lag")}
        values = {}
        for week, ((t, p), _) in test.items():
            values[week] = {name: m.predict(t, p, params, name, clock) for name, params in pars.items()}
        rows = {}
        for alignment in ALIGNMENTS:
            for scale in m.SCALE:
                differences = []
                for week in VISITS:
                    response = test[week][1][alignment]
                    absolute = {
                        model: np.abs(y * (10 if scale == "times10" else 1) - response).mean(axis=-1)
                        for model, y in values[week].items()
                    }
                    differences.append(absolute["lag"] - absolute["instant"])
                contrast = np.mean(differences, axis=0)
                rows.setdefault(alignment, {})[scale] = {
                    "p025": np.percentile(contrast, 2.5),
                    "p975": np.percentile(contrast, 97.5),
                    "belowZero": np.mean(contrast < 0),
                }
        tau = m.GRID["lag"][pars["lag"][0]]
        out[clock] = {"lagTimeMin": np.percentile(tau, [2.5, 97.5]).tolist(), "contrasts": rows}
    return out


def calculate():
    if m.digest(m.LOCK) != PREDICTIONS:
        raise ValueError("Use the predictions committed before reading the brain outcomes")
    locked = json.loads(m.LOCK.read_text(encoding="utf8"))
    assert locked["pixelsSha256"] == m.digest(m.PIXELS)
    raw = m.read()
    target = json.loads(TARGETS.read_text(encoding="utf8"))
    groups = raw["hwang17"]
    records = {}
    for clock, curves in locked["clocks"].items():
        internal = {
            key: score(curves, key, m.values(groups[key]["brainY"], groups["brainAxis"]))
            for key in m.GROUPS[:3]
        }
        paired = {}
        for alignment in ALIGNMENTS:
            by_clock = {}
            for scale in m.SCALE:
                suffix = "Times10" if scale == "times10" else ""
                scores = {k: score(curves, k + suffix, visit_curves(target, k)[alignment]) for k in VISITS}
                by_clock[scale] = compare(scores)
            paired[alignment] = by_clock
        records[clock] = {"sameStudy": internal, "paired": paired}
    return {
        "modelSha256": PREDICTIONS,
        "targetSha256": m.digest(TARGETS),
        "unit": "mmol/L",
        "clock": records,
        "digitization": {
            "draws": REPEATS,
            "seed": SEED,
            "offsetPx": 2,
            "results": sensitivity(raw, target),
        },
    }


def rounded(x):
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    if isinstance(x, list):
        return [rounded(v) for v in x]
    return round(float(x), 8) if isinstance(x, (float, np.floating)) else x


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = rounded(calculate())
    m.save(RESULTS, result, args.check)
    for clock, c in result["clock"].items():
        for tag, pair in c["paired"].items():
            for scale, row in pair.items():
                print(
                    clock,
                    tag,
                    scale,
                    *(f"{t['mae']:.4f}" for t in row["mean"].values()),
                    f"{row['contrast']:+.4f}",
                )
