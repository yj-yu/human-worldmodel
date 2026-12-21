"""Recalculate the primary comparison with separate inputs, moments and updates."""

from __future__ import annotations

import json

import numpy as np

if __package__:
    from . import dose_check as clock
else:
    import dose_check as clock


def forward(rows, ensemble, lag):
    x = clock.independent(rows, lag, lag, False)
    # Erase the diary after presenting the nutrients once. Match the
    # original meal clock even when the two-hour window has advanced.
    at = 24 - lag
    keep = {2, 3, 4, 5, 12, 13}
    for k in range(2, 16):
        x[:, at + (k in keep) :, k] = 0
    preds = [clock.model.numpy_predict(w, x) for w in ensemble]
    return np.mean(preds, axis=0)


def independent_law(ids, errors):
    n, dim = errors.shape
    participants, counts = np.unique(ids, return_counts=True)
    weights = np.empty(n, dtype=float)
    for k, c in zip(participants, counts, strict=True):
        weights[ids == k] = 1 / (len(participants) * c)
    norm = np.array([20.0, 15.0] * 24)
    r = errors / norm
    ok = np.isfinite(r)
    center = np.array(
        [
            np.average(col[mask], weights=weights[mask])
            for col, mask in zip(r.T, ok.T, strict=True)
        ]
    )
    size = np.array([weights[mask].sum() for mask in ok.T])
    cov = np.zeros((dim, dim))
    for i in range(n):
        dev = np.where(ok[i], r[i] - center, 0)
        cov += weights[i] * np.outer(dev, dev)
    cov /= np.sqrt(np.outer(size, size))
    cov[~np.eye(dim, dtype=bool)] *= 0.9
    cov += np.eye(dim) * 1.0e-6
    # Restore native units before the scalar updates below.
    return center * norm, cov * np.outer(norm, norm)


def sequential(center, cov, early):
    """Apply one scalar reading at a time in reverse order."""
    mu = center.copy()
    c = cov.copy()
    for i in np.flatnonzero(np.isfinite(early))[::-1]:
        innovation = early[i] - mu[i]
        gain = c[:, i] / c[i, i]
        mu += gain * innovation
        c -= np.outer(gain, c[i])
    at = [22, 23, 46, 47]
    return mu[at], np.sqrt(c.diagonal()[at])


def verify(sessions, folder, output, report):
    rows = [(s, t) for s in sessions for t in clock.eligible(s)]
    ids = np.array([s.foods.person for s, t in rows])
    if len(ids) != 3074 or len(np.unique(ids)) != 56:
        raise ValueError("Unexpected independent meal count")
    y = np.stack([s.readings[t : t + 24] for s, t in rows]).reshape(-1, 48)
    primary = []
    worst = 0.0
    for i in range(7):
        fit = json.loads((folder / f"fit-{i}.json").read_bytes())
        ensemble, _ = clock.train.restore(fit)
        cal = np.flatnonzero(ids % 7 == (i + 1) % 7)
        evaluation = np.flatnonzero(ids % 7 == i)
        x = forward([rows[j] for j in cal], ensemble, 0).reshape(-1, 48)
        center, cov = independent_law(ids[cal], y[cal] - x)
        test = [rows[j] for j in evaluation]
        base = forward(test, ensemble, 0).reshape(-1, 48)
        rerun = forward(test, ensemble, 6)[:, [5, 17]].reshape(-1, 4)
        residuals = y[evaluation, :12] - base[:, :12]
        mu, width = map(
            np.stack, zip(*(sequential(center, cov, r) for r in residuals), strict=True)
        )
        updated = base[:, [22, 23, 46, 47]] + mu
        for reference, actual in [
            (rerun, output.paths["rerun"]),
            (updated, output.paths["both"]),
            (width, output.spreads["both"]),
        ]:
            worst = max(
                worst, np.max(np.abs(reference - actual[evaluation].reshape(-1, 4)))
            )
        truth = y[evaluation, 22]
        error = np.abs(updated[:, 0] - truth) - np.abs(rerun[:, 0] - truth)
        for k in np.unique(ids[evaluation]):
            primary.append((k, error[ids[evaluation] == k].mean()))
    if worst > 1e-4:
        raise ArithmeticError("Independent trajectory mismatch")
    values = np.array([v for _, v in sorted(primary)])
    draws = np.random.default_rng(20261221).choice(values, size=(10000, len(values)))
    lo, hi = np.quantile(draws.mean(1), [0.025, 0.975])
    expected = report["conditioned_minus"]["rerun"]
    target = np.array(
        [expected[k][0, 0] for k in ("mean", "lower", "upper", "lower_count")]
    )
    discrepancy = np.abs(target - [values.mean(), lo, hi, (values < 0).sum()]).max()
    if discrepancy > 1e-4:
        raise ArithmeticError("Independent participant comparison mismatch")
    return {
        "comparisons": len(rows) * 12,
        "max_difference": worst,
        "primary_max_difference": discrepancy,
    }
