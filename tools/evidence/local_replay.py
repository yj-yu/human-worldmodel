"""Vectorized chronological replay on the frozen observer's half-hour issues.

Each history ends at the current issue. The target of a past prediction enters a
fit only at its own maturity. Personal traces are process-local.
"""

from __future__ import annotations

import json
from dataclasses import dataclass

import numpy as np

if __package__:
    from . import arrival_forward as network
else:
    import arrival_forward as network

a, s = network.a, network.s
d = s.d
PROTOCOL = "e82f5a51d6ed88a961484f761a4fe3d283f84980"
NAMES = ("fixed", "offset", "context", "action")
SIGNALS = ("glucose", "pulse")
LEADS = (6, 12, 24)


@dataclass(frozen=True)
class Issues:
    # Per recording, times are steps from the first recorded bin.
    person: int
    step: np.ndarray
    clock: np.ndarray
    readings: np.ndarray
    exposure: np.ndarray
    point: np.ndarray
    radius: np.ndarray
    target: np.ndarray


@dataclass(frozen=True)
class History:
    step: np.ndarray
    frozen: np.ndarray
    radius: np.ndarray
    target: np.ndarray
    scale: float
    design: np.ndarray


def exposure(logs):
    """Six bins of delivered amounts require two earlier onset bins."""
    if logs.ndim != 3 or logs.shape[1:] != (8, 16):
        raise ValueError("Need eight preceding diary bins")
    z = a.inputs(logs, "F").astype(float)
    start = z[..., 2:5]
    dose = (start[:, :6] + start[:, 1:7] + start[:, 2:]) / 3
    move = z[:, 2:, 5:10].sum(-1)
    return np.column_stack([dose.sum(1), move.mean(1), z[:, 2:, 10].mean(1)])


def dataset(root, fits, external):
    recordings, _ = s.load(root, external)
    digest = s.stamp(recordings)
    if digest != a.SOURCES[int(external)]:
        raise ValueError("Check input digests")
    manifest = json.loads(network.fit.MANIFEST.read_text())
    if not external and network.fit.describe(recordings, fits) != manifest:
        raise ValueError("Check original training records")
    participants = np.array([r.person for r in recordings])
    seen = np.zeros(len(recordings), int)
    for fold in [7] if external else range(7):
        test = (
            np.arange(len(recordings))
            if external
            else np.flatnonzero(s.m.split(participants, fold)[2])
        )
        seen[test] += 1
        sessions = [recordings[i] for i in test]
        file = network.fit.path(fits, fold)
        if s.digest(file) != manifest["fits"][fold]["sha256"]:
            raise ValueError("Frozen model file mismatch")
        record = json.loads(file.read_text())
        if record["fold"] != fold or record["plan"] != a.PLAN:
            raise ValueError("Wrong plan or fold")
        ensemble = network.models(record["net"])
        states = network.record(ensemble, sessions)
        ix = s.locations(sessions, False)
        # Only future clock coordinates are visible. Retain pending portions
        # from meals already started in states.at(ix).
        future = a.inputs(s.gather(sessions, ix, 0, 24, diary=True), "H")
        outputs = network.project(ensemble, future, states.at(ix))
        select = np.subtract(LEADS, 1)
        base = outputs.mean[:, select]
        radius = outputs.radius[:, select]
        inputs = exposure(s.gather(sessions, ix, -8, 0, diary=True))
        readings = s.gather(sessions, ix, -24, 0).astype(float)
        truth = s.gather(sessions, ix, 0, 24)[:, select, :].astype(float)
        for r, z in enumerate(sessions):
            kept = ix.session == r
            if not kept.any():
                continue
            step = ix.step[kept]
            if not np.array_equal(s.eligible(z, False), step):
                raise ValueError("Eligibility mismatch")
            yield Issues(
                int(z.person),
                step,
                (step + z.start) % s.DAY,
                readings[kept],
                inputs[kept],
                base[kept],
                radius[kept],
                truth[kept],
            )
    if (seen != 1).any():
        raise ValueError("Invalid held-out membership")


def features(stream, j, c):
    center, unit = d.CENTER[c], d.SCALE[c]
    means = np.nanmean(stream.readings[:, :, c], 1)
    last = stream.readings[:, -1, c]
    b = stream.point[:, j, c]
    angle = 2 * np.pi * stream.clock / s.DAY
    x = np.column_stack(
        [
            np.ones(len(last)),
            (means - center) / unit,
            (last - means) / unit,
            (b - last) / unit,
            np.sin(angle),
            np.cos(angle),
            stream.exposure,
        ]
    )
    return History(
        stream.step,
        b,
        stream.radius[:, j, c],
        stream.target[:, j, c],
        unit,
        x.clip(-2, 2),
    )


def prefix(x, count):
    padding = np.zeros((1, *x.shape[1:]))
    return np.concatenate((padding, x.cumsum(0)))[count]


def run(view, lead):
    """Each prefix of the normal equations includes only resolved outcomes."""
    steps, b, r, y, d, x = (
        view.step,
        view.frozen,
        view.radius,
        view.target,
        view.scale,
        view.design,
    )
    if lead not in LEADS or (np.diff(steps) <= 0).any():
        raise ValueError(
            "Expected distinct increasing issue times and a supported lead"
        )
    if (
        not all(np.isfinite(v).all() for v in (b, r, x))
        or np.any(r <= 0)
        or np.isinf(y).any()
    ):
        raise ValueError("Invalid forecast")
    # Count issues whose targets have matured. Missing targets contribute nothing.
    stop = np.searchsorted(steps + lead, steps, side="right")
    known = np.isfinite(y)
    n = prefix(known, stop).astype(int)
    z = np.where(known, np.clip((y - b) / d, -2, 2), 0)
    xx = prefix(
        known[:, None, None] * x[:, :, None] * x[:, None, :], stop
    ) + 32 * np.eye(x.shape[1])
    xz = prefix(x * z[:, None], stop)
    predictions = [b]
    for width in [1, 6, 11]:
        beta = np.linalg.solve(xx[:, :width, :width], xz[:, :width, None])[:, :, 0]
        predictions.append(b + d * (x[:, :width] * beta).sum(1).clip(-1, 1))
    locations = np.column_stack(predictions)
    actual = np.where(known[:, None], np.abs(y[:, None] - locations), 0)
    factors = (32 + prefix(actual * np.log(10) / r[:, None], stop)) / (32 + n[:, None])
    adjusted = r[:, None] * np.clip(factors, 0.5, 3)
    return locations, adjusted, n


def panels(stream, lead, channel):
    j = LEADS.index(lead)
    view = features(stream, j, channel)
    point, width, prior = run(view, lead)
    return {
        "person": np.full(len(prior), stream.person),
        "step": stream.step,
        "meal": stream.exposure[:, 0] * 50 >= 10 - 1e-5,
        "active": stream.exposure[:, 3] * 30 >= 10 - 1e-5,
        "previous": prior,
        "truth": view.target,
        "hold": stream.readings[:, -1, channel],
        "estimate": point,
        "initial": view.radius,
        "updated": width,
    }
