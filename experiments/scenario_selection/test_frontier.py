"""Independent checks of the per-bank total variation constraint."""

import numpy as np

import frontier


def linear_program(p, labels, eps):
    """Minimize over all candidate probabilities and absolute category shifts."""
    from scipy.optimize import linprog

    k = len(p)
    group = (labels[None, :] == np.unique(labels)[:, None]).astype(float)
    q = group.mean(axis=1)
    m = len(q)
    a = np.block([[group, -np.eye(m)], [-group, -np.eye(m)]])
    limit = np.r_[np.zeros(k), np.ones(m)][None, :]
    solution = linprog(
        np.r_[(p - p.mean()) ** 2, np.zeros(m)],
        A_ub=np.vstack([a, limit]),
        b_ub=np.r_[q, -q, 2 * eps],
        A_eq=np.r_[np.ones(k), np.zeros(m)][None, :],
        b_eq=[1],
        bounds=(0, None),
        method="highs",
    )
    if not solution.success:
        raise RuntimeError(solution.message)
    return solution.fun


def test_frontier():
    rng = np.random.default_rng(405)
    eps = np.array([0, 0.03, 1 / 3, 0.75, 1])
    for k in (1, 2, 3, 5, 9, 16, 32):
        p = rng.random((6, k))
        p[0] = 0.5
        p[1] = np.round(p[1], 1)
        p[2] = np.arange(k) % 2
        g = rng.integers(-3, 4, (6, k))
        g[3] = 12000000000
        g[4] = np.arange(k)
        mse = frontier.minimum(p, g, eps)
        assert np.max(np.diff(mse, axis=1)) < 1e-12
        assert np.min(np.diff(mse, axis=1) / np.diff(eps)) <= 1e-12
        assert np.min(np.diff(np.diff(mse, axis=1) / np.diff(eps), axis=1)) >= -1e-12
        assert abs(mse[4, 0] - np.var(p[4])) < 1e-12
        assert abs(mse[3, 0] - mse[3, -1]) < 1e-12
        for j, t in enumerate(eps):
            w = frontier.weights(p, g, t)
            assert np.min(w) >= 0
            assert np.max(abs(w.sum(axis=1) - 1)) < 1e-12
            diff = (p - p.mean(axis=1, keepdims=True)) ** 2
            assert np.max(abs(mse[:, j] - (w * diff).sum(axis=1))) < 1e-12
            for wi, gi in zip(w, g, strict=True):
                tv = (
                    sum(
                        abs(wi[gi == level].sum() - np.mean(gi == level))
                        for level in np.unique(gi)
                    )
                    / 2
                )
                assert tv <= t + 1e-12
    # Risks 0.1, 0.5, 0.9. The binary finding occurs in both outer cases.
    opt = frontier.minimum([[0.1, 0.5, 0.9]], [[1, 0, 1]], [0, 1 / 3, 2 / 3, 1])
    assert np.max(abs(opt - np.array([2, 1, 0, 0]) * 0.16 / 3)) < 1e-12


def test_independent_program():
    rng = np.random.default_rng(831)
    eps = [0, 0.07, 0.23, 0.53, 1]
    for k in (1, 2, 3, 5, 11, 19):
        p = rng.random((5, k))
        g = rng.integers(0, k + 1, (5, k))
        p[1] = np.round(p[1], 1)
        p[2] = 0.38
        g[3] = 1
        v = frontier.minimum(p, g, eps)
        for i in range(len(p)):
            for j, t in enumerate(eps):
                ref = linear_program(p[i], g[i], t)
                assert abs(v[i, j] - ref) < 1e-10


def test_invalid():
    for p, g, eps in [
        ([[0]], [[1]], [1.1]),
        ([[0]], [[1]], [-0.1]),
        ([[0]], [[1]], [np.nan]),
        ([[np.inf]], [[0]], [0]),
        ([[0.4]], [[0.5]], [0]),
        ([[0]], [[1, 2]], [0]),
        ([[]], [[]], [0]),
    ]:
        try:
            frontier.minimum(p, g, eps)
        except ValueError:
            continue
        raise AssertionError("Invalid inputs accepted")


def test_moments():
    import moments

    rng = np.random.default_rng(991)
    for k in [1, 2, 5, 31, 80]:
        p = rng.random(k)
        tags = rng.integers(0, 4, k)
        codes = np.column_stack([tags == j for j in range(4)])
        res = moments.moment_bounds(p, codes)
        exact = frontier.minimum(p[None, :], tags[None, :])[0, 0]
        assert abs(res["lower"] - exact) < 1e-9
        assert abs(res["objective"] - exact) < 1e-9
        full = moments.moment_bounds(p, np.eye(k))
        assert abs(full["lower"] - p.var()) < 1e-9


if __name__ == "__main__":
    test_frontier()
    test_invalid()
    test_independent_program()
    test_moments()
    print("Matched 150 independent linear programs")
