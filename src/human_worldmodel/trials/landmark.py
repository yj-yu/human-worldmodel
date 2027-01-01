"""Person-disjoint evaluation of serial HbA1c forecasts, in percentage points.

Fit only on first-period observations. The second period reverses the
assigned sequence. No inferred individual treatment effects. Only
laboratory values, the protocol and the inputs named below are predictors.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

COLUMNS = (
    "constant",
    "program",
    "start",
    "age",
    "female",
    "bmi",
    "bmi_missing",
    "duration",
    "midpoint",
    "adherence",
    "diet",
    "exercise",
)
FEATURES = {
    "start_fit": (0, 1, 2),
    "entry": tuple(range(8)),
    "two_labs": (0, 1, 2, 8),
    "update": tuple(range(9)),
    "context": tuple(range(12)),
}
PENALTY = 12.0
MISS_BMI = 33.8  # Fixed enrollment median, kg/m².


@dataclass(frozen=True, repr=False)
class Period:
    start: np.ndarray
    mid: np.ndarray
    program: np.ndarray
    design: np.ndarray

    @property
    def available(self):
        return np.isfinite(self.start) & np.isfinite(self.mid)


def _vector(x, name, n=None, flag=False, missing=False):
    v = np.asarray(x)
    if v.ndim != 1 or not len(v) or (n is not None and len(v) != n):
        raise ValueError(f"Invalid {name} dimensions")
    if flag:
        if v.dtype.kind != "b":
            raise ValueError(f"Expected boolean {name}")
        return v
    if (
        v.dtype.kind not in "ifu"
        or np.isinf(v).any()
        or (not missing and np.isnan(v).any())
    ):
        raise ValueError(f"Invalid {name} measurements")
    return v.astype(float)


def labs(y, n=None):
    h = _vector(y, "HbA1c", n, missing=True)
    return np.where((h >= 3) & (h <= 20), h, np.nan)


def period(x, year):
    if type(year) is not int or year not in (1, 2):
        raise ValueError("Expected year 1 or 2")
    elapsed = year - 1
    a = _vector(x["first"], "first", flag=True)
    n = len(a)
    start = labs(x[f"h{12 * elapsed}"], n)
    mid = labs(x[f"h{12 * elapsed + 6}"], n)
    program = a if not elapsed else ~a
    bmi = _vector(x["bmi"], "bmi", n, missing=True)
    female = _vector(x["female"], "female", n, flag=True)
    x = {
        name: _vector(x[name], name, n)
        for name in ("age", "duration", "adherence", "diet", "exercise")
    }
    design = np.column_stack(
        [
            np.ones(n),
            program,
            start - 9,
            (x["age"] + elapsed - 55) / 10,
            female,
            (np.where(np.isnan(bmi), MISS_BMI, bmi) - MISS_BMI) / 5,
            np.isnan(bmi),
            (x["duration"] + elapsed - 10) / 5,
            mid - 9,
            (x["adherence"] - 80) / 20,
            (x["diet"] - 3) / 2,
            (x["exercise"] - 3) / 2,
        ]
    )
    return Period(start, mid, program, design)


def fit_needed(first, end):
    return first.available & np.isfinite(end)


def _inputs(first, end, test, model):
    if model not in FEATURES:
        raise ValueError("Unknown design")
    n = len(first.start)
    if len(test.start) != n:
        raise ValueError("Unaligned visits")
    y = labs(end, n)
    train = fit_needed(first, y)
    ids = FEATURES[model]
    w = np.where(train, y, 0.0)
    x = np.where(train[:, None], first.design[:, ids], 0.0)
    t = test.design[:, ids]
    out = np.where(np.isfinite(t), t, 0.0)
    ridge = np.diag([0.0, 0.0] + [PENALTY] * (len(ids) - 2))
    return train, x, w, out, ridge


def _predict(inputs, weights):
    """Weighted fits with *every* copy of the held-out person deleted.

    Weights are bootstrap frequencies. Apply Sherman-Morrison to remove
    the whole contribution w_i x_i x_i' and w_i x_i y_i at once. This
    also works when testing at new covariates t_i in the following year.
    """
    train, x, y, t, penalty = inputs
    w = np.asarray(weights)
    if (
        w.ndim != 2
        or w.shape[1] != len(y)
        or w.dtype.kind not in "biuf"
        or not np.isfinite(w).all()
        or np.any(w < 0)
    ):
        raise ValueError("Expected nonnegative participant weights")
    for program in (0, 1):
        if np.any(np.sum(w[:, train & (x[:, 1] == program)] > 0, axis=1) < 2):
            raise ValueError("Insufficient distinct first-year donors")
    xtw = x.T[None, :, :] * w[:, None, :]
    inv_times = np.linalg.solve(xtw @ x + penalty, xtw)
    beta = inv_times @ y
    leverage = np.sum(x.T * inv_times, axis=1)
    cross = np.sum(t.T * inv_times, axis=1)
    if (leverage >= 1 - 1.0e-10).any():
        raise ValueError("Singular deletion")
    return beta @ t.T - cross * (y - beta @ x.T) / (1 - leverage)


def leave_person_out(first, end, test, model, weights=None):
    """Rows are resamples, columns are test participants, in the original order."""
    data = _inputs(first, end, test, model)
    if weights is None:
        weights = np.ones((1, len(first.start)))
    out = _predict(data, weights)
    return np.where(test.available, out, np.nan)


def _common(first, end, test):
    """Transfer mean first-period changes among donors on the current program."""
    y = labs(end, len(first.start))
    keep = fit_needed(first, y)
    sums = np.zeros(len(y))
    for arm in (False, True):
        train = keep & (first.program == arm)
        if train.sum() < 2:
            raise ValueError("Insufficient donors")
        d = np.where(train, y - first.start, 0.0)
        shift = (d.sum() - d) / (train.sum() - train)
        sums[test.program == arm] = shift[test.program == arm]
    return test.start + sums


def forecasts(first, end, test):
    """One prediction for every person, with gaps preserved.

    Evaluate the main models only with both readings. The fallback
    starts with the entry prediction and uses the update when possible.
    The fallback does not use an imputed intermediate lab in the fit.
    """
    out = {
        "start": test.start.copy(),
        "latest": test.mid.copy(),
        "arm_change": _common(first, end, test),
    }
    out.update({key: leave_person_out(first, end, test, key)[0] for key in FEATURES})
    only_entry = _inputs(first, end, test, "entry")
    entry = _predict(only_entry, np.ones((1, len(end))))[0]
    entry = np.where(np.isfinite(test.start), entry, np.nan)
    out["entry_available"] = entry
    out["fallback"] = np.where(test.available, out["update"], entry)
    return out


def radius(first, end):
    """Nested prediction residuals give a descriptive 90th-percentile radius.

    For person i, omit i entirely and then predict each remaining donor
    j using a fit that also omits j. All residuals are from year one.
    Exchangeability across periods and assignment histories is unverified.
    """
    data = _inputs(first, end, first, "update")
    eligible = data[0]
    y = data[2]
    n = len(y)
    if n > 2000:
        raise ValueError("Too many participants for the nested audit")
    result = np.empty(n)
    for start in range(0, n, 32):
        idx = np.arange(start, min(start + 32, n))
        weights = np.ones((len(idx), n))
        weights[np.arange(len(idx)), idx] = 0
        good = eligible & (weights > 0)
        errors = np.where(good, np.abs(_predict(data, weights) - y), np.inf)
        k = np.ceil(0.90 * (good.sum(axis=1) + 1)).astype(int)
        if (k > good.sum(axis=1)).any():
            raise ValueError("Insufficient calibration data")
        result[idx] = np.sort(errors, axis=1)[np.arange(len(idx)), k - 1]
    return result


def illustration_fit(first, end):
    """First-period full fit for later illustrations with synthetic inputs only."""
    result = {}
    for key in FEATURES:
        train, z, y, _, d = _inputs(first, end, first, key)
        if min(train[first.program].sum(), train[~first.program].sum()) < 2:
            raise ValueError("Insufficient study participants")
        result[key] = np.linalg.solve(z.T @ z + d, z.T @ y)
    return result
