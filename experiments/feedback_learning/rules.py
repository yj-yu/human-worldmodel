# SPDX-License-Identifier: MIT
"""Small changes to day-one carry forward, with a feedback decision for each."""

from __future__ import annotations

import numpy as np

import records
from development import diagnostic
from models import project


def lab(name):
    return records.LABS.index(name)


def level_map(training, observed, new):
    """Linear interpolation between robust group centers. No extrapolation."""
    ok = np.isfinite(training) & np.isfinite(observed)
    if np.sum(ok) < 50:
        raise ValueError("Too few measurements")
    x, y = training[ok], observed[ok]
    cuts = np.unique(np.quantile(x, np.arange(1, 20) / 20))
    groups = np.searchsorted(cuts, x, side="left")
    grid = np.asarray(
        [
            (np.median(x[groups == g]), np.median(y[groups == g]))
            for g in np.unique(groups)
        ]
    )
    if np.any(np.diff(grid[:, 0]) <= 0):
        raise ValueError("Check bins")
    return np.where(np.isfinite(new), np.interp(new, grid[:, 0], grid[:, 1]), np.nan)


def levels(train, y, previous, new, current):
    """01. For six assays estimate the next median from A at similar levels."""
    out = current.copy()
    for name in ("Glucose", "K", "Na", "HCO3", "Platelets", "HCT"):
        j = lab(name)
        out[:, j] = level_map(train.get(name), y[:, j], new.get(name))
    return out


def correction(residual, groups, destination):
    """Regularize small groups toward zero. Missing group codes are inactive."""
    delta = np.zeros(len(destination))
    for code in np.unique(groups[np.isfinite(groups)]):
        values = residual[(groups == code) & np.isfinite(residual)]
        n = len(values)
        if n >= 50:
            delta[destination == code] = np.median(values) * n / (n + 50)
    return delta


def drift(h, name):
    """Separate single tests from a replicated stable result."""
    change = h.get(name, "change")
    cuts = (-4.5, -0.5, 0.5, 4.5) if name == "BUN" else (-0.25, -0.05, 0.05, 0.25)
    return np.where(h.get(name, "count") >= 2, np.searchsorted(cuts, change), -1)


def output(h):
    """Roughly covered day only. A summary of charting, not continuous monitoring."""
    w = h.get("Weight")
    valid = (
        (w >= 30)
        & (w <= 300)
        & (h.get("Urine", "count") >= 12)
        & (h.get("Urine", "span") >= 18)
    )
    rate = h.get("Urine", "sum") / (24 * np.where(valid, w, np.nan))
    return np.where(
        np.isfinite(rate), np.searchsorted([0.5, 1.0], rate, side="right"), np.nan
    )


def renal(train, y, previous, new, current):
    """02. Update renal markers for first-day change and recorded urine."""
    out = current.copy()
    for name in ("BUN", "Creatinine"):
        j = lab(name)
        err = y[:, j] - previous[:, j]
        groups = drift(train, name)
        out[:, j] += correction(err, groups, drift(new, name))
        rest = err - correction(err, groups, groups)
        out[:, j] += correction(rest, output(train), output(new))
    return out


def ward(train, y, previous, new, current):
    """03. Adjust persistent offsets in five assays by source ICU category."""
    out = current.copy()
    for name in ("Platelets", "HCT", "BUN", "Na", "Glucose"):
        j = lab(name)
        err = y[:, j] - previous[:, j]
        out[:, j] += correction(err, train.get("ICUType"), new.get("ICUType"))
    return out


def movement(h, name, s):
    z = h.get(name, "delta") / s
    return np.where(np.isfinite(z), np.searchsorted([-1.5, -0.5, 0.5, 1.5], z), np.nan)


def previous_test(train, y, previous, new, current):
    """04. Correct for a large last jump in either direction, when observed."""
    out = current.copy()
    for j, name in enumerate(records.LABS):
        s = np.nanmean(np.abs(y[:, j] - train.get(name)))
        err = y[:, j] - previous[:, j]
        out[:, j] += correction(err, movement(train, name, s), movement(new, name, s))
    return out


def timing(h, name):
    return np.searchsorted([3.0, 9.0, 16.0], h.get(name, "lag"))


def elapsed(train, y, previous, new, current):
    """05. Test the time since charting for every assay."""
    out = current.copy()
    for j, name in enumerate(records.LABS):
        err = y[:, j] - previous[:, j]
        out[:, j] += correction(err, timing(train, name), timing(new, name))
    return out


EDITS = (
    levels,
    renal,
    ward,
    previous_test,
    elapsed,
)


def decide(before, after):
    delta = after["scaled"] - before["scaled"]
    gain = before["loss"] - after["loss"]
    # Tolerate last-bit errors only at the prespecified cutoffs.
    return bool(gain >= 0.0025 - 1e-12 and np.max(delta) <= 0.02 + 1e-12)


def chain(dev, other=None, expected=None):
    """Fit in A. Use B feedback for accept/reject. Never fit on its errors."""
    if len(EDITS) > 5:
        raise ValueError("Edit limit exceeded")
    histories = [dev.train, dev.feedback]
    if other is not None:
        histories.append(other)
    forecasts = [{"last": h.labs()} for h in histories]
    mask = np.isfinite(dev.feedback.labs()) & np.isfinite(dev.observed)
    leader = "last"
    scores = {leader: diagnostic(dev.feedback.labs(), dev.observed, mask, dev.scales)}
    decisions = {}
    for edit in EDITS:
        name = edit.__name__
        if name in forecasts[0]:
            raise ValueError("Repeated edit")
        previous = forecasts[0][leader]
        for h, p in zip(histories, forecasts, strict=True):
            proposed = edit(dev.train, dev.target, previous, h, p[leader])
            if not np.array_equal(np.isfinite(proposed), np.isfinite(h.labs())):
                raise ValueError("Proposal changes eligibility")
            p[name] = project(proposed, h.labs())
        scores[name] = diagnostic(forecasts[1][name], dev.observed, mask, dev.scales)
        ok = decide(scores[leader], scores[name])
        decisions[name] = {"parent": leader, "kept": ok}
        if ok:
            leader = name
    if expected is not None and decisions != expected:
        raise ValueError("Feedback decisions changed")
    for p in forecasts:
        p["rule"] = p[leader]
        del p["last"]
    return forecasts, {"path": decisions, "retained": leader, "scores": scores}
