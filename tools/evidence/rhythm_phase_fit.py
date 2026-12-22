"""Learn a continuous rotating state for chest timing, without physiology units.

See RHYTHM_PHASE_PROTOCOL.md for the frozen design, objective and folds.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import rhythm_phase_data as source
else:
    import rhythm_phase_data as source

DECAYS = (0.0, 0.025, 0.05, 0.1, 0.2, 0.4, 0.8, 1.6, 3.2)
RIDGE = 0.001
H = np.array(source.HORIZONS)
MODES = ("damped", "driven", "personal")


@dataclass(frozen=True)
class Estimate:
    decay: float
    coefficients: tuple[float, ...]


def rotate(x, angle):
    p, q = x
    c, s = np.cos(angle), np.sin(angle)
    return np.array([p * c + q * s, q * c - p * s])


def transition(chest, cue, f, model, seconds):
    """Continuous step used for independent agreement checks and simulation."""
    a, b, af, bf = model.coefficients
    a += af * (f - 0.35) / 0.2
    b += bf * (f - 0.35) / 0.2
    s, c = cue
    force = np.array([a * s + b * c, a * c - b * s])
    keep = np.exp(-seconds * model.decay)
    angle = 2 * np.pi * f * seconds
    return rotate(keep * np.asarray(chest) + (1.0 - keep) * force, angle), rotate(
        cue, angle
    )


@dataclass(frozen=True)
class Inputs:
    carry: np.ndarray
    features: np.ndarray
    personal_target: np.ndarray
    last: np.ndarray


def input_state(past):
    angle = 2 * np.pi * past.frequency[:, None] * H
    c, s = np.cos(angle), np.sin(angle)
    p, q = past.chest.T
    carry = p[:, None] * c + q[:, None] * s
    i, j = past.cue.T
    u = c * i[:, None] + s * j[:, None]
    v = c * j[:, None] - s * i[:, None]
    z = (past.frequency[:, None] - 0.35) / 0.20
    features = np.stack([u, v, u * z, v * z], axis=2)
    a, b = past.calibration.T
    personal_target = u * a[:, None] + v * b[:, None]
    return Inputs(
        carry,
        features,
        personal_target,
        np.broadcast_to(past.last[:, None], carry.shape),
    )


def predict(x, model, mode):
    alpha = np.exp(-model.decay * H)
    first = x.carry * alpha
    if mode == "damped":
        return first
    if mode == "personal":
        return first + (1.0 - alpha) * x.personal_target
    forced = (x.features @ np.asarray(model.coefficients)) * (1.0 - alpha)
    if mode == "opposite":
        return first - forced
    if mode != "driven":
        raise ValueError("Unknown link")
    return first + forced


def available(d, personal=False):
    keep = d.history.eligible.copy()
    if personal:
        keep &= d.history.calibrated
    ok = keep[:, None] & np.isfinite(d.target)
    masks = np.stack([np.bincount(d.bout, weights=v) >= 45 for v in ok.T], axis=1)
    return ok & masks[d.bout]


def weights(d, mask):
    # Within each horizon, each person has equal weight, then their
    # eligible bouts, then origins. Finally average the four horizons.
    w = np.zeros_like(mask, dtype=float)
    for j, ok in enumerate(mask.T):
        pid = d.subject[ok]
        bouts = d.bout[ok]
        n = np.bincount(bouts)
        _, start = np.unique(bouts, return_index=True)
        per = np.bincount(pid[start])
        k = np.count_nonzero(per)
        if k < 2:
            raise ValueError("Insufficient training data")
        w[ok, j] = 1.0 / (k * len(H) * per[pid] * n[bouts])
    return w


def learn(d, x, train, mode, verify=False):
    if mode not in MODES:
        raise ValueError("Unrecognized fit")
    mask = available(d, mode == "personal") & train[:, None]
    w = weights(d, mask)[mask]
    y = d.target[mask]
    carry = x.carry[mask]
    index = np.nonzero(mask)[1]
    features = x.features[mask] if mode == "driven" else None
    calibrated = x.personal_target[mask] if mode == "personal" else None
    best = None
    for decay in DECAYS:
        keep = np.exp(-H * decay)[index]
        residual = y - keep * carry
        beta = np.zeros(4)
        if mode == "driven":
            a = features * (1 - keep)[:, None]
            beta = np.linalg.solve(
                a.T @ (w[:, None] * a) + RIDGE * np.eye(4), a.T @ (w * residual)
            )
            residual -= a @ beta
        if mode == "personal":
            residual -= (1 - keep) * calibrated
        loss = float(w @ (residual**2) + RIDGE * (beta @ beta))
        if best is None or loss < best[0]:
            best = (loss, Estimate(decay, tuple(map(float, beta))))
    value, model = best
    if verify:
        tmp = predict(x, model, mode)
        check = w @ ((tmp[mask] - y) ** 2) + RIDGE * np.sum(
            np.square(model.coefficients)
        )
        np.testing.assert_allclose(value, check, atol=1e-12, rtol=0)
        if mode == "driven":
            factor = np.exp(-model.decay * H)[index]
            a = np.vstack(
                (
                    features * ((1 - factor) * np.sqrt(w))[:, None],
                    np.sqrt(RIDGE) * np.eye(4),
                )
            )
            rhs = np.r_[np.sqrt(w) * (y - factor * carry), np.zeros(4)]
            check = np.linalg.lstsq(a, rhs, rcond=None)[0]
            np.testing.assert_allclose(check, model.coefficients, atol=1e-12, rtol=0)
    return model


def sweep(d, joint=True, verify=False):
    x = input_state(d.history)
    out = {"zero": np.zeros(d.target.shape), "last": x.last, "carry": x.carry}
    out.update({k: np.full_like(x.carry, np.nan) for k in (*MODES, "opposite")})
    fits = []
    counts = np.zeros(len(d.bout), int)
    for i in np.unique(d.subject):
        held = d.subject == i
        for r in np.unique(d.ratio[held]) if joint else [None]:
            test = held if r is None else held & (d.ratio == r)
            train = ~held if r is None else ~held & (d.ratio != r)
            counts[test] += 1
            models = {k: learn(d, x, train, k, verify) for k in MODES}
            fits.append(models)
            for k, m in models.items():
                out[k][test] = predict(x, m, k)[test]
            out["opposite"][test] = predict(x, models["driven"], "opposite")[test]
    np.testing.assert_array_equal(counts, np.ones_like(counts))
    return out, fits


def deploy(d):
    x = input_state(d.history)
    all_rows = np.ones(len(d.subject), bool)
    models = {k: learn(d, x, all_rows, k, True) for k in MODES}
    # Check both coordinates under splitting and check the first coordinate
    # against the study forecast at every eligible origin.
    for name, model in models.items():
        expected = predict(x, model, name)
        checked = []
        mask = d.history.eligible.copy()
        if name == "personal":
            mask &= d.history.calibrated
        for j in np.flatnonzero(mask):
            f = d.history.frequency[j]
            co = d.history.calibration[j]
            m = (
                Estimate(model.decay, (float(co[0]), float(co[1]), 0.0, 0.0))
                if name == "personal"
                else model
            )
            p, c = d.history.chest[j], d.history.cue[j]
            checked.append([transition(p, c, f, m, h)[0][0] for h in H])
            if j % 59 == 0:
                first = transition(p, c, f, m, 0.713)
                split = transition(*first, f, m, 3.287)
                direct = transition(p, c, f, m, 4.0)
                np.testing.assert_allclose(split, direct, atol=1e-12, rtol=0)
        np.testing.assert_allclose(checked, expected[mask], atol=1e-12, rtol=0)
    return models
