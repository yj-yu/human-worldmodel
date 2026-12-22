"""Out-of-training-set open-loop tests on two-hour windows.

The attention given to a participant is independent of recording length.
No predicted value is fed back as an observation during a forecast.
"""

from __future__ import annotations

import numpy as np

from ._dynamics_fit import ENDPOINTS, STEP, locations
from .observer import FOOD, Memory, Observer

POLICIES = ("plan", "delay10", "withheld", "unplanned")
SIGNALS = ("glucose_mg_dl", "pulse_bpm")


def _actions(logs, policy):
    if policy not in POLICIES:
        raise ValueError("Unknown future log policy")
    valid = np.stack(
        (logs[:, :, 12] * logs[:, :, 13], logs[:, :, 14] * logs[:, :, 15]), axis=-1
    )
    starts = logs[:, :, 3:6] * FOOD * valid[:, :, 0, None] / 3
    motion = logs[:, :, 6:12] * valid[:, :, 1, None]
    if policy == "unplanned":
        starts[:, STEP:] = 0
        valid[:, STEP:, 0] = 0
    if policy in ("withheld", "unplanned"):
        motion[:, STEP:] = 0
        valid[:, STEP:, 1] = 0
    if policy == "delay10":
        motion[:, STEP + 2 :] = motion[:, STEP:-2].copy()
        motion[:, STEP : STEP + 2] = 0
        valid[:, STEP + 2 :, 1] = valid[:, STEP:-2, 1].copy()
        # Preserve the original availability in the two leading bins.
        # A missing log stays missing even when shifting a plan.
    dose = starts.copy()
    dose[:, 1:] += starts[:, :-1]
    dose[:, 2:] += starts[:, :-2]
    return dose, motion, valid


def simulate(engine, start, logs, history):
    """No future measurement argument. Each schedule uses one common state."""
    if history.shape != (len(start), STEP, 2) or logs.shape != (
        len(start),
        STEP * 2,
        16,
    ):
        raise ValueError("Expected two hours of readings and four hours of actions")

    def advance(state, i, past):
        return engine.advance(
            state,
            start + i * 5,
            grams=dose[:, i],
            activity=motion[:, i],
            known=valid[:, i],
            observed=history[:, i] if past else None,
        )

    z = Memory.blank(len(start))
    dose, motion, valid = _actions(logs, "plan")
    for i in range(STEP):
        z, _ = advance(z, i, True)
    result = {}
    for policy in POLICIES:
        branch = z
        dose, motion, valid = _actions(logs, policy)
        columns = []
        for i in range(STEP, 2 * STEP):
            branch, pred = advance(branch, i, False)
            columns.append(np.column_stack((pred.mean, pred.radius)))
        result[policy] = np.stack(columns, axis=1)
    return result


def aggregate(ids, values):
    """Mean within person first. Exclude only absent targets from a given score."""
    if not len(ids):
        return None
    _, idx, n = np.unique(ids, return_counts=True, return_inverse=True)
    return float((np.bincount(idx, weights=values) / n).mean())


def metrics(ids, y, mu, radius, active):
    result = {}
    for j, name in enumerate(SIGNALS):
        diff = mu[:, :, j] - y[:, :, j]
        output = result[name] = {}
        for stop in ENDPOINTS:
            error = diff[:, stop - 1]
            z = output[str(5 * stop)] = {
                "mae": aggregate(ids, np.abs(error)),
                "rmse": np.sqrt(aggregate(ids, error**2)),
            }
            if radius is not None:
                half = radius[:, stop - 1, j]
                z.update(
                    coverage90=aggregate(ids, np.abs(error) <= half),
                    mean_width=aggregate(ids, 2 * half),
                )
        complete = np.isfinite(y[:, :12, j]).all(1)
        for key, keep in (("curve60", complete), ("active_curve60", complete & active)):
            err = diff[keep, :12]
            zz = output[key] = {
                "people": len(np.unique(ids[keep])),
                "origins": len(err),
            }
            if not len(err):
                continue
            delta = err - err.mean(1, keepdims=True)
            zz["centered_rmse"] = np.sqrt(aggregate(ids[keep], (delta**2).mean(1)))
            zz["mae"] = aggregate(ids[keep], np.abs(err).mean(1))
    return result


def evaluate(sessions, model):
    """Use the last pair, the frozen public model, and the fitted model."""
    index = locations(sessions)
    if not 0 < len(index) <= 32000:
        raise ValueError("Use 1 to 32,000 eligible evaluation starts")
    offset = np.arange(-STEP, STEP)
    y = np.empty((len(index), STEP, 2))
    last = np.empty((len(index), 2))
    active = np.zeros(len(index), bool)
    models = {"public": Observer.public(), "local": model.observer}
    output = {key: {p: np.empty((*y.shape[:2], 4)) for p in POLICIES} for key in models}
    for left in range(0, len(index), 512):
        sl = slice(left, left + 512)
        selection = list(zip(index.session[sl], index.step[sl], strict=True))
        logs = np.stack([sessions[s].diary[t + offset] for s, t in selection])
        past = np.stack([sessions[s].series[t - STEP : t] for s, t in selection])
        start = np.array(
            [((sessions[s].start + t - STEP) % 288) * 5 for s, t in selection]
        )
        last[sl] = past[:, -1]
        active[sl] = (logs[:, STEP : STEP + 12, 6:11] > 0).any((1, 2))
        for key, engine in models.items():
            for policy, values in simulate(engine, start, logs, past).items():
                output[key][policy][sl] = values
        y[sl] = np.stack([sessions[s].series[t : t + STEP] for s, t in selection])
    result = {
        "last": metrics(
            index.people, y, np.broadcast_to(last[:, None], y.shape), None, active
        )
    }
    for key, rows in output.items():
        result[key] = {
            p: metrics(index.people, y, v[:, :, :2], v[:, :, 2:], active)
            for p, v in rows.items()
        }
    return result
