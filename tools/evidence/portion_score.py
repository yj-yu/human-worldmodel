"""Conditional forecasts with paired participant bootstrap and refitting."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import intake_score as base
    from . import portion_state as p
else:
    import intake_score as base
    import portion_state as p


FROZEN = "b5003c499928f70518a4b5b03dc135758a51e018"
DIGEST = "f269d321fed34b1e009b64e30005989a0c64099c4c4df3dacfa27d7f6455cf02"
REPS = 2000
PAIRED = (*p.KINETIC, "delay")


def freeze(training):
    raw = p.FIT.read_bytes()
    if sha256(raw).hexdigest() != DIGEST or json.loads(raw)["protocol"] != p.PLAN:
        raise ValueError("Use the coefficients frozen before transfer")
    weights = json.loads(raw)["readout"]
    for k in p.MODELS:
        np.testing.assert_allclose(weights[k], training[k].solve(), rtol=0, atol=2e-12)
    return weights


def evaluate(episodes, designs, training, external):
    target = np.stack([e.target for e in episodes])
    initial = np.array([e.history[-1] for e in episodes])[:, None]
    people = np.array([e.person for e in episodes])
    weights = freeze(training)
    pred = {}
    for k, x in designs.items():
        if external:
            w = np.broadcast_to(weights[k], (len(episodes), p.m.N))
        else:
            if set(people) - set(training[k].ids):
                raise ValueError("Need a full exclusion fold for every person")
            bank = {i: training[k].held_out(i) for i in np.unique(people)}
            w = np.stack([bank[i] for i in people])
        pred[k] = initial + 25 * np.einsum("ntk,nk->nt", x, w)
    pred["persistence"] = np.broadcast_to(initial, target.shape)
    return base.Evaluation(episodes, people, target, initial, designs, pred, 0.0)


def interval(training, test, external, reps=REPS):
    """Refit each representation in identical resamples. One vote per person."""
    ids = np.unique(test.person)
    ref = training["running"]
    if not external and not np.array_equal(ref.ids, ids):
        raise ValueError("Development folds require the same people")
    if any(not np.array_equal(tr.ids, ref.ids) for tr in training.values()):
        raise ValueError("Mismatched resampling frame")
    seed = 26402 if external else 26401
    rng = np.random.default_rng(seed)
    a = base.resample(rng, len(ref.ids), reps)
    if external:
        b = base.resample(rng, len(ids), reps)
        fixed = {k: training[k].solve(a) for k in PAIRED}
    else:
        b = a
    estimates = {k: np.zeros(reps) for k in PAIRED}
    mass = base.weights(test.person, np.isfinite(test.target))
    for j, person in enumerate(ids):
        include = b[:, j] > 0
        if not include.any():
            continue
        rows = test.person == person
        y = (test.target - test.baseline)[rows].ravel()
        ok = np.isfinite(y)
        unit = mass[rows].ravel()[ok]
        if abs(unit.sum() - 1) > 1e-10:
            raise ValueError("Unbalanced participant weight")
        for k in PAIRED:
            w = (
                fixed[k][include]
                if external
                else training[k].held_out(person, a[include])
            )
            x = test.designs[k][rows].reshape(-1, p.m.N)[ok]
            errors = np.abs(25 * (w @ x.T) - y[None, ok]) @ unit
            estimates[k][include] += b[include, j] * errors / len(ids)
    return {
        "seed": seed,
        "refits": reps,
        "running_minus_percentile95": {
            k: np.quantile(estimates["running"] - v, [0.025, 0.975]).tolist()
            for k, v in estimates.items()
            if k != "running"
        },
    }


def assess(group, training, single_x, external):
    def risk(table, mask=None):
        return base.risk(table, mask, reference="running")

    single = evaluate(group.single, single_x, training, external)
    test = evaluate(group.sequence, p.design(group.sequence), training, external)
    seq = risk(test)
    print(seq, flush=True)
    result = {
        "single": risk(single),
        "sequence": seq,
        "quarters": [
            risk(test, ((p.m.ENDPOINTS > t) & (p.m.ENDPOINTS <= t + 30))[None, :])
            for t in range(0, 120, 30)
        ],
        "bootstrap": interval(training, test, external),
    }
    print(result["bootstrap"], flush=True)
    if external:
        selected = [e for e in group.durations if e.quiet]
        first = evaluate(selected, p.design(selected), training, True)
        second = evaluate(selected, p.design(selected, reported=True), training, True)
        second.pred["nominal_running"] = first.pred["running"]
        result["nominal"] = risk(first)
        result["reported"] = risk(second)
    return result


def study(brno, duke):
    source = p.data.load(brno, "brno")
    x = p.design(source.single)
    train = p.training(source.single, x)
    freeze(train)
    result = {
        "protocol": p.PLAN,
        "fixed_at": FROZEN,
        "coefficients_sha256": DIGEST,
        "units": "CGM MAE in mg/dL",
        "brno": assess(source, train, x, False),
    }
    transfer = p.data.load(duke, "duke")
    result["duke"] = assess(transfer, train, p.design(transfer.single), True)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("duke", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    p.fit.write(p.RESULT, study(args.brno, args.duke), args.check)
