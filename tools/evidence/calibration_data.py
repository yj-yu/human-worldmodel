"""Construct past-only histories for the paired calibration experiment.

Use the existing validated public-data readers. Source data, grids and fold
predictions belong in a private work directory outside the repository.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np

from human_worldmodel.learning import sensor_calibration as c

if __package__:
    from . import stream_data as stream
else:
    import stream_data as stream

d, m, train = stream.d, stream.m, stream.base
PLAN = "312d4f85f2023cecd6721779a8780dfac907b00e"
MODES = ("blind", "past", "plan", "future")
SOURCE = (
    "Lucie Saclova, Andrea Nemcova, Tobias Goldschmidt, Martin Kralik, Daniela Chlibkova, "
    "Lukas Smital, Radovan Smisek and Jaromir Hubalek, Brno University of Technology "
    "Continuous Glycaemia, ECG, Activity and Food Intake Database (BUT CGM) v1.0.0, "
    "PhysioNet, doi:10.13026/hv8f-3w60, CC BY 4.0 (creativecommons.org/licenses/by/4.0/)"
)
HERE = Path(__file__).resolve().parent


@dataclass(frozen=True)
class Panel:
    people: np.ndarray
    elapsed: np.ndarray
    history: np.ndarray
    logs: np.ndarray
    targets: np.ndarray

    def take(self, mask):
        return Panel(*(a[mask] for a in vars(self).values()))

    def __len__(self):
        return len(self.people)

    @property
    def trainable(self):
        return np.isfinite(self.targets[:, np.subtract(d.ENDPOINTS, 1)]).all(
            axis=(1, 2)
        )


def panel(sessions):
    index = stream.locations(sessions, False)
    history = np.full((len(index), c.DAY, 2), np.nan, dtype=np.float32)
    for j, s in enumerate(sessions):
        keep = index.session == j
        # Pad on the left. Negative indices must never wrap to a later sample.
        t = index.step[keep, None] + np.arange(-c.DAY, 0)
        history[keep] = np.where(
            (t >= 0)[..., None], s.series[np.maximum(t, 0)], np.nan
        )
    return Panel(
        index.people,
        index.step,
        history,
        stream.gather(sessions, index, -c.RECENT, c.HORIZON, diary=True),
        stream.gather(sessions, index, 0, c.HORIZON),
    )


def brno(folder: Path):
    sessions, windows = stream.load(folder)
    data = panel(sessions)
    good = data.trainable
    assert np.array_equal(data.people[good], windows.people)
    assert np.array_equal(data.targets[good], windows.future, equal_nan=True)
    return data


def mask(mode, no_movement=False):
    """Same availability for comparator and candidate, including known bits."""
    if mode not in MODES:
        raise ValueError("Unknown log policy")
    policy = "H" if mode in ("blind", "past") else "F"
    values = m.policy(policy, missing=no_movement)[:, :16]
    if mode in ("blind", "future"):
        values[: c.RECENT, 2:] = 0
    return values


def groups(ids):
    people, index, counts = np.unique(ids, return_inverse=True, return_counts=True)
    if not len(people):
        raise ValueError("No eligible people")
    return 1 / (counts[index] * len(people))
