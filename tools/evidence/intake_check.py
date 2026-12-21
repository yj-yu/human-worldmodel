"""Independent intake checks on the same locally selected episodes.

Use continuous impulse integrals instead of a state recursion, augmented
least squares instead of normal equations for held-out forecasts, and an
alternative Cholesky bootstrap. Do not persist rows or trajectories.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from dataclasses import replace
from pathlib import Path

import numpy as np

if __package__:
    from . import intake_score as score
else:
    import intake_score as score

d = score.d
AT = np.arange(1, 25) * 5
R = 2 / np.array([20, 50, 105])
L = 0.005


def independent(e, mode):
    """Direct convolution of each nutrient's rate and the impulse response."""
    h = e.history
    old = np.array([f for f in h[:21] if np.isfinite(f)]).mean()
    new = np.array([f for f in h[21:] if np.isfinite(f)]).mean()
    phi = np.pi * e.minute / 720
    cov = np.array(
        [
            1,
            (h[-1] - 110) / 25,
            (h[-1] - new) / 10,
            (new - old) / 25,
            np.sin(phi),
            np.cos(phi),
        ]
    )
    a = np.stack(
        [
            np.outer(1 - np.exp(-AT / 60), cov),
            np.outer(np.exp(1 - AT / 15) * AT / 15, cov),
        ],
        axis=1,
    )
    b = np.zeros((24, 3, 3))
    total = sum((np.array(x.grams) for x in e.items), np.zeros(3))
    start = e.items[0].at

    def density(v):
        return np.exp(2 - v) * v**2 / 4

    def area(v):
        return np.exp(2) * (1 - np.exp(-v) * (1 + v + v**2 / 2)) / (2 * R)

    def add(left, length, grams):
        t = AT[:, None] - left
        v = np.maximum(0, t) * R
        value = (
            density(v)
            if length == 0
            else (area(v) - area(np.maximum(0, t - length) * R)) / length
        )
        b[:] += value[..., None] * (np.asarray(grams) / [50, 20, 25])

    if mode in ("merged", "spread"):
        add(start, 15 + (e.items[-1].at - start if mode == "spread" else 0), total)
    elif mode in ("reported", "reported_midpoint"):
        if mode == "reported":
            add(start, e.reported, total)
        else:
            add(start + e.reported / 2, 0, total)
    elif mode in ("timed", "first", "midpoint"):
        for x in e.items:
            if mode == "first" and x.at >= 5:
                continue
            if mode == "midpoint":
                add(x.at + 7.5, 0, x.grams)
            else:
                add(x.at, 15, x.grams)
    elif mode != "none":
        raise ValueError("Unsupported control")
    return np.column_stack([a.reshape(24, 12), b.reshape(24, 9)])


def matrices(singles):
    ids = np.unique([s.person for s in singles])
    count = Counter(s.person for s in singles)
    terms = {p: [] for p in ids}
    for s in singles:
        m = np.isfinite(s.target)
        x = independent(s, "timed")
        y = (s.target - s.history[-1]) / 25
        terms[s.person].append(np.c_[x[m], y[m]] / np.sqrt(count[s.person] * m.sum()))
    return {p: np.vstack(terms[p]) for p in ids}


def solve(terms, exclude=None):
    parts = [block for k, block in terms.items() if k != exclude]
    a = np.vstack(parts + [np.c_[np.eye(21) * np.sqrt(len(parts) * L), np.zeros(21)]])
    return np.linalg.lstsq(a[:, :-1], a[:, -1], rcond=None)[0]


def compare(v, readouts, reference, report):
    by = {}
    q = 0
    worst = 0.0
    for j, e in enumerate(v.episodes):
        w = readouts[e.person] if isinstance(readouts, dict) else readouts
        for mode in v.designs:
            x = independent(e, mode)
            np.testing.assert_allclose(x, v.designs[mode][j], rtol=0, atol=5e-12)
            y = e.history[-1] + 25 * x @ w
            worst = max(worst, float(np.max(np.abs(y - v.pred[mode][j]))))
            by.setdefault(mode, []).append(y)
            q += len(y)
        if j % 13 == 0:
            np.testing.assert_array_equal(
                e.design(), replace(e, target=np.full(24, 300)).design()
            )
    if worst > 1e-9:
        raise ValueError("Prediction mismatch")
    pred = {k: np.array(y) for k, y in by.items()}
    pred["persistence"] = np.broadcast_to(v.baseline, v.target.shape)

    def check(mask, entry):
        choose = np.isfinite(v.target) & mask
        idx = np.where(choose.any(1))[0]
        if not len(idx):
            assert entry["starts"] == 0
            return
        groups = np.unique(v.person[idx])
        assert (len(idx), len(groups), choose.sum()) == (
            entry["starts"],
            entry["people"],
            entry["bins"],
        )

        def people(x):
            value = np.nanmean(np.where(choose, x, np.nan)[idx], axis=1)
            return np.array([np.mean(value[v.person[idx] == p]) for p in groups])

        err = {k: people(abs(p - v.target)) for k, p in pred.items()}
        for k, r in err.items():
            assert abs(r.mean() - entry["mae"][k]) < 6e-8
            if k != reference:
                row = entry["reference_minus"][k]
                delta = err[reference] - r
                assert abs(delta.mean() - row["mae"]) < 6e-8
                if "improved" in row:
                    assert (delta < 0).sum() == row["improved"]
                assert (
                    abs(
                        people(abs(pred[reference] - pred[k])).mean()
                        - row["path_shift"]
                    )
                    < 6e-8
                )

    if "merged" in by:
        check(True, report["sequence"])
        for j, r in enumerate(report["quarters"]):
            check(np.arange(24) // 6 == j, r)
        check(
            np.array(
                [min(x.at for x in e.items if x.at >= 5) >= 60 for e in v.episodes]
            )[:, None],
            report["second_60_or_more"],
        )
        check(
            np.array(
                [
                    max(
                        sum(x.grams[0] for x in e.items if int(x.at / 5) == j)
                        for j in range(1, 12)
                    )
                    >= 10
                    for e in v.episodes
                ]
            )[:, None],
            report["later_ten"],
        )
    elif "reported" in by:
        check(True, report["duration"]["all"])
        check(
            np.array([e.quiet for e in v.episodes])[:, None],
            report["duration"]["quiet"],
        )
    else:
        check(True, report["single"])
    return q, worst


def bootstrap(terms, rows, external, entry):
    """Draw indices directly, subtract every copy of the held-out participant."""
    rng = np.random.default_rng(52602 if external else 52601)

    def draws(n):
        return np.stack(
            [np.bincount(v, minlength=n) for v in rng.choice(n, size=(5000, n))]
        )

    stats = np.stack([x.T @ x for x in terms.values()])
    a = draws(len(terms))
    cross = np.einsum("ri,ijk->rjk", a, stats)
    ids = sorted({e.person for e in rows})
    if not external:
        assert list(terms) == ids
    b = draws(len(ids)) if external else a
    total = np.zeros(len(a))
    for j, key in enumerate(ids):
        nz = b[:, j] > 0
        h = cross[nz].copy()
        if not external:
            h -= b[nz, j, None, None] * stats[j]
        copies = len(terms) if external else len(terms) - b[nz, j, None, None]
        f = np.linalg.cholesky(h[:, :-1, :-1] + (L * copies) * np.eye(21))
        w = np.linalg.solve(f.swapaxes(1, 2), np.linalg.solve(f, h[:, :-1, -1:]))[
            ..., 0
        ]
        sample = [r for r in rows if r.person == key]
        err = np.zeros(len(w))
        for r in sample:
            ok = np.isfinite(r.target)
            y = r.target[ok] - r.history[-1]

            def calc(mode, r=r, ok=ok, y=y, w=w):
                z = independent(r, mode)[ok]
                return abs(25 * z @ w.T - y[:, None]).mean(0)

            err += calc("timed") - calc("merged")
        total[nz] += b[nz, j] * err / len(sample)
    np.testing.assert_allclose(
        np.percentile(total / len(ids), [2.5, 97.5]),
        entry["percentile95"],
        rtol=0,
        atol=6e-8,
    )


def verify(brno, duke):
    result = json.loads(d.RESULTS.read_text())
    brno = d.load(brno, "brno")
    terms = matrices(brno.single)
    training = score.fit.training(brno.single)
    full = solve(terms)
    np.testing.assert_allclose(
        full, score.checked_readout(training), atol=1e-11, rtol=0
    )
    held = {p: solve(terms, p) for p in terms}
    for k, independent_weights in held.items():
        np.testing.assert_allclose(
            independent_weights, training.held_out(k), atol=1e-11, rtol=0
        )
    for site in ("brno", "duke"):
        external = site == "duke"
        data = d.load(duke, site) if external else brno
        report = result[site]
        readout = full if external else held
        cases = [
            (data.single, ("timed", "none"), "timed"),
            (data.sequence, score.m.MODES, "timed"),
        ]
        if external:
            cases.append((data.durations, score.m.SPEED, "reported"))
        for episodes, options, primary in cases:
            values = score.Evaluation.make(episodes, options, training, external)
            q, top = compare(values, readout, primary, report)
            print(site, len(episodes), "forecasts", q, "max abs", top, flush=True)
        bootstrap(terms, data.sequence, external, report["timed_minus_merged"])
        print(site, "5000 refit intervals verified", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("duke", type=Path)
    args = parser.parse_args()
    verify(args.brno, args.duke)
