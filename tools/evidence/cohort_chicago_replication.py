"""Independent replication of HbA1c rows in Gerber et al., Table 2.

This is an outcome analysis for comparison to a publication. It must
not feed any subgroup, participant or arm-level predictive model.
See cohort_chicago_metrics.py for the separately frozen prediction test.
"""

from __future__ import annotations

import numpy as np

from . import cohort_chicago_source as src
from .cohort_chicago_metrics import r


def _design(rows, years):
    # Match the released R model's current treatment code at each
    # visit. It reverses at month 12, unlike the enrollment sequence.
    rows = [row for row in rows if int(row["year"]) in years]
    y = np.array([src._numeric(row["percent_a1c"]) for row in rows])
    mask = np.isfinite(y)
    data = [row for row, m in zip(rows, mask, strict=True) if m]
    _, subject = np.unique([v["study_id"] for v in data], return_inverse=True)

    def numeric(k):
        return np.array([float(v[k]) for v in data])

    columns = [np.ones(len(data)), numeric("treatment"), numeric("time")]
    means = [1.0, 0.0, 0.5]
    for k in ("site", "gender", "ethnic", "insurance_group"):
        codes = np.array([v[k] for v in data])
        levels = np.unique(codes)
        columns.extend([codes == cat for cat in levels[1:]])
        means.extend([1.0 / len(levels)] * (len(levels) - 1))
    columns.append(numeric("age"))
    means.append(columns[-1].mean())
    if len(years) > 1:
        columns.append(numeric("year"))
        means.append(1.5)
    return np.column_stack(columns), y[mask], subject.reshape(-1), np.array(means)


def _search(f, lo, hi):
    # Bounded golden-section search of the profiled restricted likelihood.
    ratio = (np.sqrt(5.0) - 1) / 2
    a, b = hi - ratio * (hi - lo), lo + ratio * (hi - lo)
    va, vb = f(a), f(b)
    for _ in range(62):
        if va < vb:
            hi, b, vb = b, a, va
            a = hi - ratio * (hi - lo)
            va = f(a)
        else:
            lo, a, va = a, b, vb
            b = lo + ratio * (hi - lo)
            vb = f(b)
    return (hi + lo) / 2


def reml(x, y, idx):
    """Compound-symmetry REML with a single marginal correlation.

    A participant random intercept plus compound-symmetric noise is
    compound-symmetric again. Only the combined covariance is needed.
    """
    n, p = x.shape
    if (
        n <= p
        or y.shape != (n,)
        or idx.shape != (n,)
        or not np.isfinite(x).all()
        or not np.isfinite(y).all()
    ):
        raise ValueError("Invalid mixed-model input")
    _, grp, k = np.unique(idx, return_counts=True, return_inverse=True)
    if k.max() < 2:
        raise ValueError("No repeated observations")
    xy = np.column_stack([x, y])
    summ = np.zeros((len(k), p + 1))
    np.add.at(summ, grp.reshape(-1), xy)
    gram = xy.T @ xy

    def profile(rho, *, fit=False):
        denom = 1 + (k - 1) * rho
        info = (gram - summ.T @ ((rho / denom)[:, None] * summ)) / (1 - rho)
        mat = info[:-1, :-1]
        beta = np.linalg.solve(mat, info[:-1, -1])
        sigma2 = (info[-1, -1] - info[-1, :-1] @ beta) / (n - p)
        if sigma2 <= 0:
            raise ValueError("Degenerate mixed-model variance")
        if fit:
            return beta, sigma2 * np.linalg.inv(mat)
        det = (k - 1).sum() * np.log1p(-rho) + np.log(denom).sum()
        return det + np.linalg.slogdet(mat)[1] + (n - p) * np.log(sigma2)

    rho = _search(profile, -1.0 / (k.max() - 1) + 1.0e-5, 1 - 1.0e-5)
    return (*profile(rho, fit=True), rho)


def replicate(visits):
    rows = list(src._rows(visits, src.VISITS))
    result = {}
    for name, years in [("year1", (1,)), ("year2", (2,)), ("pooled", (1, 2))]:
        x, y, idx, mean = _design(rows, years)
        beta, cov, rho = reml(x, y, idx)
        means = []
        for state in (1, 0):
            mean[1] = state
            means.append([r(mean @ beta), r(np.sqrt(mean @ cov @ mean))])
        result[name] = {
            "n": len(np.unique(idx)),
            "measurements": len(y),
            "rho": r(rho),
            "means_se": means,
            "program_minus_usual": r(beta[1]),
        }
    return result
