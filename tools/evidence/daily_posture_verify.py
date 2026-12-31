"""Independent signal, PyTorch, temperature and scoring checks for DAILY_POSTURE_PLAN.md."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import daily_posture_score as score
else:
    import daily_posture_score as score

m = score.m
d = score.d
data = d.data


def close(x, y, tol=1e-9):
    np.testing.assert_allclose(x, y, rtol=0.0, atol=tol)


def fourier(blocks):
    """Alternative order of operations and an explicit DFT of bins 1 to 29."""
    k = np.arange(1, 30)
    table = np.exp(-2j * np.pi * np.outer(np.arange(150) / 150, k))
    parts = []
    for site in (blocks[:, :, :3], blocks[:, :, 3:]):
        signals = [*site.transpose(2, 0, 1), np.sqrt((site**2).sum(axis=2))]
        centered = [x - x.mean(axis=1, keepdims=True) for x in signals]
        dot = [(v * v).sum(axis=1) for v in centered]
        for x, v, energy in zip(signals, centered, dot, strict=True):
            diff = x[:, 1:] - x[:, :-1]
            parts.extend(
                [
                    np.average(x, axis=1),
                    np.std(x, axis=1),
                    np.min(x, axis=1),
                    np.max(x, axis=1),
                    np.linalg.norm(diff, axis=1) / np.sqrt(149),
                ]
            )
            response = v @ table
            for lo, hi in ((1, 3), (3, 6), (6, 12), (12, 30)):
                parts.append(
                    np.linalg.norm(response[:, (k >= lo) & (k < hi)], axis=1)
                    * np.sqrt(2)
                    / 150
                )
            for lag in (10, 25, 50):
                parts.append(
                    np.einsum("ij,ij->i", v[:, :-lag], v[:, lag:])
                    / np.maximum(energy, 1e-12)
                )
        for a, b in ((0, 1), (0, 2), (1, 2)):
            den = (dot[a] * dot[b]) ** 0.5
            parts.append(
                np.sum(centered[a] * centered[b], axis=1) / np.maximum(den, 1e-12)
            )
    return np.column_stack(parts)


def clocks(path, source, rows):
    offset = 0
    peak = 0.0
    for run in data.recordings(path, source):
        z = run.signals
        if run.hz == 100:
            n = 2 * (len(z) // 2)
            z = 0.5 * (z[:n:2] + z[1:n:2])
        count = len(z) // 150
        if not count:
            continue
        values = fourier(z[: count * 150].reshape(count, 150, 6))
        pick = slice(offset, offset + count)
        peak = max(peak, float(abs(values - rows.features[pick]).max()))
        assert np.all(rows.person[pick] == run.person)
        labels = np.minimum(9, run.label) - 1
        for j in range(count):
            window = labels[j * 3 * run.hz : (j + 1) * 3 * run.hz]
            hist = np.bincount(window)
            winner = next(y for y in reversed(window) if hist[y] == hist.max())
            assert rows.current[offset + j] == winner
            expected = rows.current[offset + j + 5] if j + 5 < count else -1
            assert rows.future[offset + j] == expected
        offset += count
    assert offset == len(rows) and peak < 1e-8
    print(
        "Reconstructed",
        offset,
        "three-second blocks. Largest feature difference",
        peak,
        flush=True,
    )


def weighted(who):
    return (len(who) / len(set(who))) / np.bincount(who)[who]


def refit(x, y, who, seed):
    """Check every update by autodiff from independently initialized arrays."""
    import torch

    rng = np.random.default_rng(seed)
    dtype = torch.float64
    w = weighted(who)
    counts = np.bincount(y, weights=w, minlength=9) + 1
    initial = [
        rng.standard_normal((x.shape[1], 32)) / np.sqrt(x.shape[1]),
        np.zeros(32),
        rng.standard_normal((32, 9)) / np.sqrt(32),
        np.log(counts) - np.log(counts.sum()),
    ]
    params = [torch.tensor(v, dtype=dtype, requires_grad=True) for v in initial]
    a, b, c, e = params
    inputs = torch.tensor(x, dtype=dtype)
    target = torch.tensor(y, dtype=torch.long)
    weight = torch.tensor(w / w.sum(), dtype=dtype)
    optimizer = torch.optim.Adam(params, lr=0.01, foreach=False)
    for _ in range(160):
        optimizer.zero_grad()
        u = torch.tanh(inputs @ a + b) @ c + e
        risk = torch.nn.functional.cross_entropy(u, target, reduction="none") @ weight
        loss = risk + 0.0005 * ((a * a).sum() + (c * c).sum())
        loss.backward()
        optimizer.step()
    return [p.detach().numpy() for p in params]


def normalized(x, who, fit):
    w = weighted(who)
    center = w @ x / len(x)
    scale = np.sqrt(w @ ((x - center) ** 2) / len(x)).clip(min=0.001)
    close(center, fit["center"])
    close(scale, fit["scale"])
    return np.clip((x - center) / scale, -6, 6)


def probability(z):
    u = np.exp(z - z.mean(axis=1, keepdims=True))
    return u / np.sum(u, axis=1, keepdims=True)


def apply(fit, x):
    vals = np.minimum(6, np.maximum(-6, (x - fit["center"]) / fit["scale"]))
    predictions = []
    for a, b, c, e in fit["nets"]:
        h = np.tanh(np.asarray(a).T @ vals.T + np.array(b)[:, None])
        predictions.append(probability(h.T @ c + e))
    return sum(predictions) / len(predictions)


def verify_fit(train, model, key, folds=None, autodiff=True):
    x, y, who = m.training_rows(train, key)
    out = np.full((len(x), 9), np.nan)
    peak = 0.0
    for j in range(6):
        keep = who % 5 != j
        if j == 5:
            params = model[key]
        elif folds is None:
            params = m.estimate(x[keep], y[keep], who[keep])
        else:
            params = folds[j]
        z = normalized(x[keep], who[keep], params)
        if j < 5:
            out[~keep] = apply(params, x[~keep])
        if autodiff:
            for seed, net in zip((6901, 6902, 6903), params["nets"], strict=True):
                alt = refit(z, y[keep], who[keep], seed)
                for arr, value in zip(alt, net, strict=True):
                    err = float(abs(arr - value).max())
                    peak = max(peak, err)
                    close(arr, value, 2e-6)
        print(key, j, "max weight difference", peak, flush=True)
    close(out.sum(axis=1), 1.0)
    t = model[key]["inverse"]
    assert 0.25 <= t <= 4.0
    log = np.log(np.maximum(1e-15, out))
    w = weighted(who)
    delta = (
        w
        @ ((probability(log * t) * log).sum(axis=1) - log[np.arange(len(y)), y])
        / w.sum()
    )
    assert abs(t - np.clip(t - delta, 0.25, 4)) < 1e-8
    print(key, "temperature optimality verified", flush=True)


def transfer(train, model):
    eligible = train.future != -1
    a = train.current[eligible]
    b = train.future[eligible]
    w = weighted(train.person[eligible])
    matrix = []
    for i in range(9):
        v = np.bincount(b[a == i], weights=w[a == i], minlength=9) + 1
        matrix.append(v / v.sum())
    close(matrix, model["transition"])
    return np.array(matrix)


def check(row, y, who, paths):
    if row is None:
        assert len(set(who)) < 5
        return
    assert row["n"] == len(y)
    w = weighted(who) / len(y)
    person = {}
    for key, scores in row["methods"].items():
        p = paths[key]
        q = p[np.arange(len(y)), y]
        e = 1.0 - 2 * q + (p**2).sum(axis=1)
        person[key] = np.array([e[who == j].mean() for j in np.unique(who)])
        correct = np.argmax(p, axis=1) == y
        conf = np.max(p, axis=1)
        close(scores["brier"], w @ e)
        close(scores["logloss"], -(w @ np.log(q.clip(min=1e-15))))
        close(scores["confidence"], w @ conf)
        close(scores["accuracy"], w @ correct)
        for j, cls in enumerate(scores["classes"]):
            expected = np.bincount(p[y == j].argmax(axis=1), minlength=9)
            if cls is None:
                assert len(set(who[y == j])) < 5
            else:
                close(expected, cls["predictions"])
                close(expected[j] / expected.sum(), cls["recall"])
        for block in scores["calibration"]:
            keep = (conf >= block["lo"]) & ((conf < block["hi"]) | (block["hi"] == 1))
            close(block["observed"], w[keep] @ correct[keep] / w[keep].sum())
            close(block["predicted"], w[keep] @ conf[keep] / w[keep].sum())
            close(block["mass"], w[keep].sum())
    for name, scores in row["methods"].items():
        for k, v in scores["vs"].items():
            delta = person[name] - person[k]
            close(delta.mean(), v["delta"])
            dist = np.random.default_rng(69101).choice(delta, size=(10000, len(delta)))
            close(np.percentile(dist.mean(axis=1), [2.5, 97.5]), [v["low"], v["high"]])


def evaluate(train, test, model, book):
    trans = transfer(train, model)
    paths = {}
    for key, n in (("back", 51), ("pair", 102), ("future", 102)):
        fit = model[key]
        raw = apply(fit, test.features[:, :n])
        paths[key + "_raw"] = raw
        paths[key] = probability(np.log(raw.clip(min=1e-15)) * fit["inverse"])
    paths["transition"] = paths["pair"] @ trans
    paths["carry"] = paths["pair"]
    check(book["now"], test.current, test.person, paths)
    keep = test.future >= 0
    same = test.current == test.future
    for key, mask in (("next", keep), ("same", same), ("changed", keep & ~same)):
        check(
            book[key],
            test.future[mask],
            test.person[mask],
            {k: v[mask] for k, v in paths.items()},
        )
    print(
        "Probability, confusion, temperature-adjusted scoring and intervals verified",
        flush=True,
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("train", type=Path)
    parser.add_argument("external", type=Path)
    args = parser.parse_args()
    raw = m.PATH.read_bytes()
    book = json.loads(m.RESULT.read_bytes())
    assert sha256(raw).hexdigest() == book["digest"]
    model = json.loads(raw)
    train = d.read(args.train, data.TRAIN)[0]
    test = d.read(args.external, data.EXTERNAL)[0]
    clocks(args.train, data.TRAIN, train)
    clocks(args.external, data.EXTERNAL, test)
    evaluate(train, test, model, book)
    for key in m.NAMES:
        verify_fit(train, model, key)


if __name__ == "__main__":
    main()
