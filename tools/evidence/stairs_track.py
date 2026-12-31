"""Coordinate two sagittal recordings on the same staircase."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.ndimage import gaussian_filter1d

if __package__:
    from . import stairs_motion as m
    from . import stairs_pool as pool
    from . import stairs_sole as sole
else:
    import stairs_motion as m
    import stairs_pool as pool
    import stairs_sole as sole

# Forty knots per step, eighty per stride. Foot placement is solved
# in world space before subtracting the camera's forward displacement.
N = 40
SIDES = np.array([-1, 1])


def ease(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def release(toe, ankle):
    """Kinematic proxy. No ground reaction measurement was collected."""
    i = np.arange(len(toe))
    j = np.flatnonzero(
        (i >= 0.54 * (len(i) - 1)) & ((toe > 2) | (toe < -10) | (ankle > 90))
    )
    t = (j[0] if len(j) else 0.62 * (len(i) - 1)) / (len(i) - 1)
    return float(np.clip(t, 0.55, 0.65))


def placement(data, d, h, loop):
    sign = 1 - 2 * d
    height, depth = int(m.RISER[h]), int(m.DEPTH[h])
    q = np.arange(8)
    levels = (q if loop else np.clip(q - 1, 0, 4)) * sign * height
    # Leave room for the heel on descent and the toe box on ascent.
    origin = 100 if d else depth - 225
    at = (q - 1 if loop else q - 2) * depth + origin
    if not loop:
        stride = data.distance[d, h]
        at[1] = at[2] - round(stride[1])
        at[0] = at[1] - round(stride[0])
        at[5] = at[4] + round(stride[4])
        at[6] = at[4] + round(data.marker[d, h, 4, 1, -1])
        at[7] = at[5] + round(data.marker[d, h, 5, 1, -1])
    return np.column_stack([levels, at])


@dataclass
class Track:
    ref: np.ndarray
    pitch: np.ndarray
    tip: np.ndarray
    ankle: np.ndarray
    cloud: np.ndarray
    support: np.ndarray
    margin: np.ndarray


def track(rig, data, d, h, loop, leg, anchors, times, j):
    # Even footfalls are assigned to the right. The other leg uses
    # the next stage, not the same stage with a fixed phase shift.
    steps = np.arange(leg, 6, 2)
    n = len(steps) * N * 2
    u = np.arange(n + 1) / (2 * N)
    idx = np.minimum(u.astype(int), len(steps) - 1)
    k = steps[idx]
    g = np.full_like(k, 3) if loop else k
    phase = (times[leg * N + np.arange(n + 1)] - times[k * N]) / (
        times[(k + 2) * N] - times[k * N]
    )
    phase = np.clip(phase, 0, 1)

    def lookup(block):
        row = phase * (block.shape[-1] - 1)
        a = np.minimum(row.astype(int), block.shape[-1] - 2)
        return (
            block[g, :, a] + (block[g, :, a + 1] - block[g, :, a]) * (row - a)[:, None]
        )

    markers = data.marker[d, h]
    ref = lookup(data.joint[d, h])
    guide = lookup(markers)[:, :2]
    leave = np.array([release(row[2], row[1]) for row in markers])[g]
    support = (phase <= leave) | (phase >= 1 - 1e-9)
    # The optical segment captures no toe joint. Subtract the pooled
    # stance bias and allow dorsiflexion at the ball during heel rise.
    neutral = np.median(data.joint[d, h, :, 4, 18:46], axis=1)
    raw = neutral[g] - ref[:, 4]
    pitch = gaussian_filter1d(raw, 1.15, mode="nearest")
    pitch *= 0.27 + 0.73 * ease(abs(pitch), 0, 5)
    raised = ease(phase, leave - 0.085, leave + 0.078) * (1 - ease(phase, 0.88, 0.998))
    tip = np.maximum(pitch, np.minimum(0, pitch) * (0.12 + 0.88 * raised))
    tip = gaussian_filter1d(tip, 1.0, mode="nearest")
    shell = sole.profile(rig, pitch, tip)
    contact = sole.roll(rig, shell)
    flat = (k - leg) * N + int(0.32 * N)
    contact[:, 0::2] -= contact[flat, 0::2]
    # A descending toe may already hang over the nosing. Use only
    # the material still on this tread to locate the load-bearing
    # surface. A 2 mm guard includes the transition across lug facets.
    allowed = np.ones(shell.shape[:2], dtype=bool)
    if d:
        level = -anchors[k, 0] / m.RISER[h]
        front = level * m.DEPTH[h]
        if not loop:
            front[level >= 4] = np.inf
        world_z = shell[:, :, 2] + contact[:, None, 2] + anchors[k, None, 1]
        allowed = world_z <= front[:, None] + 2
    contact[:, 1] = 0.17 - np.min(np.where(allowed, shell[:, :, 1], np.inf), axis=1)
    # Preserve the marker's normalized swing and correct its endpoints
    # to the treads. Hold each contact point fixed as the heel rolls.
    correction = anchors[k + 2] - anchors[k] - markers[g, :2, -1]
    ankle = contact.copy()
    ankle[:, 1:] += anchors[k]
    swing = anchors[k] + guide + ease(phase, leave, 0.98)[:, None] * correction
    swing[:, 0] += 87.4
    swing3 = np.column_stack([np.zeros(n + 1), swing])
    for a, step in enumerate(steps):
        b = (a + 1) * 2 * N
        f = np.flatnonzero((k == step) & (phase <= leave))[-1]
        if b == n:
            ankle[b, 0] = 0
            ankle[b, 1:] = anchors[step + 2] + [contact[b, 1], 0]
        span = np.arange(f + 1, b)
        swing3[span] += (1 - ease(span, f, f + 12))[:, None] * (ankle[f] - swing3[f])
        swing3[span] += ease(span, b - 12, b)[:, None] * (ankle[b] - swing3[b])
        swing3[span, 0] += 19 * np.sin((span - f) * np.pi / (b - f)) ** 2
        ankle[span] = swing3[span]
    ankle[:, 0] = (ankle[:, 0] + 77) * SIDES[leg]
    margin = 12 * ease(phase, leave, leave + 0.09) * (1 - ease(phase, 0.897, 1))
    sel = j - leg * N
    return Track(
        ref[sel, :4],
        pitch[sel],
        tip[sel],
        ankle[sel],
        shell[sel, :, 1:],
        support[sel],
        margin[sel],
    )


class Flight:
    def __init__(self, rig, data, d, h, loop):
        self.rig = rig
        self.d, self.h, self.loop = d, h, loop
        self.sign = 1 - 2 * d
        self.rise = int(m.RISER[h])
        self.depth = int(m.DEPTH[h])
        self.anchors = placement(data, d, h, loop)
        self.edges = sole.edges(self.sign, self.rise, self.depth, loop)
        self.offset = 2 if loop else 1
        j = np.arange(2 * N, 4 * N) if loop else np.arange(N, 6 * N + 1)
        self.q = j / N
        self.n = len(j)
        seconds = data.seconds[d, h]
        step = (
            np.full(8, seconds[3] * 0.5)
            if loop
            else np.r_[pool.timing(seconds), seconds[5] / 2, seconds[5] / 2]
        )
        self.step = step[2:4] if loop else step[1:6]
        clock = np.interp(
            np.arange(8 * N + 1) / N, np.arange(9), np.r_[0, np.cumsum(step)]
        )
        self.feet = [
            track(rig, data, d, h, loop, k, self.anchors, clock, j) for k in range(2)
        ]
        for key in ("ref", "pitch", "tip", "ankle", "support", "margin"):
            setattr(self, key, np.stack([getattr(t, key) for t in self.feet], axis=1))
        self.x = -25 * np.sin(np.pi * (self.q - 0.074))
        # A small transverse counter-rotation and lateral pelvic drop.
        self.yaw = 5.5 * np.cos(np.pi * (self.q + 0.03))
        self.bank = 2.7 * np.sin(np.pi * (self.q - 0.04))
        self.pelvis = gaussian_filter1d(
            self.ref[:, :, 3].mean(axis=1), 1.6, mode="wrap" if loop else "nearest"
        )
        self.drift = np.array([self.sign * self.rise, self.depth]) * 2

    def clearance(self, ankle):
        values = []
        pairs = []
        for a, foot in enumerate(self.feet):
            points = foot.cloud + ankle[:, a, None, :]
            dist, pair = sole.closest(points, self.edges, self.sign)
            values.append(dist)
            pairs.append(pair)
        return np.stack(values, axis=1), np.stack(pairs, axis=1)
