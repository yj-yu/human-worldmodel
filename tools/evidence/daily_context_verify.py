"""Independent streaming reconstruction and optional autograd replay."""

from __future__ import annotations

import argparse
import json
from collections import deque
from pathlib import Path

import numpy as np

if __package__:
    from . import daily_context_model as c
else:
    import daily_context_model as c


def distance(a, b):
    return abs(a - b).sum() / 2


def sequence(components, motion, starts):
    """Store nine past decisions. No indexing beyond the current input."""
    state = deque(maxlen=9)
    feedback = np.zeros(3)
    for current, x, new in zip(components, motion, starts, strict=True):
        if new:
            feedback = np.zeros(3)
            state.clear()
        a, b, g = current
        v = np.log(1 + 10 * x)
        if len(state) >= 5:
            delayed = state[-5][0]
            errors = np.asarray([np.dot(q - a, q - a) for q in delayed])
            feedback = np.maximum(
                -1.5, np.minimum(1.5, 0.97 * feedback + 0.2 * (errors.mean() - errors))
            )
        streak = 0
        for old, _ in reversed(state):
            if old[0].argmax() != a.argmax():
                break
            streak += 1
        row = [
            *a,
            max(a),
            max(b),
            max(g),
            distance(a, b),
            distance(a, g),
            distance(b, g),
            *v,
            len(state) / 9,
            streak / 9,
            distance(a, state[-1][0][0]) if state else 0.0,
        ]
        for memory in (3, 9):
            previous = list(state)[-memory:] or [(current, v)]
            probs = [y[0] for y, _ in previous]
            mean = sum(probs) / len(probs)
            spread = sum(distance(y, mean) for y in probs) / len(probs)
            amount = sum(q for _, q in previous) / len(probs)
            row.extend([*mean, distance(a, mean), spread, *(v - amount)])
        yield row, feedback
        state.append((current, v))


def check_input(model, p, rms, starts):
    design, change = map(np.asarray, zip(*sequence(p, rms, starts), strict=True))
    np.testing.assert_allclose(design, c.design(p, rms, starts), atol=1e-13, rtol=0.0)
    np.testing.assert_allclose(change, c.adapt(p, starts), atol=1e-13, rtol=0.0)
    main, weights = c.mix(model, p, rms, starts)
    for name in c.VARIANTS:
        if name in ("fixed", "uniform"):
            coef = (
                np.full((len(p), 3), 1 / 3)
                if name == "uniform"
                else np.tile(model["fixed"], (len(p), 1))
            )
        else:
            info = model[name if name != "online" else "context"]
            x = design[:, : len(info["scale"])]
            x = np.minimum(5, np.maximum(-5, (x - info["center"]) / info["scale"]))
            logit = np.column_stack(
                [
                    x @ w + b
                    for w, b in zip(
                        np.asarray(info["weight"]).T, info["bias"], strict=True
                    )
                ]
            )
            if name == "online":
                logit += change
            z = np.exp(logit)
            coef = z / z.sum(axis=1)[:, None]
        prediction = sum(coef[:, i, None] * p[:, i] for i in range(3))
        np.testing.assert_allclose(main[name], prediction, atol=1e-13, rtol=0)
        np.testing.assert_allclose(weights[name], coef, atol=1e-13, rtol=0)
    return design


def check_fit(rows, starts, model, obtain=None):
    """Reconstruct the full training trajectory without manual derivatives."""
    import torch

    torch.set_num_threads(1)
    p = c.training(rows, c.base(), obtain)
    keep = rows.future >= 0
    rms = c.movement(rows.features)
    x = check_input(model, p, rms, starts)[keep]
    truth = np.eye(9)[rows.future[keep]]
    who = rows.person[keep]
    weight = 1 / (np.bincount(who)[who] * len(np.unique(who)))
    expect = p[keep]
    fitted = np.einsum("nki,k->ni", expect, model["fixed"])
    # The three feasible directions to the vertices certify optimality.
    for k in range(3):
        deriv = weight @ ((fitted - truth) * (expect[:, k] - fitted)).sum(axis=1)
        if deriv < -1e-11:
            raise ValueError("Non-optimal constant mix")

    def tensor(a):
        return torch.tensor(a, dtype=torch.float64)

    probs = tensor(expect)
    target = tensor(truth)
    mass = tensor(weight)
    for key, width in (("current", 17), ("context", 46)):
        lock = model[key]
        inputs = tensor(x[:, :width])
        mu = mass @ inputs
        sd = torch.sqrt(mass @ (inputs - mu).square()).clamp_min(0.1)
        np.testing.assert_allclose(mu.numpy(), lock["center"], atol=1e-12, rtol=0)
        np.testing.assert_allclose(sd.numpy(), lock["scale"], atol=1e-12, rtol=0)
        z = ((inputs - mu) / sd).clamp(-5, 5)
        w = tensor(np.zeros((width, 3))).requires_grad_(True)
        b = tensor(np.zeros(3)).requires_grad_(True)
        optimizer = torch.optim.Adam([w, b], lr=0.02)
        for _ in range(400):
            optimizer.zero_grad()
            gate = (z @ w + b).softmax(1)
            result = (gate.unsqueeze(2) * probs).sum(1)
            loss = mass @ (result - target).square().sum(1) + 0.002 * w.square().sum()
            loss.backward()
            optimizer.step()
        for ref, v in [("weight", w), ("bias", b)]:
            err = float(abs(v.detach().numpy() - lock[ref]).max())
            print(key, ref, err, flush=True)
            if not np.isfinite(err) or err > 1e-8:
                raise ValueError("Autograd fit differs")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    args = cli.parse_args()
    rows, starts, _ = c.read(args.source, c.data.TRAIN)
    check_fit(rows, starts, json.loads(c.FIT.read_bytes()))
