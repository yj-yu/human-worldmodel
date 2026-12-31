"""Sagittal power from angles and moments, with a separate field audit."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import stairs_motion as source
else:
    import stairs_motion as source

HERE, DIGEST = source.HERE, source.DIGEST
PLAN = "977423c8dec16eaa0278de5bb9505a7d21326934"
RESULT = HERE / "joint_power_results.json"
SPEED = {"s0x8": 0.8, "s1": 1.0, "s1x2": 1.2}
ANGLE = {"in10": -10, "in5": -5, "i0": 0, "i5": 5, "i10": 10}
LABELS = ("Hip", "Knee", "Ankle")
JOINTS = LABELS + ("Pelvis", "FootProgress")
PHASES = 150
MID = (1, 3)
ENDS = (0, 4)
FLAT = 2
FULL = (10, len(SPEED), len(ANGLE))


@dataclass(frozen=True)
class Data:
    angle: np.ndarray
    moment: np.ndarray
    power: np.ndarray
    duration: np.ndarray
    support: np.ndarray

    def slice(self, x):
        return Data(*(getattr(self, k)[x] for k in self.__annotations__))


@dataclass(frozen=True)
class Cell:
    value: Data
    supplied: np.ndarray
    count: int
    keep: np.ndarray
    usable: np.ndarray
    leg: np.ndarray


def derivative(angle, seconds):
    """150 phases include both heel strikes. The independent coordinate is time."""
    a = np.asarray(angle, dtype=float)
    t = np.asarray(seconds, dtype=float)
    if (
        a.shape[-2:] != (3, PHASES)
        or a.shape[:-2] != t.shape
        or not np.isfinite(a).all()
        or not np.isfinite(t).all()
        or t.min() <= 0
    ):
        raise ValueError("Need three angles and a positive stride duration")
    return np.gradient(np.deg2rad(a), 1 / (PHASES - 1), axis=-1) / t[..., None, None]


def product(angle, moment, duration):
    if angle.shape != moment.shape or not np.isfinite(moment).all():
        raise ValueError("Invalid internal moment")
    return derivative(angle, duration) * moment


def trace(g, family, names, postfix):
    return np.stack([g[family][name + postfix][:, 0, :] for name in names], axis=1)


def cell(g):
    timing = g["events"]["StrideDetails"][:].T
    count = len(timing)
    if not count or timing.shape != (count, 4):
        raise ValueError("Stride description")
    angle = trace(g, "jointAngles", JOINTS, "Angles")
    moment = trace(g, "jointMoments", LABELS, "Moment")
    supplied = trace(g, "jointPowers", LABELS, "Power")
    force = g["forceplates"]["Force"][:]
    if angle.shape != (count, 5, PHASES) or any(
        v.shape != (count, 3, PHASES) for v in (moment, supplied, force)
    ):
        raise ValueError("Unexpected normalized axes")
    keep = (
        np.isfinite(timing).all(1)
        & (timing[:, 2] > 0)
        & np.isin(timing[:, 3], [1, 2])
        & (timing[:, 1] - timing[:, 0] == timing[:, 2])
        & np.isfinite(angle[:, :3]).all((1, 2))
        & np.isfinite(moment).all((1, 2))
    )
    if keep.sum() < 3:
        raise ValueError("Insufficient complete cycles")
    # Ancillary curves support only the rendered feet, never endpoint selection.
    if not np.isfinite(angle[keep, 3:]).all() or not np.isfinite(force[keep]).all():
        raise ValueError("Incomplete ancillary information")
    angle, moment, supplied = angle[keep], moment[keep], supplied[keep]
    duration = timing[keep, 2] / 100
    leg = timing[keep, 3].astype(int)
    p = product(angle[:, :3], moment, duration)
    ok = np.isfinite(supplied).all((1, 2)) & np.any(supplied != 0, axis=2).all(axis=1)
    force_mag = np.linalg.norm(force[keep], axis=1)
    return Cell(
        Data(angle, moment, p, duration, force_mag), supplied, count, keep, ok, leg
    )


def summarize(c, alt=False):
    if alt and c.usable.sum() < 3:
        return None
    v = c.value.slice(c.usable) if alt else c.value
    power = -c.supplied[c.usable] if alt else v.power
    # Use the same display-only unloading threshold as incline.py.
    force = np.median(v.support, axis=0)
    unloaded = np.flatnonzero(force[60:121] < 20)
    support = float((60 + unloaded[0]) / (PHASES - 1)) if len(unloaded) else np.nan
    return Data(
        *(np.median(arr, axis=0) for arr in (v.angle, v.moment, power, v.duration)),
        support,
    )


def combine(stack, count):
    return Data(
        *(
            np.stack([getattr(v, k) for v in stack]).reshape(
                count, 3, 5, *np.shape(getattr(stack[0], k))
            )
            for k in Data.__annotations__
        )
    )


def audit(blocks):
    all_p = np.concatenate([x.value.power for x in blocks])
    raw = np.concatenate([x.supplied for x in blocks])
    good = np.concatenate([x.usable for x in blocks])
    zero = np.all(raw == 0, axis=2)
    whole = zero.all(axis=1)
    left = np.concatenate([x.leg for x in blocks]) == 1
    count = sum(x.count for x in blocks)
    y = all_p[good, :, 1:-1]
    p = raw[good, :, 1:-1]
    a = np.linalg.norm(y, axis=-1)
    b = np.linalg.norm(p, axis=-1)
    if not len(p) or not (a * b > 0).all():
        raise ValueError("Degenerate interior field")
    similarity = (y * p).sum(-1) / (a * b)
    return {
        "input": count,
        "included": len(all_p),
        "left": int(left.sum()),
        "right": int((~left).sum()),
        "rejected": count - len(all_p),
        "cells": len(blocks),
        "allZero": int(whole.sum()),
        "zerosByJoint": zero.sum(0).tolist(),
        "nonfinite": int((~np.isfinite(raw).all((1, 2))).sum()),
        "nonzero": int(good.sum()),
        "reconstructedNonzeroIfZero": int(
            np.any(all_p[whole] != 0, axis=2).all(axis=1).sum()
        ),
        "negativeByJoint": (similarity < 0).sum(0).tolist(),
        "cosine": np.quantile(similarity, [0.0, 0.5, 1.0], axis=0).tolist(),
        "directMAE": np.abs(p - y).mean((0, 2)).tolist(),
        "oppositeMAE": np.abs(-p - y).mean((0, 2)).tolist(),
    }


def load(path):
    """No individual trace or identifier goes into a public artifact."""
    bulk = []
    complete = []
    checks = [[], []]
    with source.source(path) as f:
        people = list(f["Normalized"].values())
        if len(people) != FULL[0]:
            raise ValueError("Expected ten participants")
        for person in people:
            alt = []
            for speed in SPEED:
                for j, angle in enumerate(ANGLE):
                    block = cell(person["Walk"][speed][angle])
                    checks[int(j in MID)].append(block)
                    bulk.append(summarize(block))
                    alt.append(summarize(block, True))
            if all(x is not None for x in alt):
                complete.extend(alt)
    n = len(complete) // 15
    report = {
        "inputs": audit(checks[0]),
        "withheld": audit(checks[1]),
        "completePowerPeople": n,
        "eligibleStrides": [
            min(int(b.keep.sum()) for b in checks[0] + checks[1]),
            max(int(b.keep.sum()) for b in checks[0] + checks[1]),
        ],
    }
    return combine(bulk, len(people)), combine(complete, n) if n >= 5 else None, report
