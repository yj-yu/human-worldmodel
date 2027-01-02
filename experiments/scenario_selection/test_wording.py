# SPDX-License-Identifier: MIT
"""Independent checks on small joint laws and controlled text profiles."""

from __future__ import annotations

import itertools
import json
from pathlib import Path

import numpy as np
from scipy.optimize import linprog

import note_selection as ns
import stability


def optimal_joint_disagreement(loss, budget):
    """Use the full product space, without the common-case reduction."""
    m, n = loss.shape
    cells = np.array(list(itertools.product(range(n), repeat=m)))
    obj = (np.ptp(cells, axis=1) > 0).astype(float)
    costs = loss[np.arange(m), cells].T
    result = linprog(
        obj,
        A_ub=costs,
        b_ub=np.full(m, budget),
        A_eq=np.ones((1, len(cells))),
        b_eq=[1],
        method="highs-ipm",
    )
    assert result.success
    return result.fun


def dual_value(loss, weights, fields):
    """Fit one lower affine envelope of a convex mixture of the losses."""
    m, n = loss.shape
    features = np.column_stack([np.ones(n), fields])
    objective = np.r_[np.zeros(m), -weights @ features]
    rows = np.column_stack([-loss.T, features])
    result = linprog(
        objective,
        A_ub=rows,
        b_ub=np.zeros(n),
        A_eq=np.array([[1.0] * m + [0.0] * features.shape[1]]),
        b_eq=[1],
        bounds=[(0, None)] * m + [(None, None)] * features.shape[1],
        method="highs-ipm",
    )
    assert result.success
    return -result.fun


def joint_checks():
    rng = np.random.default_rng(2104812)
    trials = 0
    for m in (2, 3):
        for n in range(1, 7):
            for mode in (
                "flat",
                "ties",
                "shared",
                "independent",
                "opposed",
                "one_alive",
            ):
                a = rng.uniform(0.1, 2, size=(m, n))
                if mode == "flat":
                    a[:] = 0
                if mode == "ties":
                    a = np.rint(2 * a)
                if mode == "shared":
                    a[:, 0] = 0
                if mode == "opposed":
                    a[np.arange(m), np.arange(m) % n] = 0
                if mode == "one_alive":
                    a[1:] = 0
                a -= a.min(axis=1, keepdims=True)
                p = rng.dirichlet(np.ones(n))
                fields = np.empty((n, 0))
                q, c, e = stability.constrained(a, p, fields)
                assert e < 1e-7 and q.min() >= 0
                assert abs(dual_value(a, p, fields) - c) < 2e-7
                if m == 2:
                    r = stability.common_pair(a)
                    assert (r > 0).sum() <= 2
                    assert np.isclose(r.sum(), 1) and r.min() >= 0
                    assert abs((a @ r).max() - c) < 2e-7
                for b in (0, c / 5, c / 2, c, c * 1.05, 1.0):
                    target = stability.minimum_disagreement(c, b)
                    got = optimal_joint_disagreement(a, b)
                    assert abs(target - got) < 2e-7, (m, n, mode, c, b, got)
                    trials += 1
    return trials


def test_joint():
    assert joint_checks() == 432


def test_preserving():
    rng = np.random.default_rng(790911)
    for trial in range(72):
        m = 1 + trial % 4
        n = int(rng.integers(3, 14))
        p = rng.dirichlet(np.ones(n))
        a = rng.uniform(size=(m, n))
        h = rng.integers(2, size=(n, 3))
        h = np.column_stack([h, h[:, 0], np.ones(n)])
        q, c, e = stability.constrained(a, p, h)
        assert e < 1e-7 and c <= (a @ p).max() + 1e-8
        assert np.allclose(q @ h, p @ h, atol=1e-8, rtol=0)
        assert abs(dual_value(a, p, h) - c) < 2e-7
        # A binary agreement score is affine in the displayed bits.
        frac = p @ h
        raw = (h * (1 - frac) + (1 - h) * frac).mean(axis=1)
        raw -= raw.min()
        if raw.max() > 0:
            normalized = raw / (p @ raw)
            _, value, _ = stability.constrained(normalized[None, :], p, h)
            assert abs(value - 1) < 1e-7
    # Neither loss is affine, but their mean is constant on the support.
    p = np.full(4, 0.25)
    a = np.array([[0.0, 2, 2, 0], [2.0, 0, 0, 2]])
    h = ns.PROFILES[:4, :2]
    assert stability.constrained(a[:1], p, h)[1] < 1e-9
    assert stability.constrained(a[1:], p, h)[1] < 1e-9
    assert abs(stability.constrained(a, p, h)[1] - 1) < 1e-9
    # A single non-additive loss can improve without any marginal change.
    b = np.vstack([a[0], a[0]])
    assert stability.constrained(b, p, h)[1] < 1e-9
    assert (
        abs(stability.constrained(b, p, np.column_stack([h, h.prod(axis=1)]))[1] - 1)
        < 1e-9
    )


def test_profiles():
    rng = np.random.default_rng(183912)
    assert np.array_equal(ns.PROFILES @ ns.BITS, np.arange(ns.N))
    bank = rng.integers(19, size=(47, 17))
    bank[0] = np.array([0] * 17)
    p = ns.distribution(bank)
    assert np.array_equal(p * 17, np.eye(ns.N)[bank].sum(axis=1))
    for kernel in (
        ns.kernel(rng.normal(size=(ns.N, 11))),
        np.ones((ns.N, ns.N)),
        np.eye(ns.N),
        1 - abs(ns.PROFILES[:, None] - ns.PROFILES).mean(axis=2),
    ):
        choice, regret = ns.select(p, kernel)
        for i, s in enumerate(bank):
            values = kernel[s[:, None], s].mean(axis=1)
            kept = s[values >= values.max() - 1e-12]
            assert np.allclose(choice[i], np.bincount(kept, minlength=ns.N) / len(kept))
            assert np.allclose(regret[i, s], values.max() - values, rtol=0, atol=2e-12)
    for item in (np.array([-1]), np.array([[256]]), np.zeros((1, 2))):
        with np.testing.assert_raises(ValueError):
            ns.distribution(item)
    for bad in ([[0, -1], [1, 0]], [[1], [np.inf]], [[0, 0]]):
        with np.testing.assert_raises(ValueError):
            stability.common_pair(bad)
    with np.testing.assert_raises(ValueError):
        stability.minimum_disagreement(-0.1, 0)
    with np.testing.assert_raises(ValueError):
        stability.constrained([[1, 0]], [1, 0], np.ones((2, 1)))
    # The two losses cross at probability 3/4 on the first case.
    assert np.allclose(stability.common_pair([[0, 3], [1, 0]]), [0.75, 0.25])
    assert np.allclose(
        stability.minimum_disagreement([0, 0.75, 0.75], [0, 0.375, 1]), [0, 0.5, 0]
    )
    fields = np.array([[0, 0], [1, 1]])
    _, cost, _ = stability.constrained([[0, 3], [1, 0]], [0.5, 0.5], fields)
    assert np.isclose(cost, 1.5)


def check_controls(folder):
    """The full forms collapse to nine trigram vectors indexed by count."""
    forms = ns.read_notes(folder)
    for name, text in forms.items():
        counts = ns.trigrams(text)
        if "_full_" in name:
            total = ns.PROFILES.sum(axis=1)
            assert np.array_equal(
                counts, counts[0] + total[:, None] * (counts[1] - counts[0])
            )
            assert len(np.unique(counts, axis=0)) == 9
        else:
            assert len(np.unique(counts, axis=0)) == 256


def test_reports():
    results = Path(__file__).parent / "report"
    common = None
    for m in ("e5", "mini", "ham", "char", "full"):
        r = json.loads((results / f"wording-{m}.json").read_bytes())
        assert r["model"] == m and r["notes"] == ns.NOTES
        if m == "full":
            quantized = json.loads((results / "wording-e5.json").read_bytes())
            assert r["quantized_vectors"] == quantized["vectors"]
            assert r["quantized_vectors"] != r["vectors"]
        assert tuple(r["order"]) == ns.FIELDS
        for seed in ("731421", "4753802"):
            d = r[seed]
            assert d["n"] == 6051 and d["sites"] == 143
            assert d["checks"]["largest_residual"] < 1e-7
            if seed == "731421":
                if common is None:
                    common = d["pooled"]["bank"]
                assert common == d["pooled"]["bank"]
            mean = {k: v["mean"] for k, v in d["statistics"].items()}
            assert (
                mean["common.mixture.cost"] <= mean["common.deterministic.cost"] + 1e-8
            )
            assert mean["common.mixture.cost"] <= mean["common.preserve.cost"] + 1e-8
            assert mean["extended.separate"] <= mean["common.preserve.cost"] + 1e-8
            assert (
                mean["common.preserve.cost"]
                <= mean["extended.pairs"] + 1e-8
                <= 1 + 2e-8
            )
            assert abs(mean["common.preserve.shift"]) < 1e-7
            assert abs(mean["common.preserve.score"] - mean["bank.score"]) < 1e-7
            assert (
                abs(mean["common.disagreement.0"] + mean["common.common_maximizer"] - 1)
                < 1e-7
            )
            assert mean["common.disagreement.100"] < 1e-7
            assert (
                mean["language.full_forward.fields"]
                <= mean["language.full_forward.tv"] + 1e-8
            )
            if m == "ham":
                assert mean["language.full_forward.tv"] == 0
                assert mean["common.mixture.cost"] == 0
                assert mean["common.preserve.cost"] == 1
            if m in ("mini", "e5", "full"):
                assert mean["en_full_forward.tied"] == mean["ko_full_forward.tied"] == 0
                assert (
                    abs(
                        mean["common.disagreement.0"] - mean["language.full_forward.tv"]
                    )
                    < 1e-7
                )
        win = r["balanced"]["winners"]
        if m == "char":
            a, b = [win[lang + "_full_forward"] for lang in ("en", "ko")]
            four = np.flatnonzero(ns.PROFILES.sum(axis=1) == 4)
            assert a == b and a["n"] == 70 and a["selected"] == four.tolist()


def check_synthetic(model, folder):
    """Reproduce the 256-code example without loading a clinical record."""
    import wording_study as ws

    r = json.loads(
        (Path(__file__).parent / "report" / f"wording-{model}.json").read_bytes()
    )
    matrices, digest = ns.matrices(model, folder)
    if digest != r["vectors"]:
        raise ValueError("Embedding digest mismatch. Check Node, weights and backend.")
    b = ws.balanced(matrices)
    expected = r["balanced"]
    for k, v in b["winners"].items():
        want = expected["winners"][k]
        assert v["selected"] == want["selected"] and v["n"] == want["n"]
        assert abs(v["field_shift"] - want["field_shift"]) < 1e-8
    for k, val in b["costs"].items():
        assert abs(val - expected["costs"][k]) < 1e-8
    assert abs(b["pairs_cost"] - expected["pairs_cost"]) < 1e-8
    first = [b["winners"][lang + "_full_forward"] for lang in ("en", "ko")]
    print(
        "  uniform bank",
        model,
        [w["selected"] if w["n"] == 1 else w["n"] for w in first],
    )
