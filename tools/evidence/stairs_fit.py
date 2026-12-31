"""Fit two feet, one pelvis and the fixed atlas limb lengths to stair trials."""

from __future__ import annotations

import numpy as np
from scipy import sparse
from scipy.sparse.linalg import spsolve

if __package__:
    from .stairs_track import SIDES
else:
    from stairs_track import SIDES


# Atlas-specific display geometry in millimetres. See PATELLA.md.
HINGE = (472, -16, 3)
CAP = (480, -10, 2.75)


def forward(f, q):
    # A hip is on the transverse pelvic axis. First roll, then yaw.
    yaw, bank = np.radians(q[:, 2:4]).T[:, :, None]
    radius = f.rig.side * SIDES
    reach = radius * np.cos(bank)
    dx = f.ankle[:, :, 0] - f.x[:, None] - reach * np.cos(yaw)
    y = q[:, 0, None] + radius * np.sin(bank)
    z = q[:, 1, None] - reach * np.sin(yaw)
    # Express the ankle in the femur frame before reorienting the
    # chain. The shin rotates around an axis above the tibial plateau.
    # Separate it along the angular bisector. Neither bone is rescaled.
    hip = f.rig.hip
    ankle = f.rig.ankle
    cy, cz, gap = HINGE
    theta = np.radians(q[:, 5::2])
    by = (
        cy
        - hip[1]
        + np.cos(theta) * (ankle[1] - cy)
        - np.sin(theta) * (ankle[2] - cz)
        - gap * np.cos(theta / 2)
    )
    bz = (
        cz
        - hip[2]
        + np.cos(theta) * (ankle[2] - cz)
        + np.sin(theta) * (ankle[1] - cy)
        - gap * np.sin(theta / 2)
    )
    thigh = np.radians(q[:, 4::2]) - np.arctan2(cz - hip[2], hip[1] - cy)
    up = by * np.cos(thigh) + bz * np.sin(thigh)
    along = bz * np.cos(thigh) - by * np.sin(thigh)
    scale = np.sqrt(
        np.maximum(
            0.001, 1 + ((hip[0] - ankle[0]) ** 2 - dx * dx) / (up * up + along * along)
        )
    )
    return np.stack((y + up * scale, z + along * scale), axis=-1)


def initialize(f):
    q = np.zeros((f.n, 8))
    q[:, 2] = f.yaw
    q[:, 3] = f.bank
    q[:, 4::2] = f.ref[:, :, 0] - f.ref[:, :, 3]
    q[:, 5::2] = np.maximum(3, f.ref[:, :, 1])
    weight = 1 + f.support * 2
    delta = f.ankle[:, :, 1:] - forward(f, q)
    q[:, :2] = (weight[:, :, None] * delta).sum(axis=1) / weight.sum(axis=1)[:, None]
    return q


def difference(n, periodic):
    i = np.arange(n) if periodic else np.arange(1, n - 1)
    cols = np.stack(((i - 1) % n, i, (i + 1) % n), axis=1)
    return sparse.csr_matrix(
        (
            np.tile([1.0, -2.0, 1.0], len(i)),
            (np.arange(len(i)).repeat(3), cols.ravel()),
        ),
        shape=(len(i), n),
    )


def diagonal(jac):
    n, k, m = jac.shape
    return sparse.bsr_matrix(
        (jac, np.arange(n), np.arange(n + 1)), shape=(n * k, n * m)
    ).tocsr()


class Objective:
    def __init__(self, f):
        self.f = f
        self.x = initialize(f)
        n = f.n
        slope = 0.0 if not f.loop else np.arange(n)[:, None] / n
        self.trend = np.asarray(slope) * np.r_[f.drift, np.zeros(6)]
        self.path = np.asarray(slope) * np.tile(f.drift, 2)
        sigma = [80, 70, 5, 3, 4, 3, 4, 3]
        # Penalize second differences in mm or degrees per time knot.
        w = [0.76, 0.65, 0.105, 0.075, 0.26, 0.35, 0.26, 0.35]
        accel = difference(n, f.loop)
        self.acc = sparse.kron(accel, sparse.diags(1 / np.array(w)), format="csr")
        self.keep = sparse.diags(np.tile(1 / np.array(sigma), n), format="csr")
        self.sole = sparse.kron(accel, sparse.eye(4) / 2.6, format="csr")
        ankle = np.eye(8)[5::2] - np.eye(8)[4::2]
        self.flex = sparse.kron(sparse.eye(n), ankle / 6, format="csr")

        self.floor = sparse.kron(sparse.eye(n), np.eye(8)[5::2], format="csr")

    def cost(self, q, stage, build=True):
        f = self.f
        p = forward(f, q)
        anchor = f.ankle[:, :, 1:]
        a = np.where(f.support, stage, 32)[:, :, None]
        lo = np.minimum(0, q[:, 5::2] - 3.5)
        base = [
            self.keep @ (q - self.x).ravel(),
            self.flex @ q.ravel() + (f.pitch - f.ref[:, :, 2]).ravel() / 6,
            self.acc @ (q - self.trend).ravel(),
            lo.ravel() / 0.22,
            ((p - anchor) / a).ravel(),
            self.sole @ (p.reshape(f.n, 4) - self.path).ravel(),
        ]
        if build:
            deriv = np.stack(
                [(forward(f, q + v * 1e-5) - p) / 1e-5 for v in np.eye(8)], axis=-1
            )
            dv = deriv.reshape(f.n, 4, 8)
            jac = [
                self.keep,
                self.flex,
                self.acc,
                self.floor.multiply((lo.ravel() < 0)[:, None] / 0.22),
                diagonal((deriv / a[:, :, :, None]).reshape(f.n, 4, 8)),
                self.sole @ diagonal(dv),
            ]
        if stage < 6:
            separation, pair = f.clearance(p)
            # Use the controlling face as a local supporting half-space.
            # The foot can go up or around a nosing. Never require a
            # swing foot to remain vertically above the higher tread.
            gap = np.minimum(0, separation - f.margin - np.where(f.support, 0.15, 0.56))
            scale = max(0.16, stage * 1.45)
            base.append(gap.ravel() / scale)
            if build:
                up = (pair[:, :, 0] >= pair[:, :, 1])[:, :, None]
                grad = np.where(up, deriv[:, :, 0, :], -f.sign * deriv[:, :, 1, :])
                jac.append(diagonal(grad * (gap < 0)[:, :, None] / scale))
        r = np.concatenate(base)
        if not build:
            return r @ r
        return r, sparse.vstack(jac, format="csr")


def solve(f):
    opt = Objective(f)
    q = opt.x
    # Increase the contact weight as the supporting faces stabilize.
    for scale, steps in [(8, 5), (2, 6), (0.55, 6), (0.075, 9)]:
        for _ in range(steps):
            r, j = opt.cost(q, scale)
            old = r @ r
            update = spsolve(j.T @ j, -j.T @ r).reshape(q.shape)
            alpha = 1
            while True:
                trial = q + alpha * update
                cost = opt.cost(trial, scale, False)
                if cost < old:
                    q = trial
                    break
                alpha *= 0.5
                if alpha < 0.02:
                    break
            if cost >= old * 0.99998:
                break
    return q
