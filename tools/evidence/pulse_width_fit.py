"""Disjoint scale training and a second reading request at +45 minutes."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import condition_fit as frozen
    from . import pulse_width_model as model
else:
    import condition_fit as frozen
    import pulse_width_model as model

m = frozen.m
H = 24
BASE = "original"
LATE = ("extra_pair", "extra_pulse")


@dataclass(frozen=True)
class Estimate:
    center: np.ndarray
    half: np.ndarray


def predict(curve, first, early):
    mu, sd = m.endpoints(curve, first, early)
    return Estimate(mu, m.Z * sd)


def late(curve, first, early, extra):
    """Only admit the pair ending +45, with no intervening pair."""
    if (
        first.shape != (len(first), 24, 2)
        or early.shape != (len(first), 6, 2)
        or extra.shape != (len(first), 2)
    ):
        raise ValueError("Unexpected reading request")
    if np.isinf(early).any() or np.isinf(extra).any():
        raise ValueError("Invalid reading")
    idx = (m.LEADS[:, None] * 2 + np.arange(2)).ravel()
    mu = np.empty((len(first), 4))
    var = np.empty_like(mu)
    values = np.concatenate([early.astype(float), extra[:, None]], axis=1)
    errors = ((values - first[:, [0, 1, 2, 3, 4, 5, 8]]) / m.SCALE).reshape(
        len(first), 14
    )
    eligible = np.r_[0:12, 16, 17]
    masks, groups = np.unique(np.isfinite(errors), axis=0, return_inverse=True)
    for k, mask in enumerate(masks):
        use = groups == k
        at = eligible[mask]
        gain = curve.gain(at)[idx]
        mu[use] = curve.mean[idx] + (errors[use][:, mask] - curve.mean[at]) @ gain.T
        var[use] = curve.cov.diagonal()[idx] - (gain * curve.cov[np.ix_(idx, at)]).sum(
            -1
        )
    if not (np.isfinite(var) & (var > 0)).all():
        raise ArithmeticError("Invalid updated variance")
    center = first[:, m.LEADS]
    return Estimate(
        center + mu.reshape(center.shape) * m.SCALE,
        m.Z * np.sqrt(var.reshape(center.shape)) * m.SCALE,
    )


def factors(w, first, policy):
    history = model.summary(w.readings[:, H - 1 : H + 6], first[:, 5])
    return model.matrix(history, model.movement(w.logs, policy))


def calibrate(w, first, policy):
    """Each calibration label was forecast by a law trained without
    this person. No evaluation person is present in these windows.
    """
    people = np.unique(w.people)
    if len(people) != 8:
        raise ValueError("Expected eight calibration participants")
    rel = np.full((len(first), 2, 2), np.nan)
    for hold in people:
        use = w.people == hold
        fit = m.fit(w.people[~use], w.future[~use], first[~use])[0]
        estimate = predict(fit, first[use], w.future[use, :6])
        rel[use] = (
            model.Z
            * np.abs(w.future[use][:, m.LEADS] - estimate.center)
            / estimate.half
        )
    if not np.isfinite(rel).all():
        raise ArithmeticError("Unmatched calibration labels")
    return model.Training(w.people.copy(), factors(w, first, policy), rel)


def apply(w, first, curve, params, policy):
    """No scored outcomes read from w. Keep the late forecasts separate."""
    x = factors(w, first, policy)
    past = w.future[:, :6]
    estimate = predict(curve, first, past)
    result = {BASE: estimate}
    for k, cols in model.columns(policy).items():
        half = model.width(params[k], x, cols, estimate.half)
        result[k] = Estimate(estimate.center, half)
    extra = w.future[:, 8].astype(float)
    result[LATE[0]] = late(curve, first, past, extra)
    extra[:, 0] = np.nan
    result[LATE[1]] = late(curve, first, past, extra)
    return result


def combine(n, parts):
    if not parts:
        raise ValueError("Empty partition")
    seen = np.zeros(n, int)
    shape = (n, 2, 2)
    out = {k: Estimate(np.empty(shape), np.empty(shape)) for k in parts[0][1]}
    for mask, block in parts:
        seen[mask] += 1
        if set(block) != set(out):
            raise ValueError("Unmatched methods")
        for k, est in block.items():
            out[k].center[mask] = est.center
            out[k].half[mask] = est.half
    if not (seen == 1).all():
        raise ValueError("Missing or repeated test case")
    for key, est in out.items():
        if not (np.isfinite(est.center) & np.isfinite(est.half) & (est.half > 0)).all():
            raise ValueError("Invalid estimates")
        if key not in LATE and not np.array_equal(est.center, out[BASE].center):
            raise ValueError("Changed center")
    return out


@dataclass(frozen=True)
class Transfer:
    curve: m.Curve
    params: dict


def initial(w, ensemble, policy):
    return frozen.dose.model.predict(
        ensemble, frozen.inputs(w, "first", policy)
    ).astype(float)


def brno(index, folder, signature, policy, verify):
    w = index.windows
    n = len(w.people)
    once = np.zeros(n, int)
    pool = np.empty_like(w.future, dtype=float)
    cases = []
    inner = []
    checks = []
    for test, net in frozen.dose.folds(index, "brno", folder, signature):
        cal = frozen.partition(w.people, test)
        wa, wb = w.subset(cal), w.subset(test)
        if np.intersect1d(wa.people, wb.people).size:
            raise ValueError("Test person in calibration data")
        once[cal] += 1
        pool[cal] = initial(wa, net, policy)
        curve = m.fit(wa.people, wa.future, pool[cal])[0]
        train = calibrate(wa, pool[cal], policy)
        params = train.models(policy)
        early = initial(wb, net, policy)
        outputs = apply(wb, early, curve, params, policy)
        checks.append(
            verify(wa, pool[cal], train, params, wb, early, curve, outputs, policy)
        )
        cases.append((test, outputs))
        inner.append(train)
    if not (once == 1).all() or len(cases) != 7:
        raise ValueError("Calibration membership")
    train = model.Training(
        *(
            np.concatenate([getattr(a, name) for a in inner])
            for name in ("people", "features", "relative")
        )
    )
    if len(np.unique(train.people)) != 56 or not np.array_equal(
        np.sort(train.people), np.sort(w.people)
    ):
        raise ValueError("Pooled calibration identity mismatch")
    pooled = Transfer(m.fit(w.people, w.future, pool)[0], train.models(policy))
    return combine(n, cases), pooled, checks


def duke(index, folder, signature, policy, transfer):
    w = index.windows
    parts = []
    for test, net in frozen.dose.folds(index, "duke", folder, signature):
        forecast = initial(w, net, policy)
        parts.append(
            (test, apply(w, forecast, transfer.curve, transfer.params, policy))
        )
    return combine(len(w.people), parts)
