"""Can one or two rider averages predict a new cycling setting?

See PEDAL_TRANSFER_PROTOCOL.md. Population parameters, errors and tests
are public. A person's references and latent state stay in memory.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from itertools import combinations
from pathlib import Path

import numpy as np

if __package__:
    from . import pedal as P
else:
    import pedal as P

PROTOCOL = "74c01112469fe7c62853b620fe38c62613bbe6fa"
RESULT = P.HERE / "pedal_transfer_results.json"
ASSET = P.ASSET.with_name("hwm_pedal_transfer_data.js")
SCALE = np.sqrt([1] + [2] * 12)
ANALYZE = P.ANALYZE / SCALE
SYNTHESIS = P.BASIS * SCALE[:, None]
X = P.design()["proposed"]
H = np.stack([np.kron(x, np.eye(len(SCALE))) for x in X])
METHODS = ("population", "copy", "carry", "fixed_shape", "adaptive")


def shrink(a):
    return 0.8 * a + 0.2 * np.diag(np.diag(a)) + 0.0001 * np.eye(len(a))


def triangle(v):
    return v[np.tril_indices(len(v))].tolist()


@dataclass
class Population:
    mean: np.ndarray
    prior: np.ndarray
    noise: np.ndarray

    def encode(self):
        return {
            "mean": self.mean.tolist(),
            "prior": triangle(self.prior),
            "noise": triangle(self.noise),
        }

    def condition(self, settings, observations, *, slopes=True):
        """Independent batch solution. The browser processes each curve in turn."""
        if not len(settings) or len(set(settings)) != len(settings):
            raise ValueError("Expected distinct references")
        refs = np.asarray(settings)
        n = len(refs)
        obs = np.asarray(observations)
        if obs.shape != (n, len(P.PHASE)) or not np.isfinite(obs).all():
            raise ValueError("Expected one finite revolution per reference")
        residual = obs @ ANALYZE - X[refs] @ self.mean
        cov = self.prior
        if not slopes:
            cov = np.zeros_like(cov)
            cov[:13, :13] = self.prior[:13, :13]
        project = np.concatenate(H[refs])
        cross = cov @ project.T
        block = project @ cross + np.kron(np.eye(n), self.noise)
        return cross @ np.linalg.solve(block, residual.ravel())

    def forecasts(self, target, refs, observations):
        if target in refs:
            raise ValueError("Reference equals target")
        y = observations @ ANALYZE
        population = X[target] @ self.mean
        copy = y.mean(axis=0)
        carry = population + copy - X[list(refs)].mean(axis=0) @ self.mean

        def prediction(slopes):
            state = self.condition(refs, observations, slopes=slopes)
            return population + H[target] @ state

        return (
            np.stack([population, copy, carry, prediction(False), prediction(True)])
            @ SYNTHESIS
        )


def fit(curves, train):
    """Estimate variation between people after removing all excluded rows."""
    x = X[curves.setting[train]]
    y = curves.moment[train] @ ANALYZE
    ids = curves.rider[train]
    persons = np.unique(ids)
    if len(persons) < 2:
        raise ValueError("Too few training riders")
    weight = 1 / np.sqrt(np.bincount(ids)[ids, None])
    mean, _, rank, _ = np.linalg.lstsq(x * weight, y * weight, rcond=None)
    if rank != 3:
        raise ValueError("Unidentified cycling design")
    random_effects, noise = [], []
    for i in persons:
        take = ids == i
        u, v = x[take], y[take]
        residual = v - u @ mean
        r = np.linalg.solve(u.T @ u + np.diag([0, 1, 1]), u.T @ residual)
        random_effects.append(r.ravel())
        direct, _, rank, _ = np.linalg.lstsq(u, v, rcond=None)
        if len(u) > rank:
            err = v - u @ direct
            noise.append((err.T @ err) / (len(u) - rank))
    if not noise:
        raise ValueError("No residual degrees of freedom")
    return Population(
        mean,
        shrink(np.cov(random_effects, rowvar=False)),
        shrink(np.mean(noise, axis=0)),
    )


def folds(data):
    for i in np.unique(data.rider):
        seen = {int(data.setting[k]): k for k in np.flatnonzero(data.rider == i)}
        for s, row in seen.items():
            train = data.training(i, [s])
            population = fit(data, train)
            refs = {k: data.moment[j] for k, j in seen.items() if k != s}
            yield i, s, row, population, refs


def choices(refs, n):
    for keys in combinations(sorted(refs), n):
        yield keys, np.stack([refs[k] for k in keys])


def summarize(rows, primary=False):
    """Average choices within targets, targets within riders, then riders."""
    ids = np.array([r[0] for r in rows])
    target = np.stack([r[2].mean(axis=0) for r in rows])
    by_person = np.stack([target[ids == i].mean(axis=0) for i in np.unique(ids)])
    scores = {k: float(v) for k, v in zip(METHODS, by_person.mean(axis=0), strict=True)}
    delta = (
        by_person[:, METHODS.index("adaptive")] - by_person[:, METHODS.index("carry")]
    )
    summary = {
        "targets": len(rows),
        "choices": sum(len(r[2]) for r in rows),
        "people": len(delta),
        "mae": scores,
        "adaptive_minus_carry": float(delta.mean()),
        "improved": int(np.count_nonzero(delta < 0)),
    }
    if primary:
        rng = np.random.default_rng(17062)
        avg = rng.choice(delta, size=(10000, len(delta))).mean(axis=1)
        summary["limits"] = np.percentile(avg, [2.5, 97.5]).tolist()
    return summary


def evaluate(data):
    tasks = {"one": [], "two": [], "center": []}
    for i, s, row, population, refs in folds(data):
        for n, key in [(1, "one"), (2, "two")]:
            errors = []
            for settings, obs in choices(refs, n):
                pred = population.forecasts(s, settings, obs)
                if not np.isfinite(pred).all():
                    raise ValueError("Invalid forecasts")
                mae = np.abs(pred - data.moment[row]).mean(axis=1)
                errors.append(mae)
                if settings == (P.CENTER,):
                    tasks["center"].append((i, s, mae[None, :]))
            if errors:
                tasks[key].append((i, s, np.stack(errors)))
    results = {}
    for k, rows in tasks.items():
        results[k] = summarize(rows, k == "one")
        results[k]["by_target"] = {
            f"{c}rpm_{p}W": summarize([r for r in rows if r[1] == s])
            for s, (c, p) in enumerate(P.SETTINGS)
            if any(r[1] == s for r in rows)
        }
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = P.moments(args.directory / "knee.csv")
    results = P.rounded(evaluate(data))
    previous = json.loads(P.RESULT.read_text())["moments"]["reference"]
    for old, new in [
        ("proposed", "population"),
        ("copy", "copy"),
        ("corrected", "carry"),
    ]:
        if previous["mae"][old] != results["center"]["mae"][new]:
            raise ValueError("Failure to reproduce earlier reference transfer")
    pop = fit(data, np.ones(len(data.rider), bool))
    report = {
        "credit": P.CREDIT[0],
        "sha256": P.FILES["knee.csv"],
        "protocol": PROTOCOL,
        "tasks": results,
    }
    public = {
        k: {name: v for name, v in task.items() if name != "by_target"}
        for k, task in results.items()
    }
    export = {"credit": P.CREDIT[0], "weights": pop.encode(), "tasks": public}
    body = json.dumps(
        P.rounded(export), sort_keys=True, separators=(",", ":"), allow_nan=False
    )
    script = (
        "/* Derived Gaussian population fits. See tools/evidence/PEDAL_TRANSFER.md. */\n"
        "(globalThis.HWMStudio ||= {}).PedalTransferData = " + body + ";\n"
    )
    P.write(
        RESULT,
        json.dumps(report, sort_keys=True, indent=2, allow_nan=False) + "\n",
        args.check,
    )
    P.write(ASSET, script, args.check)
    print(json.dumps(public, indent=2))


if __name__ == "__main__":
    main()
