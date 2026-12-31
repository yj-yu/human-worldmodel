"""A three-model activity forecast with a strictly causal 30-second history."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import daily_posture_model as m
else:
    import daily_posture_model as m

data, d = m.data, m.d
PLAN = "b286b41d635d8c1ba33a83446c7fa942bf85cf65"
BASE = "abe8ae3e19360704c0f1c337530a82ba145821d48f5e7b851bc882c91035b195"
EXPERTS = ("carry", "transition", "future")
VARIANTS = ("uniform", "fixed", "current", "context", "online")
WIDTH = {"current": 17, "context": 46}
OBS = 9
STEPS = 400
OFFSET = d.OFFSET
FIT = data.HERE / "daily_context_fit.json"
RESULT = data.HERE / "daily_context_results.json"


def read(path, source):
    """Preserve start markers independently of follow-up eligibility."""
    lengths = []

    def stream():
        for run in data.recordings(path, source):
            n = len(run) // (3 * run.hz)
            if n:
                lengths.append(n)
            yield run

    rows, clock = d.collect(stream())
    if not lengths or sum(lengths) != len(rows):
        raise ValueError("Incomplete activity rows")
    starts = np.zeros(len(rows), bool)
    starts[np.cumsum([0] + lengths[:-1])] = True
    return rows, starts, clock


def base():
    b = m.PATH.read_bytes()
    if sha256(b).hexdigest() != BASE:
        raise ValueError("Different population networks")
    return json.loads(b)


def fit_fold(rows, key, index):
    x, y, person = m.training_rows(rows, key)
    use = person % m.FOLDS != index
    return m.estimate(x[use], y[use], person[use])


def training(rows, prior, obtain=None):
    """Use each person's held-fold base probabilities for gate training.

    The two temperatures already used the pooled development labels.
    These are training features, not validation predictions.
    """
    if not np.array_equal(np.unique(rows.person), np.arange(data.PEOPLE[data.TRAIN])):
        raise ValueError("Require the development cohort")
    raw = {key: np.empty((len(rows), d.N)) for key in ("pair", "future")}
    tables = np.empty_like(raw["pair"])
    for k in range(m.FOLDS):
        hold = rows.person % m.FOLDS == k
        for key, probabilities in raw.items():
            spec = obtain(key, k) if obtain is not None else fit_fold(rows, key, k)
            probabilities[hold] = m.ensemble(rows.features[hold], spec)
        train = d.Rows(
            *(
                getattr(rows, j)[~hold]
                for j in ("person", "features", "current", "future")
            )
        )
        tables[hold] = m.rescale(
            raw["pair"][hold], prior["pair"]["inverse"]
        ) @ m.transition(train)
    p = {}
    for name, scores in raw.items():
        y = rows.current if name == "pair" else rows.future
        ok = y >= 0
        v = m.calibrate(scores[ok], y[ok], rows.person[ok])
        if not np.isclose(v, prior[name]["inverse"], atol=1e-10, rtol=0):
            raise ValueError("Fold temperature mismatch")
        p[name] = m.rescale(scores, prior[name]["inverse"])
    return np.stack((p["pair"], tables, p["future"]), axis=1)


def component(prior, x):
    paths = m.predict(prior, x)
    return np.stack([paths[k] for k in EXPERTS], axis=1)


def check(p, starts):
    if (
        p.shape != (len(starts), len(EXPERTS), d.N)
        or not len(starts)
        or starts.shape != (len(starts),)
        or starts.dtype.kind != "b"
        or not starts[0]
        or not np.isfinite(p).all()
        or np.any(p < 0)
        or not np.allclose(p.sum(axis=2), 1, atol=1e-10, rtol=0)
    ):
        raise ValueError("Incomplete experts or run starts")


def tv(x, y):
    return 0.5 * np.abs(x - y).sum(axis=-1)


def movement(x):
    """RMS magnitude after centering each axis, in g."""
    if x.ndim != 2 or x.shape[1] != 2 * d.WIDTH or not np.isfinite(x).all():
        raise ValueError("Need both sensors")
    return np.stack(
        [np.linalg.norm(x[:, [i + 1, i + 13, i + 25]], axis=1) for i in (0, d.WIDTH)],
        axis=1,
    )


def design(p, rms, starts):
    """Read an ordered probability array, two site magnitudes and gaps."""
    check(p, starts)
    if rms.shape != (len(p), 2) or np.any(rms < 0) or not np.isfinite(rms).all():
        raise ValueError("Invalid movement")
    carry, table, direct = p.transpose(1, 0, 2)
    energy = np.log1p(10 * rms)
    fields = [
        carry,
        p.max(axis=2),
        tv(carry, table),
        tv(carry, direct),
        tv(table, direct),
        energy,
    ]
    ii = np.arange(len(p))
    age = ii - np.maximum.accumulate(ii * starts)
    look = np.arange(1, OBS + 1)
    ix = np.maximum(0, ii[:, None] - look[None, :])
    valid = age[:, None] >= look[None, :]
    # No unobserved history, even when two adjacent runs share a person.
    ix = np.where(valid, ix, ii[:, None])
    labels = carry.argmax(axis=1)
    stable = np.cumprod((labels[:, None] == labels[ix]) & valid, axis=1).sum(axis=1)
    fields.extend(
        [np.minimum(age, OBS) / OBS, stable / OBS, tv(carry, carry[ix[:, 0]])]
    )
    for k in (3, OBS):
        win = ix[:, :k]
        weight = valid[:, :k].astype(float)
        weight[:, 0] = 1
        weight /= weight.sum(axis=1, keepdims=True)
        probability = (carry[win] * weight[:, :, None]).sum(axis=1)
        change = tv(carry[win], probability[:, None, :])
        gap = energy - (energy[win] * weight[:, :, None]).sum(axis=1)
        fields.extend(
            [probability, tv(carry, probability), (change * weight).sum(axis=1), gap]
        )
    result = np.column_stack(fields)
    if result.shape != (len(p), WIDTH["context"]):
        raise ValueError("Wrong design matrix")
    return result


def adapt(p, starts):
    """At j use a soft recognition at j to score components issued at j-5."""
    check(p, starts)
    age = np.arange(len(p))
    end = age - np.maximum.accumulate(age * starts) >= OFFSET
    cost = np.zeros((len(p), len(EXPERTS)))
    at = age[end]
    cost[end] = np.square(p[at - OFFSET] - p[at, 0, None, :]).sum(axis=2)
    cost -= cost.mean(axis=1, keepdims=True)
    out = np.zeros_like(cost)
    for i in at:
        out[i] = np.clip(0.97 * out[i - 1] - 0.20 * cost[i], -1.5, 1.5)
    return out


def fixed(p, target, share):
    """Exact weighted least squares on a triangle, including its boundary."""
    unit = np.eye(3)
    candidates = list(unit)
    for i, j in ((0, 1), (0, 2), (1, 2)):
        delta = p[:, i] - p[:, j]
        a = share @ np.square(delta).sum(axis=1)
        if a > 0:
            ratio = np.clip(
                (share @ ((target - p[:, j]) * delta).sum(axis=1)) / a, 0.0, 1.0
            )
            candidates.append(ratio * unit[i] + (1 - ratio) * unit[j])
    root = np.sqrt(share)[:, None]
    x = ((p[:, :2] - p[:, 2:]) * root[:, None, :]).transpose(0, 2, 1).reshape(-1, 2)
    y = ((target - p[:, 2]) * root).ravel()
    coef = np.linalg.lstsq(x, y, rcond=None)[0]
    interior = np.r_[coef, 1 - coef.sum()]
    if np.min(interior) >= 0:
        candidates.append(interior)

    def loss(w):
        return share @ np.square(np.einsum("niq,i->nq", p, w) - target).sum(axis=1)

    return min(candidates, key=loss)


def standardized(x, spec):
    w = len(spec["center"])
    return np.clip((x[:, :w] - spec["center"]) / spec["scale"], -5, 5)


def gate_gradient(z, gram, share, w, b):
    mix = m.softmax(z @ w + b)
    g = 2 * np.einsum("nij,nj->ni", gram, mix)
    score = share[:, None] * mix * (g - (g * mix).sum(axis=1, keepdims=True))
    return z.T @ score + 0.004 * w, score.sum(axis=0)


def train_gate(x, p, target, share):
    center = share @ x
    scale = np.maximum(0.1, np.sqrt(share @ np.square(x - center)))
    spec = {"center": center.tolist(), "scale": scale.tolist()}
    z = standardized(x, spec)
    coeff = [np.zeros((z.shape[1], 3)), np.zeros(3)]
    u, v = ([np.zeros_like(a) for a in coeff] for _ in range(2))
    err = p - target[:, None, :]
    gram = err @ err.transpose(0, 2, 1)
    for i in range(1, STEPS + 1):
        for j, grad in enumerate(gate_gradient(z, gram, share, *coeff)):
            u[j] = 0.9 * u[j] + 0.1 * grad
            v[j] = 0.999 * v[j] + 0.001 * grad**2
            coeff[j] -= (
                0.02 * (u[j] / (1 - 0.9**i)) / (np.sqrt(v[j] / (1 - 0.999**i)) + 1e-8)
            )
    spec.update(weight=coeff[0].tolist(), bias=coeff[1].tolist())
    return spec


def fit(rows, starts, obtain=None):
    if not np.all(starts[1:] | (rows.person[1:] == rows.person[:-1])):
        raise ValueError("Unmarked participant boundary")
    prior = base()
    p = training(rows, prior, obtain)
    x = design(p, movement(rows.features), starts)
    take = rows.future >= 0
    person = rows.person[take]
    if not np.array_equal(np.unique(person), np.arange(data.PEOPLE[data.TRAIN])):
        raise ValueError("Require all development participants")
    share = m.weights(person)
    share /= share.sum()
    target = np.eye(d.N)[rows.future[take]]
    valid = p[take]
    return {
        "format": "hwm.daily-context.v1",
        "plan": PLAN,
        "base": BASE,
        "development": data.SHA[data.TRAIN],
        "components": list(EXPERTS),
        "activities": list(d.ACTIVITY),
        "n": int(take.sum()),
        "people": len(np.unique(person)),
        "fixed": fixed(valid, target, share).tolist(),
        **{
            k: train_gate(x[take, :width], valid, target, share)
            for k, width in WIDTH.items()
        },
    }


def mix(model, p, rms, starts):
    """No targets or person IDs. Caller supplies consecutive observations."""
    if (
        model["plan"] != PLAN
        or model["base"] != BASE
        or tuple(model["components"]) != EXPERTS
    ):
        raise ValueError("Wrong combination model")
    x = design(p, rms, starts)

    def scores(k):
        s = model[k]
        if len(s["center"]) != WIDTH[k]:
            raise ValueError("Wrong gate width")
        return standardized(x, s) @ s["weight"] + s["bias"]

    z = scores("context")
    g = {
        "uniform": np.full((len(x), 3), 1 / 3),
        "fixed": np.broadcast_to(model["fixed"], (len(x), 3)),
        "current": m.softmax(scores("current")),
        "context": m.softmax(z),
        "online": m.softmax(z + adapt(p, starts)),
    }
    if any(
        np.min(w) < 0 or not np.allclose(w.sum(axis=1), 1, atol=1e-10, rtol=0)
        for w in g.values()
    ):
        raise ValueError("Invalid mixing weights")
    paths = {k: p[:, j] for j, k in enumerate(EXPERTS)}
    paths.update({k: np.einsum("nk,nki->ni", w, p) for k, w in g.items()})
    return paths, g


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("--out", type=Path, required=True)
    args = cli.parse_args()
    rows, starts, _ = read(args.source, data.TRAIN)
    result = fit(rows, starts)
    with args.out.open("x", encoding="utf-8") as f:
        f.write(m.encode(result))
    print(sha256(args.out.read_bytes()).hexdigest())
