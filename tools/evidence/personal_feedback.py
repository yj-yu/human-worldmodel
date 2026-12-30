"""Chronological local error learning on a frozen pair of sensor paths.

See PERSONAL_FEEDBACK_PLAN.md. No external participant contributes to global
parameters. Every update is independent for each recording, lead and signal.
"""

from __future__ import annotations

from bisect import insort
from dataclasses import dataclass
from statistics import NormalDist

import numpy as np

if __package__:
    from . import calibration_study as study
else:
    import calibration_study as study

data, c, metrics = study.data, study.c, study.metrics
replay = data.stream.replay
Paths = metrics.Paths
PLAN = "bfed198e3c2e14343e40be531052e020710bba73"
LEADS = (30, 60, 120)
COLUMNS = np.array(LEADS) // c.STEP - 1


def neutral():
    """Half-normal pseudo-observations. Their nearest-rank 90th percentile is one."""
    dist = NormalDist()
    quantiles = [dist.inv_cdf(0.5 + 0.5 * (i + 0.5) / 48) for i in range(48)]
    return tuple(q / quantiles[43] for q in quantiles)


PRIOR = neutral()


def scales(issue, arrival, scores):
    """Admit a historical error at its delivery time, including ties.

    The score at j always refers to the center as issued at j. It is
    never recomputed with the learner's later state.
    """
    if not np.all(np.diff(issue) > 0) or np.any(arrival <= issue):
        raise ValueError("Check delivery and issue order")
    if np.isinf(scores).any() or (scores < 0).any():
        raise ValueError("Expected a nonnegative ratio or a missing label")
    valid = np.flatnonzero(np.isfinite(scores))
    earlier = valid[np.argsort(arrival[valid], kind="stable")]
    n = np.searchsorted(arrival[earlier], issue, side="right")
    q = list(PRIOR)
    factors = np.empty(len(issue))
    first = 0
    for i, end in enumerate(n):
        while first < end:
            insort(q, scores[earlier[first]])
            first += 1
        factors[i] = q[(9 * len(q) - 1) // 10]
    return np.clip(factors, 0.5, 2)


@dataclass(frozen=True)
class Timeline:
    panel: data.Panel
    origins: np.ndarray
    delivery: np.ndarray
    session: np.ndarray

    def __len__(self):
        return len(self.origins)


def timeline(sessions, delayed=False):
    """Apply the same availability cut to recent values and day summaries."""
    groups = []
    for n, session in enumerate(sessions):
        arrival = session.arrival(delayed)
        origins, fresh, _ = replay.issue(session, arrival)
        if not len(origins):
            continue
        elapsed = origins - session.start
        offsets = elapsed[:, None] + np.arange(-c.DAY, 0)
        index = np.maximum(offsets, 0)
        known = (offsets >= 0) & (arrival[index] <= origins[:, None])
        history = np.where(known[..., None], session.series[index], np.nan)
        np.testing.assert_array_equal(history[:, -c.RECENT :], fresh)
        time = origins[:, None] + np.arange(-c.RECENT, c.HORIZON)
        angle = (time % 288) * (2 * np.pi / 288)
        logs = np.zeros((*time.shape, 16), np.float32)
        logs[:, :, 0] = np.sin(angle)
        logs[:, :, 1] = np.cos(angle)
        end = elapsed[:, None] + np.arange(c.HORIZON)
        j = end.clip(max=len(session.series) - 1)
        # A missing outcome beyond the recording has no update event.
        delivery = np.where(end == j, arrival[j], session.end + c.HORIZON + 1)
        valid = (end == j) & (delivery <= session.end)
        targets = np.where(valid[..., None], session.series[j], np.nan)
        if not np.all(delivery > origins[:, None]):
            raise ValueError("Outcome was available before issue")
        groups.append(
            (
                np.full(len(origins), session.person),
                elapsed,
                history,
                logs,
                targets,
                origins,
                delivery,
                np.full(len(origins), n),
            )
        )
    if not groups:
        raise ValueError("No eligible origins")
    arrays = [np.concatenate(rows) for rows in zip(*groups, strict=True)]
    return Timeline(data.Panel(*arrays[:5]), *arrays[5:])


def select_leads(path):
    return Paths(*(x[:, COLUMNS] for x in (path.point, path.left, path.right)))


def estimates(panel, net, base):
    """Only the measured prefix, masked diary and issue clock enter each GRU."""
    x = np.concatenate(
        [panel.logs, data.m.sensors(panel.history[:, -c.RECENT :])], axis=-1
    )
    baseline = data.m.predict(base, x)
    ones = np.ones_like(baseline)
    personal = study.forecast(net, panel.history, panel.logs, check=True)
    return {"gru": Paths(baseline, ones, ones), "personal": personal}


def fit_scales(panel, net, base):
    return study.factors(panel, estimates(panel, net, base))


def paths(line, net, base, widths):
    curves = estimates(line.panel, net, base)
    return {k: select_leads(p.scaled(widths[k])) for k, p in curves.items()}


def update(line, raw):
    """Replay independent learners. Scores for each lead use earlier labels of that lead."""
    x = replay.context(line.origins, line.panel.history[:, -c.RECENT :], raw.point)
    y = line.panel.targets[:, COLUMNS]
    residual = np.clip((y - raw.point) / c.SCALE, -2, 2)
    count = np.zeros_like(raw.point, dtype=int)
    learned = np.empty_like(raw.point)
    fixed_width = np.empty_like(learned)
    learned_width = np.empty_like(learned)
    for session in np.unique(line.session):
        rows = np.flatnonzero(line.session == session)
        issue = line.origins[rows]
        for j, lead in enumerate(COLUMNS):
            time = line.delivery[rows, lead]
            for k in range(2):
                ix = (rows, j, k)
                count[ix], _, correction = replay.history_solution(
                    issue, time, x[ix], residual[ix]
                )
                learned[ix] = raw.point[ix] + correction * c.SCALE[k]
                for center, width in (
                    (raw.point, fixed_width),
                    (learned, learned_width),
                ):
                    diff = y[ix] - center[ix]
                    ratio = np.abs(diff) / np.where(
                        diff < 0, raw.left[ix], raw.right[ix]
                    )
                    width[ix] = scales(issue, time, ratio)
    adjusted = Paths(learned, raw.left, raw.right)
    return {
        "frozen": raw,
        "center": adjusted,
        "width": raw.scaled(fixed_width),
        "adapt": adjusted.scaled(learned_width),
    }, count


def arms(line, raw):
    count = None
    output = {}
    for name, curve in raw.items():
        choices, n = update(line, curve)
        if count is not None:
            np.testing.assert_array_equal(n, count)
        count = n
        output.update({name + "_" + key: value for key, value in choices.items()})
    return output, count
