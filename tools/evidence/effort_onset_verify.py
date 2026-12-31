"""Independent sequence extraction, optimization and probability checks.

Requires the private cache and PyTorch for an independent gradient calculation.
The original 66 eligibility and legacy fitting audits live in rolling_effort_verify.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import effort_archive as source
    from . import effort_onset_score as score
else:
    import effort_archive as source
    import effort_onset_score as score


def read_five(env, acc, at):
    """Use the variance identity for acceleration and count valid samples."""
    i, j = env[0].searchsorted([at, at + 5])
    values = []
    for channel in env[2:, i:j]:
        g = channel[np.isfinite(channel) & (channel >= 0)]
        values.append(g.mean() if len(g) >= 238 and g.min() != g.max() else np.nan)
    i, j = acc[0].searchsorted([at, at + 5])
    for a in acc[2:, i:j].reshape(4, 3, -1):
        g = a[:, np.isfinite(a).all(axis=0)]
        values.append(
            np.sqrt(g.var(axis=1).sum())
            if g.shape[1] >= 608 and np.ptp(g, axis=1).max() > 0
            else np.nan
        )
    return values


def combine(raw):
    normalized = np.full_like(raw, np.nan)
    for j, v in enumerate(raw.T):
        good = v[:6][np.isfinite(v[:6])]
        if len(good) >= 4:
            normalized[:, j] = np.log2(v / np.exp(np.log(good).mean()))
    x = np.clip(normalized, -3, 3)
    count = np.isfinite(x[:, :16]).reshape(len(x), 2, 8).sum(axis=1)
    emg = np.nansum(x[:, :16].reshape(len(x), 2, 8), axis=1) / np.maximum(count, 1)
    last = np.nan_to_num(x[:, 16:])
    checks = [
        np.isnan(x[:, :16]).sum(),
        np.isnan(x[:, 16:]).sum(),
        (abs(normalized[:, :16]) > 3).sum(),
        (abs(normalized[:, 16:]) > 3).sum(),
        (count == 1).sum(),
        (count == 0).sum(),
    ]
    return np.column_stack([emg, last]), checks


def reconstruct(folder, grids):
    totals = np.zeros((2, 2, 6), dtype=int)
    seen = [np.zeros(len(s), dtype=int) for s, _ in grids]
    largest = 0.0
    for j in range(10):
        with source.open_cache(folder, j + 1) as cache:
            tasks = [
                k.removesuffix("_breath")
                for k in sorted(cache.files)
                if k.endswith("_breath")
            ]
            for r, task in enumerate(tasks):
                acc = cache[task + "_motion"]
                env = cache[task + "_envelope"]
                transitions = acc[0, 1:][np.diff(acc[1]) != 0]
                for g, (rows, _) in enumerate(grids):
                    lookup = {}
                    ticks = rows.index
                    phase = (j * 7 + r * 4 + 0.5 + 7.5 * g) % 15
                    for idx in np.flatnonzero((ticks[:, 0] == j) & (ticks[:, 1] == r)):
                        start = acc[0, 0] + 120 + phase + 15 * ticks[idx, 2]
                        seen[g][idx] += 1
                        flips = transitions[
                            (transitions >= start) & (transitions < start + 15)
                        ]
                        assert len(flips) == rows.event[idx]
                        if len(flips):
                            assert abs(start + 15 - flips[0] - rows.delay[idx]) < 1e-8
                        commands = acc[1, acc[0].searchsorted([start, start + 15]) - 1]
                        assert np.array_equal(commands, ticks[idx, 3:])
                        times = start + np.arange(-30, 30, 5)
                        for at in times:
                            if at not in lookup:
                                lookup[at] = read_five(env, acc, at)
                        for h, n in enumerate((9, 12)):
                            raw = np.asarray([lookup[t] for t in times[:n]])
                            seq, checks = combine(raw)
                            totals[g, h] += checks
                            largest = max(
                                largest, abs(seq - rows.series[idx, :n]).max()
                            )
    for i, (_, counts) in enumerate(grids):
        assert np.all(seen[i] == 1)
        for j, mode in enumerate(("now", "later")):
            assert totals[i, j].tolist() == [
                counts[mode][k]
                for k in (
                    "sideLoss",
                    "siteLoss",
                    "sideClips",
                    "siteClips",
                    "oneSide",
                    "noSide",
                )
            ]
    assert largest < 1e-10
    print(
        "Reconstructed",
        sum(map(len, seen)),
        "windows. Maximum log-ratio difference",
        largest,
        flush=True,
    )


def manual(x):
    """Contrasts via rolling means and differences, independently arranged."""
    parts = []
    for j in range(3, x.shape[1]):
        before = x[:, j - 3 : j].sum(axis=1) / 3
        after = x[:, j : min(x.shape[1], j + 3)].sum(axis=1) / min(3, x.shape[1] - j)
        values = []
        for c in (after - before, x[:, j] - x[:, j - 1]):
            values.append(np.abs(c).sum(axis=1) / x.shape[2])
            if c.shape[1] > 1:
                values.append(np.abs(c.sum(axis=1)) / x.shape[2])
        parts.append(np.log(1 + np.stack(values, axis=1) / 0.1))
    middle = np.maximum.reduce(parts[3:6])
    extras = [middle, middle - np.maximum.reduce(parts[:3])]
    if len(parts) > 6:
        extras.append(middle - np.maximum.reduce(parts[6:]))
    return np.concatenate(parts + extras, axis=1)


def reference_inputs(s):
    emg = manual(s[:, :, :8])
    acceleration = manual(s[:, :, 8:])
    return {
        "waist": manual(s[:, :, 8:9]),
        "motion": acceleration,
        "emg": emg,
        "both": np.hstack((emg, acceleration)),
    }


def refit(x, y, w, seed):
    """Autodiff checks the NumPy implementation without reusing gradients."""
    import torch

    rng = np.random.Generator(np.random.PCG64(seed))
    p = y @ w / w.sum()
    width = x.shape[1]
    arrays = [
        rng.normal(size=(width, 12)) / np.sqrt(width),
        np.zeros(12),
        rng.normal(size=12) / 10,
        np.array([np.log(p) - np.log1p(-p)]),
    ]
    params = [torch.tensor(a, dtype=torch.float64, requires_grad=True) for a in arrays]
    a, b, c, e = params
    data = torch.tensor(x, dtype=torch.float64)
    target = torch.tensor(y, dtype=torch.float64)
    weights = torch.tensor(w / w.sum(), dtype=torch.float64)
    optimizer = torch.optim.Adam(params, lr=0.01, foreach=False)
    for _ in range(120):
        optimizer.zero_grad()
        logits = torch.tanh(data @ a + b) @ c + e
        loss = torch.nn.functional.binary_cross_entropy_with_logits(
            logits, target, weight=weights, reduction="sum"
        )
        loss = loss + 0.002 * ((a * a).sum() + (c * c).sum())
        loss.backward()
        optimizer.step()
    return [v.detach().numpy() for v in params]


def fitting(train, params):
    import torch

    torch.set_num_threads(1)
    person = train.person
    y = train.event.astype(float)
    w = np.array([1 / (j == person).sum() for j in person])
    w *= len(w) / w.sum()
    largest = 0.0
    for mode, n in (("now", 9), ("later", 12)):
        for k, v in reference_inputs(train.series[:, :n]).items():
            p = params[mode][k]
            center = w @ v / w.sum()
            scale = np.maximum(np.sqrt(w @ np.square(v - center) / w.sum()), 0.1)
            np.testing.assert_allclose(center, p["center"], rtol=0, atol=1e-12)
            np.testing.assert_allclose(scale, p["scale"], rtol=0, atol=1e-12)
            z = np.clip((v - center) / scale, -5, 5)
            beta = np.asarray(p["beta"])
            u = z @ beta[1:] + beta[0]
            error = w * (1 / (1 + np.exp(-u)) - y)
            assert abs(error.sum()) < 1e-7
            assert np.max(np.abs(error @ z + 16 * beta[1:])) < 1e-7
            if k == "both":
                for seed, net in zip((6701, 6702, 6703), p["net"], strict=True):
                    reference = refit(z, y, w, seed)
                    for part, expected in zip(reference, net, strict=True):
                        largest = max(largest, np.abs(part - expected).max())
    assert largest < 1e-8, largest
    return largest


def close(a, b):
    np.testing.assert_allclose(a, b, atol=1e-10, rtol=0)


def scores(rows, paths, book):
    who = rows.person
    y = rows.event
    people = np.unique(who)
    loss = {}
    weights = np.ones(len(y))
    for j in people:
        weights[who == j] /= (who == j).sum()
    weights /= weights.sum()
    assert len(rows) == book["n"] and int(y.sum()) == book["events"]
    for name, logits in paths.items():
        item = book["methods"][name]
        p = 1 / (1 + np.exp(-logits))
        error = (p - y) ** 2
        loss[name] = np.array([error[who == j].mean() for j in people])
        close(weights @ error, item["brier"])
        close(weights @ p, item["predicted"])
        close(weights @ y, item["observed"])
        close(weights @ np.logaddexp(0, np.where(y, -logits, logits)), item["logloss"])
        precisions = []
        for j in people:
            vals = p[who == j]
            positive = vals[y[who == j]]
            if len(positive):
                precisions.append(
                    np.mean(
                        [(positive >= v).sum() / (vals >= v).sum() for v in positive]
                    )
                )
        close(np.mean(precisions), item["ap"])
        covered = np.zeros(len(y), dtype=int)
        for part in item["calibration"]:
            mask = (p >= part["lower"]) & ((p < part["upper"]) | (part["upper"] == 1))
            covered += mask
            assert len(np.unique(who[mask])) == part["people"] >= 5
            assert int(mask.sum()) == part["n"]
            assert int(y[mask].sum()) == part["events"]
            close(weights[mask].sum(), part["mass"])
            close(weights[mask] @ p[mask] / weights[mask].sum(), part["predicted"])
            close(weights[mask] @ y[mask] / weights[mask].sum(), part["observed"])
        assert np.all(covered == 1)
        for call, cut in zip(item["calls"], (0.5, 0.1), strict=True):
            flag = p >= cut
            a, b, c, e = np.bincount(2 * y.astype(int) + flag, minlength=4)
            assert [call[k] for k in ("tn", "fp", "fn", "tp")] == [a, b, c, e]
            assert call["cut"] == cut
            close(call["fpPerHour"], b * 240 / len(y))
            for cond, x, label in ((y, ~flag, "miss"), (~y, flag, "false")):
                close(
                    call[label],
                    np.mean(
                        [x[cond & (who == j)].mean() for j in np.unique(who[cond])]
                    ),
                )
            if b + e:
                close(call["pooledPrecision"], e / (b + e))
            else:
                assert call["pooledPrecision"] is None
            hit = y & flag
            n = len(np.unique(who[hit]))
            assert call["latency"]["people"] == n
            if n >= 5:
                extra = 15 * name.startswith("later_")
                close(
                    call["latency"]["quartiles"],
                    np.quantile(rows.delay[hit] + extra, [0.25, 0.5, 0.75]),
                )
            else:
                assert call["latency"]["quartiles"] is None
    for name, item in book["methods"].items():
        for key, q in item.items():
            if not key.startswith("vs_"):
                continue
            delta = loss[name] - loss[key[3:]]
            draw = np.random.default_rng(67101).choice(
                delta, size=(10000, 10), replace=True
            )
            close([q["low"], q["high"]], np.percentile(draw.mean(axis=1), [2.5, 97.5]))
            close(q["delta"], delta.mean())
            assert int((delta < 0).sum()) == q["improved"]


def check(grids, models=None):
    book = json.loads(score.m.RESULT.read_text(encoding="utf-8"))
    assert book["digest"] == sha256(score.m.PATH.read_bytes()).hexdigest()
    data = grids[0][0]
    if models is None:
        models = {str(j): score.m.train(data, j) for j in range(10)}
        models["all"] = score.m.train(data)
    assert json.loads(score.m.PATH.read_text(encoding="utf-8")) == score.m.population(
        models["all"]
    )
    worst = 0.0
    for j in [*range(10), "all"]:
        training = data if j == "all" else data.select(data.person != j)
        worst = max(worst, fitting(training, models[str(j)]))
    print("Maximum discrepancy from 66 PyTorch fits", worst, flush=True)
    paths = score.evaluate(grids, models)
    previous = json.loads(score.m.old.RESULT.read_text(encoding="utf-8"))
    for name, (rows, _), values in zip(("base", "shifted"), grids, paths, strict=True):
        scores(rows, values, book[name])
        old = previous[name]["detectors"]["fusion"]
        new = book[name]["methods"]["original"]
        # Study 66 publishes six decimal places.
        assert round(new["brier"], 6) == old["brier"]
        assert round(new["logloss"], 6) == old["logloss"]
        print(name, len(rows), "windows,", len(values), "probability models verified")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    options = parser.parse_args()
    grids = score.d.collect(options.folder)
    reconstruct(options.folder, grids)
    check(grids)
