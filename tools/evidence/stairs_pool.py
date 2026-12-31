"""Pool stair segments with equal weight for each contributing participant."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import stairs_motion as m
else:
    import stairs_motion as m

# a1 supplies the first opposite stance once the trailing foot has
# reached the landing. It is never used in the s3 prediction benchmark.
STAGES = (*m.MODES, "a1")


@dataclass(frozen=True)
class Reference:
    joint: np.ndarray
    marker: np.ndarray
    distance: np.ndarray
    seconds: np.ndarray
    people: np.ndarray
    strides: np.ndarray


def segment(g, sign):
    meta = g["events/StrideDetails"][:].T
    n = len(meta)

    def array(path, width):
        # A single stride loses the leading dimension in two a1 cells.
        x = g[path][:]
        if n == 1 and x.shape == (width, m.POINTS):
            x = x[None]
        if x.shape != (n, width, m.POINTS):
            raise ValueError("Layout")
        return x

    if not (
        np.isfinite(meta).all()
        and np.array_equal(meta[:, 1] - meta[:, 0], meta[:, 2])
        and np.all(meta[:, 2] > 0)
    ):
        raise ValueError("Stride clock")
    fine = np.stack(
        [
            array("jointAngles/" + j + "Angles", 3)[:, 0, :]
            for j in (*m.JOINTS, "Pelvis", "FootProgress")
        ],
        axis=1,
    )
    ok = np.isfinite(fine[:, :3]).all(axis=(1, 2))
    meta = meta[ok]
    fine = fine[ok]
    ankle = array("markers/ANK", 4)[ok]
    toe = array("markers/TOE", 4)[ok]
    if (
        not np.isfinite(fine).all()
        or not np.isfinite(ankle).all()
        or not np.isfinite(toe).all()
    ):
        raise ValueError("Missing foot path")
    if np.any(ankle[:, 3] <= 0) or np.any(toe[:, 3] <= 0):
        raise ValueError("Visibility")
    # Right/left aligned to forward, in mm. Subtract a separate stance
    # origin for each trial, then combine only within this person.
    contact = slice(21, 39)
    loc = np.stack((ankle[:, 2], sign * ankle[:, 1], toe[:, 2]), axis=1) * 1000
    origin = np.median(loc[:, :, contact], axis=-1, keepdims=True)
    return (
        np.median(fine, axis=0),
        np.median(loc - origin, axis=0),
        float(np.median(origin[:, 1])),
        float(np.median(meta[:, 2])) / 100,
        len(meta),
    )


def collect(path):
    shape = (10, 2, 4, len(STAGES))
    joint = np.full((*shape, 5, m.POINTS), np.nan)
    marker = np.full((*shape, 3, m.POINTS), np.nan)
    z = np.full(shape, np.nan)
    seconds = np.full(shape, np.nan)
    count = np.zeros(shape, dtype=int)
    with m.source(path) as f:
        for p, subject in enumerate(f["Normalized"].values()):
            for d, letter in enumerate(("i", "in")):
                for i, a in enumerate(m.LABELS):
                    for j, step in enumerate(STAGES):
                        k = (p, d, i, j)
                        g = subject.get("Stair/" + step + "/" + letter + str(a))
                        if step == "a1" and (g is None or "jointAngles" not in g):
                            continue
                        joint[k], marker[k], z[k], seconds[k], count[k] = segment(
                            g, 2 * d - 1
                        )
    if np.sum(count[..., :5]) != 1902 or np.min(np.sum(count > 0, axis=0)) < 6:
        raise ValueError("Source coverage")
    return Reference(
        np.nanmedian(joint, axis=0),
        np.nanmedian(marker, axis=0),
        np.nanmedian(np.diff(z, axis=-1), axis=0),
        np.nanmedian(seconds, axis=0),
        np.sum(count > 0, axis=0),
        count.sum(axis=0),
    )


def timing(stride):
    """Recover six footfall intervals from five same-side durations.

    Events from different walks cannot be paired by absolute frame index.
    Use the smoothest nearby sequence with a weak step-to-step penalty.
    """
    reg = np.diff(np.eye(6), axis=0)
    same = abs(reg)
    mtx = same.T @ same + 0.18 * reg.T @ reg
    return np.linalg.solve(mtx, same.T @ stride[:5])
