"""Whole-person metrics for trajectories. No per-meal outputs leave memory."""

from __future__ import annotations

from dataclasses import dataclass, replace

import numpy as np

if __package__:
    from . import meal_hour_score as common
    from . import meal_path_model as m
else:
    import meal_hour_score as common
    import meal_path_model as m


@dataclass
class Forecasts:
    center: dict
    half: dict
    neutral: dict
    late: dict

    @classmethod
    def empty(cls, n):
        def block():
            return {k: np.full((n, 4), np.nan) for k in m.METHODS}

        return cls(block(), block(), block(), block())

    def assign(self, index, panel, params, radii):
        """Fill a held-out block. Only the prefix enters the predictors."""
        p = panel.prefix
        self._copy(index, self.center, m.predict(p, params))
        self._copy(index, self.neutral, m.predict(p.neutral(), params))
        for k in m.METHODS:
            self.half[k][index] = radii[k] * m.SHAPE
        if panel.delayed is not None:
            ok = np.isfinite(panel.delayed).all(axis=1)
            if ok.any():
                late = replace(p.take(ok), changes=panel.delayed[ok])
                self._copy(index[ok], self.late, m.predict(late, params))

    @staticmethod
    def _copy(index, store, block):
        for k in m.METHODS:
            if block[k].shape != (len(index), 4) or not np.isnan(store[k][index]).all():
                raise ValueError("Missing or repeated forecast")
            store[k][index] = block[k]


def by_person(ids, truth, current, prediction, half):
    def avg(v):
        return common.participant_mean(ids, v)

    error = prediction - truth
    hit = np.abs(error) <= half
    if np.any(half < 0) or not np.isfinite(half).all():
        raise ValueError("Invalid band")
    direction = np.sign(prediction[:, -1] - current) != np.sign(truth[:, -1] - current)
    mae = avg(np.abs(error))
    return {
        "mae": mae.mean(axis=1),
        "bias": avg(error.mean(axis=1)),
        "peak_mae": avg(np.abs(prediction.max(axis=1) - truth.max(axis=1))),
        "direction_error": avg(direction),
        "joint": avg(hit.all(axis=1)),
        "coverage": avg(hit.mean(axis=1)),
        "width": avg(2 * half.mean(axis=1)),
        "point_mae": mae,
        "point_bias": avg(error),
        "point_coverage": avg(hit),
        "point_width": avg(2 * half),
    }


def draws(n):
    return np.random.default_rng(m.BOOT).integers(n, size=(10000, n))


def report(panel, forecasts, *, skip=0, devices=1):
    """Stacking both devices duplicates every meal exactly once per sensor."""
    if skip not in (0, 1) or devices not in (1, 2):
        raise ValueError("Unsupported comparison")
    ids = panel.ids
    n = len(np.unique(ids))
    sample = draws(n)
    if len(ids) % devices or any(
        len(ids[ids == who]) % devices for who in np.unique(ids)
    ):
        raise ValueError("Unpaired devices")
    truth = panel.truth[:, skip:]
    values = {
        k: by_person(
            ids,
            truth,
            panel.prefix.changes[:, 2],
            forecasts.center[k][:, skip:],
            forecasts.half[k][:, skip:],
        )
        for k in m.METHODS
    }
    means = {
        k: {name: v.mean(axis=0) for name, v in rows.items()}
        for k, rows in values.items()
    }

    # For coverage, report the contrast in missed trajectories, so lower is better.
    def pair(a, b):
        rows = {
            metric: common.contrast(values[a][metric], values[b][metric], sample)
            for metric in ("mae", "peak_mae", "direction_error")
        }
        rows["missed"] = common.contrast(
            1 - values[a]["joint"], 1 - values[b]["joint"], sample
        )
        return rows

    pairs = {
        a + "_vs_" + b: pair(a, b)
        for a, b in (
            ("gru", "linear"),
            ("gru", "decay"),
            ("linear", "decay"),
            ("gru", "sensor"),
            ("gru", "hold"),
            ("linear", "hold"),
        )
    }
    baseline = {
        k: common.participant_mean(
            ids, np.abs(forecasts.neutral[k][:, skip:] - truth).mean(axis=1)
        )
        for k in ("linear", "gru", "sensor")
    }
    return {
        "people": n,
        "meals": len(ids) // devices,
        "devices": devices,
        "horizons": m.HORIZONS[skip:],
        "methods": means,
        "paired": pairs,
        "neutral_minus_full": {
            k: common.contrast(v, values[k]["mae"], sample) for k, v in baseline.items()
        },
    }


def delayed(panel, forecasts):
    if panel.delayed is None:
        raise ValueError("Need a shifted observation clock")
    ok = np.isfinite(panel.delayed).all(axis=1)
    ids = panel.ids[ok]
    n = len(np.unique(ids))
    sample = draws(n)
    rows = {}

    def loss(pred):
        err = np.abs(pred[ok] - panel.truth[ok])
        return common.participant_mean(ids, err.mean(axis=1))

    for k in m.METHODS:
        now = loss(forecasts.center[k])
        late = loss(forecasts.late[k])
        rows[k] = {
            "ontime": now.mean(),
            "delayed": late.mean(),
            **common.contrast(late, now, sample),
        }
    return {"people": n, "meals": len(ids), "mae": rows}
