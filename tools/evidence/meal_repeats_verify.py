"""Cross-check refits with SciPy and evaluate held-out forecasts in Node.

Run after meal_repeats_study.py. Data live only in process memory.
The Node child sees source curves but never the held-out target labels.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from itertools import combinations
from pathlib import Path

import numpy as np
from scipy.optimize import lsq_linear

if __package__:
    from . import meal_repeats_study as study
else:
    import meal_repeats_study as study

ASSET = (
    Path(__file__).resolve().parents[2]
    / "src/human_worldmodel/studio3d/assets/hwm_meal_repeats.js"
)

SCRIPT = """
const fs=require("node:fs");
require(process.argv[1]);
const rows=JSON.parse(fs.readFileSync(0,"utf8"));
const output=rows.map(row=>{
    const s=HWMStudio.MealRepeats.create();
    for(const [key,mean,priorVisit] of row.inputs)s.add(key,mean,priorVisit);
    return row.slopes.map(params=>row.pairs.map(([a,b])=>{
        const pred=s.pair(a,b,params,row.outside);
        return [pred.a,pred.b,pred.difference];
    }));
});
process.stdout.write(JSON.stringify(output));
"""


def person_means(panel):
    # Use explicit averages of complete episodes for each person.
    rows = np.empty(panel.shape[:2] + (8,))
    for i, foods in enumerate(panel):
        for j, tests in enumerate(foods):
            available = [v for v in tests if np.isfinite(v).all()]
            rows[i, j] = np.mean(available, axis=0) if available else np.nan
    return rows


def prior(summary, mask):
    return np.nanmean(summary[mask], axis=0)


def weights(panel, summary, omit=None):
    """Augmented least squares with active bounds. No normal equations."""
    mask = np.arange(len(summary)) != omit
    blocks = []
    targets = []
    for j in np.flatnonzero(mask):
        y = panel[j]
        full = np.nonzero(np.isfinite(y).all(axis=(1, 2)))[0]
        pairs = list(combinations(full, 2))
        if not pairs:
            continue
        means = prior(summary, mask & (np.arange(len(summary)) != j))
        available = np.isfinite(y[:, 0]).all(axis=1)
        mu = means[available].ravel()
        gain = np.dot(mu, y[available, 0].ravel() - mu) / (
            np.dot(mu, mu) + 100 * len(mu)
        )
        a, b = np.asarray(pairs).T
        d = means[b] - means[a]
        x = gain * d
        source = y[b, 0] - y[a, 0]
        blocks.append(
            np.column_stack([x.ravel(), (source - d - x).ravel()]) / np.sqrt(x.size)
        )
        targets.append((y[b, 1] - y[a, 1] - d).ravel() / np.sqrt(x.size))
    factors = np.vstack(blocks) / np.sqrt(len(blocks))
    obs = np.concatenate(targets) / np.sqrt(len(blocks))

    def solve(x):
        n = x.shape[1]
        out = lsq_linear(
            np.vstack([x, 5 * np.eye(n)]),
            np.r_[obs, np.zeros(n)],
            bounds=(0.0, 1.0),
            method="bvls",
            tol=1e-13,
        )
        if not out.success:
            raise ValueError("Independent optimizer")
        return out.x

    return {
        "scale": np.r_[solve(factors[:, :1]), 0.0],
        "both": solve(factors),
        "shrink": np.repeat(solve(factors.sum(axis=1, keepdims=True)), 2),
    }


def jobs(panel, summary, reference, *, rice=False, outside=False):
    for i, y in enumerate(panel):
        usable = np.flatnonzero(np.isfinite(y[:, 0]).all(axis=1))
        if outside and len(usable) < 3:
            continue
        both = [j for j in usable if np.isfinite(y[j, 1]).all()]
        pairs = [
            (int(j), int(k)) for j, k in combinations(both, 2) if not rice or j == 0
        ]
        if not pairs:
            continue
        means = prior(summary, np.arange(len(summary)) != i)
        inputs = [(int(j), means[j].tolist(), y[j, 0].tolist()) for j in usable]
        slopes = {"mean": (0, 0), "copy": (1, 1), **reference[i]}
        yield (
            {
                "pairs": pairs,
                "inputs": inputs,
                "outside": outside,
                "slopes": [list(b) for b in slopes.values()],
            },
            slopes,
            y[np.array(pairs), 1],
        )


def js(batch):
    child = subprocess.run(
        ["node", "-e", SCRIPT, str(ASSET)],
        input=json.dumps(batch, allow_nan=False),
        text=True,
        capture_output=True,
        check=True,
    )
    return json.loads(child.stdout)


def gap(a, b):
    err = float(np.max(np.abs(np.asarray(a) - np.asarray(b))))
    if not np.isfinite(err) or err > 1e-8:
        raise ValueError("Mismatch in numerical check")
    return err


def check_jobs(runs, requests, expected=None):
    maximum = 0.0
    n = 0
    scores = []
    ans = js([q for q, _, _ in requests])
    for run, (_, params, truth), out in zip(runs, requests, ans, strict=True):
        maximum = max(maximum, gap(run.truth, truth))
        errors = {}
        for key, values in zip(params, out, strict=True):
            v = np.asarray(values)
            py = run.inputs.predict(run.params[key])
            delta = py[:, 1] - py[:, 0]
            maximum = max(maximum, gap(v[:, :2], py), gap(delta, v[:, 2]))
            diff = v[:, 2] - truth[:, 1] + truth[:, 0]
            errors[key] = [
                np.abs(diff).mean(),
                np.abs(v[:, :2] - truth).mean(),
                np.abs(diff.mean(axis=-1)).mean(),
            ]
            n += len(truth)
        scores.append(errors)
    if expected is not None:
        if len(runs) != expected["people"]:
            raise ValueError("People")
        for key in scores[0]:
            ref = expected["metrics"][key]
            for j, metric in enumerate(("mae", "levelMAE", "meanGapMAE")):
                maximum = max(
                    maximum, gap(ref[metric], np.mean([z[key][j] for z in scores]))
                )
    return maximum, n


def verify(panels, expected=None):
    wu, _, _, hall = panels
    fits = {}
    diff, outputs, count = 0.0, 0.0, 0
    refits = 0
    for name, panel, folds, options in study.settings(*panels):
        summary = person_means(panel)
        if name == "rice":
            independent = fits["wu"]
        elif name == "hallTransferred":
            independent = [weights(wu, person_means(wu))] * len(hall)
        elif name.endswith("Outside"):
            independent = fits[name[:-7]]
        else:
            independent = [weights(panel, summary, i) for i in range(len(panel))]
            fits[name] = independent
            refits += len(panel)
        for computed, actual in zip(independent, folds, strict=True):
            for k, v in computed.items():
                diff = max(diff, gap(v, actual[k]))
        batch = list(jobs(panel, summary, independent, **options))
        py = study.m.evaluate(panel, folds, **options)
        metrics = None if expected is None else expected["results"][name]
        error, total = check_jobs(py, batch, metrics)
        outputs = max(outputs, error)
        count += total
    for name, panel in (("wu", wu), ("hall", hall)):
        slopes = weights(panel, person_means(panel))
        refits += 1
        fitted = study.m.fit(panel)
        for k, v in slopes.items():
            diff = max(diff, gap(v, fitted[k]))
            if expected is not None:
                outputs = max(outputs, gap(v, expected["updateCoefficients"][name][k]))
    return refits, count, diff, outputs


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("wu", type=Path)
    p.add_argument("hall", type=Path)
    args = p.parse_args()
    panels, _ = study.read(args.wu, args.hall)
    expected = json.loads(study.OUTPUT.read_text())
    refits, n, d, o = verify(panels, expected)
    print("Model sets, paired forecasts, max coefficient and output discrepancies")
    print(refits, n, d, o)


if __name__ == "__main__":
    main()
