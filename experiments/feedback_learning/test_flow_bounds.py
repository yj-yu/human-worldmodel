# SPDX-License-Identifier: MIT
"""Independent checks of the measurement guard. No participants are loaded."""

import numpy as np
from scipy.integrate import quad
from scipy.optimize import linprog

import flow_bounds as fb
import flow_fit as ff


def test_minimum_tolerance():
    rng = np.random.default_rng(247)
    box = fb.Bounds(0.77, 1.02)
    r = rng.uniform(0.01, 1, (35, 12))
    y = rng.uniform(0, 1, (35, 12))
    best = fb.best_absolute(r, y, box)
    delta = fb.tolerance(r, y, box)
    for a, b, c, d in zip(r, y, best, delta, strict=True):
        # Independent L-infinity program, two decision variables.
        m = np.r_[a, -a]
        opt = linprog(
            [0, 1],
            A_ub=np.column_stack((m, -np.ones(len(m)))),
            b_ub=np.r_[b, -b],
            bounds=[(0.77, 1.02), (0, None)],
        )
        assert opt.success
        np.testing.assert_allclose(opt.fun, d, rtol=0, atol=1e-10)
        candidates = np.r_[0.77, 1.02, box.clip(b / a)]
        all_error = abs(candidates[:, None] * a - b).mean(1)
        np.testing.assert_allclose(abs(c * a - b).mean(), all_error.min(), atol=1e-12)
    np.testing.assert_allclose(fb.tolerance(r, 0.9 * r, box), 0, atol=1e-13)
    np.testing.assert_allclose(
        fb.worst_width(np.array([0.1, 0.4, 0.8]), 0.03, box), [0.25, 0.15, 0.075]
    )


def test_stress_integral():
    box = fb.Bounds(0.77, 1.18)
    for observed in (0.21, 0.48, 0.55, 0.61, 0.83):
        for target in (0.025, 0.288, 0.33, 0.385, 0.62):
            sd = 0.12
            base = 1.09
            move = 0.75
            raw = 0.5
            r = 0.32
            value = fb.expected_abs(observed, raw, sd, base, move, [r], [target], box)[
                0
            ]

            def f(
                x,
                base=base,
                move=move,
                observed=observed,
                sd=sd,
                raw=raw,
                r=r,
                target=target,
            ):
                update = base + move * (box.clip((observed + sd * x) / raw) - base)
                return (
                    abs(update * r - target) * np.exp(-0.5 * x * x) / np.sqrt(2 * np.pi)
                )

            cuts = [
                (c * raw - observed) / sd
                for c in (box.low, box.high, base + (target / r - base) / move)
            ]
            expected = quad(f, -12, 12, points=cuts, epsabs=1e-13, epsrel=1e-12)[0]
            np.testing.assert_allclose(value, expected, rtol=0, atol=1e-10)


def test_ledger_and_abstention():
    theta = np.zeros(14)
    theta[[0, 2, 4, 7, 11, 13]] = [0.1, -0.3, 0.2, 0.1, -0.1, -0.25]
    box = fb.limits(theta)
    rows = ff.verify(theta, box)
    assert max(rows["discrepancy"]) < 1e-9
    assert np.all(rows["high"]["appeared"][:, -1] > rows["low"]["appeared"][:, -1])
    rate = rows["original"]["rate"][:, ff.TIMES]
    fold = ff.Fold(theta, box, 1.0, rate, rate, {}, {})
    assert ff.choose([(fold, rate)] * 5) == ff.Rule(0, "maximum")
    learn = ff.choose([(fold, 0.8 * rate)] * 5)
    assert learn.move == 1 and learn.clock == "maximum"
    assert learn.loss(fold, 0.8 * rate, 0) < 1e-12
    assert ff.Rule(0, "maximum").loss(fold, rate, 0.5) == 0
    np.testing.assert_allclose(learn.proposal(fold, np.zeros(3)), box.low)
