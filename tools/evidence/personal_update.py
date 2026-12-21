"""Matched personalized corrections for forecast paths from frozen models.

Each call sees one segment and the actual predictions made at each origin.
No other segment, diary or target stream is used. Online learner design
is from REPLAY_PROTOCOL.md. PERSONAL_PROTOCOL.md sets the comparison.
"""

from __future__ import annotations

import numpy as np

if __package__:
    from . import rollout_replay as learning
else:
    import rollout_replay as learning

PLAN = "d2844d2c8e157b44e8fbeb5a9bc19c4fd47ce54e"
BASES = ("fixed", "window", "summary", "stream")
RULES = ("raw", "offset", "linear")
LEADS = learning.data.STEPS
SCALE = learning.data.SCALE


def name(base, method):
    if base not in BASES or method not in RULES:
        raise ValueError("Unknown predictor or correction")
    return base + "_" + method


def update(session, times, predictions):
    """Only dated observation errors can change later offsets and weights."""
    offers, recent, _ = learning.issue(session, session.arrival(False))
    if not len(offers) or not np.array_equal(times, offers):
        raise ValueError("Issue eligibility changed")
    if (
        predictions.shape != (len(times), LEADS, 2)
        or not np.isfinite(predictions).all()
    ):
        raise ValueError("Unexpected forecasts")
    base = predictions.astype(float, copy=False)
    features = learning.context(times, recent, base)
    outcome_time = times[:, None] + np.arange(1, LEADS + 1)
    observed = np.full(base.shape, np.nan)
    available = outcome_time <= session.end
    observed[available] = session.series[outcome_time[available] - session.start - 1]
    residual = np.clip((observed - base) / SCALE, -2, 2)
    counts = np.empty(base.shape, dtype=int)
    offset = np.empty_like(base)
    linear = np.empty_like(base)
    for h in range(LEADS):
        for k in range(2):
            a = (slice(None), h, k)
            counts[a], offset[a], linear[a] = learning.history_solution(
                times, outcome_time[:, h], features[a], residual[a]
            )
    frozen = counts == 0
    if np.any(offset[frozen]) or np.any(linear[frozen]):
        raise ValueError("Learner changed before any target")
    output = {
        "raw": base,
        "offset": base + offset * SCALE,
        "linear": base + linear * SCALE,
    }
    return output, counts


def direct(session, times, base, j):
    """Refit using the raw prefix through times[j] and dense least squares.

    Compute six features and past labels afresh. No use of rolling moments,
    chronological normal equations or later rows. Same-bin arrivals count.
    """
    if j < 0 or j >= len(times):
        raise ValueError("Unknown boundary")
    steps = times[: j + 1] - session.start
    cutoff = steps[-1]
    if steps.min() < 24 or cutoff > len(session.series) or np.any(np.diff(steps) <= 0):
        raise ValueError("Bad time range")
    prefix = np.asarray(session.series[:cutoff], dtype=float)
    forecasts = base[: j + 1].astype(float)
    counts = np.zeros((24, 2), dtype=int)
    offset = forecasts[-1].copy()
    linear = offset.copy()
    for k, center, scale in ((0, 100.0, 20.0), (1, 75.0, 15.0)):
        last = prefix[steps - 1, k]
        avg = np.array([np.nanmean(prefix[t - 24 : t, k]) for t in steps])
        phase = (times[: j + 1] % 288) * np.pi / 144.0
        common = np.column_stack(
            [
                np.ones(len(last)),
                (avg - center) / scale,
                (last - avg) / scale,
                np.zeros(len(last)),
                np.sin(phase),
                np.cos(phase),
            ]
        )
        for lead in range(1, 25):
            cell = (lead - 1, k)
            estimates = forecasts[:, lead - 1, k]
            common[:, 3] = (estimates - last) / scale
            x = np.clip(common, -2.0, 2.0)
            obs = steps + lead
            earlier = np.flatnonzero(obs <= cutoff)
            measured = prefix[obs[earlier] - 1, k]
            valid = np.isfinite(measured)
            rows = earlier[valid]
            counts[cell] = len(rows)
            if not len(rows):
                continue
            z = np.clip((measured[valid] - estimates[rows]) / scale, -2.0, 2.0)
            a = np.vstack([x[rows], np.eye(6) * np.sqrt(32.0)])
            b = np.r_[z, np.zeros(6)]
            beta = np.linalg.lstsq(a, b, rcond=None)[0]
            offset[cell] += scale * np.clip(z.sum() / (len(rows) + 32), -1.0, 1.0)
            linear[cell] += scale * np.clip(x[-1] @ beta, -1.0, 1.0)
    return offset, linear, counts


def verify(session, times, output, counts):
    checked = 0
    maximum = 0.0
    for j in sorted({0, len(times) // 2, len(times) - 1}):
        offset, linear, n = direct(session, times, output["raw"], j)
        np.testing.assert_array_equal(n, counts[j])
        for method, reference in (("offset", offset), ("linear", linear)):
            delta = np.abs(output[method][j] - reference)
            if not np.isfinite(delta).all() or delta.max() > 1e-9:
                raise ValueError("Direct pre-issue fit mismatch")
            checked += delta.size
            maximum = max(maximum, float(delta.max()))
    return checked, maximum


def corrections(sessions, index, paths):
    if set(paths) != set(BASES) or any(
        y.shape != (len(index), LEADS, 2) for y in paths.values()
    ):
        raise ValueError("All four forecast paths required")
    report = {"scalars": 0, "max_error_x1e12": 0.0}
    result = {
        name(key, method): np.empty_like(y, dtype=float)
        for key, y in paths.items()
        for method in RULES
    }
    covered = np.zeros(len(index), bool)
    counts = np.zeros((len(index), LEADS, 2), int)
    for i, session in enumerate(sessions):
        use = index.session == i
        if not use.any():
            continue
        if np.any(index.people[use] != session.person):
            raise ValueError("Session membership changed")
        times = index.step[use] + session.start
        covered[use] = True
        for key in BASES:
            predictions, n = update(session, times, paths[key][use])
            if key == BASES[0]:
                counts[use] = n
            else:
                np.testing.assert_array_equal(n, counts[use])
            size, err = verify(session, times, predictions, n)
            report["scalars"] += size
            report["max_error_x1e12"] = max(report["max_error_x1e12"], err * 1e12)
            for method in RULES:
                result[name(key, method)][use] = predictions[method]
    if not covered.all():
        raise ValueError("Issue outside the cohort")
    return result, counts, report
