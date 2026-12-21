"""Score multi-start glucose forecasts without updating the frozen readout.

Launch with --check to reproduce the public aggregate. Rows, clocks and keys
remain local. Bootstrap evaluation refits the model from sufficient statistics.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import intake_fit as fit
else:
    import intake_fit as fit

m = fit.m
d = fit.data
REPS = 5000
FROZEN = "40476f75b1e11c8fb28900c6636ab40f4c9465b1"
DIGEST = "9418bf11df21fb6f153130adf44658f204d3ad721457145ceceab2c21eedd45c"


def checked_readout(training):
    if sha256(d.FIT.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Unexpected fit")
    net = json.loads(d.FIT.read_text(encoding="utf-8"))
    if net["plan"] != d.PLAN:
        raise ValueError("Different plan")
    w = np.asarray(net["readout"])
    np.testing.assert_allclose(w, training.solve(), rtol=0, atol=2e-12)
    return w


@dataclass
class Evaluation:
    episodes: list
    person: np.ndarray
    target: np.ndarray
    baseline: np.ndarray
    designs: dict
    pred: dict
    balance: float

    @classmethod
    def make(cls, episodes, modes, training, external):
        largest = 0.0

        def audit(t, state):
            nonlocal largest
            largest = max(largest, np.abs(state.balance() * m.DOSE).max())
            if min(state.stores.min(), state.released.min()) < -1e-10:
                raise ValueError("Negative quantity")

        y = np.array([e.target for e in episodes])
        g = np.array([e.history[-1] for e in episodes])[:, None]
        ids = np.asarray([e.person for e in episodes])
        if external:
            w = np.broadcast_to(checked_readout(training), (len(ids), m.N))
        else:
            weights = {i: training.held_out(i) for i in np.unique(ids)}
            w = np.stack([weights[i] for i in ids])
        designs = {}
        pred = {}
        for mode in modes:
            x = np.stack(
                [
                    e.design(
                        mode, audit=audit if mode in ("timed", "reported") else None
                    )
                    for e in episodes
                ]
            )
            pred[mode] = g + 25 * np.einsum("ntk,nk->nt", x, w)
            designs[mode] = x
        pred["persistence"] = np.broadcast_to(g, y.shape)
        if largest > 1e-9:
            raise ValueError("Conservation error")
        if "first" in modes:
            before = (
                m.ENDPOINTS[None, :] <= np.array([e.second for e in episodes])[:, None]
            )
            np.testing.assert_array_equal(pred["timed"][before], pred["first"][before])
        return cls(episodes, ids, y, g, designs, pred, float(largest))


def weights(ids, mask):
    """Normalize scored bins within episode, then episodes within person."""
    good = mask.any(axis=1)
    counts = np.unique(ids[good], return_counts=True)
    per = dict(zip(*counts, strict=True))
    divisor = np.array([per.get(i, 1) for i in ids])[:, None]
    return mask / np.maximum(1, mask.sum(1, keepdims=True)) / divisor


def risk(v, mask=None, reference="timed", *, detail=True):
    ok = np.isfinite(v.target)
    if mask is not None:
        ok &= mask
    keep = ok.any(axis=1)
    people = np.unique(v.person[keep])
    if not len(people):
        return {"people": 0, "starts": 0, "bins": 0}
    mass = weights(v.person, ok)

    def vector(x):
        totals = (mass * np.where(ok, x, 0)).sum(1)
        return np.array([totals[v.person == i].sum() for i in people])

    errors = {k: vector(np.abs(p - v.target)) for k, p in v.pred.items()}
    result = {
        "people": len(people),
        "starts": int(keep.sum()),
        "bins": int(ok.sum()),
        "small": len(people) < 10,
        "mae": {k: float(a.mean()) for k, a in errors.items()},
        "reference": reference,
        "reference_minus": {},
    }
    for k, error in errors.items():
        if k == reference:
            continue
        delta = errors[reference] - error
        diff = {
            "mae": float(delta.mean()),
            "path_shift": float(vector(abs(v.pred[reference] - v.pred[k])).mean()),
        }
        if detail:
            diff["improved"] = int((delta < 0).sum())
        result["reference_minus"][k] = diff
    return result


def resample(rng, n, reps):
    draws = rng.integers(0, n, size=(reps, n))
    counts = np.zeros((reps, n), dtype=np.int64)
    np.add.at(counts, (np.arange(reps)[:, None], draws), 1)
    return counts


def interval(training, v, external, reps=REPS):
    seed = 52602 if external else 52601
    rng = np.random.default_rng(seed)
    ids = np.unique(v.person)
    a = resample(rng, len(training.ids), reps)
    if external:
        b = resample(rng, len(ids), reps)
        fit_external = training.solve(a)
    else:
        if not np.array_equal(training.ids, ids):
            raise ValueError("Expected the same people in both groups")
        b = a
    total = np.zeros(reps)
    mass = weights(v.person, np.isfinite(v.target))
    for j, person in enumerate(ids):
        include = b[:, j] > 0
        w = fit_external[include] if external else training.held_out(person, a[include])
        mask = v.person == person
        y = (v.target - v.baseline)[mask].ravel()
        ok = np.isfinite(y)
        weight = mass[mask].ravel()[ok]
        if not np.isclose(weight.sum(), 1):
            raise ValueError("Unbalanced person")

        def loss(mode, mask=mask, w=w, y=y, ok=ok, weight=weight):
            x = v.designs[mode][mask].reshape(-1, m.N)[ok]
            return np.abs(25 * (w @ x.T) - y[None, ok]) @ weight

        total[include] += b[include, j] * (loss("timed") - loss("merged"))
    diff = total / len(ids)
    return {
        "seed": seed,
        "refits": reps,
        "percentile95": np.quantile(diff, [0.025, 0.975]).tolist(),
    }


def evaluate(group, training, external):
    v = Evaluation.make(group.sequence, m.MODES, training, external)
    q = Evaluation.make(group.single, ("timed", "none"), training, external)
    block = {
        "selection": group.counts,
        "single": risk(q),
        "sequence": risk(v),
        "timed_minus_merged": interval(training, v, external),
        "quarters": [
            risk(v, ((m.ENDPOINTS > t) & (m.ENDPOINTS <= t + 30))[None, :])
            for t in range(0, 120, 30)
        ],
        "later_ten": risk(v, np.array([e.later_ten for e in v.episodes])[:, None]),
        "second_60_or_more": risk(
            v, np.array([e.second >= 60 for e in v.episodes])[:, None]
        ),
        "prefix_invariant": True,
        "balance_within_1e-9_g": True,
    }
    if external:
        duration = Evaluation.make(group.durations, m.SPEED, training, True)
        block["duration"] = {
            "quiet": risk(
                duration,
                np.array([e.quiet for e in duration.episodes])[:, None],
                "reported",
                detail=False,
            ),
            "all": risk(duration, reference="reported", detail=False),
        }
    return block


def rounded(v):
    if isinstance(v, dict):
        return {k: rounded(a) for k, a in v.items()}
    if isinstance(v, list):
        return [rounded(a) for a in v]
    if isinstance(v, float):
        return round(v, 7)
    return v


def study(brno, duke):
    group = d.load(brno, "brno")
    training = fit.training(group.single)
    checked_readout(training)
    result = {
        "plan": d.PLAN,
        "frozen": FROZEN,
        "fit_sha256": DIGEST,
        "units": "mg/dL",
        "brno": evaluate(group, training, False),
    }
    print(
        "Brno sequence",
        result["brno"]["sequence"]["reference_minus"]["merged"],
        flush=True,
    )
    result["duke"] = evaluate(d.load(duke, "duke"), training, True)
    print(
        "Duke sequence",
        result["duke"]["sequence"]["reference_minus"]["merged"],
        flush=True,
    )
    return rounded(result)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("duke", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    fit.write(d.RESULTS, study(args.brno, args.duke), args.check)
