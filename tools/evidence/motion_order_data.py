"""Equal-duration movement plans, following MOTION_ORDER_PROTOCOL.md.

All target samples are separate from the arrays sent to the predictors.
Individual data stay in memory on the machine running the analysis.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import rollout_hupa as watch
    from . import stream_data as stream
else:
    import rollout_hupa as watch
    import stream_data as stream

HISTORY = 24
HORIZON = 12
SPAN = HISTORY + HORIZON
FUTURE = slice(HISTORY, SPAN)
ARMS = ("clock", "reverse", "spread", "still")


@dataclass(frozen=True)
class Hours:
    person: np.ndarray
    minute: np.ndarray
    previous: np.ndarray
    target: np.ndarray
    delivered: np.ndarray
    motion: np.ndarray
    supplied: np.ndarray

    def __len__(self):
        return len(self.person)

    def subset(self, index):
        return Hours(*(getattr(self, k)[index] for k in self.__dataclass_fields__))

    @property
    def quiet(self):
        return ~(self.motion[:, HISTORY - 3 : HISTORY] > 0).any(axis=(1, 2))

    def paths(self):
        actual = self.motion[:, FUTURE].copy()
        reverse = actual[:, ::-1].copy()
        uniform = np.broadcast_to(actual.mean(axis=1, keepdims=True), actual.shape)
        return dict(
            zip(ARMS, (actual, reverse, uniform, np.zeros_like(actual)), strict=True)
        )


def timing_criteria(motion):
    a = motion[:, FUTURE, :5]
    total = a.sum(axis=(1, 2))
    return (
        ("duration", (total >= 2 - 1e-6) & (total <= 10 + 1e-6)),
        ("displaced", np.abs(a - a[:, ::-1]).sum(axis=(1, 2)) >= 4 - 1e-6),
    )


def exposures(ids, minute, logs, pairs, steps=None, *, broad=False):
    """One whole-hour window. Select using time, actions and availability only."""
    pairs = np.array(pairs[:, :SPAN], dtype=float, copy=True)
    logged = np.asarray(logs[:, :SPAN], dtype=float)
    motion = logged[:, :, 6:12].copy()
    known = np.stack(
        (logged[:, :, 12] * logged[:, :, 13], logged[:, :, 14] * logged[:, :, 15]),
        axis=2,
    )
    usable = np.ones(len(ids), dtype=bool)
    if steps is not None:
        # The external site has no diet, glucose or sleep input in this test.
        pairs[:, :, 0] = np.nan
        usable = np.isfinite(steps[:, :SPAN]).all(axis=1)
        known[:, :, 0] = 0
        known[:, :, 1] = 1
        motion.fill(0)
        motion[:, :, 0] = steps[:, :SPAN] >= 300
    a = motion[:, FUTURE, :5]
    if broad:
        criteria = (
            ("recentOrPlanned", (motion[:, HISTORY - 2 :, :5] > 0).any(axis=(1, 2))),
        )
    else:
        criteria = timing_criteria(motion)
    valid = np.isfinite(pairs[:, :, 1])
    keep = np.ones(len(ids), dtype=bool)
    counts = {"candidate": len(ids)}
    for key, ok in (
        ("clock", minute % 60 == 0),
        (
            "pulseHistory",
            valid[:, HISTORY - 1] & (valid[:, :HISTORY].sum(axis=1) >= 18),
        ),
        ("pulseFuture", valid[:, FUTURE].all(axis=1)),
        ("available", usable),
        ("awake", ~(motion[:, FUTURE, 5] > 0).any(axis=1)),
        ("oneAtATime", (a.sum(axis=2) <= 1 + 1e-6).all(axis=1)),
        *criteria,
    ):
        keep &= ok
        counts[key] = int(keep.sum())
    # Uniform 15 min input. A portion scheduled just before issue continues.
    starts = logged[keep, :, 3:6] * known[keep, :, 0, None] * stream.d.DOSE / 3
    delivered = starts.copy()
    delivered[:, 1:] += starts[:, :-1]
    delivered[:, 2:] += starts[:, :-2]
    windows = Hours(
        ids[keep],
        minute[keep],
        pairs[keep, :HISTORY],
        pairs[keep, FUTURE, 1],
        delivered,
        motion[keep],
        known[keep],
    )
    counts["people"] = len(np.unique(windows.person))
    return windows, counts


def brno(sessions, *, broad=False):
    # Do not inherit paired glucose eligibility from the earlier study.
    subjects = []
    minutes = []
    diaries = []
    signals = []
    for ss in sessions:
        at = np.arange(HISTORY, len(ss.series) - HORIZON + 1)
        at = at[(ss.start + at) % HORIZON == 0]
        ix = at[:, None] + np.arange(-HISTORY, HORIZON)
        subjects.append(np.full(len(ix), ss.person))
        minutes.append((ss.start + at) % 288 * 5)
        diaries.append(ss.diary[ix])
        signals.append(ss.series[ix])
    return exposures(
        *(np.concatenate(v) for v in (subjects, minutes, diaries, signals)), broad=broad
    )


def hupa(source, *, broad=False):
    people, logs, signals, steps, _ = watch.load(source)
    # Use the stored sine/cosine pair at the first bin of the forecast.
    angle = np.arctan2(logs[:, HISTORY, 0].astype(float), logs[:, HISTORY, 1])
    minute = np.rint(angle * 288 / (2 * np.pi)).astype(int) % 288 * 5
    return exposures(people, minute, logs, signals, steps, broad=broad)
