"""Independent checks for the daily transition detectors.

Reconstruct blocks by following changes in the native sample clock. Verify
the optimality conditions, refit networks by PyTorch autodiff and recompute
the external calibration/decision counts with an alternative implementation.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import effort_onset_verify as old
    from . import everyday_score as score
else:
    import effort_onset_verify as old
    import everyday_score as score

m = score.m
d = score.d
data = score.data


def close(x, y, tol=1e-9):
    np.testing.assert_allclose(x, y, rtol=0, atol=tol)


def clocks(path, source, grids):
    seen = {s: 0 for s in grids}
    for run in data.recordings(path, source):
        hz = run.hz
        changes = np.flatnonzero(np.diff(run.label)) + 1
        for shift, rows in grids.items():
            for start in range(shift * hz, len(run) - 60 * hz + 1, 15 * hz):
                k = seen[shift]
                seen[shift] += 1
                t = start + 30 * hz
                event = changes[(changes >= t) & (changes < t + 15 * hz)]
                pair = set(run.label[event - 1]) | set(run.label[event])
                tags = [
                    len(event) > 1,
                    bool(pair & {7, 8}),
                    3 in pair,
                    bool(pair & {4, 5}),
                ]
                assert rows.person[k] == run.person and rows.hz[k] == hz
                assert rows.start[k] == run.elapsed[start]
                assert rows.stop[k] == run.elapsed[start + 60 * hz - 1] + 1000000 // hz
                assert rows.event[k] == bool(len(event)) and np.array_equal(
                    rows.tags[k], tags
                )
                close(rows.delay[k], (t + 15 * hz - event[0]) / hz if len(event) else 0)
                block = run.signals[start : start + 60 * hz].T.reshape(2, 3, 12, 5 * hz)
                close(rows.bins[k, :, :, 0], np.sqrt(block.var(axis=-1).sum(axis=1)).T)
                close(rows.bins[k, :, :, 1:], block.mean(axis=-1).transpose(2, 0, 1))
    assert all(n == len(grids[s]) for s, n in seen.items())
    return sum(seen.values())


def direction(arr):
    """Matrix of differencing filters followed by the norm."""
    n = arr.shape[1]
    op = np.zeros((2 * (n - 3), n))
    for j in range(3, n):
        row = 2 * (j - 3)
        op[row, j - 3 : j] = -1 / 3
        op[row, j : j + 3] = 1 / min(3, n - j)
        op[row + 1, j - 1 : j + 1] = [-1, 1]
    val = op @ arr
    u = np.log(1 + np.sqrt(np.sum(val**2, axis=-1)) / 0.1)
    blocks = u.reshape(len(arr), -1, 3, 2).max(axis=2)
    mid = blocks[:, 1]
    result = [u, mid, mid - blocks[:, 0]]
    if n == 12:
        result.append(mid - blocks[:, 2])
    return np.column_stack(result)


def features(bins):
    rms = np.maximum(1e-6, bins[..., 0])
    base = np.prod(rms[:, :6], axis=1) ** (1 / 6)
    z = np.clip(np.log(rms / base[:, None]) / np.log(2.0), -3, 3)
    return np.column_stack(
        [old.manual(z[:, :, k : k + 1]) for k in range(2)]
        + [direction(bins[:, :, k, 1:]) for k in range(2)]
    )


def check_inputs(rows):
    views = {}
    for name, n in m.MODES.items():
        params = m.inputs(rows.bins[:, :n], name)
        x = features(rows.bins[:, :n])
        close(params[0], x[:, : x.shape[1] // 4])
        close(params[1], x)
        views[name] = x
    return views


def balanced(who):
    return (len(who) / len(np.unique(who))) / np.bincount(who)[who]


def solve(rows, views, model, autodiff=True):
    """Check all slopes on the training partition and the earlier offset."""
    y = rows.event.astype(float)
    w = balanced(rows.person)
    close(1 / (1 + np.exp(-model["constant"])), w @ y / w.sum())
    greatest = 0.0
    for mode, full in views.items():
        back = full[:, : full.shape[1] // 4]
        params = model[mode]
        u = m.linear(back, m.frozen()[mode]) + params["offset"]
        close(w @ (1 / (1 + np.exp(-u)) - y), 0, 1e-7)
        cases = [(back, params["back"], w, y), (full, params["pair"], w, y)]
        if mode == "now" and "only50" in model:
            take = rows.hz == 50
            cases.append(
                (back[take], model["only50"], balanced(rows.person[take]), y[take])
            )
        for x, fit, wt, target in cases:
            mu = wt @ x / wt.sum()
            sd = np.sqrt(wt @ ((x - mu) ** 2) / wt.sum()).clip(min=0.1)
            close(mu, fit["center"])
            close(sd, fit["scale"])
            z = np.clip((x - mu) / sd, -5, 5)
            b = np.array(fit["beta"])
            p = 1 / (1 + np.exp(-(z @ b[1:] + b[0])))
            g = wt * (p - target)
            close(g.sum(), 0, 2e-7)
            close(g @ z + 16 * b[1:], 0, 2e-7)
            if "net" in fit and autodiff:
                for seed, net in zip(m.SEEDS, fit["net"], strict=True):
                    alt = old.refit(z, target, wt, seed)
                    for a, e in zip(alt, net, strict=True):
                        greatest = max(greatest, float(abs(a - e).max()))
                        close(a, e, 2e-7)
    return greatest


def signals(views, model):
    def z(p, x):
        return np.minimum(5.0, np.maximum(-5.0, (x - p["center"]) / p["scale"]))

    def dot(p, x):
        return np.c_[np.ones(len(x)), z(p, x)] @ np.array(p["beta"])

    out = {}
    for mode, x in views.items():
        k = mode + "_"
        full = model[mode]
        back = x[:, : x.shape[1] // 4]
        out[k + "back"] = dot(full["back"], back)
        out[k + "frozen"] = dot(m.frozen()[mode], back)
        out[k + "offset"] = out[k + "frozen"] + full["offset"]
        out[k + "pair"] = dot(full["pair"], x)
        probs = []
        for a, b, v, c in full["pair"]["net"]:
            u = (
                np.array(v)
                @ np.tanh(np.asarray(a).T @ z(full["pair"], x).T + np.array(b)[:, None])
                + c[0]
            )
            probs.append(1 / (1 + np.exp(-u)))
        q = np.mean(probs, axis=0)
        out[k + "network"] = np.log(q) - np.log1p(-q)
        if mode == "now" and "only50" in model:
            out["only50"] = dot(model["only50"], back)
    out["constant"] = np.full(len(x), model["constant"])
    return out


def verify(rows, raw, book):
    y = rows.event
    w = balanced(rows.person) / len(y)
    n = len(rows)
    assert n == book["n"] and y.sum() == book["events"]
    losses = {}
    for key, z in raw.items():
        item = book["methods"][key]
        p = 1 / (1 + np.exp(-z))
        e = (p - y) ** 2
        losses[key] = np.array(
            [e[rows.person == a].mean() for a in np.unique(rows.person)]
        )
        close(w @ e, item["brier"])
        close(w @ (-np.log(np.where(y, p, 1 - p))), item["logloss"])
        close(w @ p, item["predicted"])
        close(w @ y, book["observed"])
        a = item["call"]
        hit = p >= 0.5
        for k, test in (
            ("tp", hit & y),
            ("fp", hit & ~y),
            ("fn", ~hit & y),
            ("tn", ~hit & ~y),
        ):
            assert a[k] == test.sum()
        close(240 * a["fp"] / n, a["fpPerHour"])
        conf = np.bincount(
            np.searchsorted(
                [b["upper"] for b in item["calibration"]][:-1], p, side="right"
            )
        )
        assert np.array_equal(conf, [b["n"] for b in item["calibration"]])
        for b in item["calibration"]:
            keep = (p >= b["lower"]) & ((p < b["upper"]) | (b["upper"] == 1.0))
            close(w[keep].sum(), b["mass"])
            close(w[keep] @ y[keep] / b["mass"], b["observed"])
            close(w[keep] @ p[keep] / b["mass"], b["predicted"])
        ranks = np.sort(p)
        precision = []
        for q in np.unique(p[y]):
            passing = p >= q
            precision.append(
                np.sum(y & (p == q)) * np.sum(y & passing) / (n - ranks.searchsorted(q))
            )
        close(sum(precision) / y.sum(), item["ap"])
    for key, loss in losses.items():
        for ref, v in book["methods"][key]["vs"].items():
            delta = loss - losses[ref]
            close(delta.mean(), v["delta"])
            draws = np.random.default_rng(68101).choice(delta, size=(10000, len(delta)))
            close(np.percentile(draws.mean(axis=1), [2.5, 97.5]), [v["low"], v["high"]])


def personal(rows, logits, book):
    subset = score.calibrated(rows, logits)
    if not subset:
        assert book is None
        return
    future, out = subset
    assert future.start.min() >= 600_000_000
    for j in np.unique(future.person):
        earlier = (rows.person == j) & (rows.stop <= 600_000_000)
        take = future.person == j
        assert earlier.sum() >= 10 and take.sum() >= 10
        for name in score.PERSONAL:
            delta = out[name + "_adapted"][take] - out[name][take]
            close(np.ptp(delta), 0.0)
            p = 1 / (1 + np.exp(-logits[name][earlier] - delta[0]))
            close((p - rows.event[earlier]).sum() + 4 * delta[0], 0.0)
    verify(future, out, book)


def validate(train, test, model, book, folds=None):
    w = check_inputs(train[0])
    high = solve(train[0], w, model)
    joined = {
        s: {name: np.full(len(t), np.nan) for name in m.KEYS} for s, t in train.items()
    }
    for j in range(22):
        params = m.train(train[0], j) if folds is None else folds[str(j)]
        keep = train[0].person != j
        high = max(
            high,
            solve(train[0].select(keep), {s: x[keep] for s, x in w.items()}, params),
        )
        for grid, t in train.items():
            hold = t.person == j
            for name, out in signals(check_inputs(t.select(hold)), params).items():
                joined[grid][name][hold] = out
    print("138 network fits, maximum parameter difference", high, flush=True)
    for grid, label in ((0, "base"), (5, "shifted")):
        verify(train[grid], joined[grid], book["development"][label])
        logits = signals(check_inputs(test[grid]), model)
        verify(test[grid], logits, book["external"][label])
        if grid == 0:
            personal(test[grid], logits, book["personal"])
    print("Both clocks, all probability and confusion summaries verified", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("train", type=Path)
    parser.add_argument("external", type=Path)
    args = parser.parse_args()
    book = json.loads(m.RESULT.read_bytes())
    raw = m.PATH.read_bytes()
    assert sha256(raw).hexdigest() == book["digest"]
    train = d.read(args.train, data.TRAIN)[0]
    test = d.read(args.external, data.EXTERNAL)[0]
    print(
        "Reconstructed",
        clocks(args.train, data.TRAIN, train)
        + clocks(args.external, data.EXTERNAL, test),
        "windows",
    )
    validate(train, test, json.loads(raw), book)


if __name__ == "__main__":
    main()
