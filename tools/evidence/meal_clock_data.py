"""Create matched forecasters on the common sensor channels of two studies."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import wrist_followup as f
else:
    import wrist_followup as f

HERE = Path(__file__).resolve().parent
PLAN = "7ef04f8c515aeb4b43d386ef7f66a9d022a809e5"
d, m = f.d, f.m
N = 12
STEPS = np.arange(1, N + 1)[None, :]


def brno(folder):
    parts = []

    def add(pid, start, signals, exo):
        x = np.full((len(signals), 4), np.nan, dtype=np.float32)
        x[:, :2] = signals
        meals = exo[:, [2, 3, 4, 5, 12, 13]]
        parts.append(d.windows(pid, len(parts), start, x, meals))

    d.grids.brno(d.files.outside(folder), on_session=add)
    if (
        len(parts) != 60
        or len({int(item.person[0]) for item in parts if len(item)}) != 56
    ):
        raise ValueError("Unexpected Brno sessions")
    return d.join(parts)


def select(w):
    """At every 15 min boundary, select on the common channels only."""
    past = np.isfinite(w.state[:, :N, :2]).all(axis=(1, 2))
    target = np.isfinite(w.state[:, N:, 0]).all(axis=1)
    starts = (w.logs[:, N : N + 6, 0] > 0).any(axis=1)
    v = w.take(past & target & starts)
    if not len(v) or not np.all(v.logs[:, :, 4] == 1):
        raise ValueError("Expected available diaries")
    v.state[:, :, 2:] = np.nan
    return v


@dataclass(frozen=True)
class Examples:
    person: np.ndarray
    first: np.ndarray
    single: np.ndarray
    known: np.ndarray
    glucose: np.ndarray
    last: np.ndarray
    empty: np.ndarray
    full: np.ndarray
    unknown: np.ndarray

    @property
    def elapsed(self):
        return STEPS - self.first[:, None] + 1

    @property
    def valid(self):
        return self.elapsed > 0

    @property
    def change(self):
        return self.full - self.empty

    def validate(self):
        size = len(self.person)
        if (
            not size
            or self.first.shape != (size,)
            or not np.isin(self.first, np.arange(1, 7)).all()
        ):
            raise ValueError("First meal index")
        for values in [self.glucose, self.last, self.empty, self.full, self.unknown]:
            if values.shape != (size, N) or not np.isfinite(values).all():
                raise ValueError("Unusable forecast")
        if np.any(self.change[~self.valid] != 0):
            raise ValueError("Change before the announced bin")

    def coverage(self):
        return {
            "people": len(np.unique(self.person)),
            "origins": len(self.person),
            "steps": int(self.valid.sum()),
            "single": int(self.single.sum()),
            "known": int(self.known.sum()),
            "first_bins": np.bincount(self.first, minlength=7)[1:].tolist(),
        }


def make(root, study, source=None):
    """Duke uses held-person models. Brno uses the released all-Duke model."""
    if study == "duke":
        w = d.load(root, "duke")
    elif study == "brno":
        w = brno(source)
    else:
        raise ValueError("Study")
    q = select(w)
    diary = q.logs[:, N:]
    starts = diary[:, :, 0] == 1
    first = np.argmax(starts, axis=1) + 1
    known = (diary[:, :, 5] == 1).all(axis=1)
    meta = json.loads((HERE / "wrist_fits.json").read_bytes())
    if (
        m.digest(meta)
        != json.loads((HERE / "wrist_results.json").read_bytes())["weights"]
    ):
        raise ValueError("Changed fit")
    policy = {"glucose": True, "gap": False, "diary": True, "skin": "off"}

    def predict(mode):
        data = d.Windows(
            q.person, q.session, q.state[:, :N], f.log_policy(q.logs, mode)
        )
        y, _ = f.forward(data, root, meta, study, policy, 0)
        return y

    out = Examples(
        q.person,
        first,
        starts.sum(axis=1) == 1,
        known,
        q.state[:, N:, 0].astype(float),
        np.repeat(q.state[:, N - 1 : N, 0].astype(float), N, axis=1),
        predict("empty"),
        predict("full"),
        predict("past"),
    )
    out.validate()
    return out
