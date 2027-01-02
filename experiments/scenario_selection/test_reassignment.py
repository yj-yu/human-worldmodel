# SPDX-License-Identifier: MIT
"""Enumerate every assignment and independently check clustered resampling."""

import json
from itertools import permutations
from pathlib import Path

import numpy as np

import reassignment


def test_reassignment():
    rng = np.random.default_rng(84042)
    for cat in (False, True):
        for m in (1, 2, 4, 5):
            if cat:
                q = rng.dirichlet(np.ones(3), m)
                r = np.eye(3)[rng.integers(3, size=m)]
            else:
                q = rng.random((m, 3))
                r = rng.integers(2, size=(m, 3))
            matched = []
            errors = []
            for order in permutations(range(m)):
                h = q[list(order)]
                if cat:
                    matched.append(h[np.arange(m), r.argmax(axis=1)].mean())
                    errors.append(((h - r) ** 2).sum(axis=1).mean() / 2)
                else:
                    matched.append(np.where(r == 1, h, 1 - h).mean())
                    errors.append(((h - r) ** 2).mean())
            out = reassignment.analyze(
                {"bank": q, "constant": np.repeat(q[:1], m, axis=0)},
                r,
                categorical=cat,
                seed=945,
                repeats=17,
            )
            np.testing.assert_allclose(
                out["bank"]["assigned"]["mean"], matched[0], atol=1e-14
            )
            np.testing.assert_allclose(
                out["bank"]["permuted"]["mean"], np.mean(matched), atol=1e-14
            )
            np.testing.assert_allclose(
                out["bank"]["excess"]["mean"], np.mean(errors) - errors[0], atol=1e-14
            )
            np.testing.assert_allclose(
                list(out["constant"]["excess"].values()), 0, atol=1e-14
            )
    for q, r, cat in (
        ([0.9, 0.5], [1, 0], True),
        ([np.nan], [1], False),
        ([], [], False),
        ([1.3], [0.2], False),
    ):
        with np.testing.assert_raises(ValueError):
            reassignment.expected(q, r, categorical=cat)


def test_intervals():
    # Unequal group sizes. Rebuild the sample and enumerate all pairings
    # of rows rather than resampling group totals.
    rng = np.random.default_rng(8241)
    q = rng.random((8, 4))
    bank = rng.random((8, 4))
    r = rng.integers(2, size=(8, 4))
    a = np.array([3, 1, 0, 2, 1, 1, 2, 2])
    for groups in (a, None):
        labels = np.arange(len(q)) if groups is None else groups
        u = np.unique(labels)
        stats = reassignment.analyze(
            {"bank": bank, "other": q}, r, groups=groups, seed=6433, repeats=215
        )

        def advantage(v, idx):
            all_matches = np.where(
                r[idx, None, :], v[idx][None, :, :], 1 - v[idx][None, :, :]
            ).mean(axis=2)
            return np.diag(all_matches).mean() - all_matches.mean()

        def diff(idx):
            return advantage(q, idx) - advantage(bank, idx)

        vals = []
        for sample in np.random.default_rng(6433).choice(u, (215, len(u))):
            idx = np.concatenate([np.where(labels == i)[0] for i in sample])
            vals.append(diff(idx))
        expected = [diff(np.arange(len(r))), *np.quantile(vals, [0.025, 0.975])]
        for k, v in zip(("mean", "low", "high"), expected, strict=True):
            np.testing.assert_allclose(
                stats["other"]["excess_vs_bank"][k], v, atol=1e-14
            )


def test_report():
    report = json.loads((Path(__file__).parent / "report" / "heldout.json").read_text())
    for s, cat in [
        (report["stroke"], False),
        (report["stroke_secondary"], False),
        (report["support"]["ridge"], True),
        (report["support"]["tree"], True),
    ]:
        for method, stats in reassignment.from_report(s, categorical=cat).items():
            for metric, estimate in stats.items():
                value = s["reassignment"][method][metric]["mean"]
                # Saved margins and means are rounded to eleven decimal places.
                np.testing.assert_allclose(estimate, value, atol=2e-10, rtol=0)
    ref = report["support_constant"]
    q = report["support"]["ridge"]["pooled"]["observed"]
    assert ref["agreement"] == q[ref["diagnosis"]]
